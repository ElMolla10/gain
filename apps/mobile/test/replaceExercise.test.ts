import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/db/libraryDraft";
import { measureOfKey } from "../src/db/library/measures";
import type { LibraryExercise } from "../src/db/programmeRepo";
import { ExerciseAlreadyInWorkout } from "../src/db/workoutRepo";
import { metaOf } from "../src/logic/exerciseSearch";
import { orderSlots } from "../src/logic/superset";
import { rankForAdding, rankSimilarExercises } from "../src/logic/substitutions";
import { freshDb } from "./helpers";

const ex = (id: string, seedKey: string | null, pattern: string, equipment: LibraryExercise["equipment"], over: Partial<LibraryExercise> = {}): LibraryExercise => ({
  id, seedKey, nameEn: id, nameAr: id, aliasesAr: [], pattern, equipment, setup: "free", measure: "reps", isCustom: seedKey === null, ...over,
});

describe("similar exercises for the Replace picker", () => {
  const bench = ex("bench", "bench_press", "horizontal_push", "barbell");
  const library = [
    bench,
    ex("db_bench", "db_bench", "horizontal_push", "dumbbell"),
    ex("cable_fly", "cable_fly", "horizontal_push", "cable"),
    ex("pec_deck", "pec_deck", "horizontal_push", "machine"),
    ex("ohp", "overhead_press_barbell", "vertical_push", "barbell"),
    ex("row", "barbell_row", "horizontal_pull", "barbell"),
    ex("hold", "plank_hold", "core", "plate", { measure: "time" }),
  ];
  const ids = (list: { ex: LibraryExercise }[]) => list.map((r) => r.ex.id);

  it("lists same muscle and movement on gym equipment first, then similar ones the gym lacks, then everything else", () => {
    const ranked = rankSimilarExercises({ current: bench, library, gymEquipment: ["barbell", "dumbbell", "cable"] });
    expect(ids(ranked).slice(0, 2).sort()).toEqual(["cable_fly", "db_bench"]);
    expect(ids(ranked)).not.toContain("bench");
    // pec deck is a chest press / fly but the gym has no machine: after the available similar ones, before the other muscles
    expect(ids(ranked).indexOf("pec_deck")).toBe(2);
    expect(ranked.find((r) => r.ex.id === "pec_deck")).toMatchObject({ similar: true, inGym: false });
    expect(ids(ranked).slice(-2)).toContain("hold");
    expect(ranked).toHaveLength(library.length - 1);
  });
  it("puts an exercise counted the same way and loaded the same way before one that is not, and never hides anything", () => {
    const timed = ex("timed_chest", "cable_fly", "horizontal_push", "dumbbell", { measure: "time" });
    const ranked = rankSimilarExercises({ current: bench, library: [timed, ...library], gymEquipment: ["barbell", "dumbbell", "cable"] });
    expect(ids(ranked).indexOf("db_bench")).toBeLessThan(ids(ranked).indexOf("timed_chest"));
    expect(ranked.find((r) => r.ex.id === "timed_chest")?.compatible).toBe(false);
  });
  it("ranks a lifter's own exercise by its pattern and equipment (no guessed muscle), and honours exclusions", () => {
    const own = ex("own", null, "horizontal_push", "dumbbell");
    const ranked = rankSimilarExercises({ current: bench, library: [own, ...library], gymEquipment: ["dumbbell"], exclude: ["db_bench"] });
    expect(ids(ranked)).not.toContain("db_bench");
    expect(ranked.find((r) => r.ex.id === "own")).toMatchObject({ samePattern: true, similar: true, inGym: true });
  });
  it("a load grid on the exercise itself counts as available", () => {
    const own = ex("own_machine", null, "horizontal_push", "machine", { loadSpec: { equipment: "machine", loads: [10, 20] } });
    expect(rankSimilarExercises({ current: bench, library: [own], gymEquipment: [] })[0]).toMatchObject({ inGym: true });
  });
  it("Add exercise ranks more of what today already trains first", () => {
    const ranked = rankForAdding({ today: [bench], library, gymEquipment: ["barbell", "dumbbell", "cable"], exclude: ["bench"] });
    expect(ids(ranked).slice(0, 2)).toEqual(["cable_fly", "db_bench"]);
    expect(ranked.map((r) => r.similar)).toEqual([true, true, true, false, false, false]);
  });
});

