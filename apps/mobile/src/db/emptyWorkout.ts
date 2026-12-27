/**
 * "Start empty workout": a session with no pre-selected exercises, filled in as the lifter trains.
 *
 * Sessions need a program day (session.programme_day_id is NOT NULL), so empty workouts hang on ONE hidden day, exactly like
 * imported sessions do: a day of the hidden `import_history` program, which is never listed, never active and never planned from.
 * The day is recognised by its position (EMPTY_WORKOUT_DAY_POSITION); imported sessions always hang on the first day (position 0),
 * so the two never mix. No schema change: the program kind CHECK stays as it is, and older builds read these rows as plain
 * sessions of a hidden program.
 *
 * Because the day belongs to no user program:
 *  - finishing an empty workout never moves the program rotation (getNextDay only looks at the active program's days);
 *  - every exercise in it is an "added" exercise (session_exercise.added = 1), the same as one added to a program day.
 */
export const EMPTY_WORKOUT_DAY_POSITION = 1;
/** Stored name of the hidden day (never shown: the UI uses the localized "Empty workout"). */
export const EMPTY_WORKOUT_DAY_NAME = "Empty workout";

/**
 * SQL condition: the session `alias` is an empty workout. `alias` is the SQL alias of the session table in the query.
 */
export const isEmptyWorkoutSql = (alias: string): string =>
  `EXISTS (SELECT 1 FROM programme_day ew_d JOIN programme_version ew_v ON ew_v.id = ew_d.programme_version_id JOIN programme ew_p ON ew_p.id = ew_v.programme_id
            WHERE ew_d.id = ${alias}.programme_day_id AND ew_p.kind = 'import_history' AND ew_d.position = ${EMPTY_WORKOUT_DAY_POSITION})`;
