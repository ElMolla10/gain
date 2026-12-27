import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseImport, toKilograms } from "@gain/engine";
import { describe, expect, it } from "vitest";
import { freshDb } from "./helpers";
import type { MappingChoice, TitlePreview } from "../src/db/importRepo";
import { formatDayFull } from "../src/logic/dateText";
import { arProgramme, enProgramme } from "../src/i18n/strings.programme";

const fx = (n: string) => readFileSync(join(__dirname, "../../../fixtures", n), "utf8");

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

const onePlanned = `workout,exercise,date,weight (kg),reps,status
Chest and Biceps,Butterfly (Pec Deck),2026-12-26,25,8,planned
Chest and Biceps,Preacher Curl (EZ Bar),2026-12-26,20,10,planned
`;

const twoPlanned = `workout,exercise,date,weight (kg),reps,status
Sunday Upper,Pull Up,2026-12-27,,5,planned
Sunday Upper,Face Pull,2026-12-27,,12,planned
Tuesday Hips,Split Squat (Dumbbell),2026-12-29,,6,planned
`;

const twoPlannedNamed = `workout,exercise,date,weight (kg),reps,status,split
Sunday Upper,Pull Up,2026-12-27,,5,planned,Boxing
Sunday Upper,Face Pull,2026-12-27,,12,planned,Boxing
Tuesday Hips,Split Squat (Dumbbell),2026-12-29,,6,planned,Boxing
`;

const completed = `workout,exercise,date,weight (kg),reps,status
Chest and Biceps,Butterfly (Pec Deck),2026-12-20,25,8,completed
`;