describe("Most similar stand-ins across the shipped library", () => {
  const FULL_GYM: LibraryExercise["equipment"][] = ["dumbbell", "barbell", "plate", "cable", "machine", "assisted"];
  const catalog: LibraryExercise[] = CATALOG.map((e) => ({
    id: e.key, seedKey: e.key, nameEn: e.en, nameAr: e.ar, aliasesAr: e.aliasesAr,
    pattern: e.pattern, equipment: e.equipment, setup: e.setup, measure: measureOfKey(e.key), isCustom: false,
  }));
  const byKey = new Map(catalog.map((e) => [e.seedKey!, e]));
  const mostSimilar = (key: string, gym: LibraryExercise["equipment"][] = FULL_GYM) => {
    const current = byKey.get(key)!;
    return rankSimilarExercises({ current, library: catalog, gymEquipment: gym })
      .filter((r) => r.similar && r.inGym)
      .slice(0, 8);
  };
  const names = (key: string, gym?: LibraryExercise["equipment"][]) => mostSimilar(key, gym).map((r) => r.ex.nameEn);

  it("ranks a close variation on other available equipment above a different movement on the same gear", () => {
    const hammers = names("cable_rope_hammer_curl");
    expect(hammers).toEqual(expect.arrayContaining([
      "Hammer Curl (Cable)", "Hammer Curl", "Incline Hammer Curl (Dumbbell)", "Seated Hammer Curl (Dumbbell)", "Cross Body Hammer Curl",
    ]));
    expect(hammers.filter((n) => /hammer/i.test(n)).length).toBeGreaterThanOrEqual(4);
    expect(new Set(mostSimilar("cable_rope_hammer_curl").map((r) => r.ex.equipment)).size).toBeGreaterThan(1);

    expect(names("bench_press")).toEqual(expect.arrayContaining(["Dumbbell Bench Press", "Bench Press (Smith Machine)"]));
    expect(names("lat_pulldown")).toEqual(expect.arrayContaining(["Lat Pulldown (Machine)", "Lat Pulldown (Plate Loaded)"]));
    expect(names("romanian_deadlift")).toEqual(expect.arrayContaining(["Dumbbell Romanian Deadlift", "Romanian Deadlift (Smith Machine)"]));
    expect(names("cable_fly")).toEqual(expect.arrayContaining(["Chest Fly (Dumbbell)", "Pec Deck (machine fly)"]));
    expect(names("preacher_curl_cable")).toEqual(expect.arrayContaining(["Preacher Curl (Dumbbell)", "Preacher Curl (Barbell)", "Preacher Curl (Machine)"]));
    expect(names("back_squat")).toEqual(expect.arrayContaining(["Squat (Smith Machine)", "Squat (Machine)"]));
    expect(names("hack_squat")).toEqual(expect.arrayContaining(["Hack Squat (Barbell)", "Hack Squat (Smith Machine)"]));
    expect(names("triceps_pushdown")).toEqual(expect.arrayContaining(["Triceps Rope Pushdown", "Triceps Pushdown (Band)"]));
    expect(names("lateral_raise_db")).toEqual(expect.arrayContaining(["Cable Lateral Raise", "Lateral Raise (Machine)"]));
    expect(names("leg_curl")).toEqual(expect.arrayContaining(["Leg Curl (Dumbbell)", "Standing Leg Curl (Cable)"]));
    expect(names("skullcrusher")).toEqual(expect.arrayContaining(["Skullcrusher (Barbell)", "Skullcrusher (Dumbbell)"]));
  });

  it("keeps a closer dumbbell stand-in out of Most similar when the gym has no dumbbells, and never hides the rest of the library", () => {
    const noDb: LibraryExercise["equipment"][] = ["barbell", "plate", "cable", "machine", "assisted"];
    const top = names("cable_rope_hammer_curl", noDb);
    expect(top.some((n) => /hammer curl/i.test(n) && !/cable/i.test(n))).toBe(false);
    expect(top).toContain("Hammer Curl (Cable)");
    const ranked = rankSimilarExercises({ current: byKey.get("cable_rope_hammer_curl")!, library: catalog, gymEquipment: noDb });
    expect(ranked).toHaveLength(catalog.length - 1);
    expect(ranked.find((r) => r.ex.seedKey === "hammer_curl")).toMatchObject({ similar: true, inGym: false });
    expect(ranked.map((r) => r.ex.nameEn)).toContain("Hammer Curl");
  });

  it("still prefers the same gear when two stand-ins are the same movement", () => {
    const top = mostSimilar("cable_rope_hammer_curl");
    expect(top[0]?.ex.nameEn).toBe("Hammer Curl (Cable)");
    expect(top.findIndex((r) => r.ex.nameEn === "Hammer Curl (Cable)")).toBeLessThan(top.findIndex((r) => r.ex.seedKey === "hammer_curl"));
    expect(metaOf(top[0]!.ex).gear).toBe("cable");
  });
});

