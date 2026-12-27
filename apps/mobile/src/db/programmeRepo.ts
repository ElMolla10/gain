import type { EquipmentType, GymLoadSpec, Measure, OutlierStatus, SetupType } from "@gain/engine";
import { parseStoredLoads } from "../logic/exerciseLoads";
import { validateGym } from "../logic/gymInput";
import { machineKind, machineKindJson, machinePinStep, type MachineLoadKind, type PinMachineStep } from "../logic/machineLoadKind";
import { DEFAULT_TIMED_RANGE } from "./library/measures";
import { computeExposure, type ExposureRow } from "../logic/exposure";
import { draftFingerprint, MAX_DAYS, normTopSets, validateDraft, type DraftDay, type DraftProblem, type ProgrammeDraft } from "../logic/programmeDraft";
import { prescriptionFromSession, repeatedExerciseIds, type WorkoutSetSource, type WorkoutSlotSource } from "../logic/workoutDay";
import type { Db, Deps } from "./driver";
import { isEmptyWorkoutSql } from "./emptyWorkout";
import type { FinishRepo } from "./finishRepo";
import type { Repos } from "./repos";
import { hasLoggedSets } from "./sessionSql";
import { createTrainingStyleRepo } from "./trainingStyleRepo";
import { parseTrainingStyle } from "../logic/trainingStyle";

export class DraftInvalid extends Error {
  constructor(public readonly problems: DraftProblem[]) {
    super(`Program is not valid: ${problems.map((p) => p.code).join(", ")}`);
  }
}

/** An open workout belongs to the version it was started on; switching versions under it would orphan it. */
export class SessionInProgress extends Error {
  constructor() {
    super("Finish your open workout before changing the program");
  }
}

/** The active program already has 7 days. The new day is not dropped and no version is written. */
export class ProgrammeDayLimit extends Error {
  constructor() {
    super("This program already has 7 days");
  }
}

/** Saving a workout as a day needs the program the lifter is using. */
export class NoActiveProgramme extends Error {
  constructor() {
    super("No active program");
  }
}

/**
 * The reviewed day lists one exercise twice. A program day cannot train both: the draft check rejects
 * `duplicate_exercise`, a workout slot is unique on the exercise id, sets have no slot, and the next target
 * is one per exercise. Nothing is written. Removing one row saves that row.
 */
export class RepeatedExercise extends Error {
  constructor() {
    super("This day lists the same exercise more than once");
  }
}

/** The active program or its version is not the one this preview was opened against. Nothing is written. */
export class ProgrammeChanged extends Error {
  constructor() {
    super("The program changed since this preview was opened");
  }
}

/** The new version was written, planning the next session failed, and that write was then undone. */
export class ProgrammeSaveUndone extends Error {
  constructor(public override readonly cause: unknown) {
    super("Saving the program failed and the change was undone");
  }
}

/** Planning the next session failed, and undoing the new version failed too. The program may be partly changed. */
export class ProgrammeSaveNotUndone extends Error {
  constructor(public override readonly cause: unknown) {
    super("Saving the program failed and could not be undone");
  }
}

/** Program identity captured when the preview opened. Null when there was no active program. */
export interface ReviewedProgramme {
  programmeId: string | null;
  versionId: string | null;
}

export interface WorkoutDayExercisePreview {
  /** Programme slot this occurrence came from. Stable for this preview row. */
  slot: string;
  exerciseId: string;
  nameEn: string;
  nameAr: string;
  measure: Measure;
  sets: number;
  repMin: number;
  repMax: number;
  /** This performed exercise is on more than one shown slot. The set count is the one stored list, shown on each row. */
  repeated: boolean;
  /** Review-only. Not written onto the program day. */
  superset: string | null;
}

/** A finished workout read as a new program day. Opening this writes nothing. */
export interface WorkoutDayPreview {
  sessionId: string;
  dayName: string;
  /** Started with "Start empty workout": the stored day name is the hidden day's, never shown. */
  empty?: boolean;
  /** True when the workout had a superset. The saved day does not keep that grouping. */
  groupingNotSaved: boolean;
  exercises: WorkoutDayExercisePreview[];
}

export interface LibraryExercise {
  loadSpec?: GymLoadSpec | null;
  machineLoadKind?: MachineLoadKind;
  machinePinStep?: PinMachineStep;
  id: string;
  seedKey: string | null;
  nameEn: string;
  nameAr: string;
  aliasesAr: string[];
  pattern: string;
  equipment: EquipmentType;
  setup: SetupType;
  /** How it is counted: reps (default), time (seconds held) or distance (metres carried). */
  measure: Measure;
  isCustom: boolean;
}

export interface VersionInfo {
  versionId: string;
  version: number;
  createdAt: number;
  isCurrent: boolean;
  days: number;
  exercises: number;
  /** Sessions (planned, in progress or finished) written on this version. Finished ones stay readable forever. */
  sessions: number;
  finishedSessions: number;
}

