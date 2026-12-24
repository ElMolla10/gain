import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GYM_EQUIPMENT } from "../src/logic/gymInput";
import { metaOf } from "../src/logic/exerciseSearch";
import {
  generateSingleWorkout,
  previewSets,
  STYLE_SCHEME,
  type SingleWorkoutPlan,
} from "../src/logic/singleWorkout";
import { comebackSets } from "../src/logic/returnToTraining";
import { SINGLE_WORKOUT_DAY_POSITION } from "../src/db/singleWorkout";
import { en, ar } from "../src/i18n/strings";
import { freshDb } from "./helpers";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

async function setup() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const lib = await ctx.programmes.listExercises();
  return { ...ctx, gymId, gym, lib, equipment: gym.loads.map((l) => l.equipment) };
}

function groupsOf(plan: SingleWorkoutPlan, lib: Awaited<ReturnType<typeof setup>>["lib"]) {
  const byId = new Map(lib.map((e) => [e.id, e]));
  return plan.exercises.map((rx) => metaOf(byId.get(rx.exerciseId)!).group);
}

describe("generate a single workout", () => {
  it("guided: chosen muscles, intensity vs volume schemes, deterministic", async () => {
    const { lib, equipment } = await setup();
    const input = { mode: "guided" as const, muscles: ["chest", "triceps"] as const, style: "intensity" as const, library: lib, gymEquipment: equipment };
    const a = generateSingleWorkout(input)!;
    const b = generateSingleWorkout(input)!;
    expect(a).toEqual(b);
    expect(a.exercises.length).toBeGreaterThan(0);
    expect(groupsOf(a, lib).every((g) => g === "chest" || g === "triceps")).toBe(true);
    expect(a.exercises.every((e) => e.sets === STYLE_SCHEME.intensity.sets && e.repMin === 4 && e.repMax === 6)).toBe(true);

    const volume = generateSingleWorkout({ ...input, style: "volume" })!;
    expect(volume.exercises.every((e) => e.sets === STYLE_SCHEME.volume.sets && e.repMin === 10 && e.repMax === 12)).toBe(true);
    expect(STYLE_SCHEME.intensity.sets).toBeLessThan(STYLE_SCHEME.volume.sets);
    expect(STYLE_SCHEME.intensity.repMax).toBeLessThan(STYLE_SCHEME.volume.repMin);
  });

  it("optional include is kept and exclude is left out", async () => {
    const { lib, equipment } = await setup();
    const chest = lib.filter((e) => metaOf(e).group === "chest" && e.measure === "reps" && equipment.includes(e.equipment));
    const liked = chest[0]!;
    const disliked = chest[1]!;
    const plan = generateSingleWorkout({
      mode: "guided",
      muscles: ["chest"],
      style: "volume",
      include: [liked.id],
      exclude: [disliked.id],
      library: lib,
      gymEquipment: equipment,
    })!;
    expect(plan.exercises.map((e) => e.exerciseId)).toContain(liked.id);
    expect(plan.exercises.map((e) => e.exerciseId)).not.toContain(disliked.id);
  });

  it("random is a coherent split and prefers groups that were not trained recently", async () => {
    const { lib, equipment } = await setup();
    const recent = [["chest", "shoulders", "triceps"] as const];
    const plan = generateSingleWorkout({ mode: "random", library: lib, gymEquipment: equipment, recentGroups: recent })!;
    expect(plan.mode).toBe("random");
    expect(["push", "pull", "legs", "upper"]).toContain(plan.split);
    expect(plan.split).not.toBe("push");
    const groups = groupsOf(plan, lib).filter((g) => g !== null);
    if (plan.split === "legs") expect(groups.every((g) => ["quads", "hamstrings", "glutes", "calves"].includes(g!))).toBe(true);
    if (plan.split === "pull") expect(groups.every((g) => g === "back" || g === "biceps")).toBe(true);
    const again = generateSingleWorkout({ mode: "random", library: lib, gymEquipment: equipment, recentGroups: recent })!;
    expect(again).toEqual(plan);
  });

  it("crazy mixes unrelated groups on purpose", async () => {
    const { lib, equipment } = await setup();
    const plan = generateSingleWorkout({ mode: "crazy", library: lib, gymEquipment: equipment })!;
    const groups = new Set(groupsOf(plan, lib));
    expect(groups.has("chest")).toBe(true);
    expect(groups.has("back")).toBe(true);
    expect([...groups].some((g) => g === "quads" || g === "hamstrings" || g === "glutes")).toBe(true);
    expect(plan.split).toBe("crazy");
  });

  it("tired preview uses the same set reduction as Feeling tired", () => {
    expect(previewSets(3, true)).toBe(comebackSets(3, 1));
    expect(previewSets(4, true)).toBe(comebackSets(4, 1));
    expect(previewSets(3, false)).toBe(3);
    expect(previewSets(3, true)).toBeLessThan(3);
  });

  it("only uses equipment the gym has", async () => {
    const { lib } = await setup();
    const plan = generateSingleWorkout({ mode: "guided", muscles: ["chest"], style: "volume", library: lib, gymEquipment: ["dumbbell"] })!;
    const byId = new Map(lib.map((e) => [e.id, e]));
    expect(plan.exercises.every((rx) => byId.get(rx.exerciseId)!.equipment === "dumbbell" || !!byId.get(rx.exerciseId)!.loadSpec)).toBe(true);
  });
});

