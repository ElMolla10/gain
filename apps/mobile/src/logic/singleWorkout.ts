import {
  allowsZero,
  isGymLoad,
  nextLoadAbove,
  nextLoadBelow,
  roundToGymLoad,
  type EquipmentType,
  type GymLoadSpec,
  type Proposal,
  type SetupType,
} from "@gain/engine";
import type { LibraryExercise } from "../db/programmeRepo";
import type { LibraryGroup } from "../db/library/types";
import { metaOf } from "./exerciseSearch";
import { isIsolationPattern } from "./warmups";
import { comebackSets } from "./returnToTraining";

export type SingleWorkoutMode = "guided" | "random" | "crazy";
export type TrainingStyle = "intensity" | "volume";
export type SingleSplit = "push" | "pull" | "legs" | "upper" | "custom" | "crazy";

/** Muscle chips offered for "which muscles today". */
export const SINGLE_MUSCLES: readonly LibraryGroup[] = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
];

export const PUSH_GROUPS: readonly LibraryGroup[] = ["chest", "shoulders", "triceps"];
export const PULL_GROUPS: readonly LibraryGroup[] = ["back", "biceps"];
export const LEG_GROUPS: readonly LibraryGroup[] = ["quads", "hamstrings", "glutes", "calves"];
export const UPPER_GROUPS: readonly LibraryGroup[] = ["chest", "back", "shoulders", "biceps", "triceps"];

const SPLITS: { id: Exclude<SingleSplit, "custom" | "crazy">; groups: readonly LibraryGroup[] }[] = [
  { id: "push", groups: PUSH_GROUPS },
  { id: "pull", groups: PULL_GROUPS },
  { id: "legs", groups: LEG_GROUPS },
  { id: "upper", groups: UPPER_GROUPS },
];

/** High intensity, low volume: fewer reps. High volume, low intensity: 3 sets of 8–10 (24–30 total prescribed reps). */
export const STYLE_SCHEME: Record<TrainingStyle, { sets: number; repMin: number; repMax: number }> = {
  intensity: { sets: 3, repMin: 4, repMax: 6 },
  volume: { sets: 3, repMin: 8, repMax: 10 },
};

/** Random skips the questions, so it uses the app's usual added-exercise range. */
export const RANDOM_SCHEME = { sets: 3, repMin: 8, repMax: 12 };
export const CRAZY_SCHEME = { sets: 3, repMin: 8, repMax: 12 };

export interface SingleWorkoutExerciseRx {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  /** Planned CSV import: the sets, reps and weights written in the file. */
  prescribed?: { load: number; reps: number }[];
}

export interface SingleWorkoutPlan {
  mode: SingleWorkoutMode;
  tired: boolean;
  style: TrainingStyle;
  /** False when Random / Crazy never asked for a style. Absent on older guided plans means the stored style was chosen. */
  styleChosen?: boolean;
  split: SingleSplit;
  muscles: LibraryGroup[];
  exercises: SingleWorkoutExerciseRx[];
}

export interface GenerateSingleWorkoutInput {
  mode: SingleWorkoutMode;
  muscles?: readonly LibraryGroup[];
  style?: TrainingStyle;
  tired?: boolean;
  include?: readonly string[];
  exclude?: readonly string[];
  library: readonly LibraryExercise[];
  gymEquipment: readonly EquipmentType[];
  /** Muscle groups trained recently, most recent session first. Used by Random. */
  recentGroups?: readonly (readonly LibraryGroup[])[];
  /** Regenerating with the same answers walks to the next deterministic pick. */
  variant?: number;
}

export interface StoredSingleWorkoutPlan extends SingleWorkoutPlan {
  sessionId?: string;
}

const CRAZY_ORDER: readonly LibraryGroup[] = ["quads", "chest", "back", "shoulders"];

function inGym(ex: LibraryExercise, gym: ReadonlySet<EquipmentType>): boolean {
  return gym.has(ex.equipment) || !!ex.loadSpec;
}

