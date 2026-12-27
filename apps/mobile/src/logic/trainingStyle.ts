/**
 * High volume, low intensity vs high intensity, low volume.
 * A workout's own choice wins; otherwise the program's choice; otherwise the stored prescription stays as it is.
 */
import { STYLE_SCHEME, type TrainingStyle } from "./singleWorkout";
import { normTopSets, type DraftDay, type DraftExercise, type ProgrammeDraft } from "./programmeDraft";

export type { TrainingStyle };

export const TRAINING_STYLES: readonly TrainingStyle[] = ["volume", "intensity"];

export function parseTrainingStyle(raw: unknown): TrainingStyle | null {
  return raw === "intensity" || raw === "volume" ? raw : null;
}

/** Workout choice wins; otherwise the program; otherwise unset. */
export function resolveTrainingStyle(workout: TrainingStyle | null | undefined, programme: TrainingStyle | null | undefined): TrainingStyle | null {
  return parseTrainingStyle(workout) ?? parseTrainingStyle(programme);
}

export function styleUsesVolumeLoads(style: TrainingStyle | null | undefined): boolean {
  return style === "volume";
}

/** Apply the existing style scheme to one reps exercise. Timed / distance slots keep their own range. */
export function applyStyleToExercise(exercise: DraftExercise, style: TrainingStyle, measure: "reps" | "time" | "distance" = "reps"): DraftExercise {
  if (measure !== "reps") return exercise;
  const scheme = STYLE_SCHEME[style];
  const next = { ...exercise, sets: scheme.sets, repMin: scheme.repMin, repMax: scheme.repMax };
  return { ...next, topSets: normTopSets(next.sets, next.topSets) };
}

export function applyStyleToDay(day: DraftDay, style: TrainingStyle, measureOf: (exerciseId: string) => "reps" | "time" | "distance" = () => "reps", ownChoice = true): DraftDay {
  return {
    ...day,
    trainingStyle: ownChoice ? style : null,
    exercises: day.exercises.map((e) => applyStyleToExercise(e, style, measureOf(e.exerciseId))),
  };
}

/** Program-level choice: days with their own style keep it; the others take the program scheme. */
export function setProgrammeTrainingStyle(
  draft: ProgrammeDraft,
  style: TrainingStyle | null,
  measureOf: (exerciseId: string) => "reps" | "time" | "distance" = () => "reps",
): ProgrammeDraft {
  const next: ProgrammeDraft = { ...draft, trainingStyle: style };
  if (!style) return next;
  return {
    ...next,
    days: next.days.map((day) => (parseTrainingStyle(day.trainingStyle) ? day : applyStyleToDay(day, style, measureOf, false))),
  };
}

export function setDayTrainingStyle(
  draft: ProgrammeDraft,
  dayIndex: number,
  style: TrainingStyle | null,
  measureOf: (exerciseId: string) => "reps" | "time" | "distance" = () => "reps",
): ProgrammeDraft {
  return {
    ...draft,
    days: draft.days.map((day, i) => {
      if (i !== dayIndex) return day;
      if (!style) return { ...day, trainingStyle: null };
      return applyStyleToDay(day, style, measureOf);
    }),
  };
}

export interface StyleSlot {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  measure?: "reps" | "time" | "distance";
  programmeRepMin?: number;
  programmeRepMax?: number | null;
  repCeiling?: number | null;
  topSets?: number | null;
}

/** Overlay the style scheme onto a session slot. Logged working sets are not removed: planned sets never drop below `loggedWorking`. */
export function applyStyleToSlot<T extends StyleSlot>(slot: T, style: TrainingStyle | null, loggedWorking = 0): T {
  if (!style || (slot.measure && slot.measure !== "reps")) return slot;
  const scheme = STYLE_SCHEME[style];
  const sets = Math.max(scheme.sets, loggedWorking);
  return {
    ...slot,
    sets,
    repMin: scheme.repMin,
    repMax: scheme.repMax,
    programmeRepMin: scheme.repMin,
    programmeRepMax: scheme.repMax,
    repCeiling: scheme.repMax,
    topSets: normTopSets(sets, slot.topSets),
  };
}

export function plannedSetsAfterStyleChange(loggedWorking: number, style: TrainingStyle): number {
  return Math.max(STYLE_SCHEME[style].sets, loggedWorking);
}

export function overlayStyleOnSlots<T extends StyleSlot>(slots: readonly T[], style: TrainingStyle | null, loggedWorking: (exerciseId: string) => number = () => 0): T[] {
  if (!style) return [...slots];
  return slots.map((slot) => applyStyleToSlot(slot, style, loggedWorking(slot.exerciseId)));
}
