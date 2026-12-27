import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HISTORY_PENDING_NOTE } from "../src/db/historyRepo";
import { freshDb } from "./helpers";

const DAY = 86_400_000;
const BENCH = "Barbell Bench Press";

async function setup() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const lib = await ctx.programmes.listExercises();
  const train = async (plan: Record<string, [number, number, boolean?][]>, rir?: number) => {
    const wanted = Object.keys(plan)[0]!;
    const days = await ctx.db.all<{ id: string; name: string }>("SELECT d.id, d.name FROM programme_day d JOIN programme_version v ON v.id = d.programme_version_id ORDER BY v.version DESC, d.position");
    let day: { id: string; name: string } | null = null;
    let exs: Awaited<ReturnType<typeof ctx.repos.listDayExercises>> = [];
    for (const d of days) {
      const list = await ctx.repos.listDayExercises(d.id);
      if (list.some((e) => e.nameEn === wanted)) { day = d; exs = list; break; }
    }
    const { id } = await ctx.workout.startOrResumeSession(day!.id, gymId);
    const ids: string[] = [];
    for (const [name, list] of Object.entries(plan)) {
      const ex = exs.find((e) => e.nameEn === name)!;
      for (const [load, reps, warmup] of list) {
        const r = await ctx.workout.logSet({ sessionId: id, exerciseId: ex.exerciseId, load, reps, warmup, rir: rir ?? null }, { gym, equipment: ex.equipment, setup: ex.setup });
        ids.push(r.id);
      }
    }
    ctx.deps.tick(60_000);
    await ctx.workout.finishSession(id);
    await ctx.finish.writeNextSessionTargets(id);
    ctx.deps.tick(DAY);
    return { sessionId: id, setIds: ids, exercises: exs };
  };
  const byName = (name: string) => lib.find((e) => e.nameEn === name)!;
  return { ...ctx, gymId, gym, lib, train, byName };
}