function groupOf(ex: LibraryExercise): LibraryGroup | null {
  return metaOf(ex).group;
}

function schemeOf(mode: SingleWorkoutMode, style: TrainingStyle): { sets: number; repMin: number; repMax: number } {
  if (mode === "crazy") return CRAZY_SCHEME;
  if (mode === "random") return RANDOM_SCHEME;
  return STYLE_SCHEME[style];
}

function candidatesFor(
  library: readonly LibraryExercise[],
  gym: ReadonlySet<EquipmentType>,
  skip: ReadonlySet<string>,
  group: LibraryGroup | null,
): LibraryExercise[] {
  const rows = library.filter((ex) => {
    if (skip.has(ex.id)) return false;
    if (ex.measure !== "reps") return false;
    if (!inGym(ex, gym)) return false;
    if (group && groupOf(ex) !== group) return false;
    return true;
  });
  return rows.sort((a, b) => {
    const ai = isIsolationPattern(a.pattern) ? 1 : 0;
    const bi = isIsolationPattern(b.pattern) ? 1 : 0;
    return ai - bi || a.nameEn.localeCompare(b.nameEn) || a.id.localeCompare(b.id);
  });
}

function pickAt(list: readonly LibraryExercise[], variant: number, used: Set<string>): LibraryExercise | null {
  const open = list.filter((ex) => !used.has(ex.id));
  if (open.length === 0) return null;
  return open[Math.abs(variant) % open.length] ?? null;
}

function pickSplit(recent: readonly (readonly LibraryGroup[])[], variant: number): (typeof SPLITS)[number] {
  const score = (groups: readonly LibraryGroup[]) => {
    let n = 0;
    recent.forEach((session, i) => {
      const recency = recent.length - i;
      if (session.some((g) => groups.includes(g))) n += recency;
    });
    return n;
  };
  const ranked = [...SPLITS].sort((a, b) => score(a.groups) - score(b.groups) || a.id.localeCompare(b.id));
  const best = ranked[0]!.id;
  const tied = ranked.filter((s) => score(s.groups) === score(ranked[0]!.groups));
  return tied[Math.abs(variant) % tied.length] ?? SPLITS.find((s) => s.id === best)!;
}

function fillFromGroups(
  groups: readonly LibraryGroup[],
  library: readonly LibraryExercise[],
  gym: ReadonlySet<EquipmentType>,
  skip: Set<string>,
  used: Set<string>,
  perGroup: number,
  variant: number,
  cap: number,
): LibraryExercise[] {
  const out: LibraryExercise[] = [];
  for (const g of groups) {
    if (out.length >= cap) break;
    const pool = candidatesFor(library, gym, skip, g);
    for (let i = 0; i < perGroup && out.length < cap; i++) {
      const pick = pickAt(pool, variant + i, used);
      if (!pick) break;
      used.add(pick.id);
      out.push(pick);
    }
  }
  return out;
}

/**
 * Build one day's exercise list. Deterministic for the same inputs. Never invents history: it only chooses
 * library exercises the gym can load. Tired does not change the stored set count; the session's Feeling tired
 * flag eases sets and loads the same way the logger already does.
 */
