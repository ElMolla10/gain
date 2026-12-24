import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/migrations";
import { newExercise, type ProgrammeDraft } from "../src/logic/programmeDraft";
import { applyStyleToPlan, applyVolumeStyleSuggestion, generateSingleWorkout, STYLE_SCHEME, usesVolumeStyleLoads } from "../src/logic/singleWorkout";
import { findSpec } from "@gain/engine";
import { applyStyleToSlot, overlayStyleOnSlots, resolveTrainingStyle, setDayTrainingStyle, setProgrammeTrainingStyle } from "../src/logic/trainingStyle";
import { initialRows } from "../src/logic/workoutRows";
import { ar, en } from "../src/i18n/strings";
import { copyAtVersion } from "./realData";
import { freshDb } from "./helpers";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

async function setup() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const lib = await ctx.programmes.listExercises();
  const active = (await ctx.programmes.getActive())!;
  const draft = await ctx.programmes.loadDraft(active.versionId);
  return { ...ctx, gymId, gym, lib, active, draft };
}

describe("training style resolution", () => {
  it("lets a workout choice win over the program, and keeps stored sets when neither is set", () => {
    expect(resolveTrainingStyle("intensity", "volume")).toBe("intensity");
    expect(resolveTrainingStyle(null, "volume")).toBe("volume");
    expect(resolveTrainingStyle(null, null)).toBeNull();
    const day = { exerciseId: "bench", sets: 5, repMin: 8, repMax: 10, measure: "reps" as const };
    expect(applyStyleToSlot(day, null)).toEqual(day);
    expect(applyStyleToSlot(day, "volume")).toMatchObject({ sets: 4, repMin: 10, repMax: 12 });
    expect(applyStyleToSlot(day, "intensity")).toMatchObject({ sets: 3, repMin: 4, repMax: 6 });
  });

  it("does not rewrite a program until a style is chosen", () => {
    const draft: ProgrammeDraft = { name: "P", days: [{ name: "Push", exercises: [newExercise("bench", { sets: 5, repMin: 8, repMax: 10 })] }] };
    expect(draft.days[0]!.exercises[0]).toMatchObject({ sets: 5, repMin: 8, repMax: 10 });
    const styled = setProgrammeTrainingStyle(draft, "volume");
    expect(styled.trainingStyle).toBe("volume");
    expect(styled.days[0]!.exercises[0]).toMatchObject({ sets: STYLE_SCHEME.volume.sets, repMin: 10, repMax: 12 });
    const overridden = setDayTrainingStyle(styled, 0, "intensity");
    expect(overridden.days[0]!.trainingStyle).toBe("intensity");
    expect(overridden.days[0]!.exercises[0]).toMatchObject({ sets: 3, repMin: 4, repMax: 6 });
    const again = setProgrammeTrainingStyle(overridden, "volume");
    expect(again.days[0]!.trainingStyle).toBe("intensity");
    expect(again.days[0]!.exercises[0]).toMatchObject({ sets: 3, repMin: 4, repMax: 6 });
  });
});