const sessionCount = async (db: Awaited<ReturnType<typeof freshDb>>["db"]) => (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM session"))!.n;

describe("edit a finished workout: sets", () => {
  it("adds a set to an existing exercise; totals follow", async () => {
    const { history, finish, train } = await setup();
    const s = await train({ [BENCH]: [[60, 8], [60, 8]] });
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    await history.addSetToFinished(s.sessionId, ex.exerciseId, { load: 60, reps: 7 });
    const after = (await history.getSession(s.sessionId))!.exercises[0]!;
    expect(after.sets.map((x) => [x.load, x.reps])).toEqual([[60, 8], [60, 8], [60, 7]]);
    expect((await finish.summarizeSession(s.sessionId)).totals.counted).toBe(3);
  });

  it("adds a warm-up set, and edits load/reps of a logged set", async () => {
    const { history, finish, train } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    const wu = await history.addSetToFinished(s.sessionId, ex.exerciseId, { load: 40, reps: 10, warmup: true });
    let sets = (await history.getSession(s.sessionId))!.exercises[0]!.sets;
    expect(sets.find((x) => x.id === wu.id)!.warmup).toBe(true);
    expect((await finish.summarizeSession(s.sessionId)).totals).toMatchObject({ counted: 1, warmups: 1 });
    await history.updateSet(s.setIds[0]!, { load: 62.5, reps: 6, rir: null });
    sets = (await history.getSession(s.sessionId))!.exercises[0]!.sets;
    expect(sets[0]).toMatchObject({ load: 62.5, reps: 6 });
  });

  it("a double tap with the same draft id adds the set once", async () => {
    const { history, train } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    await history.addSetToFinished(s.sessionId, ex.exerciseId, { load: 60, reps: 8, id: "draft-1" });
    await history.addSetToFinished(s.sessionId, ex.exerciseId, { load: 60, reps: 8, id: "draft-1" });
    expect((await history.getSession(s.sessionId))!.exercises[0]!.sets).toHaveLength(2);
  });

  it("rejects impossible values and sets on a workout that is not finished", async () => {
    const { history, train, workout, repos, gymId } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    await expect(history.addSetToFinished(s.sessionId, ex.exerciseId, { load: 60, reps: 0 })).rejects.toMatchObject({ code: "reps" });
    await expect(history.addSetToFinished(s.sessionId, ex.exerciseId, { load: -5, reps: 8 })).rejects.toMatchObject({ code: "load" });
    const open = (await repos.getNextDay())!;
    const o = await workout.startOrResumeSession(open.day.id, gymId);
    await expect(history.addSetToFinished(o.id, ex.exerciseId, { load: 60, reps: 8 })).rejects.toMatchObject({ code: "missing" });
  });

  it("correcting a set keeps its stored RIR (hidden on the screen, passed back unchanged)", async () => {
    const { history, train, db } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] }, 2);
    const set = (await history.getSession(s.sessionId))!.exercises[0]!.sets[0]!;
    expect(set.rir).toBe(2);
    // what the screen sends: the stored RIR it loaded in startEdit
    await history.updateSet(set.id, { load: 62.5, reps: 8, rir: set.rir });
    expect((await db.get<{ rir: number }>("SELECT rir FROM workout_set WHERE id = ?", [set.id]))!.rir).toBe(2);
  });

  it("deleting sets: the exercise disappears once all its sets are gone, the workout stays while another exercise has sets", async () => {
    const ctx = await setup();
    const { history, train } = ctx;
    const days = await ctx.db.all<{ id: string }>("SELECT d.id FROM programme_day d JOIN programme_version v ON v.id = d.programme_version_id ORDER BY v.version DESC, d.position");
    let two: string[] = [];
    for (const d of days) {
      const list = await ctx.repos.listDayExercises(d.id);
      if (list.length >= 2) { two = [list[0]!.nameEn, list[1]!.nameEn]; break; }
    }
    const s = await train({ [two[0]!]: [[60, 8]], [two[1]!]: [[30, 10]] });
    const d = (await history.getSession(s.sessionId))!;
    expect(d.exercises).toHaveLength(2);
    await history.removeSet(d.exercises[0]!.sets[0]!.id);
    const after = (await history.getSession(s.sessionId))!;
    expect(after.exercises.map((e) => e.nameEn)).toEqual([two[1]]);
  });

  it("changes a set's type: working to warm-up and back, drop and failure; load, reps and RIR untouched", async () => {
    const { history, finish, train } = await setup();
    const s = await train({ [BENCH]: [[60, 8], [60, 8]] }, 3);
    const id = s.setIds[1]!;
    await history.setFinishedSetKind(id, "warmup");
    let set = (await history.getSession(s.sessionId))!.exercises[0]!.sets[1]!;
    expect(set).toMatchObject({ warmup: true, load: 60, reps: 8, rir: 3 });
    expect((await finish.summarizeSession(s.sessionId)).totals).toMatchObject({ counted: 1, warmups: 1 });
    await history.setFinishedSetKind(id, "drop");
    set = (await history.getSession(s.sessionId))!.exercises[0]!.sets[1]!;
    expect(set.warmup).toBe(false);
    expect(set.tags).toContain("drop");
    await history.setFinishedSetKind(id, "failure");
    set = (await history.getSession(s.sessionId))!.exercises[0]!.sets[1]!;
    expect(set.tags).toEqual(["failure"]);
    await history.setFinishedSetKind(id, "normal");
    set = (await history.getSession(s.sessionId))!.exercises[0]!.sets[1]!;
    expect(set).toMatchObject({ warmup: false, tags: [] });
    expect((await finish.summarizeSession(s.sessionId)).totals.counted).toBe(2);
  });
});

