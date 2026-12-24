import type { EquipmentType } from "@gain/engine";
import { CATALOG_BY_KEY } from "../db/libraryDraft";
import type { LibraryExercise } from "../db/programmeRepo";
import { metaOf } from "./exerciseSearch";
import { isIsolationPattern } from "./warmups";

export interface SubstitutionQuery {
  current: Pick<LibraryExercise, "id" | "pattern" | "equipment" | "seedKey"> & Partial<Pick<LibraryExercise, "measure" | "setup" | "nameEn">>;
  library: readonly LibraryExercise[];
  gymEquipment: readonly EquipmentType[];
  /** Same muscle, prefer isolation / a different pattern (the current compound feels off). */
  fatigue?: boolean;
  exclude?: readonly string[];
}

/** Gear and handle words that name the tool, not the movement. */
const EQUIPMENT_WORDS = new Set([
  "barbell", "dumbbell", "dumbbells", "cable", "machine", "smith", "band", "kettlebell", "kettlebells",
  "ez", "trap", "plate", "plates", "loaded", "bodyweight", "assisted", "bar", "db", "bb", "rope",
]);
/** Lift nouns and muscle names shared by a whole family, so "hammer" or "preacher" can outrank them. */
const GENERIC_WORDS = new Set([
  "curl", "press", "raise", "row", "fly", "extension", "squat", "deadlift", "pulldown", "pushdown",
  "lunge", "crunch", "biceps", "triceps", "chest", "shoulder", "lat", "leg", "calf", "glute", "delt",
  "rear", "front", "side", "pull",
]);
const SYNONYM: Record<string, string> = {
  bicep: "biceps", flye: "fly", flies: "fly", crossover: "fly", one: "single",
  hamstring: "leg", lats: "lat", shoulders: "shoulder",
};

function movementTokens(name: string): string[] {
  const raw = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i]!;
    if (w === "push" && raw[i + 1] === "down") { out.push("pushdown"); i++; continue; }
    if (w === "pull" && raw[i + 1] === "down") { out.push("pulldown"); i++; continue; }
    if (EQUIPMENT_WORDS.has(w)) continue;
    out.push(SYNONYM[w] ?? w);
  }
  return out;
}

function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n;
}

function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  return overlap(a, b) / (a.size + b.size - overlap(a, b));
}

/**
 * How close two exercise names are as the same movement. Equipment words are ignored, so "Hammer Curl"
 * matches "Cable Rope Hammer Curl". A shared family word (curl, press, squat) is required before a
 * shared variant word (hammer, bench, preacher) counts, so "Step Back Lunge" is not a back-squat stand-in.
 */
function movementClose(a: string, b: string): { familyMatch: number; dist: number; family: number; jac: number } {
  const ta = movementTokens(a);
  const tb = movementTokens(b);
  const A = new Set(ta);
  const B = new Set(tb);
  const gA = new Set(ta.filter((t) => GENERIC_WORDS.has(t)));
  const gB = new Set(tb.filter((t) => GENERIC_WORDS.has(t)));
  const dA = new Set(ta.filter((t) => !GENERIC_WORDS.has(t)));
  const dB = new Set(tb.filter((t) => !GENERIC_WORDS.has(t)));
  const jac = jaccard(A, B);
  const family = gA.size === 0 || gB.size === 0 ? jac : overlap(gA, gB) / Math.max(gA.size, gB.size);
  const familyMatch = (gA.size > 0 && gB.size > 0 ? overlap(gA, gB) > 0 : jac > 0) ? 1 : 0;
  const dist = familyMatch === 0 ? 0 : dA.size === 0 ? 1 : overlap(dA, dB) / dA.size;
  return { familyMatch, dist, family, jac };
}

function nameOfCurrent(q: Omit<SubstitutionQuery, "fatigue">): string {
  if (q.current.nameEn) return q.current.nameEn;
  const fromLib = q.library.find((e) => e.id === q.current.id);
  if (fromLib) return fromLib.nameEn;
  return (q.current.seedKey ? CATALOG_BY_KEY.get(q.current.seedKey)?.en : undefined) ?? "";
}

function available(eq: EquipmentType, gym: ReadonlySet<EquipmentType>): boolean {
  return gym.has(eq);
}

/**
 * Exercises that can stand in for the current one on this gym: same movement pattern or same muscle,
 * and equipment that exists here (or the candidate carries its own load grid). Never auto-applied; the caller still asks.
 */
export function substitutionCandidates(q: SubstitutionQuery): LibraryExercise[] {
  if (q.current.pattern === "other") return [];
  const gym = new Set(q.gymEquipment);
  const skip = new Set([q.current.id, ...(q.exclude ?? [])]);
  const cur = metaOf(q.current);
  const out: { ex: LibraryExercise; score: number }[] = [];
  for (const ex of q.library) {
    if (skip.has(ex.id)) continue;
    if (!available(ex.equipment, gym) && !ex.loadSpec) continue;
    if (q.current.measure && ex.measure !== q.current.measure) continue;
    if (q.current.setup && ex.setup !== q.current.setup) continue;
    const meta = metaOf(ex);
    const samePattern = ex.pattern === q.current.pattern;
    const sameMuscle = cur.group !== null && meta.group === cur.group;
    if (!samePattern && !sameMuscle) continue;
    let score = samePattern ? 0 : 2;
    if (q.fatigue) {
      if (isIsolationPattern(ex.pattern) && sameMuscle) score = 0;
      else if (sameMuscle && !samePattern) score = 1;
      else score = 3;
    }
    out.push({ ex, score });
  }
  out.sort((a, b) => a.score - b.score || a.ex.nameEn.localeCompare(b.ex.nameEn));
  return out.map((x) => x.ex);
}