export function generateSingleWorkout(input: GenerateSingleWorkoutInput): SingleWorkoutPlan | null {
  const gym = new Set(input.gymEquipment);
  const exclude = new Set(input.exclude ?? []);
  const includeIds = (input.include ?? []).filter((id) => !exclude.has(id));
  const variant = input.variant ?? 0;
  const style: TrainingStyle = input.style ?? "volume";
  const scheme = schemeOf(input.mode, style);
  const byId = new Map(input.library.map((e) => [e.id, e]));
  const used = new Set<string>();
  const chosen: LibraryExercise[] = [];

  const take = (ex: LibraryExercise | undefined) => {
    if (!ex || used.has(ex.id) || exclude.has(ex.id)) return;
    if (ex.measure !== "reps" || !inGym(ex, gym)) return;
    used.add(ex.id);
    chosen.push(ex);
  };

  for (const id of includeIds) take(byId.get(id));

  let split: SingleSplit = "custom";
  let muscles: LibraryGroup[] = [];

  if (input.mode === "crazy") {
    split = "crazy";
    muscles = [...CRAZY_ORDER];
    for (let i = 0; i < CRAZY_ORDER.length; i++) {
      const pool = candidatesFor(input.library, gym, exclude, CRAZY_ORDER[i]!);
      take(pickAt(pool, variant + i, used) ?? undefined);
    }
  } else if (input.mode === "random") {
    const picked = pickSplit(input.recentGroups ?? [], variant);
    split = picked.id;
    muscles = [...picked.groups];
    const per = picked.id === "upper" ? 1 : 2;
    chosen.push(...fillFromGroups(picked.groups, input.library, gym, exclude, used, per, variant, 6));
  } else {
    muscles = [...new Set(input.muscles ?? [])].filter((g) => SINGLE_MUSCLES.includes(g));
    if (muscles.length === 0 && chosen.length === 0) return null;
    split = "custom";
    const per = muscles.length <= 1 ? 3 : muscles.length <= 3 ? 2 : 1;
    chosen.push(...fillFromGroups(muscles, input.library, gym, exclude, used, per, variant, 7));
  }

  if (chosen.length === 0) return null;

  // Keep liked exercises first, then compounds before isolation so the day still reads as a session.
  const liked = new Set(includeIds);
  chosen.sort((a, b) => {
    const al = liked.has(a.id) ? 0 : 1;
    const bl = liked.has(b.id) ? 0 : 1;
    if (input.mode === "crazy") return 0;
    const ai = isIsolationPattern(a.pattern) ? 1 : 0;
    const bi = isIsolationPattern(b.pattern) ? 1 : 0;
    return al - bl || ai - bi;
  });

  return {
    mode: input.mode,
    tired: !!input.tired,
    style,
    styleChosen: input.mode === "guided",
    split,
    muscles,
    exercises: chosen.map((ex) => ({ exerciseId: ex.id, sets: scheme.sets, repMin: scheme.repMin, repMax: scheme.repMax })),
  };
}

/** Sets shown before start: tired uses the same Ease In stage 1 reduction as Feeling tired. */
export function previewSets(sets: number, tired: boolean): number {
  return tired ? comebackSets(sets, 1) : sets;
}

/** Apply a stored prescription onto an added-exercise slot so the logger uses the generated sets and reps. */
export function prescribeAdHoc<T extends { exerciseId: string; sets: number; repMin: number; repMax: number; programmeRepMin?: number; programmeRepMax?: number | null; repCeiling?: number }>(
  ad: T,
  plan: SingleWorkoutPlan | null,
): T {
  const rx = plan?.exercises.find((e) => e.exerciseId === ad.exerciseId);
  if (!rx) return ad;
  return {
    ...ad,
    sets: rx.sets,
    repMin: rx.repMin,
    repMax: rx.repMax,
    programmeRepMin: rx.repMin,
    programmeRepMax: rx.repMax,
    repCeiling: rx.repMax,
  };
}

/** The style this generated workout actually chose. Random / Crazy stay unset until the lifter picks one. */
export function chosenStyleOfPlan(plan: SingleWorkoutPlan | null | undefined): TrainingStyle | null {
  if (!plan) return null;
  if (plan.styleChosen === false) return null;
  if (plan.styleChosen === true) return plan.style === "intensity" ? "intensity" : "volume";
  if (plan.mode !== "guided") return null;
  return plan.style === "intensity" ? "intensity" : "volume";
}

/**
 * High volume, low intensity lightens loads from previous working weights.
 * Random and Crazy skip the style question unless the lifter later chooses a style.
 * Planned CSV imports keep the file's sets, reps and weights.
 */
export function usesVolumeStyleLoads(plan: SingleWorkoutPlan | null | undefined): boolean {
  if (chosenStyleOfPlan(plan) !== "volume") return false;
  return !plan!.exercises.some((e) => (e.prescribed?.length ?? 0) > 0);
}

