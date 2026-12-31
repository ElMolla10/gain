import type { Muscle } from "../db/library/types";
import { GROUP_OF_MUSCLE } from "../db/library/types";
import type { LibraryExercise } from "../db/programmeRepo";
import { metaOf } from "./exerciseSearch";

export const WORKOUT_FAVORITE_GROUPS = {
  splits: ["push", "pull", "legs", "upper", "lower", "full_body"],
  muscles: ["chest", "back", "shoulders", "arms", "biceps", "triceps", "abs", "forearms", "quads", "hamstrings_glutes"],
  combinations: ["chest_triceps", "back_biceps", "chest_biceps", "back_triceps", "chest_back", "shoulders_arms", "anterior", "posterior"],
} as const;
export type WorkoutFavorite = typeof WORKOUT_FAVORITE_GROUPS[keyof typeof WORKOUT_FAVORITE_GROUPS][number];
export const WORKOUT_FAVORITES = Object.values(WORKOUT_FAVORITE_GROUPS).flat();
export const EXERCISE_FAVORITE_GROUPS = {
  upper: ["chest", "lats", "upper_back", "lower_back", "traps", "front_delts", "side_delts", "rear_delts", "biceps", "triceps", "forearms"],
  lower: ["quads", "hamstrings", "glutes", "calves", "adductors", "abductors"],
  core: ["abs", "obliques"],
} as const satisfies Record<string, readonly Muscle[]>;
export type ExerciseFavorite = typeof EXERCISE_FAVORITE_GROUPS[keyof typeof EXERCISE_FAVORITE_GROUPS][number];
export const EXERCISE_FAVORITES = Object.values(EXERCISE_FAVORITE_GROUPS).flat();

export type WorkoutSource = { kind: "oneOff" | "day"; id: string };
export type Favorites = {
  workouts: Partial<Record<WorkoutFavorite, WorkoutSource>>;
  exercises: Partial<Record<ExerciseFavorite, string>>;
};
export const emptyFavorites = (): Favorites => ({ workouts: {}, exercises: {} });
export const favoriteWorkoutKey = (slot: WorkoutFavorite) => `favorite.workout.${slot}`;
export const favoriteExerciseKey = (slot: ExerciseFavorite) => `favorite.exercise.${slot}`;

export function parseWorkoutSource(raw: string): WorkoutSource | null {
  try {
    const v = JSON.parse(raw);
    return v && (v.kind === "day" || v.kind === "oneOff") && typeof v.id === "string" && v.id.trim() ? { kind: v.kind, id: v.id } : null;
  } catch { return null; }
}

/** Catalogue rows have an exact primary muscle. For custom exercises, use only their existing movement group;
 * the lifter explicitly chooses the finer muscle, not an inferred catalogue classification. */
export function matchesFavoriteMuscle(ex: LibraryExercise, slot: ExerciseFavorite): boolean {
  const m = metaOf(ex);
  return m.muscle !== null ? m.muscle === slot : ex.isCustom && m.group === GROUP_OF_MUSCLE[slot];
}