describe("edit a finished workout: exercises", () => {
  it("adds a forgotten exercise, shows it before its first set, then logs sets on it", async () => {
    const { history, finish, train, lib } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const d0 = (await history.getSession(s.sessionId))!;
    const extra = lib.find((e) => !d0.exercises.some((x) => x.exerciseId === e.id) && e.measure === "reps")!;
    await history.addExerciseToFinished(s.sessionId, extra.id);
    await history.addExerciseToFinished(s.sessionId, extra.id); // twice: still one
    let d = (await history.getSession(s.sessionId))!;
    expect(d.exercises.map((e) => e.exerciseId)).toEqual([d0.exercises[0]!.exerciseId, extra.id]);
    expect(d.exercises[1]!.sets).toEqual([]);
    await history.addSetToFinished(s.sessionId, extra.id, { load: 20, reps: 12 });
    await history.addSetToFinished(s.sessionId, extra.id, { load: 20, reps: 11 });
    d = (await history.getSession(s.sessionId))!;
    expect(d.exercises[1]!.sets.map((x) => x.reps)).toEqual([12, 11]);
    expect((await finish.summarizeSession(s.sessionId)).totals).toMatchObject({ exercises: 2, counted: 3 });
    expect((await history.listSessions()).find((x) => x.id === s.sessionId)).toMatchObject({ exercises: 2, workingSets: 3 });
  });

  it("a pending exercise can be removed, and its marker never shows as a note", async () => {
    const { history, train, lib, db } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const extra = lib.find((e) => e.nameEn !== BENCH && e.measure === "reps")!;
    await history.addExerciseToFinished(s.sessionId, extra.id);
    const pending = (await history.getSession(s.sessionId))!.exercises.find((e) => e.exerciseId === extra.id)!;
    expect(pending.note).toBe("");
    expect(await history.removeExerciseFromFinished(s.sessionId, extra.id)).toEqual([]);
    expect((await history.getSession(s.sessionId))!.exercises.map((e) => e.exerciseId)).not.toContain(extra.id);
    const row = await db.get<{ note: string | null }>("SELECT note FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ?", [s.sessionId, extra.id]);
    expect(row!.note).not.toBe(HISTORY_PENDING_NOTE);
  });

  it("removes an exercise with its sets (soft delete) and Undo brings exactly those sets back", async () => {
    const { history, finish, train, db } = await setup();
    const s = await train({ [BENCH]: [[40, 10, true], [60, 8], [60, 8]] });
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    // keep the workout alive with a second exercise
    const removed = await history.removeExerciseFromFinished(s.sessionId, ex.exerciseId);
    expect(removed).toHaveLength(3);
    const rows = await db.all<{ deleted_at: number | null }>("SELECT deleted_at FROM workout_set WHERE session_id = ?", [s.sessionId]);
    expect(rows.every((r) => r.deleted_at !== null)).toBe(true);
    expect(await history.getSession(s.sessionId)).toBeNull(); // nothing left: not a workout in History
    await history.restoreSets(removed);
    const back = (await history.getSession(s.sessionId))!;
    expect(back.exercises[0]!.sets).toHaveLength(3);
    expect((await finish.summarizeSession(s.sessionId)).totals).toMatchObject({ counted: 2, warmups: 1 });
  });

  it("swaps an exercise: its sets move to the new exercise with load, reps and RIR kept", async () => {
    const { history, train, lib, db } = await setup();
    const s = await train({ [BENCH]: [[60, 8], [60, 7]] }, 1);
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    const other = lib.find((e) => e.nameEn !== BENCH && e.measure === "reps")!;
    await history.swapExerciseInFinished(s.sessionId, ex.exerciseId, other.id);
    const d = (await history.getSession(s.sessionId))!;
    expect(d.exercises.map((e) => e.exerciseId)).toEqual([other.id]);
    expect(d.exercises[0]!.sets.map((x) => [x.load, x.reps, x.rir])).toEqual([[60, 8, 1], [60, 7, 1]]);
    const lines = await db.all<{ exercise_id: string }>("SELECT l.exercise_id FROM workout_set ws JOIN exercise_line l ON l.id = ws.line_id WHERE ws.session_id = ?", [s.sessionId]);
    expect(lines.every((l) => l.exercise_id === other.id)).toBe(true);
  });

  it("reorders exercises, and keeps that order after another edit", async () => {
    const ctx = await setup();
    const { history, train, lib } = ctx;
    const s = await train({ [BENCH]: [[60, 8]] });
    const bench = (await history.getSession(s.sessionId))!.exercises[0]!.exerciseId;
    const extra = lib.find((e) => e.id !== bench && e.measure === "reps")!;
    await history.addExerciseToFinished(s.sessionId, extra.id);
    await history.addSetToFinished(s.sessionId, extra.id, { load: 20, reps: 10 });
    expect((await history.getSession(s.sessionId))!.exercises.map((e) => e.exerciseId)).toEqual([bench, extra.id]);
    await history.reorderFinishedExercises(s.sessionId, [extra.id, bench]);
    expect((await history.getSession(s.sessionId))!.exercises.map((e) => e.exerciseId)).toEqual([extra.id, bench]);
    await history.addSetToFinished(s.sessionId, bench, { load: 60, reps: 8 });
    expect((await history.getSession(s.sessionId))!.exercises.map((e) => e.exerciseId)).toEqual([extra.id, bench]);
    await expect(history.reorderFinishedExercises(s.sessionId, [bench])).rejects.toMatchObject({ code: "exercise" });
  });

  it("writes and clears an exercise note", async () => {
    const { history, train } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const ex = (await history.getSession(s.sessionId))!.exercises[0]!;
    await history.setFinishedExerciseNote(s.sessionId, ex.exerciseId, "  seat 4 ");
    expect((await history.getSession(s.sessionId))!.exercises[0]!.note).toBe("seat 4");
    await history.setFinishedExerciseNote(s.sessionId, ex.exerciseId, "");
    expect((await history.getSession(s.sessionId))!.exercises[0]!.note).toBe("");
  });

  it("changes the session perception, never the times", async () => {
    const { history, train, db } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const before = (await db.get<{ started_at: number; finished_at: number }>("SELECT started_at, finished_at FROM session WHERE id = ?", [s.sessionId]))!;
    await history.setFinishedSessionFeel(s.sessionId, "heavy");
    expect((await history.getSession(s.sessionId))!.feel).toBe("heavy");
    await history.setFinishedSessionFeel(s.sessionId, null);
    expect((await history.getSession(s.sessionId))!.feel ?? null).toBeNull();
    const after = (await db.get<{ started_at: number; finished_at: number }>("SELECT started_at, finished_at FROM session WHERE id = ?", [s.sessionId]))!;
    expect(after).toEqual(before);
  });
});