/** Apply volume-style loads when this session's effective style is high volume, low intensity. */
export function usesVolumeStyleLoadsFor(style: TrainingStyle | null | undefined, plan?: SingleWorkoutPlan | null): boolean {
  if (style !== "volume") return false;
  if (plan?.exercises.some((e) => (e.prescribed?.length ?? 0) > 0)) return false;
  return true;
}

/** File weights stay as written when the gym can load them; otherwise the nearest load that exists. */
export function roundImportedPlanLoad(load: number, spec: GymLoadSpec | null, setup: SetupType): number {
  if (!spec) return load;
  const zero = allowsZero(setup);
  if (isGymLoad(spec, load, zero)) return load;
  return roundToGymLoad(spec, load, { zero }).load ?? load;
}

export function prescribedSetsOf(plan: SingleWorkoutPlan | null | undefined, exerciseId: string): { load: number; reps: number }[] | null {
  const rx = plan?.exercises.find((e) => e.exerciseId === exerciseId);
  return rx?.prescribed?.length ? rx.prescribed : null;
}

/** Logger targets for a planned import: file sets, reps and weights, rounded only when the gym cannot load that weight. */
export function plannedImportLoggerSets(
  plan: SingleWorkoutPlan | null | undefined,
  exerciseId: string,
  spec: GymLoadSpec | null,
  setup: SetupType,
): { load: number; reps: number }[] | null {
  const prescribed = prescribedSetsOf(plan, exerciseId);
  if (!prescribed) return null;
  return prescribed.map((s) => ({ load: roundImportedPlanLoad(s.load, spec, setup), reps: s.reps }));
}

/**
 * Brzycki share of 1RM for a rep count. Matches the usual chart anchors:
 * 4-6 reps ~ 85-90%, 8 ~ 80%, 10 ~ 75%, 12 ~ 70%.
 */
export function brzyckiPct(reps: number): number {
  const r = Math.min(36, Math.max(1, Math.round(reps)));
  return (37 - r) / 36;
}

export interface VolumeStyleLoadResult {
  load: number;
  reduced: boolean;
}

function roundVolumeLoad(spec: GymLoadSpec | null, scaled: number, previous: number, setup: SetupType, easierIsHigher: boolean): number {
  const zero = allowsZero(setup);
  if (!spec) {
    if (easierIsHigher) return scaled > previous ? scaled : previous;
    return scaled < previous ? scaled : previous;
  }
  const nearest = roundToGymLoad(spec, scaled, { mode: "nearest", zero }).load;
  let load = nearest ?? scaled;
  if (easierIsHigher) {
    if (load <= previous + 1e-6) {
      const harderAssist = nextLoadAbove(spec, previous, zero);
      if (harderAssist !== null) load = harderAssist;
      else load = previous;
    }
    return load < previous ? previous : load;
  }
  if (load >= previous - 1e-6) {
    const lighter = nextLoadBelow(spec, previous, zero);
    if (lighter !== null) load = lighter;
    else load = previous;
  }
  return load > previous ? previous : load;
}

/** Flat volume-style cut: about 15% lighter than a previous non-volume working weight. */
export const VOLUME_STYLE_LOAD_FACTOR = 0.85;
/** Extra cut after fewer than 20 completed working reps on the last finished high-volume appearance. */
export const VOLUME_STYLE_SHORT_FACTOR = 0.95;
export const VOLUME_STYLE_SHORT_REPS = 20;

export function volumeStyleShortfall(completedWorkingReps: number | null | undefined): boolean {
  return completedWorkingReps != null && Number.isFinite(completedWorkingReps) && completedWorkingReps < VOLUME_STYLE_SHORT_REPS;
}

export interface PreviousStyleAppearance {
  style: TrainingStyle | null;
  load: number;
  reps: number;
  completedWorkingReps: number;
  lastVolumeCompletedReps: number | null;
  lastIntensityLoad: number | null;
}