/** How an exercise relates to the one being replaced. `muscle`: 2 = the same specific muscle, 1 = the same muscle group, 0 = neither. */
export interface RankedExercise {
  ex: LibraryExercise;
  muscle: 0 | 1 | 2;
  samePattern: boolean;
  /** Same muscle (group or better) or the same movement pattern: the "most similar" list. */
  similar: boolean;
  /** The gym's equipment list has it, or the exercise carries its own load grid. */
  inGym: boolean;
  /** Counted the same way (reps / time / distance) and loaded the same way (setup), so the prescription carries over unchanged. */
  compatible: boolean;
}

/**
 * Every exercise of the library, best stand-in first, for the Replace picker. Uses only what the library has: the muscle and gear of the
 * shipped catalogue (by seed key; a lifter's own exercise falls back to its pattern), the movement pattern, the measure, the setup and the
 * gym's equipment list. Order:
 *   1. similar and available here, 2. similar but needs equipment the gym lacks, 3. other exercises available here, 4. everything else.
 * Inside a block: same measure and setup first, then the same specific muscle, then the same movement pattern, then how close the
 * movement is (same variation on any available gear before a different curl or press on the same gear), then the same gear, then name.
 * Nothing is hidden, so search can still reach any exercise.
 */
export function rankSimilarExercises(q: Omit<SubstitutionQuery, "fatigue">): RankedExercise[] {
  const gym = new Set(q.gymEquipment);
  const skip = new Set([q.current.id, ...(q.exclude ?? [])]);
  const cur = metaOf(q.current);
  const currentName = nameOfCurrent(q);
  const closeOf = new Map<string, ReturnType<typeof movementClose>>();
  const rows: RankedExercise[] = [];
  for (const ex of q.library) {
    if (skip.has(ex.id)) continue;
    const meta = metaOf(ex);
    const muscle: 0 | 1 | 2 = cur.muscle !== null && meta.muscle !== null && cur.muscle === meta.muscle ? 2 : cur.group !== null && meta.group === cur.group ? 1 : 0;
    const samePattern = q.current.pattern !== "other" && ex.pattern === q.current.pattern;
    closeOf.set(ex.id, movementClose(currentName, ex.nameEn));
    rows.push({
      ex,
      muscle,
      samePattern,
      similar: muscle > 0 || samePattern,
      inGym: gym.has(ex.equipment) || !!ex.loadSpec,
      compatible: (!q.current.measure || ex.measure === q.current.measure) && (!q.current.setup || ex.setup === q.current.setup),
    });
  }
  const block = (r: RankedExercise) => (r.similar ? (r.inGym ? 0 : 1) : r.inGym ? 2 : 3);
  const sameGear = (r: RankedExercise) => (metaOf(r.ex).gear === cur.gear ? 0 : 1);
  const close = (r: RankedExercise) => closeOf.get(r.ex.id)!;
  return rows.sort((a, b) =>
    block(a) - block(b)
    || Number(b.compatible) - Number(a.compatible)
    || b.muscle - a.muscle
    || Number(b.samePattern) - Number(a.samePattern)
    || close(b).familyMatch - close(a).familyMatch
    || close(b).dist - close(a).dist
    || close(b).family - close(a).family
    || close(b).jac - close(a).jac
    || sameGear(a) - sameGear(b)
    || a.ex.nameEn.localeCompare(b.ex.nameEn));
}

/**
 * "Add exercise" ranking: no exercise is being replaced, so "similar" means it trains a muscle group that today's workout already trains
 * (more of the same day), available here first, then name. Same RankedExercise shape as rankSimilarExercises.
 */
export function rankForAdding(q: { today: readonly Pick<LibraryExercise, "seedKey" | "pattern" | "equipment">[]; library: readonly LibraryExercise[]; gymEquipment: readonly EquipmentType[]; exclude?: readonly string[] }): RankedExercise[] {
  const gym = new Set(q.gymEquipment);
  const skip = new Set(q.exclude ?? []);
  const groups = new Set(q.today.map((e) => metaOf(e).group).filter((g) => g !== null));
  const rows: RankedExercise[] = [];
  for (const ex of q.library) {
    if (skip.has(ex.id)) continue;
    const group = metaOf(ex).group;
    const same = group !== null && groups.has(group);
    rows.push({ ex, muscle: same ? 1 : 0, samePattern: false, similar: same, inGym: gym.has(ex.equipment) || !!ex.loadSpec, compatible: true });
  }
  const block = (r: RankedExercise) => (r.similar ? (r.inGym ? 0 : 1) : r.inGym ? 2 : 3);
  return rows.sort((a, b) => block(a) - block(b) || a.ex.nameEn.localeCompare(b.ex.nameEn));
}
