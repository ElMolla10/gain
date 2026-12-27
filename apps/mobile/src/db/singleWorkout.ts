/**
 * "Create a single workout": a one-day session that is not part of the current split.
 *
 * Sessions need a program day, so these workouts hang on a hidden day of the `import_history` program, the same
 * place empty workouts and imports live. Position 0 is imports, position 1 is empty workouts, position 2 is this
 * one-day session. The day is never listed, never active, and never planned from, so finishing it never moves
 * the program rotation.
 */
export const SINGLE_WORKOUT_DAY_POSITION = 2;
/** Stored name of the hidden day (never shown: the UI uses the localized "Single workout"). */
export const SINGLE_WORKOUT_DAY_NAME = "Single workout";

/** Settings key for the generated prescription of one session. */
export const singleWorkoutPlanKey = (sessionId: string): string => `single_workout_plan:${sessionId}`;

/** Settings key for the saved one-off this session was started from, or auto-saved into after a modified finish. */
export const singleWorkoutSavedKey = (sessionId: string): string => `single_workout_saved:${sessionId}`;

/**
 * SQL condition: the session `alias` is a generated single workout.
 */
export const isSingleWorkoutSql = (alias: string): string =>
  `EXISTS (SELECT 1 FROM programme_day sw_d JOIN programme_version sw_v ON sw_v.id = sw_d.programme_version_id JOIN programme sw_p ON sw_p.id = sw_v.programme_id
            WHERE sw_d.id = ${alias}.programme_day_id AND sw_p.kind = 'import_history' AND sw_d.position = ${SINGLE_WORKOUT_DAY_POSITION})`;

/**
 * SQL condition: the session belongs to no user program day (empty workout or generated single workout).
 * Finish forecasts the rotation's next program day for these, the same way empty workouts already do.
 */
export const isOffProgramWorkoutSql = (alias: string): string =>
  `EXISTS (SELECT 1 FROM programme_day op_d JOIN programme_version op_v ON op_v.id = op_d.programme_version_id JOIN programme op_p ON op_p.id = op_v.programme_id
            WHERE op_d.id = ${alias}.programme_day_id AND op_p.kind = 'import_history' AND op_d.position IN (1, ${SINGLE_WORKOUT_DAY_POSITION}))`;