/**
 * Scale a previous working weight for high volume, low intensity.
 * About 15% lighter. Extra 5% when `shortVolume` is set. Never increases a free-weight / added-load suggestion.
 */
export function volumeStyleWorkingLoad(input: {
  previousLoad: number;
  previousReps: number;
  targetReps: number;
  spec: GymLoadSpec | null;
  setup: SetupType;
  shortVolume?: boolean;
  /** When false, skip the 15% cut and only apply the extra 5% if asked. */
  applyCut?: boolean;
}): VolumeStyleLoadResult {
  const { previousLoad, previousReps, spec, setup } = input;
  if (!Number.isFinite(previousLoad) || previousLoad < 0 || !Number.isFinite(previousReps) || previousReps < 1) {
    return { load: previousLoad, reduced: false };
  }
  const applyCut = input.applyCut !== false;
  const factor = (applyCut ? VOLUME_STYLE_LOAD_FACTOR : 1) * (input.shortVolume ? VOLUME_STYLE_SHORT_FACTOR : 1);
  if (factor === 1) return { load: previousLoad, reduced: false };
  if (setup === "assisted") {
    if (previousLoad === 0) return { load: 0, reduced: false };
    const scaled = previousLoad / factor;
    const load = roundVolumeLoad(spec, scaled, previousLoad, setup, true);
    return { load, reduced: load > previousLoad + 1e-6 };
  }
  if (previousLoad === 0) return { load: 0, reduced: false };
  const scaled = previousLoad * factor;
  const load = roundVolumeLoad(spec, scaled, previousLoad, setup, false);
  return { load, reduced: load < previousLoad - 1e-6 };
}

function restoreIntensityLoad(previousVolumeLoad: number, lastIntensityLoad: number | null, spec: GymLoadSpec | null, setup: SetupType): number {
  const target = lastIntensityLoad != null && Number.isFinite(lastIntensityLoad) ? lastIntensityLoad : previousVolumeLoad / VOLUME_STYLE_LOAD_FACTOR;
  if (setup === "assisted") return target < previousVolumeLoad ? target : previousVolumeLoad;
  if (!spec) return target > previousVolumeLoad ? target : previousVolumeLoad;
  const nearest = roundToGymLoad(spec, target, { mode: "nearest", zero: allowsZero(setup) }).load ?? target;
  return nearest > previousVolumeLoad ? nearest : previousVolumeLoad;
}

/** Apply a chosen style to a generated / saved one-off. File-prescribed CSV sets stay as written. */
export function applyStyleToPlan(plan: SingleWorkoutPlan, style: TrainingStyle): SingleWorkoutPlan {
  const scheme = STYLE_SCHEME[style];
  return {
    ...plan,
    style,
    styleChosen: true,
    exercises: plan.exercises.map((e) => (e.prescribed?.length ? e : { ...e, sets: scheme.sets, repMin: scheme.repMin, repMax: scheme.repMax })),
  };
}

