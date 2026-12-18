import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseImport } from "@gain/engine";
import { describe, expect, it } from "vitest";
import type { MappingChoice, TitlePreview } from "../src/db/importRepo";
import { EMPTY_WORKOUT_DAY_POSITION } from "../src/db/emptyWorkout";
import { en, ar } from "../src/i18n/strings";
import { freshDb } from "./helpers";

const fx = (n: string) => readFileSync(join(__dirname, "../../../fixtures", n), "utf8");
function acceptAll(titles: TitlePreview[]): Record<string, MappingChoice> {
  const out: Record<string, MappingChoice> = {};
  for (const t of titles) {
    const s = t.suggestion;
    out[t.title] = s.kind === "new" ? { kind: "new", nameEn: s.nameEn, pattern: s.pattern, equipment: s.equipment ?? "cable", setup: s.setup ?? "free" } : { kind: "existing", exerciseId: s.exerciseId };
  }
  return out;
}

async function setup(withProgram = true) {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  if (!withProgram) await ctx.db.run("UPDATE programme SET deleted_at = 1 WHERE kind = 'user'");
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const lib = await ctx.programmes.listExercises();
  return { ...ctx, gymId, gym, lib };
}

/** Open an empty workout the way the logger does: Today prepares the hidden day, the logger starts the session on it. */
async function openEmpty(ctx: Awaited<ReturnType<typeof setup>>) {
  const start = await ctx.workout.startEmptyWorkout();
  const s = await ctx.workout.startOrResumeSession(start.dayId, ctx.gymId);
  return { dayId: start.dayId, id: s.id, resumed: s.resumed };
}

async function logOne(ctx: Awaited<ReturnType<typeof setup>>, sessionId: string, exerciseId: string) {
  await ctx.workout.addExercise(sessionId, exerciseId);
  const ad = (await ctx.repos.adHocDayExercise(exerciseId))!;
  await ctx.workout.logSet({ sessionId, exerciseId, load: 20, reps: 10 }, { gym: ctx.gym, equipment: ad.equipment, setup: ad.setup });
}