describe("swapping an exercise part-way through today's workout", () => {
  async function open() {
    const c = await freshDb();
    await c.repos.seedIfNeeded();
    const gymId = (await c.repos.getActiveGymId())!;
    const gym = await c.repos.loadGymFingerprint(gymId);
    const day = (await c.repos.getNextDay())!;
    const slots = await c.repos.listDayExercises(day.day.id);
    const { id } = await c.workout.startOrResumeSession(day.day.id, gymId);
    const a = await c.programmes.createExercise({ nameEn: "Swap target A", pattern: slots[0]!.pattern, equipment: slots[0]!.equipment, setup: slots[0]!.setup });
    const b = await c.programmes.createExercise({ nameEn: "Swap target B", pattern: slots[0]!.pattern, equipment: slots[0]!.equipment, setup: slots[0]!.setup });
    const log = (exerciseId: string, load = 50, reps = 8) => c.workout.logSet({ sessionId: id, exerciseId, load, reps }, { gym, equipment: slots[0]!.equipment, setup: slots[0]!.setup });
    return { ...c, id, slots, a, b, log, day };
  }

  it("keeps the logged sets on the original, caps it, and gives the replacement the sets that were left", async () => {
    const { workout, id, slots, a, log, repos, day } = await open();
    const original = slots[0]!.exerciseId;
    await log(original);
    await log(original, 52, 7);
    const planned = 4;
    const r = await workout.swapRemainingSets(id, original, original, a, planned);
    expect(r).toEqual({ remaining: 2, kept: 2 });
    const states = await workout.listExerciseState(id);
    expect(states.find((s) => s.slot === original)).toMatchObject({ setCap: 2, removed: false });
    expect(states.find((s) => s.slot === a)).toMatchObject({ added: true, setCap: 2, removed: false });
    expect((await workout.listSessionSets(id, original)).map((s) => s.load)).toEqual([50, 52]);
    expect(await workout.listSessionSets(id, a)).toEqual([]);
    // the replacement sits right after the original; the program is untouched
    const order = orderSlots((await repos.listDayExercises(day.day.id)).map((x) => x.exerciseId), Object.fromEntries(states.map((s) => [s.slot, s])));
    expect(order[order.indexOf(original) + 1]).toBe(a);
    expect((await repos.listDayExercises(day.day.id)).map((x) => x.exerciseId)).toEqual(slots.map((x) => x.exerciseId));
    // the replacement logs under its own id, so it uses its own history
    await log(a, 30, 10);
    expect((await workout.listSessionSets(id, a)).map((s) => s.load)).toEqual([30]);
    expect(await workout.listSessionSets(id, original)).toHaveLength(2);
  });
  it("an exercise with nothing logged is taken out and the replacement takes its place with all its sets", async () => {
    const { workout, id, slots, a, repos, day } = await open();
    const original = slots[0]!.exerciseId;
    const r = await workout.swapRemainingSets(id, original, original, a, 3);
    expect(r).toEqual({ remaining: 3, kept: 0 });
    const states = await workout.listExerciseState(id);
    expect(states.find((s) => s.slot === original)?.removed).toBe(true);
    const order = orderSlots((await repos.listDayExercises(day.day.id)).map((x) => x.exerciseId), Object.fromEntries(states.map((s) => [s.slot, s])));
    expect(order[0]).toBe(a);
    expect(order).not.toContain(original);
  });
  it("swapping again moves only what is left, and warm-ups do not count as kept sets", async () => {
    const { workout, id, slots, a, b, log } = await open();
    const original = slots[0]!.exerciseId;
    await workout.swapRemainingSets(id, original, original, a, 4);
    await log(a);
    const again = await workout.swapRemainingSets(id, a, a, b, 4);
    expect(again).toEqual({ remaining: 3, kept: 1 });
    expect((await workout.listExerciseState(id)).find((s) => s.slot === a)?.setCap).toBe(1);
  });
  it("refuses an exercise that is already in today's workout, and never touches the program", async () => {
    const { workout, id, slots } = await open();
    const [first, second] = [slots[0]!.exerciseId, slots[1]!.exerciseId];
    await expect(workout.swapRemainingSets(id, first, first, second, 3)).rejects.toBeInstanceOf(ExerciseAlreadyInWorkout);
    await expect(workout.swapRemainingSets(id, first, first, first, 3)).rejects.toBeInstanceOf(ExerciseAlreadyInWorkout);
    expect((await workout.listExerciseState(id)).find((s) => s.slot === first)).toBeUndefined();
  });
  it("the replacement joins the original's superset", async () => {
    const { workout, id, slots, a, log } = await open();
    const [x, y] = [slots[0]!.exerciseId, slots[1]!.exerciseId];
    await workout.setSuperset(id, { [x]: "g", [y]: "g" });
    await log(x);
    await workout.swapRemainingSets(id, x, x, a, 3);
    expect((await workout.listExerciseState(id)).find((s) => s.slot === a)?.superset).toBe("g");
  });
});