/** Apply the volume-style load to a live proposal. No history leaves the proposal unchanged. */
export function applyVolumeStyleSuggestion(
  plan: SingleWorkoutPlan | null | undefined,
  proposal: Proposal,
  last: { load: number; reps: number } | null,
  spec: GymLoadSpec | null,
  setup: SetupType,
  targetReps: number,
  style?: TrainingStyle | null,
  previous?: PreviousStyleAppearance | null,
): Proposal {
  if (!last) return proposal;
  if (plan?.exercises.some((e) => (e.prescribed?.length ?? 0) > 0)) return proposal;
  const nextStyle = style !== undefined ? style : chosenStyleOfPlan(plan);
  const previousStyle = previous?.style ?? null;
  const reps = nextStyle ? targetReps : (proposal.reps ?? targetReps);
  if (nextStyle === "volume") {
    const previousWasVolume = previousStyle === "volume";
    const scaled = volumeStyleWorkingLoad({
      previousLoad: last.load,
      previousReps: last.reps,
      targetReps,
      spec,
      setup,
      applyCut: !previousWasVolume,
      shortVolume: volumeStyleShortfall(previous?.lastVolumeCompletedReps ?? (previousWasVolume ? previous?.completedWorkingReps : null)),
    });
    const params = { load: scaled.load, prevLoad: last.load, lastReps: last.reps, reps, unit: "kg" };
    if (scaled.reduced) {
      return {
        ...proposal,
        status: "proposed",
        load: scaled.load,
        reps,
        currency: "load",
        jumpKind: proposal.jumpKind ?? "volume_style",
        reason: { key: "volume_style_reduce", params },
      };
    }
    const proposed = proposal.status === "proposed" && proposal.load !== null ? proposal.load : last.load;
    const capped = setup === "assisted" ? Math.max(proposed, last.load) : Math.min(proposed, last.load);
    if (capped !== proposed || previousWasVolume) {
      return {
        ...proposal,
        status: "proposed",
        load: previousWasVolume && !scaled.reduced ? last.load : capped,
        reps,
        reason: { key: "volume_style_hold", params: { ...params, load: previousWasVolume && !scaled.reduced ? last.load : capped } },
      };
    }
    if (proposal.status === "proposed" && proposal.load !== null) return { ...proposal, load: capped, reps };
    return { ...proposal, reps };
  }
  if (nextStyle === "intensity" && previousStyle === "volume") {
    const restored = restoreIntensityLoad(last.load, previous?.lastIntensityLoad ?? null, spec, setup);
    return {
      ...proposal,
      status: "proposed",
      load: restored,
      reps,
      currency: "load",
      jumpKind: proposal.jumpKind ?? "volume_style",
      reason: { key: "volume_style_restore", params: { load: restored, prevLoad: last.load, lastReps: last.reps, reps, unit: "kg" } },
    };
  }
  return proposal;
}

function parsePrescribedSets(raw: unknown): { load: number; reps: number }[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: { load: number; reps: number }[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return undefined;
    const row = item as { load?: unknown; reps?: unknown };
    if (typeof row.load !== "number" || !Number.isFinite(row.load) || typeof row.reps !== "number" || !Number.isFinite(row.reps)) return undefined;
    out.push({ load: row.load, reps: row.reps });
  }
  return out;
}

export function parseSingleWorkoutPlan(raw: string | null): SingleWorkoutPlan | null {
  try {
    const p: unknown = JSON.parse(raw ?? "null");
    if (!p || typeof p !== "object") return null;
    const v = p as Partial<SingleWorkoutPlan>;
    if (v.mode !== "guided" && v.mode !== "random" && v.mode !== "crazy") return null;
    if (!Array.isArray(v.exercises) || v.exercises.length === 0) return null;
    const exercises: SingleWorkoutExerciseRx[] = [];
    for (const e of v.exercises) {
      if (!e || typeof e !== "object") return null;
      const row = e as Partial<SingleWorkoutExerciseRx>;
      if (typeof row.exerciseId !== "string" || typeof row.sets !== "number" || typeof row.repMin !== "number" || typeof row.repMax !== "number") return null;
      const prescribed = parsePrescribedSets(row.prescribed);
      exercises.push({ exerciseId: row.exerciseId, sets: row.sets, repMin: row.repMin, repMax: row.repMax, ...(prescribed ? { prescribed } : {}) });
    }
    return {
      mode: v.mode,
      tired: !!v.tired,
      style: v.style === "intensity" ? "intensity" : "volume",
      styleChosen: v.styleChosen === true ? true : v.styleChosen === false ? false : v.mode === "guided",
      split: v.split === "push" || v.split === "pull" || v.split === "legs" || v.split === "upper" || v.split === "crazy" ? v.split : "custom",
      muscles: Array.isArray(v.muscles) ? v.muscles.filter((g): g is LibraryGroup => typeof g === "string") : [],
      exercises,
    };
  } catch {
    return null;
  }
}