describe("start a single workout", () => {
  it("logs like a normal session and leaves the current split and rotation unchanged", async () => {
    const ctx = await setup();
    const beforeActive = await ctx.programmes.getActive();
    const beforeNext = (await ctx.repos.getNextDay())!;
    const beforeDays = (await ctx.repos.listDays(beforeNext.versionId)).map((d) => d.id);
    const plan = generateSingleWorkout({
      mode: "guided",
      muscles: ["back", "biceps"],
      style: "intensity",
      tired: true,
      library: ctx.lib,
      gymEquipment: ctx.equipment.length ? ctx.equipment : [...GYM_EQUIPMENT],
    })!;
    const started = await ctx.workout.startSingleWorkout(ctx.gymId, plan);
    expect(started.resumed).toBe(false);
    expect(await ctx.workout.isSingleWorkoutDay(started.dayId)).toBe(true);
    expect(await ctx.workout.isEmptyWorkoutDay(started.dayId)).toBe(false);
    const day = await ctx.db.get<{ position: number; kind: string }>(
      "SELECT d.position, p.kind FROM programme_day d JOIN programme_version v ON v.id = d.programme_version_id JOIN programme p ON p.id = v.programme_id WHERE d.id = ?",
      [started.dayId],
    );
    expect(day).toEqual({ position: SINGLE_WORKOUT_DAY_POSITION, kind: "import_history" });
    expect(await ctx.repos.listDayExercises(started.dayId)).toEqual([]);
    const state = await ctx.workout.listExerciseState(started.sessionId);
    expect(state.map((s) => s.slot).sort()).toEqual(plan.exercises.map((e) => e.exerciseId).sort());
    expect((await ctx.workout.getSession(started.sessionId))?.tired).toBe(1);
    expect(await ctx.workout.getSingleWorkoutPlan(started.sessionId)).toEqual(plan);

    const first = plan.exercises[0]!;
    const ad = (await ctx.repos.adHocDayExercise(first.exerciseId))!;
    await ctx.workout.logSet({ sessionId: started.sessionId, exerciseId: first.exerciseId, load: 40, reps: first.repMin }, { gym: ctx.gym, equipment: ad.equipment, setup: ad.setup });
    ctx.deps.tick(60_000);
    await ctx.workout.finishSession(started.sessionId);

    const afterActive = await ctx.programmes.getActive();
    expect(afterActive?.programmeId).toBe(beforeActive?.programmeId);
    expect(afterActive?.versionId).toBe(beforeActive?.versionId);
    expect((await ctx.repos.listDays(beforeNext.versionId)).map((d) => d.id)).toEqual(beforeDays);
    expect((await ctx.repos.getNextDay())!.day.id).toBe(beforeNext.day.id);

    const planned = await ctx.finish.writeNextSessionTargets(started.sessionId);
    expect(planned?.dayName).toBe(beforeNext.day.name);
    const forecast = await ctx.finish.previewFinishedDay(started.sessionId);
    expect(forecast?.dayId).toBe(beforeNext.day.id);

    const listed = await ctx.history.listSessions(10);
    expect(listed.find((s) => s.id === started.sessionId)).toMatchObject({ single: true, empty: false });
  });

  it("never opens a second workout", async () => {
    const ctx = await setup();
    const day = (await ctx.repos.getNextDay())!.day;
    const { id } = await ctx.workout.startOrResumeSession(day.id, ctx.gymId);
    const plan = generateSingleWorkout({ mode: "crazy", library: ctx.lib, gymEquipment: ctx.equipment })!;
    expect(await ctx.workout.startSingleWorkout(ctx.gymId, plan)).toEqual({ dayId: day.id, sessionId: id, resumed: true });
  });
});

describe("single workout UI copy and placement", () => {
  it("Plan offers Create a single workout without moving Saved splits", () => {
    const f = src("screens/ProgrammeScreen.tsx");
    const populated = f.slice(f.indexOf("<Screen tab>"));
    expect(populated).toContain('t("single.entry")');
    expect(populated.indexOf("<SavedSplitsCard")).toBeLessThan(populated.indexOf('t("single.entry")'));
    expect(populated.indexOf('t("single.entry")')).toBeLessThan(populated.indexOf('variant="secondary" icon="edit"'));
  });

  it("Random sits on the trailing edge of the flow and Crazy is in the same flow", () => {
    const f = src("screens/SingleWorkoutScreen.tsx");
    expect(f).toContain('testID="single-workout-random-row"');
    expect(f).toContain('justifyContent: "space-between"');
    expect(f).toContain('t("single.random")');
    expect(f).toContain('headerRight:');
    expect(f).toContain('t("single.crazy")');
    expect(f.indexOf('t("single.random")')).toBeLessThan(f.indexOf('t("single.q.muscles")'));
  });

  it("has English and Arabic strings", () => {
    for (const k of ["single.entry", "single.random", "single.crazy", "single.q.muscles", "single.q.style", "single.q.tired", "single.include", "single.exclude", "single.name"] as const) {
      expect(en[k]).toBeTruthy();
      expect(ar[k]).toMatch(/[\u0600-\u06FF]/);
    }
    expect(en["single.entry"]).toBe("Create a single workout");
  });
});
