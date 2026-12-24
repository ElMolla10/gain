import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GYM_EQUIPMENT } from "../src/logic/gymInput";
import { metaOf } from "../src/logic/exerciseSearch";
import {
  applyVolumeStyleSuggestion,
  generateSingleWorkout,
  previewSets,
  STYLE_SCHEME,
  usesVolumeStyleLoads,
  volumeStyleWorkingLoad,
  type SingleWorkoutPlan,
} from "../src/logic/singleWorkout";
import { comebackLoad, comebackSets } from "../src/logic/returnToTraining";
import { topTrustedSet } from "../src/logic/lastTop";
import { findSpec, type Proposal } from "@gain/engine";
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
    expect(volume.exercises.every((e) => e.sets === STYLE_SCHEME.volume.sets && e.repMin === 8 && e.repMax === 10)).toBe(true);
    expect(STYLE_SCHEME.volume.sets * STYLE_SCHEME.volume.repMin).toBeGreaterThanOrEqual(15);
    expect(STYLE_SCHEME.volume.sets * STYLE_SCHEME.volume.repMax).toBeLessThanOrEqual(30);
    expect(STYLE_SCHEME.intensity.repMax).toBeLessThan(STYLE_SCHEME.volume.repMin);
    expect(STYLE_SCHEME.intensity.sets * STYLE_SCHEME.intensity.repMax).toBeLessThan(STYLE_SCHEME.volume.sets * STYLE_SCHEME.volume.repMin);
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

  it("preview offers start now and save for later", () => {
    const f = src("screens/SingleWorkoutScreen.tsx");
    expect(f).toContain('t("single.start")');
    expect(f).toContain('t("single.save")');
    expect(f.indexOf('t("single.start")')).toBeLessThan(f.indexOf('t("single.save")'));
    const saved = src("screens/ProgrammeSwitchScreen.tsx");
    expect(saved).toContain('t("single.startSaved")');
    expect(saved).toContain('t("single.oneOff")');
    expect(saved).toContain('t("single.editSaved")');
    expect(saved).toContain('navigate("OneOffEdit"');
    const edit = src("screens/OneOffEditScreen.tsx");
    expect(edit).toContain("savedOneOffs.updatePlan");
    expect(edit).toContain("swapOneOffExercise");
    expect(edit).toContain("addOneOffExercise");
    expect(edit).toContain("removeOneOffExercise");
    expect(edit).toContain("setOneOffSets");
    expect(edit).toContain("reorderOneOffExercises");
  });

  it("has English and Arabic strings", () => {
    for (const k of ["single.entry", "single.random", "single.crazy", "single.q.muscles", "single.q.style", "single.q.tired", "single.include", "single.exclude", "single.name", "single.save", "single.oneOffs", "single.oneOff", "single.startSaved", "single.editSaved", "single.editTitle", "single.editSave", "single.editSwap"] as const) {
      expect(en[k]).toBeTruthy();
      expect(ar[k]).toMatch(/[\u0600-\u06FF]/);
    }
    expect(en["single.entry"]).toBe("Create a single workout");
    expect(en["single.oneOffs"]).toBe("One-Offs");
    expect(ar["single.oneOffs"]).toBe("تمرينات منفردة");
  });
});

const BARBELL = { equipment: "barbell" as const, increment: 2.5, min: 20, max: 200 };

function fakeProposal(load: number | null, reps: number | null, status: Proposal["status"] = "proposed"): Proposal {
  return {
    status,
    load,
    reps,
    targetRir: null,
    quality: null,
    sets: 4,
    currency: "reps",
    jumpKind: "reps",
    reason: { key: status === "no_history" ? "no_history" : "reps_rebuild", params: { load: load ?? 0, reps: reps ?? 10, lastReps: 5, lo: 10, hi: 12, unit: "kg" } },
    confidence: "high",
    needsModel: { needed: false, reasons: [] },
    ruleVersion: "rule-v0.7",
    inputs: {} as Proposal["inputs"],
    warnings: [],
  };
}

function volumePlan(exerciseId: string): SingleWorkoutPlan {
  return {
    mode: "guided",
    tired: false,
    style: "volume",
    split: "custom",
    muscles: ["chest"],
    exercises: [{ exerciseId, sets: 3, repMin: 8, repMax: 10 }],
  };
}

