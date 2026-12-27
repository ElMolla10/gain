import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/db/libraryDraft";
import { measureOfKey } from "../src/db/library/measures";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/migrations";
import type { LibraryExercise } from "../src/db/programmeRepo";
import { addOneOffExercise, generateSingleWorkout, removeOneOffExercise, reorderOneOffExercises, setOneOffSets, STYLE_SCHEME, swapOneOffExercise, usesVolumeStyleLoads, type SingleWorkoutPlan } from "../src/logic/singleWorkout";
import { rankSimilarExercises } from "../src/logic/substitutions";
import { copyAtVersion } from "./realData";
import { freshDb } from "./helpers";

async function setup() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const folders = ctx.splitLibrary;
  const saved = ctx.savedOneOffs;
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const lib = await ctx.programmes.listExercises();
  return { ...ctx, folders, saved, gymId, gym, lib, equipment: gym.loads.map((l) => l.equipment) };
}

async function logOne(s: Awaited<ReturnType<typeof setup>>, sessionId: string, exerciseId: string) {
  const ad = (await s.repos.adHocDayExercise(exerciseId))!;
  await s.workout.logSet({ sessionId, exerciseId, load: 40, reps: 8 }, { gym: s.gym, equipment: ad.equipment, setup: ad.setup });
}

function planOf(s: Awaited<ReturnType<typeof setup>>, extra: Partial<Parameters<typeof generateSingleWorkout>[0]> = {}): SingleWorkoutPlan {
  return generateSingleWorkout({
    mode: "guided",
    muscles: ["chest", "triceps"],
    style: "volume",
    tired: true,
    library: s.lib,
    gymEquipment: s.equipment,
    ...extra,
  })!;
}