describe("start empty workout", () => {
  it("starts a session with zero exercises on the hidden day (position 1 of the hidden import program)", async () => {
    const ctx = await setup();
    const { dayId, id } = await openEmpty(ctx);
    expect(await ctx.workout.isEmptyWorkoutDay(dayId)).toBe(true);
    expect(await ctx.workout.isEmptyWorkoutSession(id)).toBe(true);
    const day = await ctx.db.get<{ position: number; kind: string }>("SELECT d.position, p.kind FROM programme_day d JOIN programme_version v ON v.id = d.programme_version_id JOIN programme p ON p.id = v.programme_id WHERE d.id = ?", [dayId]);
    expect(day).toEqual({ position: EMPTY_WORKOUT_DAY_POSITION, kind: "import_history" });
    expect(await ctx.repos.listDayExercises(dayId)).toEqual([]);
    expect(await ctx.workout.listExerciseState(id)).toEqual([]);
    expect(await ctx.workout.getOpenSession()).toEqual({ id, dayId, empty: true });
    // the hidden program is never a user program: no extra day in the program
    const v = (await ctx.repos.getLatestProgrammeVersion())!;
    expect((await ctx.repos.listDays(v.versionId)).map((d) => d.id)).not.toContain(dayId);
  });

  it("adds exercises during it, in the order they were added", async () => {
    const ctx = await setup();
    const { id } = await openEmpty(ctx);
    const [x, y] = ctx.lib;
    await ctx.workout.addExercise(id, x!.id);
    await ctx.workout.addExercise(id, y!.id);
    const st = await ctx.workout.listExerciseState(id);
    expect(st.map((s) => [s.slot, s.added, s.position])).toEqual([[x!.id, true, 1], [y!.id, true, 2]]);
  });

  it("reopening an in-progress empty workout resumes the same session, with a program", async () => {
    const ctx = await setup();
    const first = await openEmpty(ctx);
    await ctx.workout.addExercise(first.id, ctx.lib[0]!.id);
    // Today: Start empty workout again, or the resume button, both go through startEmptyWorkout
    const again = await ctx.workout.startEmptyWorkout();
    expect(again).toEqual({ dayId: first.dayId, resumed: true });
    const second = await openEmpty(ctx);
    expect(second.id).toBe(first.id);
    expect(second.resumed).toBe(true);
    expect((await ctx.workout.listExerciseState(first.id)).map((s) => s.slot)).toEqual([ctx.lib[0]!.id]);
    expect((await ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM session WHERE status = 'in_progress' AND deleted_at IS NULL"))!.n).toBe(1);
  });

  it("reopening works with NO program: the open empty workout is found", async () => {
    const ctx = await setup(false);
    expect(await ctx.repos.getNextDay()).toBeNull();
    const first = await openEmpty(ctx);
    expect(await ctx.workout.getOpenSession()).toEqual({ id: first.id, dayId: first.dayId, empty: true });
    const again = await ctx.workout.startEmptyWorkout();
    expect(again).toEqual({ dayId: first.dayId, resumed: true });
    expect((await openEmpty(ctx)).id).toBe(first.id);
  });

  it("never opens a second workout: an open program day is resumed instead", async () => {
    const ctx = await setup();
    const day = (await ctx.repos.getNextDay())!.day;
    const { id } = await ctx.workout.startOrResumeSession(day.id, ctx.gymId);
    expect(await ctx.workout.startEmptyWorkout()).toEqual({ dayId: day.id, resumed: true });
    expect((await ctx.workout.getOpenSession())!.id).toBe(id);
  });

  it("discarding an empty session removes it; the next empty workout is a new one", async () => {
    const ctx = await setup();
    const { id } = await openEmpty(ctx);
    await ctx.workout.addExercise(id, ctx.lib[0]!.id); // exercises added but no set logged: still empty
    expect(await ctx.workout.discardEmptySession(id)).toBe(true);
    expect(await ctx.workout.getOpenSession()).toBeNull();
    const next = await openEmpty(ctx);
    expect(next.id).not.toBe(id);
    expect(next.resumed).toBe(false);
  });

  it("finishing with logged sets: in history as an empty workout, with records, and the program rotation is unchanged", async () => {
    const ctx = await setup();
    const before = (await ctx.repos.getNextDay())!;
    const { id } = await openEmpty(ctx);
    await logOne(ctx, id, ctx.lib[0]!.id);
    await logOne(ctx, id, ctx.lib[1]!.id);
    expect(await ctx.workout.discardEmptySession(id)).toBe(false); // logged sets: never discarded
    ctx.deps.tick(60_000);
    await ctx.workout.finishSession(id);
    expect(await ctx.workout.getOpenSession()).toBeNull();

    const sum = await ctx.finish.summarizeSession(id);
    expect(sum.totals.exercises).toBe(2);
    const list = await ctx.history.listSessions(10);
    expect(list.find((s) => s.id === id)).toMatchObject({ empty: true, imported: false, exercises: 2 });
    expect((await ctx.history.getSession(id))!.empty).toBe(true);
    expect((await ctx.programmes.previewWorkoutDay(id))!).toMatchObject({ empty: true, exercises: [{ exerciseId: ctx.lib[0]!.id }, { exerciseId: ctx.lib[1]!.id }] });

    // next-session targets are written for the suggested program day, as after any workout
    const planned = await ctx.finish.writeNextSessionTargets(id);
    expect(planned?.dayName).toBe(before.day.name);
    const forecast = await ctx.finish.previewFinishedDay(id);
    expect(forecast?.dayId).toBe(before.day.id);
    expect(forecast!.exercises.length).toBeGreaterThan(0);
    // rotation untouched: the empty workout is not a program day
    expect((await ctx.repos.getNextDay())!.day.id).toBe(before.day.id);
  });

  it("a finished program day still moves the rotation, and an empty workout after it does not move it again", async () => {
    const ctx = await setup();
    const day = (await ctx.repos.getNextDay())!.day;
    const exs = await ctx.repos.listDayExercises(day.id);
    const { id } = await ctx.workout.startOrResumeSession(day.id, ctx.gymId);
    await ctx.workout.logSet({ sessionId: id, exerciseId: exs[0]!.exerciseId, load: 60, reps: 8 }, { gym: ctx.gym, equipment: exs[0]!.equipment, setup: exs[0]!.setup });
    ctx.deps.tick(1000);
    await ctx.workout.finishSession(id);
    const afterProgram = (await ctx.repos.getNextDay())!.day.id;
    expect(afterProgram).not.toBe(day.id);
    ctx.deps.tick(3 * 86_400_000);
    const e = await openEmpty(ctx);
    await logOne(ctx, e.id, ctx.lib[0]!.id);
    ctx.deps.tick(1000);
    await ctx.workout.finishSession(e.id);
    expect((await ctx.repos.getNextDay())!.day.id).toBe(afterProgram);
  });

  it("imports still land on position 0, before or after an empty workout", async () => {
    for (const emptyFirst of [true, false]) {
      const ctx = await setup();
      if (emptyFirst) {
        const e = await openEmpty(ctx);
        await logOne(ctx, e.id, ctx.lib[0]!.id);
        await ctx.workout.finishSession(e.id);
      }
      const hevy = parseImport(fx("hevy-export.csv"));
      const preview = await ctx.imports.preview(hevy);
      await ctx.imports.importHistory({ parse: hevy, gymId: ctx.gymId, mappings: acceptAll(preview.titles), fileName: "hevy-export.csv" });
      const rows = await ctx.db.all<{ position: number; n: number }>(
        `SELECT d.position, COUNT(*) AS n FROM session s JOIN programme_day d ON d.id = s.programme_day_id JOIN programme_version v ON v.id = d.programme_version_id JOIN programme pr ON pr.id = v.programme_id
          WHERE pr.kind = 'import_history' AND s.import_key IS NOT NULL GROUP BY d.position`,
      );
      expect(rows.map((r) => r.position), `emptyFirst=${emptyFirst}`).toEqual([0]);
      const imported = (await ctx.history.listSessions(500)).filter((s) => s.imported);
      expect(imported.length).toBeGreaterThan(0);
      expect(imported.every((s) => !s.empty)).toBe(true);
    }
  });

  it("detects empty workouts from ANY hidden import program (two devices syncing in two of them)", async () => {
    const ctx = await setup();
    const { id } = await openEmpty(ctx);
    // a second hidden import program from another device, newer, with its own empty-workout day
    const t = ctx.deps.now();
    await ctx.db.run("INSERT INTO programme (id, name, is_sample, kind, created_at, updated_at) VALUES ('p2', 'Imported history', 0, 'import_history', ?, ?)", [t + 10, t + 10]);
    await ctx.db.run("INSERT INTO programme_version (id, programme_id, version, created_at, updated_at) VALUES ('v2', 'p2', 1, ?, ?)", [t + 10, t + 10]);
    await ctx.db.run("INSERT INTO programme_day (id, programme_version_id, name, position, created_at, updated_at) VALUES ('d2', 'v2', 'Empty workout', 1, ?, ?)", [t + 10, t + 10]);
    await ctx.db.run("UPDATE session SET programme_day_id = 'd2', programme_version_id = 'v2' WHERE id = ?", [id]);
    expect(await ctx.workout.isEmptyWorkoutSession(id)).toBe(true);
    expect(await ctx.workout.isEmptyWorkoutDay("d2")).toBe(true);
    expect((await ctx.workout.getOpenSession())!.empty).toBe(true);
  });

  it("strings: English and Arabic, spelled program", () => {
    for (const k of ["today.emptyWorkout.start", "today.emptyWorkout.name", "today.emptyWorkout.resume", "workout.empty.title"] as const) {
      expect(en[k]).toBeTruthy();
      expect(ar[k]).toBeTruthy();
      expect(en[k]).not.toMatch(/programme/i);
    }
  });
});