describe("edit a finished workout: empty workouts, imports, downstream", () => {
  it("an empty workout can get another exercise after finishing, and the program rotation does not move", async () => {
    const ctx = await setup();
    const { history, workout, lib, gymId, gym } = ctx;
    const nextBefore = (await ctx.repos.getNextDay())!.day.id;
    const start = await workout.startEmptyWorkout();
    const { id } = await workout.startOrResumeSession(start.dayId, gymId);
    await workout.addExercise(id, lib[0]!.id);
    const ad = (await ctx.repos.adHocDayExercise(lib[0]!.id))!;
    await workout.logSet({ sessionId: id, exerciseId: lib[0]!.id, load: 20, reps: 10 }, { gym, equipment: ad.equipment, setup: ad.setup });
    ctx.deps.tick(60_000);
    await workout.finishSession(id);
    await history.addExerciseToFinished(id, lib[1]!.id);
    await history.addSetToFinished(id, lib[1]!.id, { load: 30, reps: 12 });
    const d = (await history.getSession(id))!;
    expect(d.empty).toBe(true);
    expect(d.exercises.map((e) => e.exerciseId)).toEqual([lib[0]!.id, lib[1]!.id]);
    expect((await ctx.repos.getNextDay())!.day.id).toBe(nextBefore);
  });

  it("never creates or duplicates a session, and marks new / deleted rows for sync", async () => {
    const { history, train, lib, db } = await setup();
    const s = await train({ [BENCH]: [[60, 8]] });
    const n = await sessionCount(db);
    const extra = lib.find((e) => e.nameEn !== BENCH && e.measure === "reps")!;
    await history.addExerciseToFinished(s.sessionId, extra.id);
    const added = await history.addSetToFinished(s.sessionId, extra.id, { load: 20, reps: 10 });
    const row = (await db.get<{ updated_at: number; session_id: string }>("SELECT updated_at, session_id FROM workout_set WHERE id = ?", [added.id]))!;
    expect(row.updated_at).toBeGreaterThan(0);
    expect(row.session_id).toBe(s.sessionId);
    const se = await db.get<{ updated_at: number }>("SELECT updated_at FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ?", [s.sessionId, extra.id]);
    expect(se!.updated_at).toBeGreaterThan(0);
    await history.removeExerciseFromFinished(s.sessionId, extra.id);
    expect((await db.get<{ deleted_at: number | null }>("SELECT deleted_at FROM workout_set WHERE id = ?", [added.id]))!.deleted_at).not.toBeNull();
    expect(await sessionCount(db)).toBe(n);
    expect((await db.get<{ status: string }>("SELECT status FROM session WHERE id = ?", [s.sessionId]))!.status).toBe("finished");
  });

  it("planned next-session targets are re-worked from the corrected history, with a decision log", async () => {
    const ctx = await setup();
    const { history, workout, finish, db, gymId, gym } = ctx;
    const plannedRows = () => db.all<{ id: string; load: number | null; exercise_id: string }>(
      "SELECT t.id, t.load, t.exercise_id FROM target t JOIN session s ON s.id = t.session_id WHERE s.status = 'planned' AND t.deleted_at IS NULL",
    );
    // Go round the program until the day planned next is one we have already trained once.
    let target: { sessionId: string; exerciseId: string; setIds: string[] } | null = null;
    const trained = new Map<string, { sessionId: string; setIds: string[] }>();
    for (let i = 0; i < 8 && !target; i++) {
      const day = (await ctx.repos.getNextDay())!.day;
      const exs = await ctx.repos.listDayExercises(day.id);
      const { id } = await workout.startOrResumeSession(day.id, gymId);
      const setIds: string[] = [];
      for (const ex of exs.slice(0, 2)) {
        for (let k = 0; k < 3; k++) {
          const r = await workout.logSet({ sessionId: id, exerciseId: ex.exerciseId, load: 40, reps: 10 }, { gym, equipment: ex.equipment, setup: ex.setup });
          setIds.push(r.id);
        }
      }
      ctx.deps.tick(60_000);
      await workout.finishSession(id);
      await finish.writeNextSessionTargets(id);
      ctx.deps.tick(DAY);
      for (const ex of exs.slice(0, 2)) trained.set(ex.exerciseId, { sessionId: id, setIds });
      const next = (await ctx.repos.getNextDay())!.day;
      const nextEx = await ctx.repos.listDayExercises(next.id);
      const hit = nextEx.find((e) => trained.has(e.exerciseId) && trained.get(e.exerciseId)!.sessionId !== id);
      if (hit) {
        const t = trained.get(hit.exerciseId)!;
        const d = (await history.getSession(t.sessionId))!;
        target = { sessionId: t.sessionId, exerciseId: hit.exerciseId, setIds: d.exercises.find((e) => e.exerciseId === hit.exerciseId)!.sets.map((x) => x.id) };
      }
    }
    expect(target).toBeTruthy();
    const before = (await plannedRows()).find((x) => x.exercise_id === target!.exerciseId)!;
    expect(before).toBeTruthy();
    for (const id of target!.setIds) await history.updateSet(id, { load: 70, reps: 10, rir: null });
    const after = (await plannedRows()).find((x) => x.exercise_id === target!.exerciseId)!;
    expect(after).toBeTruthy();
    expect(after.load).not.toBe(before.load);
    expect(after.load!).toBeGreaterThan(before.load ?? 0);
    const logs = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM decision_log WHERE target_id = ? AND deleted_at IS NULL", [after.id]);
    expect(logs!.n).toBeGreaterThan(0);

    // Adding a forgotten heavy set afterwards also re-works the plan.
    await history.addSetToFinished(target!.sessionId, target!.exerciseId, { load: 90, reps: 10 });
    const afterAdd = (await plannedRows()).find((x) => x.exercise_id === target!.exerciseId)!;
    expect(afterAdd.load!).toBeGreaterThanOrEqual(after.load!);
  });

  it("the screen keeps RIR hidden and offers the new edit actions only in edit mode", () => {
    const f = readFileSync(join(__dirname, "..", "src", "screens", "SessionDetailScreen.tsx"), "utf8");
    expect(f).not.toContain('t("workout.col.rir")');
    expect(f).not.toContain('t("history.field.rir")');
    expect(f).toContain("{ load: kg, reps, rir }");
    for (const k of ["history.addSet", "history.addExercise", "history.removeExercise", "history.swapExercise", "history.reorder", "history.note", "history.setType"]) {
      expect(f).toContain(k);
    }
    expect(f).toContain("rankSimilarExercises");
    expect(f).toContain("ranked={swapRanked}");
    // no control edits the workout time
    expect(f).not.toMatch(/setStartedAt|setFinishedAt|editTime/);
  });
});