describe("save a generated single workout for later", () => {
  it("does not start a session or change the current split", async () => {
    const s = await setup();
    const beforeActive = await s.programmes.getActive();
    const beforeNext = (await s.repos.getNextDay())!;
    const plan = planOf(s);
    expect(await s.workout.getOpenSession()).toBeNull();
    expect((await s.folders.listLibrary()).folders).toEqual([]);

    const row = await s.saved.save(plan, "Chest, Triceps · 24 December", "One-Offs");

    expect(await s.workout.getOpenSession()).toBeNull();
    expect(await s.db.all("SELECT id FROM session WHERE deleted_at IS NULL")).toEqual([]);
    const afterActive = await s.programmes.getActive();
    expect(afterActive?.programmeId).toBe(beforeActive?.programmeId);
    expect(afterActive?.versionId).toBe(beforeActive?.versionId);
    expect((await s.repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
    expect(row.plan).toEqual(plan);
    expect((await s.programmes.listProgrammes()).some((p) => p.programmeId === row.id)).toBe(false);
  });

  it("creates the One-Offs folder once, on first save", async () => {
    const s = await setup();
    expect(await s.saved.oneOffsFolderId()).toBeNull();
    expect((await s.folders.listLibrary()).folders).toEqual([]);

    const first = await s.saved.save(planOf(s), "First", "One-Offs");
    const folderId = await s.saved.oneOffsFolderId();
    expect(folderId).toBeTruthy();
    expect(first.folderId).toBe(folderId);
    let view = await s.folders.listLibrary();
    expect(view.folders.map((f) => f.name)).toEqual(["One-Offs"]);

    s.deps.tick();
    const second = await s.saved.save(planOf(s, { muscles: ["back"] }), "Second", "One-Offs");
    expect(await s.saved.oneOffsFolderId()).toBe(folderId);
    expect(second.folderId).toBe(folderId);
    view = await s.folders.listLibrary();
    expect(view.folders).toHaveLength(1);
    expect(view.folders[0]!.name).toBe("One-Offs");
    expect((await s.saved.list()).map((r) => r.name).sort()).toEqual(["First", "Second"]);
  });

  it("starts later with the same exercises and prescription, and leaves rotation unchanged", async () => {
    const s = await setup();
    const beforeActive = await s.programmes.getActive();
    const beforeNext = (await s.repos.getNextDay())!;
    const beforeDays = (await s.repos.listDays(beforeNext.versionId)).map((d) => d.id);
    const plan = planOf(s, { style: "volume", tired: true });
    const row = await s.saved.save(plan, "Chest volume", "One-Offs");

    const loaded = (await s.saved.get(row.id))!;
    expect(loaded.plan.exercises).toEqual(plan.exercises);
    expect(loaded.plan.mode).toBe("guided");
    expect(loaded.plan.style).toBe("volume");
    expect(loaded.plan.tired).toBe(true);
    expect(usesVolumeStyleLoads(loaded.plan)).toBe(true);

    const started = await s.workout.startSingleWorkout(s.gymId, loaded.plan);
    expect(started.resumed).toBe(false);
    expect(await s.workout.isSingleWorkoutDay(started.dayId)).toBe(true);
    const state = await s.workout.listExerciseState(started.sessionId);
    expect(state.map((x) => x.slot).sort()).toEqual(plan.exercises.map((e) => e.exerciseId).sort());
    expect(await s.workout.getSingleWorkoutPlan(started.sessionId)).toEqual(plan);
    expect((await s.workout.getSession(started.sessionId))?.tired).toBe(1);
    for (const rx of plan.exercises) {
      const slot = state.find((x) => x.slot === rx.exerciseId);
      expect(slot?.setCap).toBe(rx.sets);
    }

    await s.workout.finishSession(started.sessionId);
    expect((await s.programmes.getActive())?.programmeId).toBe(beforeActive?.programmeId);
    expect((await s.programmes.getActive())?.versionId).toBe(beforeActive?.versionId);
    expect((await s.repos.listDays(beforeNext.versionId)).map((d) => d.id)).toEqual(beforeDays);
    expect((await s.repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
  });

  it("keeps saved one-offs when the One-Offs folder is renamed or deleted", async () => {
    const s = await setup();
    const row = await s.saved.save(planOf(s), "Keep me", "One-Offs");
    const folderId = (await s.saved.oneOffsFolderId())!;
    await s.folders.renameFolder(folderId, "Later");
    expect((await s.folders.listLibrary()).folders[0]!.name).toBe("Later");
    expect((await s.saved.get(row.id))?.folderId).toBe(folderId);

    s.deps.tick();
    await s.folders.deleteFolder(folderId);
    const kept = await s.saved.get(row.id);
    expect(kept?.name).toBe("Keep me");
    expect(kept?.folderId).toBeNull();
    expect(kept?.plan.exercises).toEqual(row.plan.exercises);

    s.deps.tick();
    const again = await s.saved.save(planOf(s), "After delete", "One-Offs");
    expect(again.folderId).toBeTruthy();
    expect(again.folderId).not.toBe(folderId);
    expect((await s.folders.listLibrary()).folders.map((f) => f.name)).toEqual(["One-Offs"]);
    expect((await s.saved.get(row.id))?.name).toBe("Keep me");
  });
});

describe("finished single workouts update One-Offs when the session was changed", () => {
  it("updates a saved one-off in place when the finished session was modified", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false });
    const row = await s.saved.save(plan, "Keep this name", "One-Offs");
    const folderId = row.folderId;
    const started = await s.workout.startSingleWorkout(s.gymId, plan, row.id);
    const first = plan.exercises[0]!;
    const swapTo = s.lib.find((e) => e.measure === "reps" && !plan.exercises.some((rx) => rx.exerciseId === e.id) && s.equipment.includes(e.equipment))!;
    await s.workout.replaceExercise(started.sessionId, first.exerciseId, first.exerciseId, swapTo.id);
    await logOne(s, started.sessionId, swapTo.id);
    s.deps.tick(60_000);
    await s.workout.finishSession(started.sessionId);

    const updated = (await s.saved.get(row.id))!;
    expect(updated.name).toBe("Keep this name");
    expect(updated.folderId).toBe(folderId);
    expect(updated.plan.exercises.map((e) => e.exerciseId)).toContain(swapTo.id);
    expect(updated.plan.exercises.map((e) => e.exerciseId)).not.toContain(first.exerciseId);
    expect(updated.plan.mode).toBe(plan.mode);
    expect(updated.plan.style).toBe(plan.style);
    expect((await s.saved.list()).filter((r) => r.id === row.id)).toHaveLength(1);
    expect(await s.saved.list()).toHaveLength(1);
  });

  it("saves a modified unsaved single workout into One-Offs", async () => {
    const s = await setup();
    const beforeActive = await s.programmes.getActive();
    const beforeNext = (await s.repos.getNextDay())!;
    const plan = planOf(s, { tired: false });
    expect(await s.saved.list()).toEqual([]);
    const started = await s.workout.startSingleWorkout(s.gymId, plan);
    const extra = s.lib.find((e) => e.measure === "reps" && !plan.exercises.some((rx) => rx.exerciseId === e.id) && s.equipment.includes(e.equipment))!;
    await s.workout.addExercise(started.sessionId, extra.id);
    await logOne(s, started.sessionId, plan.exercises[0]!.exerciseId);
    s.deps.tick(60_000);
    await s.workout.finishSession(started.sessionId);

    const list = await s.saved.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.plan.exercises.map((e) => e.exerciseId)).toContain(extra.id);
    expect(list[0]!.plan.mode).toBe(plan.mode);
    expect(list[0]!.plan.style).toBe(plan.style);
    expect(list[0]!.folderId).toBe(await s.saved.oneOffsFolderId());
    expect((await s.programmes.getActive())?.programmeId).toBe(beforeActive?.programmeId);
    expect((await s.repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
  });

  it("does not auto-save an unmodified unsaved single workout", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false });
    const started = await s.workout.startSingleWorkout(s.gymId, plan);
    await logOne(s, started.sessionId, plan.exercises[0]!.exerciseId);
    s.deps.tick(60_000);
    await s.workout.finishSession(started.sessionId);
    expect(await s.saved.list()).toEqual([]);
    expect(await s.saved.oneOffsFolderId()).toBeNull();
  });

  it("leaves an unmodified saved one-off unchanged", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false });
    const row = await s.saved.save(plan, "Same as saved", "One-Offs");
    const started = await s.workout.startSingleWorkout(s.gymId, plan, row.id);
    await logOne(s, started.sessionId, plan.exercises[0]!.exerciseId);
    s.deps.tick(60_000);
    await s.workout.finishSession(started.sessionId);
    const again = (await s.saved.get(row.id))!;
    expect(again.name).toBe("Same as saved");
    expect(again.plan).toEqual(plan);
    expect(await s.saved.list()).toHaveLength(1);
  });

  it("saves nothing for a discarded session", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false });
    const started = await s.workout.startSingleWorkout(s.gymId, plan);
    await s.workout.addExercise(started.sessionId, s.lib.find((e) => e.measure === "reps" && !plan.exercises.some((rx) => rx.exerciseId === e.id))!.id);
    expect(await s.workout.discardEmptySession(started.sessionId)).toBe(true);
    expect(await s.saved.list()).toEqual([]);
    expect(await s.workout.getOpenSession()).toBeNull();
  });
});

