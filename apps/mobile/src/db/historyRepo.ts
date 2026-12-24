import { evaluateAchievements } from "@gain/engine";
import { loadAchievementSessions } from "./achievementRepo";
import { consistencyProgress, personalMilestone } from "../logic/personalProgress";
import { findSpec, weekStartOf, isTimedMeasure, liftTrend, MAX_METRES, MAX_PLAUSIBLE_REPS, MAX_SECONDS, timedTrend, type HistorySession, type Measure, type LiftTrend, type LoggedSet, type OutlierStatus, type SetupType } from "@gain/engine";
import { syncAchievements } from "./achievementRepo";
import { checkOutlier, checkTimedOutlier, type GymLoadSpec, type LineIdentity } from "@gain/engine";
import { gridFor } from "./exerciseGrid";
import { kindPatch } from "../logic/workoutRows";
import type { Db, Deps } from "./driver";
import { asSessionFeel, type SessionFeel } from "./sessionFeel";
import { hasLoggedSets } from "./sessionSql";
import { isEmptyWorkoutSql } from "./emptyWorkout";
import { isSingleWorkoutSql } from "./singleWorkout";
import type { FinishRepo } from "./finishRepo";
import type { Repos } from "./repos";

export class HistoryInvalid extends Error {
  constructor(public readonly code: "reps" | "load" | "rir" | "missing" | "duration" | "distance" | "exercise" | "duplicate") {
    super(`Cannot save that set: ${code}`);
  }
}

export interface SessionListItem {
  id: string;
  dayName: string;
  gymName: string;
  finishedAt: number;
  /** When the workout was started (null when unknown, e.g. imported). */
  startedAt: number | null;
  /** Accumulated paused milliseconds; subtracted from wall time for the shown duration. */
  pausedMs: number;
  exercises: number;
  workingSets: number;
  imported: boolean;
  /** Started with "Start empty workout" (no program day). */
  empty?: boolean;
  /** Started with "Create a single workout" (no program day). */
  single?: boolean;
  /** This workout set a weight record on at least one lift (the same rule as the strength achievements). */
  pr: boolean;
}
export interface HistorySetRow {
  id: string;
  load: number;
  reps: number;
  /** Seconds held (time exercises) or metres carried (distance exercises); null for reps exercises. */
  durationS: number | null;
  distanceM: number | null;
  rir: number | null;
  warmup: boolean;
  tags: string[];
  outlierStatus: OutlierStatus;
}
/**
 * An exercise added to a finished workout that has no set yet. It is kept as a session_exercise row marked with this note, so it
 * survives leaving the screen and syncs like any other row. The first set logged on it clears the marker.
 */
export const HISTORY_PENDING_NOTE = "history_pending";
/**
 * Marks a session_exercise row whose position was set by reordering a FINISHED workout. Only then does the session detail
 * follow those positions: positions written while the workout was live keep today's behaviour (order of first logged set).
 * It is stored as a NEGATIVE position (-1, -2, ...): positions written while the workout was live are always positive, and the
 * superset group is left alone.
 */
export const isHistoryOrder = (position: number | null): boolean => position !== null && position < 0;

export interface HistoryExercise {
  exerciseId: string;
  nameEn: string;
  nameAr: string;
  setup: SetupType;
  measure: Measure;
  sets: HistorySetRow[];
  /** The note written for this exercise during the workout (never the internal pending marker). */
  note?: string;
}

export interface SessionDetail {
  id: string;
  dayName: string;
  gymName: string;
  finishedAt: number;
  /** Null if an import has no reliable start time. */
  startedAt: number | null;
  pausedMs: number;
  imported: boolean;
  /** Started with "Start empty workout" (no program day). */
  empty?: boolean;
  /** Started with "Create a single workout" (no program day). */
  single?: boolean;
  /** The Finish "Session Perception" answer, if one was given. */
  feel?: SessionFeel | null;
  exercises: HistoryExercise[];
}
export interface LiftItem {
  lineId: string;
  exerciseId: string;
  nameEn: string;
  nameAr: string;
  gymName: string;
  gymId: string;
  setup: SetupType;
  measure: Measure;
  sessions: number;
  lastAt: number;
  hasImported: boolean;
  /** How many setups this exercise has lines for (the setup is only worth naming when there are several). */
  setups?: number;
  /** The latest top set (reps lines only) and the trend direction, from the engine's one trend measure. */
  latest?: { load: number; reps: number } | null;
  direction?: LiftTrend["direction"] | null;
}

export const MAX_LOAD_KG = 2000;