/** Sets and reps a newly added exercise gets on a saved one-off: the chosen style scheme, or Random / Crazy's usual range. */
export function oneOffAddScheme(plan: SingleWorkoutPlan): { sets: number; repMin: number; repMax: number } {
  const chosen = chosenStyleOfPlan(plan);
  if (chosen) return STYLE_SCHEME[chosen];
  if (plan.mode === "crazy") return CRAZY_SCHEME;
  if (plan.mode === "random") return RANDOM_SCHEME;
  return STYLE_SCHEME[plan.style];
}

export function swapOneOffExercise(plan: SingleWorkoutPlan, index: number, exerciseId: string): SingleWorkoutPlan {
  if (index < 0 || index >= plan.exercises.length) return plan;
  if (plan.exercises.some((e, i) => i !== index && e.exerciseId === exerciseId)) return plan;
  return { ...plan, exercises: plan.exercises.map((e, i) => (i === index ? { ...e, exerciseId } : e)) };
}

export function addOneOffExercise(plan: SingleWorkoutPlan, exerciseId: string): SingleWorkoutPlan {
  if (plan.exercises.some((e) => e.exerciseId === exerciseId)) return plan;
  return { ...plan, exercises: [...plan.exercises, { exerciseId, ...oneOffAddScheme(plan) }] };
}

export function removeOneOffExercise(plan: SingleWorkoutPlan, index: number): SingleWorkoutPlan {
  if (plan.exercises.length <= 1 || index < 0 || index >= plan.exercises.length) return plan;
  return { ...plan, exercises: plan.exercises.filter((_, i) => i !== index) };
}

export function setOneOffSets(plan: SingleWorkoutPlan, index: number, sets: number): SingleWorkoutPlan {
  const n = Math.min(12, Math.max(1, Math.round(sets)));
  if (index < 0 || index >= plan.exercises.length) return plan;
  return { ...plan, exercises: plan.exercises.map((e, i) => (i === index ? { ...e, sets: n } : e)) };
}

export function reorderOneOffExercises(plan: SingleWorkoutPlan, exerciseIds: readonly string[]): SingleWorkoutPlan {
  if (exerciseIds.length !== plan.exercises.length || new Set(exerciseIds).size !== exerciseIds.length) return plan;
  const byId = new Map(plan.exercises.map((e) => [e.exerciseId, e]));
  if (!exerciseIds.every((id) => byId.has(id))) return plan;
  return { ...plan, exercises: exerciseIds.map((id) => byId.get(id)!) };
}

/** True when two plans list the same exercises, in the same order, with the same sets and rep ranges. */
export function sameSingleWorkoutStructure(a: SingleWorkoutPlan, b: SingleWorkoutPlan): boolean {
  if (a.exercises.length !== b.exercises.length) return false;
  return a.exercises.every((rx, i) => {
    const other = b.exercises[i]!;
    return rx.exerciseId === other.exerciseId && rx.sets === other.sets && rx.repMin === other.repMin && rx.repMax === other.repMax;
  });
}

/** Default name for a saved one-off: muscles or mode, plus the save date. */
export function defaultSavedOneOffName(
  plan: SingleWorkoutPlan,
  labels: {
    date: string;
    muscles: string;
    random: string;
    crazy: string;
    split: string;
  },
): string {
  if (plan.mode === "crazy") return `${labels.crazy} · ${labels.date}`;
  if (plan.mode === "random") return `${labels.random} · ${labels.split} · ${labels.date}`;
  const focus = labels.muscles.trim() || labels.split;
  return `${focus} · ${labels.date}`;
}

/** Muscle groups of exercises logged in recent finished sessions, most recent session first. */
export function recentGroupsFromSessions(
  sessions: readonly { exercises: readonly Pick<LibraryExercise, "seedKey" | "pattern" | "equipment">[] }[],
): LibraryGroup[][] {
  return sessions.map((s) => {
    const groups: LibraryGroup[] = [];
    for (const ex of s.exercises) {
      const g = metaOf(ex).group;
      if (g && !groups.includes(g)) groups.push(g);
    }
    return groups;
  });
}