describe("edit a saved one-off before starting it", () => {
  it("saves swap, sets, add, remove and reorder on that saved one-off without starting a session", async () => {
    const s = await setup();
    const beforeActive = await s.programmes.getActive();
    const beforeNext = (await s.repos.getNextDay())!;
    const plan = planOf(s, { tired: false });
    const row = await s.saved.save(plan, "Edit me", "One-Offs");
    const swapTo = s.lib.find((e) => e.measure === "reps" && !plan.exercises.some((rx) => rx.exerciseId === e.id) && s.equipment.includes(e.equipment))!;
    const extra = s.lib.find((e) => e.measure === "reps" && e.id !== swapTo.id && !plan.exercises.some((rx) => rx.exerciseId === e.id) && s.equipment.includes(e.equipment))!;

    let edited = swapOneOffExercise(plan, 0, swapTo.id);
    edited = setOneOffSets(edited, 0, 2);
    edited = addOneOffExercise(edited, extra.id);
    edited = removeOneOffExercise(edited, 1);
    edited = reorderOneOffExercises(edited, [...edited.exercises.map((e) => e.exerciseId)].reverse());
    await s.saved.updatePlan(row.id, edited);

    expect(await s.workout.getOpenSession()).toBeNull();
    expect(await s.db.all("SELECT id FROM session WHERE deleted_at IS NULL")).toEqual([]);
    const kept = (await s.saved.get(row.id))!;
    expect(kept.name).toBe("Edit me");
    expect(kept.folderId).toBe(row.folderId);
    expect(kept.plan.exercises).toEqual(edited.exercises);
    expect(kept.plan.mode).toBe(plan.mode);
    expect(kept.plan.style).toBe(plan.style);
    expect((await s.programmes.getActive())?.programmeId).toBe(beforeActive?.programmeId);
    expect((await s.repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
  });

  it("starts the edited saved one-off with the edited exercises and sets", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false });
    const row = await s.saved.save(plan, "Start edited", "One-Offs");
    const swapTo = s.lib.find((e) => e.measure === "reps" && !plan.exercises.some((rx) => rx.exerciseId === e.id) && s.equipment.includes(e.equipment))!;
    const edited = setOneOffSets(swapOneOffExercise(plan, 0, swapTo.id), 0, 2);
    await s.saved.updatePlan(row.id, edited);

    const loaded = (await s.saved.get(row.id))!;
    expect(loaded.plan.exercises[0]).toMatchObject({ exerciseId: swapTo.id, sets: 2 });
    const started = await s.workout.startSingleWorkout(s.gymId, loaded.plan, loaded.id);
    expect(started.resumed).toBe(false);
    const state = await s.workout.listExerciseState(started.sessionId);
    expect(state.map((x) => x.slot).sort()).toEqual(edited.exercises.map((e) => e.exerciseId).sort());
    expect(state.find((x) => x.slot === swapTo.id)?.setCap).toBe(2);
    expect(await s.workout.getSingleWorkoutPlan(started.sessionId)).toEqual(edited);
    expect(await s.workout.isSingleWorkoutDay(started.dayId)).toBe(true);
    expect(await s.workout.effectiveTrainingStyle(started.sessionId, started.dayId)).toBe("volume");
  });

  it("adds a new exercise with the saved one-off's current training-style scheme", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false, style: "intensity" });
    const extra = s.lib.find((e) => e.measure === "reps" && !plan.exercises.some((rx) => rx.exerciseId === e.id) && s.equipment.includes(e.equipment))!;
    const added = addOneOffExercise(plan, extra.id);
    expect(added.exercises.at(-1)).toMatchObject({ exerciseId: extra.id, ...STYLE_SCHEME.intensity });
    const volume = await s.saved.setTrainingStyle((await s.saved.save(plan, "Style add", "One-Offs")).id, "volume");
    expect(addOneOffExercise(volume.plan, extra.id).exercises.at(-1)).toMatchObject({ exerciseId: extra.id, ...STYLE_SCHEME.volume });
  });

  it("the one-off edit swap presents similar exercises for the exercise being replaced", async () => {
    const edit = readFileSync(join(__dirname, "../src/screens/OneOffEditScreen.tsx"), "utf8");
    expect(edit).toContain("rankSimilarExercises");
    expect(edit).toContain("ranked={ranked}");
    expect(edit).toContain("current: swappingLib");
    expect(edit).toContain('pick && pick !== "add"');

    const s = await setup();
    const catalog: LibraryExercise[] = CATALOG.map((e) => ({
      id: e.key, seedKey: e.key, nameEn: e.en, nameAr: e.ar, aliasesAr: e.aliasesAr,
      pattern: e.pattern, equipment: e.equipment, setup: e.setup, measure: measureOfKey(e.key), isCustom: false,
    }));
    const byName = (name: string) => catalog.find((e) => e.nameEn === name)!;
    const mostSimilar = (name: string) => {
      const current = byName(name);
      return rankSimilarExercises({
        current,
        library: catalog,
        gymEquipment: s.equipment.length ? s.equipment : ["dumbbell", "barbell", "plate", "cable", "machine", "assisted"],
        exclude: [current.id],
      }).filter((r) => r.similar && r.inGym).slice(0, 8).map((r) => r.ex.nameEn);
    };

    const pullUps = mostSimilar("Pull-Up (bodyweight + added)");
    expect(pullUps[0]).not.toBe("21s Curl (Barbell)");
    expect(pullUps).toEqual(expect.arrayContaining(["Wide Pull Up", "Chin Up", "Neutral Grip Pull Up"]));
    expect(pullUps.every((n) => /pull up|chin up|muscle up/i.test(n))).toBe(true);

    const rows = mostSimilar("Chest Supported Row (Machine)");
    expect(rows[0]).not.toBe("21s Curl (Barbell)");
    expect(rows).toEqual(expect.arrayContaining(["Chest Supported Row (Dumbbell)", "Machine Row"]));
  });

  it("rewrites an untouched older 4 × 10–12 volume one-off to 3 × 8–10 and keeps a custom set count", async () => {
    const s = await setup();
    const plan = planOf(s, { tired: false });
    const row = await s.saved.save(plan, "Old volume", "One-Offs");
    const stale = {
      ...plan,
      exercises: plan.exercises.map((e, i) => ({ ...e, sets: i === 0 ? 2 : 4, repMin: 10, repMax: 12 })),
    };
    await s.saved.updatePlan(row.id, stale);
    const loaded = (await s.saved.get(row.id))!;
    expect(loaded.plan.exercises[0]).toMatchObject({ sets: 2, repMin: 10, repMax: 12 });
    expect(loaded.plan.exercises.slice(1).every((e) => e.sets === 3 && e.repMin === 8 && e.repMax === 10)).toBe(true);
  });
});

describe("migration 27: saved one-off workouts", () => {
  it("is the latest schema, adds an empty table, and resets the sync cursor once", async () => {
    const s = await setup();
    expect(LATEST_VERSION).toBe(28);
    const old = await copyAtVersion(s.db, 26);
    expect(await old.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'saved_one_off'")).toEqual([]);
    await old.run("INSERT INTO sync_state (id, value) VALUES ('cursor', '42')");
    expect(await migrate(old)).toEqual({ from: 26, to: 28 });
    expect(await old.all("SELECT * FROM saved_one_off")).toEqual([]);
    expect(await old.get("SELECT value FROM sync_state WHERE id = 'cursor'")).toEqual({ value: "0" });
    expect(await migrate(old)).toEqual({ from: 28, to: 28 });
    expect(MIGRATIONS[MIGRATIONS.length - 1]!.version).toBe(28);
  });
});