describe("program and workout settings persist the style", () => {
  it("saves a program-level style and applies it to workouts without their own choice", async () => {
    const s = await setup();
    const before = s.draft.days[0]!.exercises.map((e) => ({ sets: e.sets, repMin: e.repMin, repMax: e.repMax }));
    expect(s.draft.trainingStyle ?? null).toBeNull();
    expect(s.draft.days.every((d) => (d.trainingStyle ?? null) === null)).toBe(true);

    const saved = await s.programmes.saveNewVersion(s.active.programmeId, setProgrammeTrainingStyle(s.draft, "volume"));
    const loaded = await s.programmes.loadDraft(saved.versionId);
    expect(loaded.trainingStyle).toBe("volume");
    expect(loaded.days[0]!.trainingStyle ?? null).toBeNull();
    expect(loaded.days[0]!.exercises.every((e) => e.sets === 4 && e.repMin === 10 && e.repMax === 12)).toBe(true);
    expect(before.some((e) => e.sets !== 4 || e.repMin !== 10)).toBe(true);

    const days = await s.repos.listDays(saved.versionId);
    const started = await s.workout.startOrResumeSession(days[0]!.id, s.gymId);
    expect(await s.workout.effectiveTrainingStyle(started.id, days[0]!.id)).toBe("volume");
    const slots = overlayStyleOnSlots(await s.repos.listDayExercises(days[0]!.id), "volume");
    expect(slots.every((e) => e.measure !== "reps" || (e.sets === 4 && e.repMin === 10 && e.repMax === 12))).toBe(true);
    await s.workout.finishSession(started.id);
  });

  it("keeps a per-workout override when the program style changes", async () => {
    const s = await setup();
    let draft = setProgrammeTrainingStyle(s.draft, "volume");
    draft = setDayTrainingStyle(draft, 0, "intensity");
    const saved = await s.programmes.saveNewVersion(s.active.programmeId, draft);
    const loaded = await s.programmes.loadDraft(saved.versionId);
    expect(loaded.trainingStyle).toBe("volume");
    expect(loaded.days[0]!.trainingStyle).toBe("intensity");
    expect(loaded.days[0]!.exercises.every((e) => e.sets === 3 && e.repMin === 4 && e.repMax === 6)).toBe(true);
    if (loaded.days[1]) {
      expect(loaded.days[1]!.trainingStyle ?? null).toBeNull();
      expect(loaded.days[1]!.exercises.every((e) => e.sets === 4 && e.repMin === 10 && e.repMax === 12)).toBe(true);
    }
    const days = await s.repos.listDays(saved.versionId);
    const started = await s.workout.startOrResumeSession(days[0]!.id, s.gymId);
    expect(await s.workout.effectiveTrainingStyle(started.id, days[0]!.id)).toBe("intensity");
    await s.workout.finishSession(started.id);
  });

  it("leaves an existing program's sets, reps and loads alone when no style is set", async () => {
    const s = await setup();
    const day = (await s.repos.listDays(s.active.versionId))[0]!;
    const before = await s.repos.listDayExercises(day.id);
    const started = await s.workout.startOrResumeSession(day.id, s.gymId);
    expect(await s.workout.effectiveTrainingStyle(started.id, day.id)).toBeNull();
    expect(await s.repos.listDayExercises(day.id)).toEqual(before);
    await s.workout.finishSession(started.id);
  });

  it("sets a saved one-off style before start", async () => {
    const s = await setup();
    const plan = generateSingleWorkout({ mode: "guided", muscles: ["chest"], style: "intensity", library: s.lib, gymEquipment: s.gym.loads.map((l) => l.equipment) })!;
    const row = await s.savedOneOffs.save(plan, "Chest", "One-Offs");
    expect(row.plan.exercises.every((e) => e.sets === 3 && e.repMin === 4)).toBe(true);
    const updated = await s.savedOneOffs.setTrainingStyle(row.id, "volume");
    expect(updated.plan.style).toBe("volume");
    expect(updated.plan.exercises.every((e) => e.sets === 4 && e.repMin === 10 && e.repMax === 12)).toBe(true);
    const started = await s.workout.startSingleWorkout(s.gymId, updated.plan, updated.id);
    expect(await s.workout.effectiveTrainingStyle(started.sessionId, started.dayId)).toBe("volume");
    const sessionPlan = (await s.workout.getSingleWorkoutPlan(started.sessionId))!;
    expect(sessionPlan.exercises.every((e) => e.sets === 4 && e.repMax === 12)).toBe(true);
    expect(usesVolumeStyleLoads(sessionPlan)).toBe(true);
    await s.workout.finishSession(started.sessionId);
  });
});