describe("the exercise options sheet and its neighbours", () => {
  const read = (p: string) => readFileSync(join(__dirname, "../src", p), "utf8");
  it("has four everyday rows (Replace, Rest timer, Notes, Remove in red) plus Loads · kg, and the rest are quiet links", () => {
    const sheet = read("components/ExerciseOptionsSheet.tsx");
    expect(sheet.match(/\{row\("/g)).toHaveLength(4);
    expect(sheet).toContain('props.loads ? row("dumbbell", props.loads.label, props.loads.onPress');
    expect(sheet).toContain('danger: true');
    const use = read("components/WorkoutSessionSheets.tsx");
    expect(use).toContain("<ExerciseOptionsSheet");
    expect(use).toContain('t("rack.menu.pain")'); // the safety path stays one tap away
    for (const gone of ['t("workout.whyShort")', "workout.unitToggle.a11y"]) expect(use).not.toContain(gone);
    // Loads moved behind the exercise ⋮ options (Mohamed, Dec 2026).
    expect(use).toContain('label: `${t("workout.loads")} · ${unitLabel(');
    // Only for exercises with editable loads, and it opens the same loads sheet (loadsOpen) as the old row action.
    expect(use).toContain("menuProps && canEditLoadsFor(menuEx)");
    expect(use).toContain("onPress: () => setLoadsOpen(o => ({ ...o, [id]: true }))");
    // and it is gone from the action row under the sets.
    expect(read("components/WorkoutExerciseSection.tsx")).not.toContain('icon="dumbbell"');
  });
  it("Why lives on the Previous value, not on the KG or REPS inputs", () => {
    const row = read("components/WorkoutSetRow.tsx");
    expect(row).toContain('t("workout.whyTarget")');
    expect(row).not.toMatch(/CellInput[^>]*onWhy/);
  });
  it("Add exercise is a visible button at the end of the logger's exercise list", () => {
    const screen = read("screens/WorkoutScreen.tsx");
    expect(screen).toContain('id: "add-exercise"');
    expect(screen).toContain("setAddOpen(true)");
    expect(screen).toContain('id: "reorder-exercises"');
    expect(screen).toContain("setReorderOpen(true)");
  });
});
