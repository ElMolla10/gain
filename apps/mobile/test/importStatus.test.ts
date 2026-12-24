import { findSpec, parseImport, toKilograms } from "@gain/engine";
import { describe, expect, it } from "vitest";
import { freshDb } from "./helpers";
import type { MappingChoice, TitlePreview } from "../src/db/importRepo";
import { applyVolumeStyleSuggestion, plannedImportLoggerSets, usesVolumeStyleLoads } from "../src/logic/singleWorkout";
import { initialRows } from "../src/logic/workoutRows";
import { topTrustedSet } from "../src/logic/lastTop";

function acceptAll(titles: TitlePreview[]): Record<string, MappingChoice> {
  const out: Record<string, MappingChoice> = {};
  for (const t of titles) {
    const s = t.suggestion;
    out[t.title] = s.kind === "new"
      ? { kind: "new", nameEn: s.nameEn, pattern: s.pattern, equipment: s.equipment ?? "cable", setup: s.setup ?? "free" }
      : { kind: "existing", exerciseId: s.exerciseId };
  }
  return out;
}

async function setup() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  await ctx.repos.topUpLibrary();
  const gymId = (await ctx.repos.getActiveGymId())!;
  return { ...ctx, gymId };
}

const count = async (db: Awaited<ReturnType<typeof freshDb>>["db"], sql: string) => Number((await db.get<{ n: number }>(sql))?.n);

const plannedCsv = `workout,exercise,date,weight (kg),reps,status
Chest and Biceps,Butterfly (Pec Deck),2026-12-26,25,8,planned
Chest and Biceps,Butterfly (Pec Deck),2026-12-26,25,8,planned
Chest and Biceps,Preacher Curl (EZ Bar),2026-12-26,20,10,planned
Chest and Biceps,Cable Curl (Cable),2026-12-26,15,12,planned
`;

const completedCsv = `workout,exercise,date,weight (kg),reps,status
Chest and Biceps,Butterfly (Pec Deck),2026-12-20,25,8,completed
Chest and Biceps,Preacher Curl (EZ Bar),2026-12-20,20,10,completed
Chest and Biceps,Cable Curl (Cable),2026-12-20,15,12,completed
`;

const missingStatusCsv = `workout,exercise,date,weight (kg),reps
Chest and Biceps,Butterfly (Pec Deck),2026-12-20,25,8
Chest and Biceps,Preacher Curl (EZ Bar),2026-12-20,20,10
Chest and Biceps,Cable Curl (Cable),2026-12-20,15,12
`;

const mixedCsv = `workout,exercise,date,weight (kg),reps,status
Push,Bench Press (Barbell),2026-12-18,60,8,completed
Chest and Biceps,Butterfly (Pec Deck),2026-12-26,25,8,planned
Chest and Biceps,Preacher Curl (EZ Bar),2026-12-26,20,10,planned
Chest and Biceps,Cable Curl (Cable),2026-12-26,15,12,planned
`;