/** Past sessions, per-lift trends, and correcting a logged set. Reads finished sessions only; edits resync planned targets. */
export function createHistoryRepo(db: Db, deps: Deps, repos: Repos, finish: FinishRepo, hooks: { afterSingleWorkoutEdit?: (sessionId: string) => Promise<void> } = {}) {
  const { now } = deps;

  async function listSessions(limit = 30, offset = 0): Promise<SessionListItem[]> {
    const rows = await db.all<{ id: string; day_name: string; gym_name: string; finished_at: number; started_at: number | null; paused_ms: number; imported: number; exercises: number; sets: number; empty_workout: number; single_workout: number }>(
      `SELECT s.id, d.name AS day_name, g.name AS gym_name, s.finished_at, s.started_at, s.paused_ms, (s.import_key IS NOT NULL) AS imported, ${isEmptyWorkoutSql("s")} AS empty_workout, ${isSingleWorkoutSql("s")} AS single_workout,
              (SELECT COUNT(DISTINCT ws.exercise_id) FROM workout_set ws WHERE ws.session_id = s.id AND ws.deleted_at IS NULL) AS exercises,
              (SELECT COUNT(*) FROM workout_set ws WHERE ws.session_id = s.id AND ws.deleted_at IS NULL AND ws.is_warmup = 0) AS sets
         FROM session s JOIN programme_day d ON d.id = s.programme_day_id JOIN gym g ON g.id = s.gym_id
        WHERE s.status = 'finished' AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL AND ${hasLoggedSets("s")}
        ORDER BY s.finished_at DESC, s.rowid DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    );
    const records = new Set((await getStrengthBreakthroughs()).map((b) => b.sessionId));
    return rows.map((r) => ({ id: r.id, dayName: r.day_name, gymName: r.gym_name, finishedAt: r.finished_at, startedAt: r.started_at, pausedMs: r.paused_ms ?? 0, exercises: r.exercises, workingSets: r.sets, imported: r.imported === 1, empty: Number(r.empty_workout) === 1, single: Number(r.single_workout) === 1, pr: records.has(r.id) }));
  }

  /** Only days with trusted working sets qualify. Read all history, without the History screen's pagination limit. */
  async function trustedTrainingSessions(at: number) {
    return db.all<{ finishedAt: number }>(
      `SELECT s.finished_at AS finishedAt FROM session s
       WHERE s.status = 'finished' AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL
         AND s.finished_at <= ?
         AND EXISTS (
           SELECT 1 FROM workout_set ws JOIN exercise e ON e.id = ws.exercise_id
           WHERE ws.session_id = s.id AND ws.deleted_at IS NULL AND ws.is_warmup = 0
             AND ws.outlier_status NOT IN ('unconfirmed', 'rejected')
             AND NOT EXISTS (SELECT 1 FROM json_each(ws.tags_json) WHERE value = 'drop')
             AND CASE e.measure WHEN 'time' THEN ws.duration_s > 0 WHEN 'distance' THEN ws.distance_m > 0 ELSE ws.reps > 0 END
         )`, [at],
    );
  }

  async function getAchievementDays(at = now()): Promise<number[]> {
    return (await trustedTrainingSessions(at)).map(row => row.finishedAt);
  }

  async function getPersonalProgress(at = now()) {
    const sessions = await trustedTrainingSessions(at);
    const rawGoal = await repos.getSetting("days_per_week");
    const rawStart = await repos.getSetting("week_starts_on");
    const start = rawStart === null || rawStart === "" ? 1 : Number(rawStart);
    const startsOn = Number.isInteger(start) && start >= 0 && start <= 6 ? start : 1;
    const active = await repos.getLatestProgrammeVersion();
    const short = active ? await db.get<{ days: number; week_start: string }>(
      "SELECT days, week_start FROM short_week WHERE status = 'active' AND short_version_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1", [active.versionId],
    ) : null;
    const weekStart = weekStartOf(at - new Date(at).getTimezoneOffset() * 60_000, startsOn);
    const goal = short?.week_start === weekStart ? short.days : rawGoal === null || rawGoal === "" ? null : Number(rawGoal);
    return consistencyProgress(sessions, at, goal, startsOn);
  }

  /** A saved lift goal earns a badge only after a trusted set reaches both its load and reps during that goal's lifetime. */
  async function getReachedWeightGoals(at = now()) {
    return db.all<{ id: string; exerciseId: string; nameEn: string; nameAr: string; load: number; reps: number; reachedAt: number }>(
      `SELECT g.id, g.exercise_id AS exerciseId, e.name_en AS nameEn, e.name_ar AS nameAr,
              g.target_load AS load, g.target_reps AS reps, MIN(s.finished_at) AS reachedAt
         FROM goal g JOIN exercise e ON e.id = g.exercise_id
         JOIN workout_set ws ON ws.exercise_id = g.exercise_id
         JOIN session s ON s.id = ws.session_id
        WHERE g.kind = 'lift' AND g.target_load IS NOT NULL AND g.target_reps IS NOT NULL
          AND s.status = 'finished' AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL
          AND s.finished_at >= g.created_at AND s.finished_at <= ?
          AND (g.deleted_at IS NULL OR s.finished_at <= g.deleted_at)
          AND ws.deleted_at IS NULL AND ws.is_warmup = 0
          AND ws.outlier_status NOT IN ('unconfirmed', 'rejected')
          AND NOT EXISTS (SELECT 1 FROM json_each(ws.tags_json) WHERE value = 'drop')
          AND ws.load >= g.target_load AND ws.reps >= g.target_reps
        GROUP BY g.id ORDER BY reachedAt DESC`, [at],
    );
  }

  /** Recomputed from trusted saved sets. Corrections, exclusions and deleted workouts update achievements automatically. */
  async function getStrengthBreakthroughs(at = now()) {
    const events = evaluateAchievements((await loadAchievementSessions(db)).filter(s => s.finishedAtUtc <= at)).earned.filter(e => e.badgeId === "strength_pr_v2");
    const info = await db.all<{ lineId: string; exerciseId: string; nameEn: string; nameAr: string; setup: string }>(
      "SELECT l.id AS lineId, e.id AS exerciseId, e.name_en AS nameEn, e.name_ar AS nameAr, l.setup FROM exercise_line l JOIN exercise e ON e.id = l.exercise_id WHERE l.deleted_at IS NULL",
    );
    return events.flatMap(event => {
      const e = event.evidence;
      if (e.kind !== "strength_pr") return [];
      const line = info.find(l => l.exerciseId === e.identity.exerciseId && l.setup === e.identity.setup);
      return line ? [{ ...line, at: event.earnedAtUtc, load: e.newBest.load, previous: e.previousBest.load, assisted: e.identity.setup === "assisted", sessionId: event.primarySessionId }] : [];
    }).reverse();
  }

  async function countSessions(): Promise<number> {
    return (await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM session s WHERE s.status = 'finished' AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL AND ${hasLoggedSets("s")}`))!.n;
  }

  async function getSession(id: string): Promise<SessionDetail | null> {
    const s = await db.get<{ id: string; day_name: string; gym_name: string; finished_at: number; started_at: number | null; paused_ms: number; imported: number; feel: string | null; empty_workout: number; single_workout: number }>(
      `SELECT s.id, d.name AS day_name, g.name AS gym_name, s.finished_at, s.started_at, s.paused_ms, (s.import_key IS NOT NULL) AS imported, ${isEmptyWorkoutSql("s")} AS empty_workout, ${isSingleWorkoutSql("s")} AS single_workout, s.feel
         FROM session s JOIN programme_day d ON d.id = s.programme_day_id JOIN gym g ON g.id = s.gym_id
        WHERE s.id = ? AND s.status = 'finished' AND s.deleted_at IS NULL AND ${hasLoggedSets("s")}`,
      [id],
    );
    if (!s) return null;
    const rows = await db.all<{
      id: string; exercise_id: string; name_en: string; name_ar: string; setup: SetupType; measure: Measure; load: number; reps: number; duration_s: number | null; distance_m: number | null; rir: number | null;
      is_warmup: number; tags_json: string; outlier_status: OutlierStatus;
    }>(
      `SELECT ws.id, ws.exercise_id, e.name_en, e.name_ar, l.setup, e.measure, ws.load, ws.reps, ws.duration_s, ws.distance_m, ws.rir, ws.is_warmup, ws.tags_json, ws.outlier_status
         FROM workout_set ws JOIN exercise e ON e.id = ws.exercise_id JOIN exercise_line l ON l.id = ws.line_id
        WHERE ws.session_id = ? AND ws.deleted_at IS NULL ORDER BY ws.created_at, ws.position, ws.rowid`,
      [id],
    );
    const exercises: SessionDetail["exercises"] = [];
    for (const r of rows) {
      let ex = exercises.find((e) => e.exerciseId === r.exercise_id);
      if (!ex) {
        ex = { exerciseId: r.exercise_id, nameEn: r.name_en, nameAr: r.name_ar, setup: r.setup, measure: r.measure, sets: [] };
        exercises.push(ex);
      }
      ex.sets.push({ id: r.id, load: r.load, reps: r.reps, durationS: r.duration_s, distanceM: r.distance_m, rir: r.rir, warmup: r.is_warmup === 1, tags: JSON.parse(r.tags_json) as string[], outlierStatus: r.outlier_status });
    }
    // Exercises added after the workout was finished, before their first set is logged (in the order they were added).
    const pending = await db.all<{ exercise_id: string; name_en: string; name_ar: string; setup: SetupType; measure: Measure }>(
      `SELECT se.slot_exercise_id AS exercise_id, e.name_en, e.name_ar, e.setup, e.measure
         FROM session_exercise se JOIN exercise e ON e.id = se.slot_exercise_id
        WHERE se.session_id = ? AND se.deleted_at IS NULL AND (se.note = ? OR substr(se.note, 1, ?) = ?) AND e.deleted_at IS NULL
        ORDER BY se.updated_at, se.rowid`,
      [id, HISTORY_PENDING_NOTE, HISTORY_PENDING_NOTE.length + 1, HISTORY_PENDING_NOTE + "\n"],
    );
    for (const r of pending) {
      if (!exercises.some((e) => e.exerciseId === r.exercise_id)) {
        exercises.push({ exerciseId: r.exercise_id, nameEn: r.name_en, nameAr: r.name_ar, setup: r.setup, measure: r.measure, sets: [] });
      }
    }
    const state = await db.all<{ slot: string; replaced_by: string | null; note: string | null; position: number | null; superset_group: string | null }>(
      "SELECT slot_exercise_id AS slot, replaced_by, note, position, superset_group FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL",
      [id],
    );
    const shownId = (r: { slot: string; replaced_by: string | null }) => r.replaced_by ?? r.slot;
    if (state.some((r) => isHistoryOrder(r.position))) {
      const pos = new Map<string, number>();
      for (const r of state) if (isHistoryOrder(r.position)) pos.set(shownId(r), -r.position!);
      const rank = (e: HistoryExercise) => pos.get(e.exerciseId) ?? Number.MAX_SAFE_INTEGER;
      exercises.splice(0, exercises.length, ...exercises.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map((x) => x.e));
    }
    for (const e of exercises) {
      const row = state.find((r) => shownId(r) === e.exerciseId) ?? state.find((r) => r.slot === e.exerciseId);
      e.note = row ? (withoutMarker(row.note) ?? "") : "";
    }
    return { id: s.id, dayName: s.day_name, gymName: s.gym_name, finishedAt: s.finished_at, startedAt: s.started_at, pausedMs: s.paused_ms ?? 0, imported: s.imported === 1, empty: Number(s.empty_workout) === 1, single: Number(s.single_workout) === 1, feel: asSessionFeel(s.feel), exercises };
  }

  /** Every exercise + gym + setup line that has at least one finished working set. Lines are never merged. */
  async function baseLifts(): Promise<LiftItem[]> {
    const rows = await db.all<{ line_id: string; exercise_id: string; name_en: string; name_ar: string; gym_id: string; gym_name: string; setup: SetupType; measure: Measure; sessions: number; last_at: number; imported: number }>(
      `SELECT l.id AS line_id, e.id AS exercise_id, e.name_en, e.name_ar, g.id AS gym_id, g.name AS gym_name, l.setup, e.measure,
              COUNT(DISTINCT s.id) AS sessions, MAX(s.finished_at) AS last_at, MAX(s.import_key IS NOT NULL) AS imported
         FROM exercise_line l JOIN exercise e ON e.id = l.exercise_id JOIN gym g ON g.id = l.gym_id
         JOIN workout_set ws ON ws.line_id = l.id AND ws.deleted_at IS NULL AND ws.is_warmup = 0
         JOIN session s ON s.id = ws.session_id AND s.status = 'finished' AND s.deleted_at IS NULL
        WHERE l.deleted_at IS NULL GROUP BY l.id ORDER BY last_at DESC`,
    );
    const setups = new Map<string, Set<SetupType>>();
    for (const r of rows) setups.set(r.exercise_id, (setups.get(r.exercise_id) ?? new Set()).add(r.setup));
    return rows.map((r) => ({
      lineId: r.line_id, exerciseId: r.exercise_id, nameEn: r.name_en, nameAr: r.name_ar, gymId: r.gym_id, gymName: r.gym_name, setup: r.setup, measure: r.measure,
      sessions: r.sessions, lastAt: r.last_at, hasImported: r.imported === 1, setups: setups.get(r.exercise_id)?.size ?? 1, latest: null, direction: null,
    }));
  }

  /** Finished sets of the given lines, grouped per line and session in time order (the engine's trend input). */
  async function lineSessions(lineIds: readonly string[] | null): Promise<Map<string, { sessions: HistorySession[]; imported: Set<number> }>> {
    const rows = await db.all<{ line_id: string; sid: string; finished_at: number; imported: number; load: number; reps: number; duration_s: number | null; distance_m: number | null; rir: number | null; is_warmup: number; tags_json: string; outlier_status: OutlierStatus }>(
      `SELECT ws.line_id, s.id AS sid, s.finished_at, (s.import_key IS NOT NULL) AS imported, ws.load, ws.reps, ws.duration_s, ws.distance_m, ws.rir, ws.is_warmup, ws.tags_json, ws.outlier_status
         FROM workout_set ws JOIN session s ON s.id = ws.session_id
        WHERE ${lineIds ? `ws.line_id IN (${lineIds.map(() => "?").join(",")}) AND` : ""} s.status = 'finished' AND ws.deleted_at IS NULL AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL
        ORDER BY s.finished_at, ws.position`,
      lineIds ? [...lineIds] : [],
    );
    const out = new Map<string, { sessions: HistorySession[]; imported: Set<number>; bySession: Map<string, HistorySession> }>();
    for (const r of rows) {
      let g = out.get(r.line_id);
      if (!g) out.set(r.line_id, (g = { sessions: [], imported: new Set(), bySession: new Map() }));
      let h = g.bySession.get(r.sid);
      if (!h) {
        h = { line: { exerciseId: "", gymId: "", setup: "free" }, performedAt: new Date(r.finished_at).toISOString(), sets: [] };
        g.bySession.set(r.sid, h);
        g.sessions.push(h);
        if (r.imported === 1) g.imported.add(r.finished_at);
      }
      const set: LoggedSet = { load: r.load, reps: r.reps, ...(r.duration_s !== null ? { durationS: r.duration_s } : {}), ...(r.distance_m !== null ? { distanceM: r.distance_m } : {}), rir: r.rir, warmup: r.is_warmup === 1, tags: JSON.parse(r.tags_json) as string[], outlierStatus: r.outlier_status };
      h.sets.push(set);
    }
    return out;
  }

  /** The lift list with each line's latest top set and trend direction (one extra read for all lines). */
  async function listLifts(): Promise<LiftItem[]> {
    const lifts = await baseLifts();
    if (lifts.length === 0) return lifts;
    const groups = await lineSessions(null);
    return lifts.map((lift) => {
      const g = groups.get(lift.lineId);
      if (!g || isTimedMeasure(lift.measure)) return lift;
      const line = { exerciseId: lift.exerciseId, gymId: "", setup: lift.setup };
      const trend = liftTrend(g.sessions.map((h) => ({ ...h, line })), lift.setup, g.imported);
      return { ...lift, latest: trend.latest ? { load: trend.latest.load, reps: trend.latest.reps } : null, direction: trend.direction };
    });
  }

  async function getLiftTrend(lineId: string): Promise<{ lift: LiftItem; sessions: HistorySession[]; trend: LiftTrend } | null> {
    const lift = (await baseLifts()).find((l) => l.lineId === lineId);
    if (!lift) return null;
    const rows = await db.all<{ set_id: string; sid: string; finished_at: number; imported: number; load: number; reps: number; duration_s: number | null; distance_m: number | null; rir: number | null; is_warmup: number; tags_json: string; outlier_status: OutlierStatus }>(
      `SELECT ws.id AS set_id, s.id AS sid, s.finished_at, (s.import_key IS NOT NULL) AS imported, ws.load, ws.reps, ws.duration_s, ws.distance_m, ws.rir, ws.is_warmup, ws.tags_json, ws.outlier_status
         FROM workout_set ws JOIN session s ON s.id = ws.session_id
        WHERE ws.line_id = ? AND s.status = 'finished' AND ws.deleted_at IS NULL AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL
        ORDER BY s.finished_at, ws.position`,
      [lineId],
    );
    const line = { exerciseId: lift.exerciseId, gymId: "", setup: lift.setup };
    const bySession = new Map<string, HistorySession>();
    const imported = new Set<number>();
    for (const r of rows) {
      let h = bySession.get(r.sid);
      if (!h) {
        h = { line, performedAt: new Date(r.finished_at).toISOString(), sets: [] };
        bySession.set(r.sid, h);
        if (r.imported === 1) imported.add(r.finished_at);
      }
      const set: LoggedSet = { id: r.set_id, load: r.load, reps: r.reps, ...(r.duration_s !== null ? { durationS: r.duration_s } : {}), ...(r.distance_m !== null ? { distanceM: r.distance_m } : {}), rir: r.rir, warmup: r.is_warmup === 1, tags: JSON.parse(r.tags_json) as string[], outlierStatus: r.outlier_status };
      h.sets.push(set);
    }
    const sessions = [...bySession.values()];
    return {
      lift,
      sessions,
      trend: isTimedMeasure(lift.measure) ? timedTrend(sessions, lift.setup, lift.measure, imported) : liftTrend(sessions, lift.setup, imported),
    };
  }

  /** The same monthly goal as the workout logger, using finished sets on this exact exercise/gym/setup line. */
  async function getLiftGoal(lineId: string) {
    const line = await db.get<{ exercise_id: string; gym_id: string; setup: SetupType; measure: Measure }>(
      `SELECT l.exercise_id, l.gym_id, l.setup, e.measure FROM exercise_line l
       JOIN exercise e ON e.id = l.exercise_id WHERE l.id = ? AND l.deleted_at IS NULL`, [lineId]);
    if (!line || line.setup === "assisted") return null;
    const rows = await db.all<{ sid: string; finished_at: number; load: number; reps: number; duration_s: number | null; distance_m: number | null; is_warmup: number; tags_json: string; outlier_status: OutlierStatus }>(
      `SELECT s.id AS sid, s.finished_at, ws.load, ws.reps, ws.duration_s, ws.distance_m,
              ws.is_warmup, ws.tags_json, ws.outlier_status
         FROM workout_set ws JOIN session s ON s.id = ws.session_id
        WHERE ws.line_id = ? AND s.status = 'finished' AND s.deleted_at IS NULL
          AND ws.deleted_at IS NULL AND s.finished_at IS NOT NULL
        ORDER BY s.finished_at, ws.position`, [lineId]);
    const bySession = new Map<string, { performedAt: string; sets: LoggedSet[] }>();
    for (const r of rows) {
      let session = bySession.get(r.sid);
      if (!session) {
        session = { performedAt: new Date(r.finished_at).toISOString(), sets: [] };
        bySession.set(r.sid, session);
      }
      session.sets.push({ load: r.load, reps: r.reps,
        ...(r.duration_s !== null ? { durationS: r.duration_s } : {}),
        ...(r.distance_m !== null ? { distanceM: r.distance_m } : {}),
        warmup: r.is_warmup === 1, tags: JSON.parse(r.tags_json) as string[], outlierStatus: r.outlier_status });
    }
    const gym = await repos.loadGymFingerprint(line.gym_id);
    const exerciseLoads = await repos.getExerciseLoads(line.exercise_id);
    const spec = exerciseLoads
      ? ((await repos.getLineLoads(line.exercise_id, line.gym_id, line.setup)) ?? exerciseLoads.spec ?? findSpec(gym, exerciseLoads.equipment))
      : null;
    const active = await repos.getLatestProgrammeVersion();
    const day = active ? await db.get<{ id: string }>(
      `SELECT d.id FROM programme_day d JOIN programme_day_exercise pde ON pde.programme_day_id = d.id
        WHERE d.programme_version_id = ? AND pde.exercise_id = ?
          AND d.deleted_at IS NULL AND pde.deleted_at IS NULL LIMIT 1`,
      [active.versionId, line.exercise_id]) : null;
    // Use the same resolved rep ceiling as the logger, including the lifter's GAIN-ceilings setting.
    const exercise = day ? (await repos.listDayExercises(day.id)).find(e => e.exerciseId === line.exercise_id) : null;
    return personalMilestone([...bySession.values()], [], spec, line.measure, exercise?.repMin ?? 6, exercise?.repMax ?? 12, now());
  }

  async function resync(): Promise<void> {
    const active = await repos.getActiveGymId();
    if (active) await finish.refreshPlannedSessions(active);
  }

  async function afterHistoryChange(sessionId?: string): Promise<void> {
    await resync();
    const raw = await repos.getSetting("week_starts_on");
    const v = raw === null || raw === "" ? Number.NaN : Number(raw);
    const startsOn = Number.isInteger(v) && v >= 0 && v <= 6 ? v : 1;
    await syncAchievements(db, deps, { weekStartsOn: startsOn, backfill: false });
    if (sessionId && hooks.afterSingleWorkoutEdit) await hooks.afterSingleWorkoutEdit(sessionId);
  }

  async function markShownRemoved(sessionId: string, exerciseId: string): Promise<void> {
    const t = now();
    const rows = await db.all<{ id: string; slot: string; replaced_by: string | null }>(
      "SELECT id, slot_exercise_id AS slot, replaced_by FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL",
      [sessionId],
    );
    const row = rows.find((r) => (r.replaced_by ?? r.slot) === exerciseId);
    if (row) await db.run("UPDATE session_exercise SET removed = 1, updated_at = ? WHERE id = ?", [t, row.id]);
  }

  async function markShownSwapped(sessionId: string, exerciseId: string, withExerciseId: string): Promise<void> {
    const t = now();
    const rows = await db.all<{ id: string; slot: string; replaced_by: string | null }>(
      "SELECT id, slot_exercise_id AS slot, replaced_by FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL",
      [sessionId],
    );
    const row = rows.find((r) => (r.replaced_by ?? r.slot) === exerciseId);
    if (row) await db.run("UPDATE session_exercise SET replaced_by = ?, removed = 0, updated_at = ? WHERE id = ?", [withExerciseId, t, row.id]);
  }

  async function syncSetCapFromLogged(sessionId: string, exerciseId: string): Promise<void> {
    const n = await db.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM workout_set WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL AND is_warmup = 0",
      [sessionId, exerciseId],
    );
    const count = Number(n?.n ?? 0);
    if (count < 1) return;
    const rows = await db.all<{ id: string; slot: string; replaced_by: string | null }>(
      "SELECT id, slot_exercise_id AS slot, replaced_by FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL",
      [sessionId],
    );
    const row = rows.find((r) => (r.replaced_by ?? r.slot) === exerciseId);
    if (row) await db.run("UPDATE session_exercise SET set_cap = ?, updated_at = ? WHERE id = ?", [count, now(), row.id]);
  }

  /**
   * Correct a logged set. A set that was waiting on an outlier confirm becomes confirmed (the lifter looked at it and set
   * the value). Planned sessions are re-proposed from the corrected history; kept accepted / edited choices stay.
   */
  async function updateSet(setId: string, v: { load: number; reps: number; rir: number | null; durationS?: number | null; distanceM?: number | null }): Promise<void> {
    const row = await db.get<{ id: string; measure: Measure }>(
      "SELECT ws.id, e.measure FROM workout_set ws JOIN session s ON s.id = ws.session_id JOIN exercise e ON e.id = ws.exercise_id WHERE ws.id = ? AND ws.deleted_at IS NULL AND s.status = 'finished' AND s.deleted_at IS NULL",
      [setId],
    );
    if (!row) throw new HistoryInvalid("missing");
    let durationS: number | null = null;
    let distanceM: number | null = null;
    let reps = v.reps;
    let rir = v.rir;
    if (row.measure === "time") {
      if (typeof v.durationS !== "number" || !Number.isInteger(v.durationS) || v.durationS < 1 || v.durationS > MAX_SECONDS) throw new HistoryInvalid("duration");
      durationS = v.durationS;
      reps = 1;
      rir = null;
    } else if (row.measure === "distance") {
      if (typeof v.distanceM !== "number" || !Number.isFinite(v.distanceM) || v.distanceM <= 0 || v.distanceM > MAX_METRES) throw new HistoryInvalid("distance");
      distanceM = v.distanceM;
      reps = 1;
      rir = null;
    } else if (!Number.isInteger(reps) || reps < 1 || reps > MAX_PLAUSIBLE_REPS) throw new HistoryInvalid("reps");
    if (!Number.isFinite(v.load) || v.load < 0 || v.load > MAX_LOAD_KG) throw new HistoryInvalid("load");
    if (rir !== null && !(Number.isFinite(rir) && rir >= 0 && rir <= 10)) throw new HistoryInvalid("rir");
    const t = now();
    await db.run(
      "UPDATE workout_set SET load = ?, reps = ?, duration_s = ?, distance_m = ?, rir = ?, outlier_status = CASE WHEN outlier_status = 'unconfirmed' THEN 'confirmed' ELSE outlier_status END, updated_at = ? WHERE id = ?",
      [v.load, reps, durationS, distanceM, rir, t, setId],
    );
    await afterHistoryChange();
  }

  /**
   * Delete an entire FINISHED workout in a single SQLite transaction.
   * Tombstone the session, every logged set, any per-exercise state, and targets/decision logs
   * bound to it. These updates propagate to opt-in sync; ML evaluation triggers invalidate
   * predictions tied to removed sets/session. Never touch an in-progress or planned workout.
   */
  async function deleteWorkout(sessionId: string): Promise<void> {
    await db.transaction(async () => {
      const session = await db.get<{ status: string }>(
        "SELECT status FROM session WHERE id = ? AND deleted_at IS NULL",
        [sessionId],
      );
      if (!session || session.status !== "finished") throw new HistoryInvalid("missing");
      const t = now();
      await db.run(
        "UPDATE decision_log SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND target_id IN (SELECT id FROM target WHERE session_id = ?)",
        [t, t, sessionId],
      );
      await db.run(
        "UPDATE target SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL",
        [t, t, sessionId],
      );
      await db.run(
        "UPDATE session_exercise SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL",
        [t, t, sessionId],
      );
      await db.run(
        "UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL",
        [t, t, sessionId],
      );
      // Last so a session-level ML prediction invalidation covers any still-pending forecasts.
      await db.run(
        "UPDATE session SET deleted_at = ?, updated_at = ? WHERE id = ? AND status = 'finished' AND deleted_at IS NULL",
        [t, t, sessionId],
      );
    });
    // Planned workout targets must no longer include data from the deleted workout.
    await afterHistoryChange();
  }

  /** Remove a logged set from a finished session (soft delete, kept for sync). */
  async function removeSet(setId: string): Promise<void> {
    const t = now();
    const row = await db.get<{ session_id: string; exercise_id: string }>(
      "SELECT session_id, exercise_id FROM workout_set WHERE id = ? AND deleted_at IS NULL AND session_id IN (SELECT id FROM session WHERE status = 'finished' AND deleted_at IS NULL)",
      [setId],
    );
    if (!row) throw new HistoryInvalid("missing");
    const r = await db.run(
      "UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL AND session_id IN (SELECT id FROM session WHERE status = 'finished' AND deleted_at IS NULL)",
      [t, t, setId],
    );
    if (r.changes === 0) throw new HistoryInvalid("missing");
    await syncSetCapFromLogged(row.session_id, row.exercise_id);
    await afterHistoryChange(row.session_id);
  }

  /** The exercise + gym + setup line, created on first use (same rule as the logger). */
  async function ensureLine(exerciseId: string, gymId: string, setup: SetupType): Promise<string> {
    const existing = await db.get<{ id: string }>(
      "SELECT id FROM exercise_line WHERE exercise_id = ? AND gym_id = ? AND setup = ? AND deleted_at IS NULL",
      [exerciseId, gymId, setup],
    );
    if (existing) return existing.id;
    const id = deps.newId();
    const t = now();
    await db.run("INSERT INTO exercise_line (id, exercise_id, gym_id, setup, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [id, exerciseId, gymId, setup, t, t]);
    return id;
  }

  /** The session_exercise row that holds this exercise's note / order in the session (slot, or the slot it was swapped in for). */
  async function stateRowFor(sessionId: string, exerciseId: string): Promise<{ id: string; note: string | null } | null> {
    return db.get<{ id: string; note: string | null }>(
      "SELECT id, note FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL AND COALESCE(replaced_by, slot_exercise_id) = ? ORDER BY replaced_by IS NULL LIMIT 1",
      [sessionId, exerciseId],
    );
  }

  /** Change a logged set's type after the workout: working, warm-up, drop or failure. Load, reps and RIR are untouched. */
  async function setFinishedSetKind(setId: string, kind: "normal" | "warmup" | "drop" | "failure"): Promise<void> {
    const row = await db.get<{ tags_json: string }>(
      "SELECT ws.tags_json FROM workout_set ws JOIN session s ON s.id = ws.session_id WHERE ws.id = ? AND ws.deleted_at IS NULL AND s.status = 'finished' AND s.deleted_at IS NULL",
      [setId],
    );
    if (!row) throw new HistoryInvalid("missing");
    const patch = kindPatch(kind, JSON.parse(row.tags_json) as string[]);
    await db.run("UPDATE workout_set SET is_warmup = ?, tags_json = ?, updated_at = ? WHERE id = ?", [patch.warmup ? 1 : 0, JSON.stringify(patch.tags), now(), setId]);
    await afterHistoryChange();
  }

  /**
   * Swap an exercise of a finished workout for another one: its logged sets move to the new exercise (and its line in this
   * gym), keeping load, reps, RIR, type and order. The program is not changed. Refused if the new exercise is already shown.
   */
  async function swapExerciseInFinished(sessionId: string, exerciseId: string, withExerciseId: string): Promise<void> {
    await db.transaction(async () => {
      const session = await finishedSession(sessionId);
      if (withExerciseId === exerciseId) return;
      const ex = await db.get<{ setup: SetupType }>("SELECT setup FROM exercise WHERE id = ? AND deleted_at IS NULL", [withExerciseId]);
      if (!ex) throw new HistoryInvalid("exercise");
      const taken = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM workout_set WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL", [sessionId, withExerciseId]);
      const pendingThere = await db.get<{ note: string | null }>(
        "SELECT note FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ? AND deleted_at IS NULL",
        [sessionId, withExerciseId],
      );
      if ((taken?.n ?? 0) > 0 || pendingThere?.note === HISTORY_PENDING_NOTE || pendingThere?.note?.startsWith(pendingPrefix)) throw new HistoryInvalid("duplicate");
      const t = now();
      const sets = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM workout_set WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL", [sessionId, exerciseId]);
      if ((sets?.n ?? 0) > 0) {
        const lineId = await ensureLine(withExerciseId, session.gym_id, ex.setup);
        await db.run(
          "UPDATE workout_set SET exercise_id = ?, line_id = ?, updated_at = ? WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL",
          [withExerciseId, lineId, t, sessionId, exerciseId],
        );
      }
      // Pending marker moves with the exercise; the old exercise's row loses it.
      const oldRow = await db.get<{ id: string; note: string | null }>(
        "SELECT id, note FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ? AND deleted_at IS NULL",
        [sessionId, exerciseId],
      );
      const wasPending = !!oldRow && (oldRow.note === HISTORY_PENDING_NOTE || !!oldRow.note?.startsWith(pendingPrefix));
      if (wasPending) await clearPending(sessionId, exerciseId, t);
      if ((sets?.n ?? 0) === 0) {
        const target = await db.get<{ id: string; note: string | null }>(
          "SELECT id, note FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ? AND deleted_at IS NULL",
          [sessionId, withExerciseId],
        );
        if (target) {
          const own = withoutMarker(target.note);
          await db.run("UPDATE session_exercise SET note = ?, removed = 0, updated_at = ? WHERE id = ?", [own ? pendingPrefix + own : HISTORY_PENDING_NOTE, t, target.id]);
        } else {
          const pos = await db.get<{ p: number | null }>("SELECT MAX(position) AS p FROM session_exercise WHERE session_id = ?", [sessionId]);
          await db.run(
            "INSERT INTO session_exercise (id, session_id, slot_exercise_id, removed, added, position, note, created_at, updated_at) VALUES (?, ?, ?, 0, 1, ?, ?, ?, ?)",
            [deps.newId(), sessionId, withExerciseId, (pos?.p ?? 0) + 1, HISTORY_PENDING_NOTE, t, t],
          );
        }
      }
      // Keep a reordered position with the exercise that is now shown.
      if (oldRow && (sets?.n ?? 0) > 0) {
        const ordered = await db.get<{ superset_group: string | null; position: number | null }>("SELECT superset_group, position FROM session_exercise WHERE id = ?", [oldRow.id]);
        if (isHistoryOrder(ordered?.position ?? null)) {
          const target = await db.get<{ id: string }>("SELECT id FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ? AND deleted_at IS NULL", [sessionId, withExerciseId]);
          if (target) await db.run("UPDATE session_exercise SET position = ?, updated_at = ? WHERE id = ?", [ordered!.position, t, target.id]);
          else await db.run(
            "INSERT INTO session_exercise (id, session_id, slot_exercise_id, removed, added, position, created_at, updated_at) VALUES (?, ?, ?, 0, 1, ?, ?, ?)",
            [deps.newId(), sessionId, withExerciseId, ordered!.position, t, t],
          );
        }
      }
    });
    await markShownSwapped(sessionId, exerciseId, withExerciseId);
    await afterHistoryChange(sessionId);
  }

  /** Reorder the exercises of a finished workout (display order only). Every shown exercise gets a position. */
  async function reorderFinishedExercises(sessionId: string, orderedExerciseIds: readonly string[]): Promise<void> {
    const detail = await getSession(sessionId);
    if (!detail) throw new HistoryInvalid("missing");
    const shown = detail.exercises.map((e) => e.exerciseId);
    if (orderedExerciseIds.length !== shown.length || new Set(orderedExerciseIds).size !== shown.length || !orderedExerciseIds.every((x) => shown.includes(x))) {
      throw new HistoryInvalid("exercise");
    }
    const t = now();
    await db.transaction(async () => {
      for (const [i, exerciseId] of orderedExerciseIds.entries()) {
        const row = await stateRowFor(sessionId, exerciseId);
        if (row) {
          await db.run("UPDATE session_exercise SET position = ?, updated_at = ? WHERE id = ?", [-(i + 1), t, row.id]);
        } else {
          await db.run(
            "INSERT INTO session_exercise (id, session_id, slot_exercise_id, removed, added, position, created_at, updated_at) VALUES (?, ?, ?, 0, 0, ?, ?, ?)",
            [deps.newId(), sessionId, exerciseId, -(i + 1), t, t],
          );
        }
      }
    });
    await afterHistoryChange(sessionId);
  }

  /** Write (or clear, with empty text) the note of an exercise in a finished workout. A pending marker is kept. */
  async function setFinishedExerciseNote(sessionId: string, exerciseId: string, text: string): Promise<void> {
    await db.transaction(async () => {
      await finishedSession(sessionId);
      const clean = text.trim();
      const t = now();
      const row = await stateRowFor(sessionId, exerciseId);
      if (row) {
        const pending = row.note === HISTORY_PENDING_NOTE || !!row.note?.startsWith(pendingPrefix);
        const note = pending ? (clean ? pendingPrefix + clean : HISTORY_PENDING_NOTE) : clean || null;
        await db.run("UPDATE session_exercise SET note = ?, updated_at = ? WHERE id = ?", [note, t, row.id]);
      } else {
        await db.run(
          "INSERT INTO session_exercise (id, session_id, slot_exercise_id, removed, added, note, created_at, updated_at) VALUES (?, ?, ?, 0, 0, ?, ?, ?)",
          [deps.newId(), sessionId, exerciseId, clean || null, t, t],
        );
      }
    });
  }

  /** Change the Finish "Session Perception" answer of a finished workout (null clears it). Times are never touched. */
  async function setFinishedSessionFeel(sessionId: string, feel: SessionFeel | null): Promise<void> {
    const r = await db.run(
      "UPDATE session SET feel = ?, updated_at = ? WHERE id = ? AND status = 'finished' AND deleted_at IS NULL",
      [asSessionFeel(feel), now(), sessionId],
    );
    if (r.changes === 0) throw new HistoryInvalid("missing");
  }

  /** A finished, not deleted session, or HistoryInvalid("missing"). */
  async function finishedSession(sessionId: string): Promise<{ id: string; gym_id: string }> {
    const s = await db.get<{ id: string; gym_id: string }>(
      "SELECT id, gym_id FROM session WHERE id = ? AND status = 'finished' AND deleted_at IS NULL",
      [sessionId],
    );
    if (!s) throw new HistoryInvalid("missing");
    return s;
  }

  const pendingPrefix = HISTORY_PENDING_NOTE + "\n";
  /** The lifter's own note without the pending marker (the marker is never shown anywhere). */
  const withoutMarker = (note: string | null): string | null =>
    note === HISTORY_PENDING_NOTE ? null : note?.startsWith(pendingPrefix) ? note.slice(pendingPrefix.length) : note;

  async function clearPending(sessionId: string, exerciseId: string, t: number): Promise<void> {
    const row = await db.get<{ id: string; note: string | null }>(
      "SELECT id, note FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ? AND deleted_at IS NULL",
      [sessionId, exerciseId],
    );
    if (!row || (row.note !== HISTORY_PENDING_NOTE && !row.note?.startsWith(pendingPrefix))) return;
    await db.run("UPDATE session_exercise SET note = ?, updated_at = ? WHERE id = ?", [withoutMarker(row.note), t, row.id]);
  }

  /**
   * Add an exercise to a finished workout (program day, empty workout or imported), before logging its sets.
   * Stored as an added session_exercise marked pending; nothing changes in the program. Adding one that is already shown
   * changes nothing. An exercise whose every set was deleted can be added back. A note the lifter wrote is kept.
   */
  async function addExerciseToFinished(sessionId: string, exerciseId: string): Promise<void> {
    await db.transaction(async () => {
      await finishedSession(sessionId);
      const ex = await db.get<{ id: string }>("SELECT id FROM exercise WHERE id = ? AND deleted_at IS NULL", [exerciseId]);
      if (!ex) throw new HistoryInvalid("exercise");
      const has = await db.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM workout_set WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL",
        [sessionId, exerciseId],
      );
      if ((has?.n ?? 0) > 0) return; // already in the workout
      const t = now();
      const row = await db.get<{ id: string; note: string | null }>(
        "SELECT id, note FROM session_exercise WHERE session_id = ? AND slot_exercise_id = ? AND deleted_at IS NULL",
        [sessionId, exerciseId],
      );
      if (row) {
        if (row.note === HISTORY_PENDING_NOTE || row.note?.startsWith(pendingPrefix)) {
          await db.run("UPDATE session_exercise SET removed = 0, updated_at = ? WHERE id = ?", [t, row.id]);
          return;
        }
        const own = row.note && row.note !== "" ? pendingPrefix + row.note : HISTORY_PENDING_NOTE;
        await db.run("UPDATE session_exercise SET note = ?, removed = 0, updated_at = ? WHERE id = ?", [own, t, row.id]);
      } else {
        const pos = await db.get<{ p: number | null }>("SELECT MAX(position) AS p FROM session_exercise WHERE session_id = ?", [sessionId]);
        await db.run(
          "INSERT INTO session_exercise (id, session_id, slot_exercise_id, removed, added, position, note, created_at, updated_at) VALUES (?, ?, ?, 0, 1, ?, ?, ?, ?)",
          [deps.newId(), sessionId, exerciseId, (pos?.p ?? 0) + 1, HISTORY_PENDING_NOTE, t, t],
        );
      }
    });
    await afterHistoryChange(sessionId);
  }

  /**
   * Log a set on an exercise of a finished workout (a forgotten set, or a set of an exercise added afterwards).
   * Same validation and outlier check as logging during the workout; the line is the one this session already used for the
   * exercise, else the exercise's own setup in this session's gym. Planned targets are re-worked afterwards.
   */
  async function addSetToFinished(
    sessionId: string,
    exerciseId: string,
    v: { load: number; reps: number; warmup?: boolean; durationS?: number | null; distanceM?: number | null; id?: string },
  ): Promise<{ id: string }> {
    const id = await db.transaction(async () => {
      const session = await finishedSession(sessionId);
      if (v.id) {
        const existing = await db.get<{ id: string }>("SELECT id FROM workout_set WHERE id = ?", [v.id]);
        if (existing) return v.id; // double tap: inserted once
      }
      const ex = await db.get<{ setup: SetupType; measure: Measure; equipment: GymLoadSpec["equipment"] }>(
        "SELECT setup, measure, equipment FROM exercise WHERE id = ? AND deleted_at IS NULL",
        [exerciseId],
      );
      if (!ex) throw new HistoryInvalid("exercise");
      let durationS: number | null = null;
      let distanceM: number | null = null;
      let reps = v.reps;
      if (ex.measure === "time") {
        if (typeof v.durationS !== "number" || !Number.isInteger(v.durationS) || v.durationS < 1 || v.durationS > MAX_SECONDS) throw new HistoryInvalid("duration");
        durationS = v.durationS;
        reps = 1;
      } else if (ex.measure === "distance") {
        if (typeof v.distanceM !== "number" || !Number.isFinite(v.distanceM) || v.distanceM <= 0 || v.distanceM > MAX_METRES) throw new HistoryInvalid("distance");
        distanceM = v.distanceM;
        reps = 1;
      } else if (!Number.isInteger(reps) || reps < 1 || reps > MAX_PLAUSIBLE_REPS) throw new HistoryInvalid("reps");
      if (!Number.isFinite(v.load) || v.load < 0 || v.load > MAX_LOAD_KG) throw new HistoryInvalid("load");

      // The line this session used for the exercise (even if those sets were deleted), else the exercise's setup in this gym.
      const prior = await db.get<{ line_id: string; setup: SetupType }>(
        "SELECT ws.line_id, l.setup FROM workout_set ws JOIN exercise_line l ON l.id = ws.line_id WHERE ws.session_id = ? AND ws.exercise_id = ? ORDER BY ws.deleted_at IS NOT NULL, ws.created_at DESC LIMIT 1",
        [sessionId, exerciseId],
      );
      const setup = prior?.setup ?? ex.setup;
      const lineId = prior?.line_id ?? (await ensureLine(exerciseId, session.gym_id, setup));
      const line: LineIdentity = { exerciseId, gymId: session.gym_id, setup };

      // Outlier check against the line's OTHER finished sessions; this session's own sets are "today".
      let outlierStatus: OutlierStatus = "none";
      const warmup = !!v.warmup;
      if (!warmup) {
        const rows = await db.all<{ sid: string; finished_at: number; load: number; reps: number; duration_s: number | null; distance_m: number | null; rir: number | null; is_warmup: number; tags_json: string; outlier_status: OutlierStatus }>(
          `SELECT s.id AS sid, s.finished_at, ws.load, ws.reps, ws.duration_s, ws.distance_m, ws.rir, ws.is_warmup, ws.tags_json, ws.outlier_status
             FROM workout_set ws JOIN session s ON s.id = ws.session_id
            WHERE ws.line_id = ? AND s.status = 'finished' AND ws.deleted_at IS NULL AND s.deleted_at IS NULL
            ORDER BY s.finished_at, ws.position`,
          [lineId],
        );
        const bySession = new Map<string, HistorySession>();
        const today: LoggedSet[] = [];
        for (const r of rows) {
          const set: LoggedSet = { load: r.load, reps: r.reps, ...(r.duration_s !== null ? { durationS: r.duration_s } : {}), ...(r.distance_m !== null ? { distanceM: r.distance_m } : {}), rir: r.rir, warmup: r.is_warmup === 1, tags: JSON.parse(r.tags_json) as string[], outlierStatus: r.outlier_status };
          if (r.sid === sessionId) { today.push(set); continue; }
          let h = bySession.get(r.sid);
          if (!h) { h = { line, performedAt: new Date(r.finished_at).toISOString(), sets: [] }; bySession.set(r.sid, h); }
          h.sets.push(set);
        }
        const lineHistory = [...bySession.values()];
        const gym = await repos.loadGymFingerprint(session.gym_id);
        const result = isTimedMeasure(ex.measure)
          ? checkTimedOutlier({ load: v.load, reps: 1, durationS, distanceM }, ex.measure, { line, history: lineHistory, today })
          : checkOutlier({ load: v.load, reps, rir: null }, { line, history: lineHistory, today, gymSpec: await gridFor(db, gym, exerciseId, ex.equipment, setup) });
        outlierStatus = result?.outlierStatus ?? "none";
      }
      const t = now();
      const pos = await db.get<{ p: number | null }>("SELECT MAX(position) AS p FROM workout_set WHERE session_id = ? AND exercise_id = ?", [sessionId, exerciseId]);
      const setId = v.id ?? deps.newId();
      await db.run(
        `INSERT INTO workout_set (id, session_id, exercise_id, line_id, position, load, reps, duration_s, distance_m, rir, is_warmup, tags_json, outlier_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, '[]', ?, ?, ?)`,
        [setId, sessionId, exerciseId, lineId, (pos?.p ?? 0) + 1, v.load, reps, durationS, distanceM, warmup ? 1 : 0, outlierStatus, t, t],
      );
      await clearPending(sessionId, exerciseId, t);
      return setId;
    });
    if (!v.warmup) await syncSetCapFromLogged(sessionId, exerciseId);
    await afterHistoryChange(sessionId);
    return { id };
  }

  /**
   * Remove an exercise from a finished workout: every one of its sets is soft-deleted (kept for sync), and a pending marker is
   * cleared. Returns the deleted set ids so the screen can offer Undo.
   */
  async function removeExerciseFromFinished(sessionId: string, exerciseId: string): Promise<string[]> {
    const ids = await db.transaction(async () => {
      await finishedSession(sessionId);
      const rows = await db.all<{ id: string }>(
        "SELECT id FROM workout_set WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL",
        [sessionId, exerciseId],
      );
      const t = now();
      await db.run(
        "UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND exercise_id = ? AND deleted_at IS NULL",
        [t, t, sessionId, exerciseId],
      );
      await clearPending(sessionId, exerciseId, t);
      return rows.map((r) => r.id);
    });
    await markShownRemoved(sessionId, exerciseId);
    await afterHistoryChange(sessionId);
    return ids;
  }

  /** Undo removeExerciseFromFinished: bring back exactly the sets it removed. */
  async function restoreSets(setIds: readonly string[]): Promise<void> {
    if (setIds.length === 0) return;
    const t = now();
    await db.transaction(async () => {
      for (const id of setIds) {
        await db.run(
          "UPDATE workout_set SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL AND session_id IN (SELECT id FROM session WHERE status = 'finished' AND deleted_at IS NULL)",
          [t, id],
        );
      }
    });
    const first = await db.get<{ session_id: string; exercise_id: string }>("SELECT session_id, exercise_id FROM workout_set WHERE id = ?", [setIds[0]!]);
    if (first) {
      await db.run(
        "UPDATE session_exercise SET removed = 0, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL AND COALESCE(replaced_by, slot_exercise_id) = ?",
        [now(), first.session_id, first.exercise_id],
      );
      await syncSetCapFromLogged(first.session_id, first.exercise_id);
      await afterHistoryChange(first.session_id);
    } else {
      await afterHistoryChange();
    }
  }

  async function weekExerciseSets(fromMs: number, toMs: number): Promise<{ exerciseId: string; pattern: string; seedKey: string | null; equipment: import("@gain/engine").EquipmentType; sets: LoggedSet[] }[]> {
    const rows = await db.all<{
      exercise_id: string;
      pattern: string;
      seed_key: string | null;
      equipment: import("@gain/engine").EquipmentType;
      load: number;
      reps: number;
      duration_s: number | null;
      distance_m: number | null;
      rir: number | null;
      is_warmup: number;
      tags_json: string;
      outlier_status: OutlierStatus;
    }>(
      `SELECT e.id AS exercise_id, e.pattern, e.seed_key, e.equipment, ws.load, ws.reps, ws.duration_s, ws.distance_m, ws.rir, ws.is_warmup, ws.tags_json, ws.outlier_status
         FROM workout_set ws JOIN session s ON s.id = ws.session_id JOIN exercise e ON e.id = ws.exercise_id
        WHERE s.status = 'finished' AND s.deleted_at IS NULL AND ws.deleted_at IS NULL
          AND s.finished_at IS NOT NULL AND s.finished_at >= ? AND s.finished_at < ?
        ORDER BY e.id, ws.position`,
      [fromMs, toMs],
    );
    const byEx = new Map<string, { exerciseId: string; pattern: string; seedKey: string | null; equipment: import("@gain/engine").EquipmentType; sets: LoggedSet[] }>();
    for (const r of rows) {
      let row = byEx.get(r.exercise_id);
      if (!row) {
        row = { exerciseId: r.exercise_id, pattern: r.pattern, seedKey: r.seed_key, equipment: r.equipment, sets: [] };
        byEx.set(r.exercise_id, row);
      }
      row.sets.push({
        load: r.load,
        reps: r.reps,
        ...(r.duration_s !== null ? { durationS: r.duration_s } : {}),
        ...(r.distance_m !== null ? { distanceM: r.distance_m } : {}),
        rir: r.rir,
        warmup: r.is_warmup === 1,
        tags: JSON.parse(r.tags_json) as string[],
        outlierStatus: r.outlier_status,
      });
    }
    return [...byEx.values()];
  }

  return { getPersonalProgress, getAchievementDays, getStrengthBreakthroughs, getReachedWeightGoals, listSessions, countSessions, getSession, listLifts, getLiftTrend, getLiftGoal, weekExerciseSets, updateSet, removeSet, deleteWorkout, addExerciseToFinished, addSetToFinished, removeExerciseFromFinished, restoreSets, setFinishedSetKind, swapExerciseInFinished, reorderFinishedExercises, setFinishedExerciseNote, setFinishedSessionFeel };
}
export type HistoryRepo = ReturnType<typeof createHistoryRepo>;