export interface ProgrammeInfo {
  programmeId: string;
  name: string;
  isSample: boolean;
  isActive: boolean;
  days: number;
  finishedSessions: number;
  dayNames: string[];
  createdAt: number;
}

export interface NewExerciseInput {
  nameEn: string;
  nameAr?: string;
  aliasesAr?: string[];
  pattern: string;
  equipment: EquipmentType;
  setup: SetupType;
  /** Omitted = reps. */
  measure?: Measure;
}

/** A change of how an exercise is counted is refused once sets were logged for it: old sets would change meaning. */
export class MeasureLocked extends Error {
  constructor() {
    super("This exercise already has logged sets, so it keeps the way it is counted");
  }
}

/**
 * Program editor data layer. A program is one lasting thing: it keeps its id, its name and its one entry in Saved splits for good, however
 * often it is edited. Underneath, an edit is written as the program's next internal revision (copy + changes) and never over an older one,
 * so sessions logged on an older revision keep the days and exercises they were done with, and the engine and decision log keep their inputs.
 * Revisions are internal bookkeeping: nothing here or in the screens lists them as separate programs or numbers them for the lifter.
 */
export function createProgrammeRepo(db: Db, deps: Deps, repos: Repos, finish: FinishRepo) {
  const { newId, now } = deps;
  const styles = createTrainingStyleRepo(db, deps);

  // ---- exercise library -----------------------------------------------------------------------------------
  async function listExercises(): Promise<LibraryExercise[]> {
    const rows = await db.all<{ id: string; seed_key: string | null; name_en: string; name_ar: string; aliases_ar_json: string; pattern: string; equipment: EquipmentType; setup: SetupType; measure: Measure; is_sample: number; load_spec_json: string | null }>(
      "SELECT id, seed_key, name_en, name_ar, aliases_ar_json, pattern, equipment, setup, measure, is_sample, load_spec_json FROM exercise WHERE deleted_at IS NULL ORDER BY name_en",
    );
    return rows.map((r) => ({
      id: r.id,
      seedKey: r.seed_key,
      nameEn: r.name_en,
      nameAr: r.name_ar,
      aliasesAr: JSON.parse(r.aliases_ar_json) as string[],
      pattern: r.pattern,
      equipment: r.equipment,
      setup: r.setup,
      measure: r.measure,
      isCustom: r.seed_key === null,
      loadSpec: parseStoredLoads(r.load_spec_json, r.equipment),
      machineLoadKind: r.equipment === "machine" ? machineKind(r.load_spec_json, r.name_en) : undefined,
      machinePinStep: r.equipment === "machine" ? machinePinStep(r.load_spec_json) : undefined,
    }));
  }

  /** The lifter's own exercise. An empty Arabic name falls back to the English one (never a made-up translation). */
  async function createExercise(input: NewExerciseInput): Promise<string> {
    const nameEn = input.nameEn.trim();
    if (nameEn === "") throw new Error("Exercise name is empty");
    const measure = input.measure ?? "reps";
    const dup = await db.get<{ id: string }>("SELECT id FROM exercise WHERE lower(name_en) = lower(?) AND equipment = ? AND setup = ? AND measure = ? AND deleted_at IS NULL", [nameEn, input.equipment, input.setup, measure]);
    if (dup) return dup.id; // the same movement is never created twice
    const id = newId();
    const t = now();
    await db.run(
      `INSERT INTO exercise (id, seed_key, name_en, name_ar, aliases_ar_json, pattern, equipment, setup, measure, is_sample, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, nameEn, (input.nameAr ?? "").trim() || nameEn, JSON.stringify(input.aliasesAr ?? []), input.pattern, input.equipment, input.setup, measure, t, t],
    );
    return id;
  }

  /**
   * In-place edit of a custom exercise's name, movement, and equipment. Setup and id stay so the line, history and PRs remain.
   * Library (seeded) rows cannot be rewritten this way. A colliding name+equipment+setup+measure is refused, not merged.
   */
  async function updateExercise(id: string, patch: { nameEn: string; nameAr?: string; pattern: string; equipment: EquipmentType }): Promise<void> {
    const nameEn = patch.nameEn.trim();
    if (nameEn === "") throw new Error("Exercise name is empty");
    const row = await db.get<{ seed_key: string | null; setup: SetupType; measure: Measure; equipment: EquipmentType }>(
      "SELECT seed_key, setup, measure, equipment FROM exercise WHERE id = ? AND deleted_at IS NULL",
      [id],
    );
    if (!row) throw new Error("Unknown exercise");
    if (row.seed_key !== null) throw new Error("Library exercises keep their name, movement and equipment");
    const nameAr = (patch.nameAr ?? "").trim() || nameEn;
    const dup = await db.get<{ id: string }>(
      "SELECT id FROM exercise WHERE lower(name_en) = lower(?) AND equipment = ? AND setup = ? AND measure = ? AND deleted_at IS NULL AND id != ?",
      [nameEn, patch.equipment, row.setup, row.measure, id],
    );
    if (dup) throw new Error("An exercise with this name and equipment already exists");
    const t = now();
    if (patch.equipment !== row.equipment) {
      await db.run(
        "UPDATE exercise SET name_en = ?, name_ar = ?, pattern = ?, equipment = ?, load_spec_json = NULL, updated_at = ? WHERE id = ? AND seed_key IS NULL",
        [nameEn, nameAr, patch.pattern, patch.equipment, t, id],
      );
    } else {
      await db.run(
        "UPDATE exercise SET name_en = ?, name_ar = ?, pattern = ?, equipment = ?, updated_at = ? WHERE id = ? AND seed_key IS NULL",
        [nameEn, nameAr, patch.pattern, patch.equipment, t, id],
      );
    }
  }

  /**
   * Counts an exercise in reps, seconds or metres. Refused once any set was logged for it (the numbers already stored would change meaning).
   * Program slots that use it get the new unit's starting range (a reps range such as 8-12 would read as 8-12 seconds), in every saved
   * version, so the Today list and the next target stay consistent; sessions already finished are untouched. Planned targets are rewritten.
   */
  async function setExerciseMeasure(exerciseId: string, measure: Measure): Promise<{ changed: boolean; slots: number }> {
    const ex = await db.get<{ measure: Measure }>("SELECT measure FROM exercise WHERE id = ? AND deleted_at IS NULL", [exerciseId]);
    if (!ex) throw new Error("Unknown exercise");
    if (ex.measure === measure) return { changed: false, slots: 0 };
    const logged = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM workout_set WHERE exercise_id = ? AND deleted_at IS NULL", [exerciseId]);
    if (Number(logged?.n) > 0) throw new MeasureLocked();
    const range = measure === "reps" ? { min: 6, max: 10, sets: null } : DEFAULT_TIMED_RANGE[measure];
    const slots = await db.transaction(async () => {
      const t = now();
      await db.run("UPDATE exercise SET measure = ?, updated_at = ? WHERE id = ?", [measure, t, exerciseId]);
      const r = await db.run(
        "UPDATE programme_day_exercise SET rep_min = ?, rep_max = ?, rep_ceiling = NULL, top_sets = NULL, track_effort = 0, updated_at = ? WHERE exercise_id = ? AND deleted_at IS NULL",
        [range.min, range.max, t, exerciseId],
      );
      return r.changes;
    });
    // Planned sessions hold targets written under the old unit: drop and rewrite them.
    const gymId = await repos.getActiveGymId();
    if (gymId) await finish.refreshPlannedSessions(gymId);
    return { changed: true, slots };
  }

  /**
   * Sets (spec) or clears (null) the weights that exist for ONE exercise, in kilograms. Changes no logged set and no earlier decision; planned
   * sessions hold targets written on the old grid, so they are rewritten (kept choices that are still weights on the new grid stay).
   */
  async function setExerciseLoads(exerciseId: string, spec: GymLoadSpec | null): Promise<void> {
    const cur = await repos.getExerciseLoads(exerciseId);
    if (!cur) throw new Error("Unknown exercise");
    if (spec && spec.equipment !== cur.equipment) throw new Error("Weights do not match the exercise's equipment");
    if (spec && validateGym("x", [spec]).length > 0) throw new Error("Weights are not valid");
    await repos.setExerciseLoads(exerciseId, spec);
    const gymId = await repos.getActiveGymId();
    if (gymId) await finish.refreshPlannedSessions(gymId);
  }

  async function setLineLoads(exerciseId: string, gymId: string, setup: SetupType, spec: GymLoadSpec | null): Promise<void> {
    await repos.setLineLoads(exerciseId, gymId, setup, spec);
    await finish.refreshPlannedSessions(gymId);
  }

  async function getExercisePrescription(exerciseId: string): Promise<{ sets: number; repMin: number; repMax: number } | null> {
    const active = await repos.getLatestProgrammeVersion();
    if (!active) return null;
    const row = await db.get<{ sets: number; rep_min: number; rep_max: number }>(
      `SELECT pde.sets, pde.rep_min, pde.rep_max FROM programme_day_exercise pde
       JOIN programme_day pd ON pd.id = pde.programme_day_id
       WHERE pd.programme_version_id = ? AND pde.exercise_id = ? AND pde.deleted_at IS NULL AND pd.deleted_at IS NULL
       ORDER BY pd.position, pde.position LIMIT 1`,
      [active.versionId, exerciseId],
    );
    return row ? { sets: row.sets, repMin: row.rep_min, repMax: row.rep_max } : null;
  }

  async function setExercisePrescription(exerciseId: string, patch: { sets?: number; repMin?: number; repMax?: number }): Promise<void> {
    const active = await repos.getLatestProgrammeVersion();
    if (!active) throw new Error("No active program");
    const t = now();
    const rows = await db.all<{ id: string; sets: number; rep_min: number; rep_max: number }>(
      `SELECT pde.id, pde.sets, pde.rep_min, pde.rep_max FROM programme_day_exercise pde
       JOIN programme_day pd ON pd.id = pde.programme_day_id
       WHERE pd.programme_version_id = ? AND pde.exercise_id = ? AND pde.deleted_at IS NULL AND pd.deleted_at IS NULL`,
      [active.versionId, exerciseId],
    );
    for (const r of rows) {
      await db.run("UPDATE programme_day_exercise SET sets = ?, rep_min = ?, rep_max = ?, updated_at = ? WHERE id = ?", [
        patch.sets ?? r.sets,
        patch.repMin ?? r.rep_min,
        patch.repMax ?? r.rep_max,
        t,
        r.id,
      ]);
    }
    const gymId = await repos.getActiveGymId();
    if (gymId) await finish.refreshPlannedSessions(gymId);
  }

  /** Select the machine's loading mechanism; this sets its default weights and refreshes future targets. */
  async function setMachineLoadKind(exerciseId: string, kind: MachineLoadKind, pinStep?: PinMachineStep): Promise<void> {
    if (kind !== "pin" && kind !== "plate") throw new Error("Unknown machine type");
    if (pinStep !== undefined && pinStep !== 2.5 && pinStep !== 5) throw new Error("Unknown pin step");
    const row = await db.get<{ equipment: EquipmentType; load_spec_json: string | null }>("SELECT equipment, load_spec_json FROM exercise WHERE id = ? AND deleted_at IS NULL", [exerciseId]);
    if (row?.equipment !== "machine") throw new Error("Not a machine exercise");
    await db.run("UPDATE exercise SET load_spec_json = ?, updated_at = ? WHERE id = ?", [machineKindJson(kind, pinStep ?? machinePinStep(row.load_spec_json)), now(), exerciseId]);
    const gymId = await repos.getActiveGymId();
    if (gymId) await finish.refreshPlannedSessions(gymId);
  }

  async function seedKeyMap(): Promise<Map<string, { exerciseId: string; equipment: EquipmentType }>> {
    const rows = await db.all<{ id: string; seed_key: string; equipment: EquipmentType }>("SELECT id, seed_key, equipment FROM exercise WHERE seed_key IS NOT NULL AND deleted_at IS NULL");
    return new Map(rows.map((r) => [r.seed_key, { exerciseId: r.id, equipment: r.equipment }]));
  }

  async function patternOf(): Promise<(exerciseId: string) => string | undefined> {
    const rows = await db.all<{ id: string; pattern: string }>("SELECT id, pattern FROM exercise");
    const m = new Map(rows.map((r) => [r.id, r.pattern]));
    return (id) => m.get(id);
  }

  // ---- reading programs ---------------------------------------------------------------------------------
  async function getActive() {
    return repos.getLatestProgrammeVersion();
  }

  async function loadDraft(versionId: string): Promise<ProgrammeDraft> {
    const v = await db.get<{ name: string; programme_id: string }>(
      "SELECT p.name AS name, p.id AS programme_id FROM programme_version pv JOIN programme p ON p.id = pv.programme_id WHERE pv.id = ? AND pv.deleted_at IS NULL",
      [versionId],
    );
    if (!v) throw new Error("Unknown program version");
    const days = await db.all<{ id: string; name: string }>("SELECT id, name FROM programme_day WHERE programme_version_id = ? AND deleted_at IS NULL ORDER BY position", [versionId]);
    const programmeStyle = await styles.get("programme", v.programme_id);
    const out: ProgrammeDraft = { name: v.name, ...(programmeStyle ? { trainingStyle: programmeStyle } : {}), days: [] };
    for (const d of days) {
      const ex = await db.all<{ exercise_id: string; sets: number; rep_min: number; rep_max: number; rep_ceiling: number | null; top_sets: number | null; is_goal_lift: number; track_effort: number }>(
        `SELECT exercise_id, sets, rep_min, rep_max, rep_ceiling, top_sets, is_goal_lift, track_effort FROM programme_day_exercise
         WHERE programme_day_id = ? AND deleted_at IS NULL ORDER BY position`,
        [d.id],
      );
      const dayStyle = await styles.get("programme_day", d.id);
      out.days.push({
        name: d.name,
        ...(dayStyle ? { trainingStyle: dayStyle } : {}),
        exercises: ex.map((e) => ({ exerciseId: e.exercise_id, sets: e.sets, repMin: e.rep_min, repMax: e.rep_max, repCeiling: e.rep_ceiling, isGoalLift: e.is_goal_lift === 1, trackEffort: e.track_effort === 1, topSets: normTopSets(e.sets, e.top_sets) })),
      });
    }
    return out;
  }

  async function listVersions(programmeId: string): Promise<VersionInfo[]> {
    const cur = await getActive();
    const rows = await db.all<{ id: string; version: number; created_at: number }>(
      "SELECT id, version, created_at FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL ORDER BY version DESC",
      [programmeId],
    );
    const out: VersionInfo[] = [];
    for (const r of rows) {
      const c = await db.get<{ days: number; exercises: number }>(
        `SELECT COUNT(DISTINCT pd.id) AS days, COUNT(pde.id) AS exercises FROM programme_day pd
         LEFT JOIN programme_day_exercise pde ON pde.programme_day_id = pd.id AND pde.deleted_at IS NULL
         WHERE pd.programme_version_id = ? AND pd.deleted_at IS NULL`,
        [r.id],
      );
      const s = await db.get<{ n: number; f: number }>(
        "SELECT COUNT(*) AS n, COALESCE(SUM(status = 'finished'), 0) AS f FROM session WHERE programme_version_id = ? AND deleted_at IS NULL",
        [r.id],
      );
      out.push({ versionId: r.id, version: r.version, createdAt: r.created_at, isCurrent: cur?.versionId === r.id, days: Number(c?.days ?? 0), exercises: Number(c?.exercises ?? 0), sessions: Number(s?.n ?? 0), finishedSessions: Number(s?.f ?? 0) });
    }
    return out;
  }

  /** Every program the lifter has (the hidden Hevy-import history program is not one), the active one marked. Nothing is deleted by switching. */
  async function listProgrammes(): Promise<ProgrammeInfo[]> {
    const active = await getActive();
    const rows = await db.all<{ id: string; name: string; is_sample: number; created_at: number }>("SELECT id, name, is_sample, created_at FROM programme WHERE deleted_at IS NULL AND kind = 'user' ORDER BY created_at DESC");
    const out: ProgrammeInfo[] = [];
    for (const r of rows) {
      // The program's newest internal version holds its current content. Versions are bookkeeping and are not part of what is listed.
      const v = await db.get<{ id: string }>("SELECT id FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL ORDER BY version DESC LIMIT 1", [r.id]);
      if (!v) continue;
      const days = await db.all<{ name: string }>("SELECT name FROM programme_day WHERE programme_version_id = ? AND deleted_at IS NULL ORDER BY position", [v.id]);
      const s = await db.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM session s JOIN programme_version pv ON pv.id = s.programme_version_id WHERE pv.programme_id = ? AND s.status = 'finished' AND s.deleted_at IS NULL",
        [r.id],
      );
      out.push({ programmeId: r.id, name: r.name, isSample: r.is_sample === 1, isActive: active?.programmeId === r.id, days: days.length, dayNames: days.map((d) => d.name), finishedSessions: Number(s?.n ?? 0), createdAt: r.created_at });
    }
    return out;
  }

  /** Weekly exposure of a draft with the lifter's days per week (null = not told, so no weekly numbers are made up). */
  async function exposureOf(draft: ProgrammeDraft): Promise<ExposureRow[]> {
    const dpw = Number(await repos.getSetting("days_per_week"));
    return computeExposure(draft, await patternOf(), Number.isFinite(dpw) && dpw > 0 ? dpw : null);
  }

  // ---- writing --------------------------------------------------------------------------------------------
  async function insertVersion(programmeId: string, version: number, draft: ProgrammeDraft): Promise<string> {
    const t = now();
    const versionId = newId();
    await db.run("INSERT INTO programme_version (id, programme_id, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [versionId, programmeId, version, t, t]);
    const programmeStyle = parseTrainingStyle(draft.trainingStyle);
    if (programmeStyle || (await styles.get("programme", programmeId))) await styles.set("programme", programmeId, programmeStyle);
    for (const [di, day] of draft.days.entries()) {
      const dayId = newId();
      await db.run("INSERT INTO programme_day (id, programme_version_id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [dayId, versionId, day.name.trim(), di, t, t]);
      const dayStyle = parseTrainingStyle(day.trainingStyle);
      if (dayStyle) await styles.set("programme_day", dayId, dayStyle);
      for (const [ei, e] of day.exercises.entries()) {
        await db.run(
          `INSERT INTO programme_day_exercise (id, programme_day_id, exercise_id, position, sets, rep_min, rep_max, rep_ceiling, top_sets, is_goal_lift, track_effort, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId(), dayId, e.exerciseId, ei, e.sets, e.repMin, e.repMax, e.repCeiling, normTopSets(e.sets, e.topSets), e.isGoalLift ? 1 : 0, e.trackEffort ? 1 : 0, t, t],
        );
      }
    }
    return versionId;
  }

  /**
   * Planned (not started) sessions written for another program version are voided (soft delete, with their targets),
   * because their days no longer exist in the current version. In-progress and finished sessions are never touched.
   */
  async function voidStalePlanned(currentVersionId: string): Promise<number> {
    const t = now();
    const stale = await db.all<{ id: string }>("SELECT id FROM session WHERE status = 'planned' AND deleted_at IS NULL AND programme_version_id <> ?", [currentVersionId]);
    for (const s of stale) {
      await db.run("UPDATE decision_log SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND target_id IN (SELECT id FROM target WHERE session_id = ?)", [t, t, s.id]);
      await db.run("UPDATE target SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL", [t, t, s.id]);
      await db.run("UPDATE session SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, s.id]);
    }
    return stale.length;
  }

  async function assertNoOpenWorkout(): Promise<void> {
    const open = await db.get<{ id: string }>("SELECT id FROM session WHERE status = 'in_progress' AND deleted_at IS NULL LIMIT 1");
    if (open) throw new SessionInProgress();
  }

  async function replan(): Promise<void> {
    const gymId = await repos.getActiveGymId();
    if (gymId) await finish.planNextSession(gymId);
  }

  /**
   * Undoes a version whose plan step failed after commit. `planNextSession` opens its own transaction, so it cannot
   * sit inside the save. The new version is already committed and planned sessions are already voided.
   * Restores only the planned sessions, targets, and decision rows snapshotted at the start of that save.
   */
  async function undoFailedSave(programmeId: string, versionId: string, undo: { name: string; sessionIds: string[]; targetIds: string[]; decisionIds: string[] }): Promise<void> {
    await db.transaction(async () => {
      const t = now();
      const current = await db.get<{ name: string }>("SELECT name FROM programme WHERE id = ?", [programmeId]);
      if (current && current.name !== undo.name) await db.run("UPDATE programme SET name = ?, updated_at = ? WHERE id = ?", [undo.name, t, programmeId]);
      await db.run(
        `UPDATE programme_day_exercise SET deleted_at = ?, updated_at = ?
          WHERE deleted_at IS NULL AND programme_day_id IN (SELECT id FROM programme_day WHERE programme_version_id = ?)`,
        [t, t, versionId],
      );
      await db.run("UPDATE programme_day SET deleted_at = ?, updated_at = ? WHERE programme_version_id = ? AND deleted_at IS NULL", [t, t, versionId]);
      await db.run("UPDATE programme_version SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", [t, t, versionId]);
      await db.run("UPDATE short_week SET deleted_at = ?, updated_at = ? WHERE short_version_id = ? AND deleted_at IS NULL", [t, t, versionId]);
      const restore = async (table: "decision_log" | "target" | "session", ids: string[]) => {
        if (ids.length === 0) return;
        await db.run(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id IN (${ids.map(() => "?").join(",")})`, [t, ...ids]);
      };
      await restore("decision_log", undo.decisionIds);
      await restore("target", undo.targetIds);
      await restore("session", undo.sessionIds);
    });
  }

  /** Writes a new program. The caller holds the transaction when this runs inside a larger import. Never activates. */
  async function createProgrammeNow(draft: ProgrammeDraft, opts: { alsoInTransaction?: (programmeId: string, versionId: string) => Promise<void> } = {}): Promise<{ programmeId: string; versionId: string }> {
    const problems = validateDraft(draft);
    if (problems.length > 0) throw new DraftInvalid(problems);
    const t = now();
    const programmeId = newId();
    await db.run("INSERT INTO programme (id, name, is_sample, created_at, updated_at) VALUES (?, ?, 0, ?, ?)", [programmeId, draft.name.trim(), t, t]);
    const versionId = await insertVersion(programmeId, 1, draft);
    if (opts.alsoInTransaction) await opts.alsoInTransaction(programmeId, versionId);
    return { programmeId, versionId };
  }

  /** A new program (e.g. from a template or built from scratch). It becomes the active one unless told otherwise. */
  async function createProgramme(draft: ProgrammeDraft, opts: { activate?: boolean; alsoInTransaction?: (programmeId: string, versionId: string) => Promise<void> } = {}): Promise<{ programmeId: string; versionId: string }> {
    const activate = opts.activate ?? true;
    const ids = await db.transaction(async () => {
      const created = await createProgrammeNow(draft, { alsoInTransaction: opts.alsoInTransaction });
      if (activate) {
        await repos.setSetting("active_programme_id", created.programmeId);
        await voidStalePlanned(created.versionId);
      }
      return created;
    });
    const open = await db.get<{ id: string }>("SELECT id FROM session WHERE status = 'in_progress' AND deleted_at IS NULL LIMIT 1");
    if (activate && !open) await replan();
    return ids;
  }

  /**
   * Saves an edit as version N+1. No-op (no new version) when nothing changed. The name is the program's, not the version's.
   * Rotation continues where it was (by day position); the next planned session is rewritten from the new version.
   */
  async function saveNewVersion(programmeId: string, draft: ProgrammeDraft, opts: { background?: boolean; /** Runs inside the same transaction, after the version is written: other rows that must exist together with it. */ alsoInTransaction?: (versionId: string) => Promise<void> } = {}): Promise<{ versionId: string; version: number; changed: boolean }> {
    const problems = validateDraft(draft);
    if (problems.length > 0) throw new DraftInvalid(problems);
    const cur = await db.get<{ id: string; version: number }>("SELECT id, version FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL ORDER BY version DESC LIMIT 1", [programmeId]);
    if (!cur) throw new Error("Unknown program");
    const before = await loadDraft(cur.id);
    if (draftFingerprint(before) === draftFingerprint(draft)) return { versionId: cur.id, version: cur.version, changed: false };
    const res = await db.transaction(async () => {
      const t = now();
      const programme = await db.get<{ name: string }>("SELECT name FROM programme WHERE id = ?", [programmeId]);
      const planned = opts.background ? [] : await db.all<{ id: string }>("SELECT id FROM session WHERE status = 'planned' AND deleted_at IS NULL");
      const sessionIds = planned.map((s) => s.id);
      const targets = sessionIds.length === 0
        ? []
        : await db.all<{ id: string }>(`SELECT id FROM target WHERE deleted_at IS NULL AND session_id IN (${sessionIds.map(() => "?").join(",")})`, sessionIds);
      const targetIds = targets.map((row) => row.id);
      const decisions = targetIds.length === 0
        ? []
        : await db.all<{ id: string }>(`SELECT id FROM decision_log WHERE deleted_at IS NULL AND target_id IN (${targetIds.map(() => "?").join(",")})`, targetIds);
      if (draft.name.trim() !== before.name.trim()) await db.run("UPDATE programme SET name = ?, updated_at = ? WHERE id = ?", [draft.name.trim(), t, programmeId]);
      const version = cur.version + 1;
      const versionId = await insertVersion(programmeId, version, draft);
      if (!opts.background) await voidStalePlanned(versionId);
      if (opts.alsoInTransaction) await opts.alsoInTransaction(versionId);
      return { versionId, version, changed: true as const, undo: { name: programme?.name ?? before.name, sessionIds, targetIds, decisionIds: decisions.map((row) => row.id) } };
    });
    const open = await db.get<{ id: string }>("SELECT id FROM session WHERE status = 'in_progress' AND deleted_at IS NULL LIMIT 1");
    if (!opts.background && !open) {
      try {
        await replan();
      } catch (err) {
        try {
          await undoFailedSave(programmeId, res.versionId, res.undo);
        } catch {
          throw new ProgrammeSaveNotUndone(err);
        }
        throw new ProgrammeSaveUndone(err);
      }
    }
    return { versionId: res.versionId, version: res.version, changed: res.changed };
  }

  function tagsOf(json: string): string[] {
    try {
      const v = JSON.parse(json) as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  }

  /**
   * Read a finished workout as a new program day: display order, working-set counts, and the rep range to review.
   * Does not write a version, a target weight, or a progression scheme.
   */
  async function previewWorkoutDay(sessionId: string): Promise<WorkoutDayPreview | null> {
    const s = await db.get<{ id: string; programme_day_id: string; day_name: string }>(
      `SELECT s.id, s.programme_day_id, d.name AS day_name
         FROM session s JOIN programme_day d ON d.id = s.programme_day_id
        WHERE s.id = ? AND s.status = 'finished' AND s.deleted_at IS NULL AND ${hasLoggedSets("s")}`,
      [sessionId],
    );
    if (!s) return null;
    const programme = await db.all<{ exercise_id: string }>(
      "SELECT exercise_id FROM programme_day_exercise WHERE programme_day_id = ? AND deleted_at IS NULL ORDER BY position",
      [s.programme_day_id],
    );
    const slotRows = await db.all<{ slot: string; removed: number; replaced_by: string | null; added: number; position: number | null; superset: string | null }>(
      "SELECT slot_exercise_id AS slot, removed, replaced_by, added, position, superset_group AS superset FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL ORDER BY position, created_at",
      [sessionId],
    );
    const setRows = await db.all<{ exercise_id: string; deleted_at: number | null; is_warmup: number; tags_json: string; outlier_status: OutlierStatus; reps: number; duration_s: number | null; distance_m: number | null }>(
      "SELECT exercise_id, deleted_at, is_warmup, tags_json, outlier_status, reps, duration_s, distance_m FROM workout_set WHERE session_id = ?",
      [sessionId],
    );
    const ids = new Set<string>();
    for (const p of programme) ids.add(p.exercise_id);
    for (const sl of slotRows) {
      ids.add(sl.slot);
      if (sl.replaced_by) ids.add(sl.replaced_by);
    }
    for (const set of setRows) ids.add(set.exercise_id);
    const meta = ids.size === 0
      ? []
      : await db.all<{ id: string; name_en: string; name_ar: string; measure: Measure }>(
          `SELECT id, name_en, name_ar, measure FROM exercise WHERE id IN (${[...ids].map(() => "?").join(",")})`,
          [...ids],
        );
    const byId = new Map(meta.map((m) => [m.id, m]));
    const measureOf = (id: string): Measure => byId.get(id)?.measure ?? "reps";
    const slots: WorkoutSlotSource[] = slotRows.map((sl) => ({
      slot: sl.slot,
      removed: sl.removed === 1,
      added: sl.added === 1,
      position: sl.position,
      superset: sl.superset,
      replacedBy: sl.replaced_by,
    }));
    const sets: WorkoutSetSource[] = setRows.map((set) => ({
      exerciseId: set.exercise_id,
      deleted: set.deleted_at !== null,
      warmup: set.is_warmup === 1,
      tags: tagsOf(set.tags_json),
      outlier: set.outlier_status,
      reps: set.reps,
      durationS: set.duration_s,
      distanceM: set.distance_m,
    }));
    const prescribed = prescriptionFromSession({ programmeSlots: programme.map((p) => p.exercise_id), slots, sets, measureOf });
    return {
      sessionId: s.id,
      dayName: s.day_name,
      empty: Number((await db.get<{ empty: number }>(`SELECT ${isEmptyWorkoutSql("s")} AS empty FROM session s WHERE s.id = ?`, [s.id]))?.empty ?? 0) === 1,
      groupingNotSaved: prescribed.groupingNotSaved,
      exercises: prescribed.rows.map((r) => {
        const m = byId.get(r.exerciseId);
        return { ...r, nameEn: m?.name_en ?? r.exerciseId, nameAr: m?.name_ar ?? "", measure: measureOf(r.exerciseId) };
      }),
    };
  }

  /**
   * Append one reviewed day to the program the preview was opened against, and save it as the next version.
   * Straight sets only: a target weight, rep ceiling, goal, effort flag, or top-set count on the input is not stored.
   * Two rows with the same exercise id are refused before any write. The programme table can hold both, but the rest of
   * the model cannot train them: `validateDraft` rejects `duplicate_exercise`, `session_exercise` is unique on the slot
   * exercise id, `workout_set` has no slot, and the next target is one row per exercise. The sets of those occurrences
   * are one stored list, so they are not split or merged here.
   * Refuses when that program already has 7 days, still before any version is written.
   */
  async function saveWorkoutAsDay(day: DraftDay, reviewed: ReviewedProgramme): Promise<{ versionId: string; version: number; changed: boolean }> {
    const active = await getActive();
    if (!active) throw new NoActiveProgramme();
    if (active.programmeId !== reviewed.programmeId || active.versionId !== reviewed.versionId) throw new ProgrammeChanged();
    if (repeatedExerciseIds(day.exercises.map((e) => e.exerciseId)).size > 0) throw new RepeatedExercise();
    const current = await loadDraft(active.versionId);
    if (current.days.length >= MAX_DAYS) throw new ProgrammeDayLimit();
    const straight: DraftDay = {
      name: day.name,
      trainingStyle: parseTrainingStyle(day.trainingStyle),
      exercises: day.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        repCeiling: null,
        isGoalLift: false,
        trackEffort: false,
        topSets: null,
      })),
    };
    return saveNewVersion(active.programmeId, { name: current.name, trainingStyle: current.trainingStyle ?? null, days: [...current.days, straight] });
  }

  async function setActiveProgramme(programmeId: string): Promise<void> {
    const p = await db.get<{ id: string }>("SELECT id FROM programme WHERE id = ? AND deleted_at IS NULL", [programmeId]);
    if (!p) throw new Error("Unknown program");
    await repos.setSetting("active_programme_id", programmeId);
    const v = await getActive();
    if (v) await voidStalePlanned(v.versionId);
    const open = await db.get<{ id: string }>("SELECT id FROM session WHERE status = 'in_progress' AND deleted_at IS NULL LIMIT 1");
    if (!open) await replan();
  }

  return { listExercises, createExercise, updateExercise, setExerciseMeasure, setExerciseLoads, setLineLoads, getExercisePrescription, setExercisePrescription, setMachineLoadKind, getExerciseLoads: repos.getExerciseLoads, seedKeyMap, getActive, loadDraft, listVersions, listProgrammes, exposureOf, createProgramme, createProgrammeNow, saveNewVersion, previewWorkoutDay, saveWorkoutAsDay, setActiveProgramme, styles };
}
export type ProgrammeRepo = ReturnType<typeof createProgrammeRepo>;