describe("planned import routing", () => {
  it("keeps one planned workout in One-Offs", async () => {
    const { imports, gymId, savedOneOffs, programmes } = await setup();
    const parse = parseImport(onePlanned);
    const preview = await imports.preview(parse);
    expect(preview).toMatchObject({ plannedWorkouts: 1, plannedSplitName: null });
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ planned: 1, splits: 0, splitDays: 0 });
    expect((await savedOneOffs.list()).map((row) => row.name)).toEqual(["Chest and Biceps"]);
    expect((await programmes.listProgrammes()).filter((p) => p.name !== "Sample" && !p.isSample).some((p) => p.dayNames.includes("Chest and Biceps"))).toBe(false);
  });

  it("turns several planned workouts into one saved split named with the import date", async () => {
    const { db, deps, imports, gymId, savedOneOffs, programmes, repos, workout } = await setup();
    const beforeActive = await programmes.getActive();
    const beforeNext = (await repos.getNextDay())!;
    const parse = parseImport(twoPlanned);
    const preview = await imports.preview(parse);
    const expected = formatDayFull(deps.now(), "en");
    expect(preview).toMatchObject({ plannedWorkouts: 2, plannedSplitName: expected });
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ workouts: 0, planned: 0, splits: 1, splitName: expected, splitDays: 2 });
    expect(await savedOneOffs.list()).toEqual([]);
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE deleted_at IS NULL")).toBe(0);
    expect(await workout.getOpenSession()).toBeNull();
    const split = (await programmes.listProgrammes()).find((p) => p.name === expected)!;
    expect(split).toMatchObject({ days: 2, dayNames: ["Sunday Upper", "Tuesday Hips"], isActive: false });
    expect((await programmes.getActive())?.programmeId).toBe(beforeActive?.programmeId);
    expect((await repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
  });

  it("uses the optional split column when it is filled", async () => {
    const { imports, gymId, programmes } = await setup();
    const parse = parseImport(twoPlannedNamed);
    const preview = await imports.preview(parse);
    expect(preview.plannedSplitName).toBe("Boxing");
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r.splitName).toBe("Boxing");
    expect((await programmes.listProgrammes()).some((p) => p.name === "Boxing" && p.days === 2 && !p.isActive)).toBe(true);
  });

  it("names the split in Arabic when the app language is Arabic", async () => {
    const { deps, imports, gymId, programmes, repos } = await setup();
    await repos.setSetting("language", "ar");
    const parse = parseImport(twoPlanned);
    const preview = await imports.preview(parse);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r.splitName).toBe(formatDayFull(deps.now(), "ar"));
    expect((await programmes.listProgrammes()).some((p) => p.name === r.splitName)).toBe(true);
  });

  it("imports the boxing plan as one split named with the import date, without changing the current split", async () => {
    const { deps, imports, gymId, savedOneOffs, programmes, repos } = await setup();
    const beforeActive = await programmes.getActive();
    const beforeNext = (await repos.getNextDay())!;
    const parse = toKilograms(parseImport(fx("boxing-gym-plan.csv")));
    expect(parse.workouts).toHaveLength(3);
    expect(parse.workouts.every((w) => w.status === "planned" && w.split === undefined)).toBe(true);
    const preview = await imports.preview(parse);
    const expected = formatDayFull(deps.now(), "en");
    expect(preview.plannedSplitName).toBe(expected);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ planned: 0, splits: 1, splitName: expected, splitDays: 3 });
    expect(await savedOneOffs.list()).toEqual([]);
    const split = (await programmes.listProgrammes()).find((p) => p.name === expected)!;
    expect(split.dayNames).toEqual([
      "Sunday: Upper back, shoulders and rotation",
      "Tuesday: Hips and trunk",
      "Thursday: Legs and power",
    ]);
    const draft = await programmes.loadDraft((await programmes.listVersions(split.programmeId))[0]!.versionId);
    expect(draft.days[0]!.exercises.map((e) => e.sets)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(draft.days[0]!.exercises[0]).toMatchObject({ sets: 3, repMin: 5, repMax: 5 });
    const carry = draft.days[0]!.exercises[5]!;
    expect(carry).toMatchObject({ sets: 3, repMin: 30, repMax: 30 });
    expect((await programmes.getActive())?.programmeId).toBe(beforeActive?.programmeId);
    expect((await repos.getNextDay())!.day.id).toBe(beforeNext.day.id);
  });

  it("imports the named boxing copy as a split called Boxing", async () => {
    const { imports, gymId, programmes } = await setup();
    const parse = toKilograms(parseImport(fx("boxing-gym-plan-named.csv")));
    const preview = await imports.preview(parse);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r.splitName).toBe("Boxing");
    const split = (await programmes.listProgrammes()).find((p) => p.name === "Boxing")!;
    expect(split.days).toBe(3);
    expect(split.isActive).toBe(false);
  });

  it("lets the lifter rename an imported split", async () => {
    const { imports, gymId, programmes, splitLibrary } = await setup();
    const parse = parseImport(twoPlannedNamed);
    const preview = await imports.preview(parse);
    await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    const split = (await programmes.listProgrammes()).find((p) => p.name === "Boxing")!;
    await splitLibrary.renameSplit(split.programmeId, "Fight camp");
    expect((await programmes.listProgrammes()).find((p) => p.programmeId === split.programmeId)!.name).toBe("Fight camp");
  });

  it("keeps a completed file as finished history", async () => {
    const { db, imports, gymId, savedOneOffs, programmes } = await setup();
    const before = (await programmes.listProgrammes()).length;
    const parse = parseImport(completed);
    const preview = await imports.preview(parse);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect(r).toMatchObject({ workouts: 1, planned: 0, splits: 0 });
    expect(await count(db, "SELECT COUNT(*) AS n FROM session WHERE status = 'finished' AND import_key IS NOT NULL")).toBe(1);
    expect(await savedOneOffs.list()).toEqual([]);
    expect((await programmes.listProgrammes()).length).toBe(before);
  });

  it("undo removes an imported split so the same file can be imported again", async () => {
    const { imports, gymId, programmes } = await setup();
    const parse = parseImport(twoPlannedNamed);
    const preview = await imports.preview(parse);
    const r = await imports.importHistory({ parse, gymId, mappings: acceptAll(preview.titles) });
    expect((await programmes.listProgrammes()).some((p) => p.name === "Boxing")).toBe(true);
    await imports.undoBatch(r.batchId!);
    expect((await programmes.listProgrammes()).some((p) => p.name === "Boxing")).toBe(false);
    expect((await imports.preview(parse)).newWorkouts).toBe(2);
  });
});

describe("My splits label", () => {
  it("uses My splits in English and تقسيماتي in Arabic", () => {
    expect(enProgramme["prog.switch.entry"]).toBe("My splits");
    expect(enProgramme["prog.switch.title"]).toBe("My splits");
    expect(arProgramme["prog.switch.entry"]).toBe("تقسيماتي");
    expect(arProgramme["prog.switch.title"]).toBe("تقسيماتي");
  });
});