describe("changing style during a session", () => {
  it("rewrites remaining sets and leaves logged sets as logged", async () => {
    const s = await setup();
    const day = (await s.repos.listDays(s.active.versionId))[0]!;
    const started = await s.workout.startOrResumeSession(day.id, s.gymId);
    const slots = await s.repos.listDayExercises(day.id);
    const first = slots[0]!;
    await s.workout.logSet({ sessionId: started.id, exerciseId: first.exerciseId, load: 60, reps: 8 }, { gym: s.gym, equipment: first.equipment, setup: first.setup });
    const loggedBefore = await s.workout.listSessionSets(started.id);
    expect(loggedBefore).toHaveLength(1);

    await s.workout.setSessionTrainingStyle(started.id, "volume");
    expect(await s.workout.effectiveTrainingStyle(started.id, day.id)).toBe("volume");
    const loggedAfter = await s.workout.listSessionSets(started.id);
    expect(loggedAfter).toEqual(loggedBefore);
    expect(loggedAfter[0]).toMatchObject({ load: 60, reps: 8 });

    const styled = overlayStyleOnSlots(slots, "volume", (id) => (id === first.exerciseId ? 1 : 0));
    const changed = styled.find((e) => e.exerciseId === first.exerciseId)!;
    expect(changed.sets).toBe(Math.max(STYLE_SCHEME.volume.sets, 1));
    expect(changed.repMin).toBe(10);
    expect(changed.repMax).toBe(12);
    const rows = initialRows([{ id: loggedAfter[0]!.id, load: 60, reps: 8, rir: null, warmup: false }], changed.sets, { load: 50, reps: 10 }, () => "n");
    expect(rows[0]).toMatchObject({ saved: true, load: 60, reps: 8 });
    expect(rows.filter((r) => !r.saved)).toHaveLength(changed.sets - 1);
    expect(rows.filter((r) => !r.saved).every((r) => r.ghostReps === 10)).toBe(true);

    await s.workout.setSessionTrainingStyle(started.id, "intensity");
    const afterIntensity = overlayStyleOnSlots(slots, "intensity", (id) => (id === first.exerciseId ? 1 : 0));
    expect(afterIntensity.find((e) => e.exerciseId === first.exerciseId)).toMatchObject({ sets: 3, repMin: 4, repMax: 6 });
    expect(await s.workout.listSessionSets(started.id)).toEqual(loggedBefore);
    await s.workout.finishSession(started.id);
    expect(await s.workout.getSessionTrainingStyle(started.id)).toBe("intensity");
  });
});

describe("next-session load uses previous and next style", () => {
  it("stores the finished session style and does not stack the 15% cut on a second high-volume session", async () => {
    const s = await setup();
    const bench = s.lib.find((e) => e.seedKey === "bench_press")!;
    const day = (await s.repos.listDays(s.active.versionId))[0]!;
    const first = await s.workout.startOrResumeSession(day.id, s.gymId);
    await s.workout.logSet({ sessionId: first.id, exerciseId: bench.id, load: 100, reps: 5 }, { gym: s.gym, equipment: bench.equipment, setup: bench.setup });
    await s.workout.finishSession(first.id);
    s.deps.tick(86_400_000);

    const volumePlan = generateSingleWorkout({ mode: "guided", muscles: ["chest"], style: "volume", include: [bench.id], library: s.lib, gymEquipment: s.gym.loads.map((l) => l.equipment) })!;
    const volume = await s.workout.startSingleWorkout(s.gymId, volumePlan);
    expect(await s.workout.getSessionTrainingStyle(volume.sessionId)).toBe("volume");
    const previous = await s.workout.previousStyleAppearance(bench.id);
    expect(previous?.style ?? null).toBeNull();
    const firstVolume = applyVolumeStyleSuggestion(volumePlan, { load: 100, reps: 5, status: "proposed" } as never, { load: 100, reps: 5 }, findSpec(s.gym, bench.equipment), bench.setup, 10, "volume", previous);
    expect(firstVolume.load).toBe(85);
    await s.workout.logSet({ sessionId: volume.sessionId, exerciseId: bench.id, load: 85, reps: 10 }, { gym: s.gym, equipment: bench.equipment, setup: bench.setup });
    await s.workout.logSet({ sessionId: volume.sessionId, exerciseId: bench.id, load: 85, reps: 10 }, { gym: s.gym, equipment: bench.equipment, setup: bench.setup });
    await s.workout.logSet({ sessionId: volume.sessionId, exerciseId: bench.id, load: 85, reps: 10 }, { gym: s.gym, equipment: bench.equipment, setup: bench.setup });
    await s.workout.logSet({ sessionId: volume.sessionId, exerciseId: bench.id, load: 85, reps: 10 }, { gym: s.gym, equipment: bench.equipment, setup: bench.setup });
    await s.workout.finishSession(volume.sessionId);
    expect(await s.workout.getSessionTrainingStyle(volume.sessionId)).toBe("volume");
    s.deps.tick(86_400_000);

    const again = await s.workout.previousStyleAppearance(bench.id);
    expect(again?.style).toBe("volume");
    expect(again?.load).toBe(85);
    expect(again!.completedWorkingReps).toBeGreaterThanOrEqual(20);
    const held = applyVolumeStyleSuggestion(volumePlan, { load: 85, reps: 10, status: "proposed" } as never, { load: 85, reps: 10 }, findSpec(s.gym, bench.equipment), bench.setup, 10, "volume", again);
    expect(held.load).toBe(85);

    const intensityPlan = generateSingleWorkout({ mode: "guided", muscles: ["chest"], style: "intensity", include: [bench.id], library: s.lib, gymEquipment: s.gym.loads.map((l) => l.equipment) })!;
    const restored = applyVolumeStyleSuggestion(intensityPlan, { load: 85, reps: 10, status: "proposed" } as never, { load: 85, reps: 10 }, findSpec(s.gym, bench.equipment), bench.setup, 4, "intensity", again);
    expect(restored.load).toBe(100);
    expect(restored.reps).toBe(4);
  });
});

