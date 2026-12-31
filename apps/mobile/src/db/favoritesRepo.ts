import type { Db } from "./driver";
import type { Repos } from "./repos";
import { EXERCISE_FAVORITES, WORKOUT_FAVORITES, emptyFavorites, favoriteExerciseKey, favoriteWorkoutKey, parseWorkoutSource, type ExerciseFavorite, type WorkoutFavorite, type WorkoutSource } from "../logic/favorites";

export interface FavoriteDay {
  id: string;
  name: string;
  programmeName: string;
  exercises: number;
  sets: number;
  latest: number;
}

/** Local, per-slot settings: no migration, no implicit cloud sync, no copies of saved workouts. */
export function favoritesRepo(db: Db, repos: Pick<Repos, "setSetting">) {
  async function list() {
    const rows = await db.all<{ id: string; value: string }>("SELECT id, value FROM setting WHERE deleted_at IS NULL AND (id LIKE 'favorite.workout.%' OR id LIKE 'favorite.exercise.%')");
    const byKey = new Map(rows.map(r => [r.id, r.value]));
    const data = emptyFavorites();
    for (const slot of WORKOUT_FAVORITES) {
      const source = parseWorkoutSource(byKey.get(favoriteWorkoutKey(slot)) ?? "");
      if (source) data.workouts[slot] = source;
    }
    for (const slot of EXERCISE_FAVORITES) {
      const id = byKey.get(favoriteExerciseKey(slot));
      if (id?.trim()) data.exercises[slot] = id;
    }
    return data;
  }
  async function setWorkout(slot: WorkoutFavorite, value: WorkoutSource | null) {
    if (!WORKOUT_FAVORITES.includes(slot) || (value && !parseWorkoutSource(JSON.stringify(value)))) throw new Error("Invalid favorite");
    await repos.setSetting(favoriteWorkoutKey(slot), value ? JSON.stringify(value) : "");
  }
  async function setExercise(slot: ExerciseFavorite, id: string | null) {
    if (!EXERCISE_FAVORITES.includes(slot) || (id !== null && !id.trim())) throw new Error("Invalid favorite");
    await repos.setSetting(favoriteExerciseKey(slot), id ?? "");
  }
  /** Include the latest live split days and previously selected immutable days, even after a version change.
   * Deleted programs and days never remain startable. Older versions are explicitly labelled in the UI. */
  async function days(pinnedIds: readonly string[] = []): Promise<FavoriteDay[]> {
    const ids = [...new Set(pinnedIds)];
    return db.all<FavoriteDay>(
      `SELECT d.id, d.name, p.name AS programmeName, COUNT(e.id) AS exercises, COALESCE(SUM(e.sets),0) AS sets,
         CASE WHEN v.version = (SELECT MAX(pv.version) FROM programme_version pv WHERE pv.programme_id = p.id AND pv.deleted_at IS NULL) THEN 1 ELSE 0 END AS latest
       FROM programme_day d JOIN programme_version v ON v.id = d.programme_version_id
       JOIN programme p ON p.id = v.programme_id
       JOIN programme_day_exercise e ON e.programme_day_id = d.id AND e.deleted_at IS NULL
       JOIN exercise x ON x.id = e.exercise_id AND x.deleted_at IS NULL
       WHERE p.kind = 'user' AND p.deleted_at IS NULL AND v.deleted_at IS NULL AND d.deleted_at IS NULL
       AND (v.version = (SELECT MAX(pv.version) FROM programme_version pv WHERE pv.programme_id = p.id AND pv.deleted_at IS NULL)${ids.length ? " OR d.id IN (" + ids.map(() => "?").join(",") + ")" : ""})
       GROUP BY d.id HAVING COUNT(e.id) = (SELECT COUNT(*) FROM programme_day_exercise z WHERE z.programme_day_id = d.id AND z.deleted_at IS NULL)
       ORDER BY p.name, d.position, v.version DESC`, ids);
  }
  return { list, setWorkout, setExercise, days };
}