describe("CSV import status", () => {
  it("keeps matching Butterfly (Pec Deck), Preacher Curl (EZ Bar) and Cable Curl (Cable)", async () => {
    const { imports } = await setup();
    const parse = parseImport(plannedCsv);
    const preview = await imports.preview(parse);
    const by = new Map(preview.titles.map((t) => [t.title, t.suggestion]));
    expect(by.get("Butterfly (Pec Deck)")).toMatchObject({ kind: "library", exerciseName: "Butterfly (Pec Deck)" });
    expect(by.get("Preacher Curl (EZ Bar)")).toMatchObject({ kind: "library", exerciseName: "Preacher Curl (EZ Bar)" });
    const cable = by.get("Cable Curl (Cable)");
    expect(cable?.kind === "library" || cable?.kind === "new").toBe(true);
    if (cable?.kind === "library") expect(cable.exerciseName.toLowerCase()).toMatch(/cable/);
  });

  it("imports a completed file as finished history", async () => {
    const { db, imports, gymId, savedOneOffs } = await setup();
    const parse = parseImport(completedCsv);
    const preview = await imports.preview(parse);
    expect(preview.plannedWorkouts).toBe(0);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ workouts: 1, planned: 0, sets: 3 });
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE status = 'finished' AND import_key IS NOT NULL")).toBe(1);
    expect(await savedOneOffs.list()).toEqual([]);
  });

  it("imports a file with no status column as finished history", async () => {
    const { db, imports, gymId, savedOneOffs } = await setup();
    const parse = parseImport(missingStatusCsv);
    expect(parse.workouts[0]!.status).toBeUndefined();
    const preview = await imports.preview(parse);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r.workouts).toBe(1);
    expect(r.planned).toBe(0);
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE status = 'finished' AND import_key IS NOT NULL")).toBe(1);
    expect(await savedOneOffs.list()).toEqual([]);
  });

  it("saves a planned file in One-Offs without writing history or changing the split", async () => {
    const { db, imports, gymId, savedOneOffs, programmes, repos, workout } = await setup();
    const beforeActive = await programmes.getActive();
    const beforeNext = (await repos.getNextDay())!;
    const parse = parseImport(plannedCsv);
    const preview = await imports.preview(parse);
    expect(preview).toMatchObject({ newWorkouts: 1, plannedWorkouts: 1 });
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ workouts: 0, planned: 1, sets: 0 });
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE deleted_at IS NULL")).toBe(0);
    expect(await workout.getOpenSession()).toBeNull();
    const saved = await savedOneOffs.list();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toBe("Chest and Biceps");
    expect(saved[0]!.plan.exercises).toHaveLength(3);
    expect(saved[0]!.plan.exercises.map((e) => e.sets)).toEqual([2, 1, 1]);
    expect(saved[0]!.plan.exercises.map((e) => e.prescribed)).toEqual([
      [{ load: 25, reps: 8 }, { load: 25, reps: 8 }],
      [{ load: 20, reps: 10 }],
      [{ load: 15, reps: 12 }],
    ]);
    expect((await programmes.getActive())?.programmeId).toBe(beforeActive?.programmeId);
    expect((await repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
    const started = await workout.startSingleWorkout(gymId, saved[0]!.plan, saved[0]!.id);
    expect(started.resumed).toBe(false);
    expect(await workout.getOpenSession()).toMatchObject({ id: started.sessionId });
    expect((await repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
  });

  it("honors completed and planned rows in one mixed file", async () => {
    const { db, imports, gymId, savedOneOffs } = await setup();
    const parse = parseImport(mixedCsv);
    const preview = await imports.preview(parse);
    expect(preview).toMatchObject({ newWorkouts: 2, plannedWorkouts: 1 });
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ workouts: 1, planned: 1 });
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE status = 'finished' AND import_key IS NOT NULL")).toBe(1);
    expect((await savedOneOffs.list()).map((row) => row.name)).toEqual(["Chest and Biceps"]);
  });

  it("rejects a bad status before anything is written", async () => {
    const { db } = await setup();
    expect(() => parseImport(plannedCsv.replace(/planned/g, "later"))).toThrow(/unknown status "later"/i);
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE deleted_at IS NULL")).toBe(0);
  });

  it("starts a planned import from One-Offs with the file's weights and reps", async () => {
    const { imports, gymId, savedOneOffs, programmes, workout, repos } = await setup();
    const gym = await repos.loadGymFingerprint(gymId);
    const lib = await programmes.listExercises();
    const butterfly = lib.find((e) => e.nameEn === "Butterfly (Pec Deck)")!;
    const history = await workout.startSingleWorkout(gymId, {
      mode: "guided",
      tired: false,
      style: "intensity",
      split: "custom",
      muscles: [],
      exercises: [{ exerciseId: butterfly.id, sets: 1, repMin: 6, repMax: 8 }],
    });
    await workout.logSet({ sessionId: history.sessionId, exerciseId: butterfly.id, load: 40, reps: 6 }, { gym, equipment: butterfly.equipment, setup: butterfly.setup });
    await workout.finishSession(history.sessionId);

    const parse = parseImport(plannedCsv);
    const preview = await imports.preview(parse);
    await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    const saved = (await savedOneOffs.list())[0]!;
    const started = await workout.startSingleWorkout(gymId, saved.plan, saved.id);
    const plan = (await workout.getSingleWorkoutPlan(started.sessionId))!;
    expect(usesVolumeStyleLoads(plan)).toBe(false);

    const rx = plan.exercises.find((e) => e.exerciseId === butterfly.id)!;
    const ad = (await repos.adHocDayExercise(butterfly.id))!;
    const spec = ad.loadSpec ?? findSpec(gym, ad.equipment);
    const loggerSets = plannedImportLoggerSets(plan, butterfly.id, spec, ad.setup)!;
    expect(loggerSets).toEqual([{ load: 25, reps: 8 }, { load: 25, reps: 8 }]);
    const rows = initialRows([], rx.sets, loggerSets[0]!, () => "k", null, loggerSets);
    expect(rows.map((r) => [r.ghostLoad, r.ghostReps])).toEqual([[25, 8], [25, 8]]);

    const { proposal, line, lineId } = await workout.liveProposal(
      { exerciseId: ad.exerciseId, name: ad.nameEn, measure: ad.measure, equipment: ad.equipment, setup: ad.setup, repMin: rx.repMin, repMax: rx.repMax, programmeRepMin: rx.repMin, programmeRepMax: rx.repMax, repCeiling: rx.repMax, isGoalLift: false, trackEffort: false, sets: rx.sets },
      gym,
    );
    const lastTop = topTrustedSet((await workout.getHistory(line, lineId, true)).at(-1)?.sets);
    const volumeWould = applyVolumeStyleSuggestion({ ...plan, style: "volume", exercises: plan.exercises.map(({ prescribed: _p, ...rest }) => rest) }, proposal, lastTop ? { load: lastTop.load, reps: lastTop.reps } : null, spec, ad.setup, rx.repMin);
    expect(volumeWould.load).not.toBe(25);
    expect(loggerSets[0]!.load).toBe(25);
    expect(loggerSets[0]!.reps).toBe(8);
  });

  it("undo removes a planned import from One-Offs so the same file can be imported again", async () => {
    const { imports, gymId, savedOneOffs } = await setup();
    const parse = toKilograms(parseImport(plannedCsv));
    const preview = await imports.preview(parse);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect((await savedOneOffs.list()).length).toBe(1);
    await imports.undoBatch(r.batchId!);
    expect(await savedOneOffs.list()).toEqual([]);
    const again = await imports.preview(parse);
    expect(again.newWorkouts).toBe(1);
  });
});
