import type { Db, Deps } from "./driver";
import { parseTrainingStyle, resolveTrainingStyle, type TrainingStyle } from "../logic/trainingStyle";
import { chosenStyleOfPlan, parseSingleWorkoutPlan } from "../logic/singleWorkout";
import { singleWorkoutPlanKey, singleWorkoutSavedKey } from "./singleWorkout";

export type TrainingStyleScope = "programme" | "programme_day" | "session" | "saved_one_off";

export function createTrainingStyleRepo(db: Db, deps: Deps) {
  const { newId, now } = deps;

  async function get(scope: TrainingStyleScope, targetId: string): Promise<TrainingStyle | null> {
    const row = await db.get<{ style: string }>(
      "SELECT style FROM training_style_setting WHERE scope = ? AND target_id = ? AND deleted_at IS NULL",
      [scope, targetId],
    );
    return parseTrainingStyle(row?.style);
  }

  async function set(scope: TrainingStyleScope, targetId: string, style: TrainingStyle | null): Promise<void> {
    const t = now();
    const live = await db.get<{ id: string; style: string }>(
      "SELECT id, style FROM training_style_setting WHERE scope = ? AND target_id = ? AND deleted_at IS NULL",
      [scope, targetId],
    );
    if (!style) {
      if (live) await db.run("UPDATE training_style_setting SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, live.id]);
      return;
    }
    if (live) {
      if (live.style === style) return;
      await db.run("UPDATE training_style_setting SET style = ?, updated_at = ? WHERE id = ?", [style, t, live.id]);
      return;
    }
    await db.run(
      "INSERT INTO training_style_setting (id, scope, target_id, style, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      [newId(), scope, targetId, style, t, t],
    );
  }

  async function copy(scope: TrainingStyleScope, fromId: string, toId: string): Promise<void> {
    const style = await get(scope, fromId);
    if (style) await set(scope, toId, style);
  }

  async function programmeIdOfDay(dayId: string): Promise<string | null> {
    const row = await db.get<{ programme_id: string }>(
      `SELECT pv.programme_id FROM programme_day d JOIN programme_version pv ON pv.id = d.programme_version_id WHERE d.id = ?`,
      [dayId],
    );
    return row?.programme_id ?? null;
  }

  async function styleForDay(dayId: string): Promise<{ workout: TrainingStyle | null; programme: TrainingStyle | null; effective: TrainingStyle | null }> {
    const workout = await get("programme_day", dayId);
    const programmeId = await programmeIdOfDay(dayId);
    const programme = programmeId ? await get("programme", programmeId) : null;
    return { workout, programme, effective: resolveTrainingStyle(workout, programme) };
  }

  async function styleForSavedOneOff(id: string, planJson?: string | null): Promise<TrainingStyle | null> {
    const stored = await get("saved_one_off", id);
    if (stored) return stored;
    const raw = planJson ?? (await db.get<{ plan_json: string }>("SELECT plan_json FROM saved_one_off WHERE id = ? AND deleted_at IS NULL", [id]))?.plan_json ?? null;
    return chosenStyleOfPlan(parseSingleWorkoutPlan(raw));
  }

  async function effectiveForSession(sessionId: string, dayId: string): Promise<TrainingStyle | null> {
    const sessionStyle = await get("session", sessionId);
    if (sessionStyle) return sessionStyle;
    const planRaw = (await db.get<{ value: string }>("SELECT value FROM setting WHERE id = ? AND deleted_at IS NULL", [singleWorkoutPlanKey(sessionId)]))?.value ?? null;
    const plan = parseSingleWorkoutPlan(planRaw);
    if (plan) {
      const savedId = (await db.get<{ value: string }>("SELECT value FROM setting WHERE id = ? AND deleted_at IS NULL", [singleWorkoutSavedKey(sessionId)]))?.value ?? null;
      if (savedId) {
        const saved = await styleForSavedOneOff(savedId);
        if (saved) return saved;
      }
      return chosenStyleOfPlan(plan);
    }
    return (await styleForDay(dayId)).effective;
  }

  return { get, set, copy, styleForDay, styleForSavedOneOff, effectiveForSession, programmeIdOfDay };
}

export type TrainingStyleRepo = ReturnType<typeof createTrainingStyleRepo>;