describe("style controls and copy", () => {
  it("puts the two choices on program, workout, saved one-off and in-session settings", () => {
    expect(src("components/ProgrammeEditorView.tsx")).toContain('t("prog.style.program")');
    expect(src("components/WorkoutSettingsModal.tsx")).toContain('t("single.style.volume")');
    expect(src("components/WorkoutSettingsModal.tsx")).toContain('t("single.style.intensity")');
    expect(src("screens/ProgrammeSwitchScreen.tsx")).toContain('t("single.workoutSettings")');
    expect(src("screens/SingleWorkoutScreen.tsx")).toContain("applyPreviewStyle");
    expect(src("screens/WorkoutScreen.tsx")).toContain("setTrainingStyle");
    expect(src("components/WorkoutSessionOverview.tsx")).toContain('t("workout.current.settings")');
  });

  it("uses the existing Arabic and English style labels and spells program in English", () => {
    expect(en["single.style.volume"]).toBe("High volume, low intensity");
    expect(en["single.style.intensity"]).toBe("High intensity, low volume");
    expect(en["prog.style.program"]).toMatch(/program/i);
    expect(en["prog.style.program"]).not.toMatch(/programme/i);
    expect(en["prog.style.programHint"]).not.toMatch(/programme/i);
    expect(ar["single.style.volume"]).toMatch(/[\u0600-\u06FF]/);
    expect(ar["prog.style.label"]).toMatch(/[\u0600-\u06FF]/);
    expect(ar["prog.style.program"]).toMatch(/[\u0600-\u06FF]/);
  });
});

describe("migration 28: training style settings", () => {
  it("adds an empty table, keeps existing programs unchanged, and resets the sync cursor once", async () => {
    const s = await setup();
    expect(LATEST_VERSION).toBe(28);
    const before = await s.repos.listDayExercises((await s.repos.listDays(s.active.versionId))[0]!.id);
    const old = await copyAtVersion(s.db, 27);
    expect(await old.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'training_style_setting'")).toEqual([]);
    await old.run("INSERT INTO sync_state (id, value) VALUES ('cursor', '42')");
    expect(await migrate(old)).toEqual({ from: 27, to: 28 });
    expect(await old.all("SELECT * FROM training_style_setting")).toEqual([]);
    expect(await old.get("SELECT value FROM sync_state WHERE id = 'cursor'")).toEqual({ value: "0" });
    expect(await migrate(old)).toEqual({ from: 28, to: 28 });
    const after = await s.repos.listDayExercises((await s.repos.listDays(s.active.versionId))[0]!.id);
    expect(after.map((e) => [e.sets, e.repMin, e.repMax])).toEqual(before.map((e) => [e.sets, e.repMin, e.repMax]));
    expect(MIGRATIONS[MIGRATIONS.length - 1]!.version).toBe(28);
  });

  it("restores an older backup that has no training style rows", async () => {
    const a = await setup();
    const json = JSON.parse(await a.data.exportJson());
    expect(json.tables.training_style_setting).toEqual([]);
    delete json.tables.training_style_setting;
    json.schemaVersion = 27;
    const b = await freshDb();
    await b.data.restoreJson(JSON.stringify(json));
    expect(await b.db.all("SELECT * FROM training_style_setting")).toEqual([]);
  });
});

describe("generated plan style", () => {
  it("marks guided plans as chosen and leaves Random unset until a style is picked", () => {
    const guided = generateSingleWorkout({ mode: "guided", muscles: ["chest"], style: "volume", library: [], gymEquipment: [] });
    expect(guided).toBeNull();
    const plan = applyStyleToPlan({
      mode: "random",
      tired: false,
      style: "volume",
      styleChosen: false,
      split: "push",
      muscles: ["chest"],
      exercises: [{ exerciseId: "bench", sets: 3, repMin: 8, repMax: 12 }],
    }, "intensity");
    expect(plan.styleChosen).toBe(true);
    expect(plan.exercises[0]).toMatchObject({ sets: 3, repMin: 4, repMax: 6 });
  });
});