describe("volume style suggested loads", () => {
  it("reduces a previous 5-rep weight about 15%", () => {
    const got = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 5, targetReps: 8, spec: BARBELL, setup: "free" });
    expect(got.reduced).toBe(true);
    expect(got.load).toBeLessThan(100);
    expect(got.load / 100).toBeGreaterThan(0.8);
    expect(got.load / 100).toBeLessThan(0.9);
    expect(got.load).toBe(85);
  });

  it("reduces a previous 8-rep weight about 15%", () => {
    const got = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 8, targetReps: 8, spec: BARBELL, setup: "free" });
    expect(got.reduced).toBe(true);
    expect(got.load).toBe(85);
  });

  it("reduces a previous 10-rep weight about 15%, including 25 kg", () => {
    const hundred = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 10, targetReps: 8, spec: BARBELL, setup: "free" });
    expect(hundred).toEqual({ load: 85, reduced: true });
    const pec = volumeStyleWorkingLoad({
      previousLoad: 25,
      previousReps: 10,
      targetReps: 8,
      spec: { equipment: "machine", increment: 2.5, min: 5, max: 100 },
      setup: "free",
    });
    expect(pec.reduced).toBe(true);
    expect(pec.load).toBeLessThan(25);
    expect(pec.load).toBe(20);
  });

  it("cuts an extra 5% next time after fewer than 20 completed volume reps", () => {
    const usual = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 8, targetReps: 8, spec: BARBELL, setup: "free" });
    const short = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 8, targetReps: 8, spec: BARBELL, setup: "free", shortVolume: true });
    expect(usual.load).toBe(85);
    expect(short.reduced).toBe(true);
    expect(short.load).toBeLessThan(usual.load);
    expect(short.load).toBe(80);
    expect(short.load % 2.5).toBe(0);
  });

  it("rounds to a real gym load and never back up to the previous weight", () => {
    const got = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 5, targetReps: 8, spec: BARBELL, setup: "free" });
    expect(got.load % 2.5).toBe(0);
    expect(got.load).toBeLessThan(100);
    const tight = volumeStyleWorkingLoad({
      previousLoad: 20,
      previousReps: 10,
      targetReps: 8,
      spec: { equipment: "dumbbell", loads: [17.5, 20, 22.5] },
      setup: "free",
    });
    expect(tight.load).toBe(17.5);
    expect(tight.reduced).toBe(true);
  });

  it("leaves no-history proposals unchanged", () => {
    const plan = volumePlan("bench");
    const proposal = fakeProposal(null, null, "no_history");
    expect(applyVolumeStyleSuggestion(plan, proposal, null, BARBELL, "free", 10)).toBe(proposal);
  });

  it("leaves high intensity, low volume suggestions unchanged", () => {
    const plan: SingleWorkoutPlan = { ...volumePlan("bench"), style: "intensity", exercises: [{ exerciseId: "bench", sets: 3, repMin: 4, repMax: 6 }] };
    const proposal = fakeProposal(100, 6);
    expect(usesVolumeStyleLoads(plan)).toBe(false);
    expect(applyVolumeStyleSuggestion(plan, proposal, { load: 100, reps: 5 }, BARBELL, "free", 4)).toBe(proposal);
  });

  it("does not treat Random or Crazy as the volume style", () => {
    const random = generateSingleWorkout({
      mode: "random",
      library: [],
      gymEquipment: [],
    });
    expect(random).toBeNull();
    expect(usesVolumeStyleLoads({ ...volumePlan("bench"), mode: "random", style: "volume" })).toBe(false);
    expect(usesVolumeStyleLoads({ ...volumePlan("bench"), mode: "crazy", style: "volume" })).toBe(false);
  });

  it("applies Feeling tired easing once on top of the volume reduction", () => {
    const scaled = volumeStyleWorkingLoad({ previousLoad: 100, previousReps: 5, targetReps: 8, spec: BARBELL, setup: "free" });
    const eased = comebackLoad(scaled.load, BARBELL, "free", 1);
    const easedOnceFromUsual = comebackLoad(100, BARBELL, "free", 1);
    const easedTwice = comebackLoad(eased, BARBELL, "free", 1);
    expect(scaled.load).toBe(85);
    expect(eased).toBe(comebackLoad(85, BARBELL, "free", 1));
    expect(eased).not.toBe(easedOnceFromUsual);
    expect(eased).not.toBe(easedTwice);
    expect(eased!).toBeLessThan(scaled.load);
  });

  it("uses last working history in a started volume workout and leaves intensity alone", async () => {
    const ctx = await setup();
    const bench = ctx.lib.find((e) => e.seedKey === "bench_press")!;
    const next = (await ctx.repos.getNextDay())!;
    const dctx = { gym: ctx.gym, equipment: bench.equipment, setup: bench.setup };
    const { id } = await ctx.workout.startOrResumeSession(next.day.id, ctx.gymId);
    await ctx.workout.logSet({ sessionId: id, exerciseId: bench.id, load: 100, reps: 5 }, dctx);
    ctx.deps.tick(1000);
    await ctx.workout.finishSession(id);
    ctx.deps.tick(3 * 86_400_000);

    const volume = generateSingleWorkout({
      mode: "guided",
      muscles: ["chest"],
      style: "volume",
      include: [bench.id],
      library: ctx.lib,
      gymEquipment: ctx.equipment.length ? ctx.equipment : [...GYM_EQUIPMENT],
    })!;
    const started = await ctx.workout.startSingleWorkout(ctx.gymId, volume);
    const ad = (await ctx.repos.adHocDayExercise(bench.id))!;
    const { proposal, line, lineId } = await ctx.workout.liveProposal(
      { exerciseId: ad.exerciseId, name: ad.nameEn, measure: ad.measure, equipment: ad.equipment, setup: ad.setup, repMin: 8, repMax: 10, programmeRepMin: 8, programmeRepMax: 10, repCeiling: 10, isGoalLift: false, trackEffort: false, sets: 3 },
      ctx.gym,
    );
    expect(proposal.load).toBe(100);
    const history = await ctx.workout.getHistory(line, lineId, true);
    const lastTop = topTrustedSet(history.at(-1)?.sets);
    const suggested = applyVolumeStyleSuggestion(volume, proposal, lastTop ? { load: lastTop.load, reps: lastTop.reps } : null, ad.loadSpec ?? findSpec(ctx.gym, ad.equipment), ad.setup, 8);
    expect(suggested.load).toBe(85);
    expect(suggested.reason.key).toBe("volume_style_reduce");
    expect(await ctx.workout.getSingleWorkoutPlan(started.sessionId)).toEqual(volume);

    await ctx.workout.finishSession(started.sessionId);
    ctx.deps.tick(1000);
    const intensity = generateSingleWorkout({
      mode: "guided",
      muscles: ["chest"],
      style: "intensity",
      include: [bench.id],
      library: ctx.lib,
      gymEquipment: ctx.equipment.length ? ctx.equipment : [...GYM_EQUIPMENT],
    })!;
    const startedIntensity = await ctx.workout.startSingleWorkout(ctx.gymId, intensity);
    const intensityProposal = (await ctx.workout.liveProposal(
      { exerciseId: ad.exerciseId, name: ad.nameEn, measure: ad.measure, equipment: ad.equipment, setup: ad.setup, repMin: 4, repMax: 6, programmeRepMin: 4, programmeRepMax: 6, repCeiling: 6, isGoalLift: false, trackEffort: false, sets: 3 },
      ctx.gym,
    )).proposal;
    expect(applyVolumeStyleSuggestion(intensity, intensityProposal, { load: 100, reps: 5 }, BARBELL, "free", 4).load).toBe(intensityProposal.load);
    await ctx.workout.finishSession(startedIntensity.sessionId);
  });

  it("applies the extra 5% on the next guided volume appearance after under 20 working reps", async () => {
    const ctx = await setup();
    const bench = ctx.lib.find((e) => e.seedKey === "bench_press")!;
    const dctx = { gym: ctx.gym, equipment: bench.equipment, setup: bench.setup };
    const volume = generateSingleWorkout({
      mode: "guided",
      muscles: ["chest"],
      style: "volume",
      include: [bench.id],
      library: ctx.lib,
      gymEquipment: ctx.equipment.length ? ctx.equipment : [...GYM_EQUIPMENT],
    })!;
    const first = await ctx.workout.startSingleWorkout(ctx.gymId, volume);
    await ctx.workout.logSet({ sessionId: first.sessionId, exerciseId: bench.id, load: 100, reps: 8 }, dctx);
    await ctx.workout.logSet({ sessionId: first.sessionId, exerciseId: bench.id, load: 100, reps: 8 }, dctx);
    ctx.deps.tick(60_000);
    await ctx.workout.finishSession(first.sessionId);
    expect(await ctx.workout.lastVolumeStyleCompletedReps(bench.id)).toBe(16);

    ctx.deps.tick(86_400_000);
    const second = await ctx.workout.startSingleWorkout(ctx.gymId, volume);
    const ad = (await ctx.repos.adHocDayExercise(bench.id))!;
    const { proposal, line, lineId } = await ctx.workout.liveProposal(
      { exerciseId: ad.exerciseId, name: ad.nameEn, measure: ad.measure, equipment: ad.equipment, setup: ad.setup, repMin: 8, repMax: 10, programmeRepMin: 8, programmeRepMax: 10, repCeiling: 10, isGoalLift: false, trackEffort: false, sets: 3 },
      ctx.gym,
    );
    const history = await ctx.workout.getHistory(line, lineId, true);
    const lastTop = topTrustedSet(history.at(-1)?.sets);
    const shortReps = await ctx.workout.lastVolumeStyleCompletedReps(bench.id);
    const suggested = applyVolumeStyleSuggestion(volume, proposal, lastTop ? { load: lastTop.load, reps: lastTop.reps } : null, ad.loadSpec ?? findSpec(ctx.gym, ad.equipment), ad.setup, 8, shortReps);
    const onlyFifteen = applyVolumeStyleSuggestion(volume, proposal, lastTop ? { load: lastTop.load, reps: lastTop.reps } : null, ad.loadSpec ?? findSpec(ctx.gym, ad.equipment), ad.setup, 8);
    expect(shortReps).toBe(16);
    expect(suggested.load).toBeLessThan(onlyFifteen.load ?? 0);
    await ctx.workout.finishSession(second.sessionId);
  });
});
