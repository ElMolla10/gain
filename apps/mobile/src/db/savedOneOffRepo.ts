import type { Db, Deps } from "./driver";
import type { Repos } from "./repos";
import type { SplitLibraryRepo } from "./splitLibraryRepo";
import { isSingleWorkoutSql, singleWorkoutPlanKey, singleWorkoutSavedKey } from "./singleWorkout";
import { orderSlots } from "../logic/superset";
import { applyStyleToPlan, chosenStyleOfPlan, defaultSavedOneOffName, parseSingleWorkoutPlan, sameSingleWorkoutStructure, STYLE_SCHEME, type SingleWorkoutExerciseRx, type SingleWorkoutPlan, type TrainingStyle } from "../logic/singleWorkout";
import { createTrainingStyleRepo } from "./trainingStyleRepo";
import { arDate, enDate } from "../i18n/strings.date";
import { arProgramme, enProgramme } from "../i18n/strings.programme";
import type { LibraryGroup } from "./library/types";

/** Settings key for the live One-Offs folder. Synced so another phone files new saves in the same folder. */
export const ONE_OFFS_FOLDER_KEY = "one_offs_folder_id";

export interface SavedOneOff {
  id: string;
  name: string;
  plan: SingleWorkoutPlan;
  createdAt: number;
  /** Live folder this one-off sits in, or null when the folder was deleted (the workout itself is kept). */
  folderId: string | null;
}

/**
 * Saved generated workouts ("one-offs"). Each row keeps the generated plan so starting later matches starting right after generating.
 * They live in the One-Offs folder on Saved splits (split_folder / split_folder_item). Saving never starts a session and never changes
 * the current split. The folder is created on first save. Renaming the folder is allowed. Deleting the folder unfiles the workouts;
 * they stay on Saved splits as one-offs so nothing is lost silently.
 */
export function createSavedOneOffRepo(db: Db, deps: Deps, repos: Repos, folders: SplitLibraryRepo) {
  const { newId, now } = deps;
  const styles = createTrainingStyleRepo(db, deps);

  async function liveFolder(folderId: string): Promise<boolean> {
    return !!(await db.get("SELECT 1 AS x FROM split_folder WHERE id = ? AND deleted_at IS NULL", [folderId]));
  }

  async function oneOffsFolderId(): Promise<string | null> {
    const stored = await repos.getSetting(ONE_OFFS_FOLDER_KEY);
    if (stored && (await liveFolder(stored))) return stored;
    return null;
  }

  /** Creates the One-Offs folder on first save, or returns the existing live one. */
  async function ensureOneOffsFolder(folderName: string): Promise<string> {
    const existing = await oneOffsFolderId();
    if (existing) return existing;
    const clean = folderName.trim().replace(/\s+/g, " ");
    const named = await db.get<{ id: string }>(
      "SELECT id FROM split_folder WHERE deleted_at IS NULL AND name = ? ORDER BY created_at, id LIMIT 1",
      [clean],
    );
    const id = named?.id ?? (await folders.createFolder(clean));
    await repos.setSetting(ONE_OFFS_FOLDER_KEY, id);
    return id;
  }

  async function fileInFolder(oneOffId: string, folderId: string): Promise<void> {
    const t = now();
    const cur = await db.all<{ id: string; folder_id: string }>(
      "SELECT id, folder_id FROM split_folder_item WHERE programme_id = ? AND deleted_at IS NULL",
      [oneOffId],
    );
    if (cur.length === 1 && cur[0]!.folder_id === folderId) return;
    for (const c of cur) await db.run("UPDATE split_folder_item SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, c.id]);
    await db.run(
      "INSERT INTO split_folder_item (id, folder_id, programme_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      [newId(), folderId, oneOffId, t, t],
    );
  }

  /** Writes the row into an existing One-Offs folder. The caller holds the transaction when this runs inside a larger import. */
  async function saveNow(plan: SingleWorkoutPlan, name: string, folderId: string): Promise<SavedOneOff> {
    const parsed = parseSingleWorkoutPlan(JSON.stringify(plan));
    if (!parsed) throw new Error("Invalid single workout");
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) throw new Error("A saved workout needs a name");
    const id = newId();
    const t = now();
    await db.run(
      "INSERT INTO saved_one_off (id, name, plan_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      [id, clean, JSON.stringify(parsed), t, t],
    );
    await fileInFolder(id, folderId);
    const chosen = chosenStyleOfPlan(parsed);
    if (chosen) await styles.set("saved_one_off", id, chosen);
    return { id, name: clean, plan: parsed, createdAt: t, folderId };
  }

  async function save(plan: SingleWorkoutPlan, name: string, folderName: string): Promise<SavedOneOff> {
    const folderId = await ensureOneOffsFolder(folderName);
    return db.transaction(() => saveNow(plan, name, folderId));
  }

  async function list(): Promise<SavedOneOff[]> {
    const rows = await db.all<{ id: string; name: string; plan_json: string; created_at: number; folder_id: string | null }>(
      `SELECT o.id, o.name, o.plan_json, o.created_at, f.id AS folder_id
         FROM saved_one_off o
         LEFT JOIN split_folder_item i ON i.programme_id = o.id AND i.deleted_at IS NULL
         LEFT JOIN split_folder f ON f.id = i.folder_id AND f.deleted_at IS NULL
        WHERE o.deleted_at IS NULL
        ORDER BY o.created_at DESC, o.id`,
    );
    const out: SavedOneOff[] = [];
    for (const r of rows) {
      const plan = parseSingleWorkoutPlan(r.plan_json);
      if (!plan) continue;
      const style = await styles.styleForSavedOneOff(r.id, r.plan_json);
      // Keep stored sets and reps: a pre-start edit or a finished session may have changed them.
      // Choosing a style still rewrites the scheme through setTrainingStyle.
      // An untouched older high-volume default (4 × 10–12) is rewritten to the current 3 × 8–10 scheme.
      const styled = style ? { ...plan, style, styleChosen: true } : plan;
      const next = style === "volume"
        ? {
            ...styled,
            exercises: styled.exercises.map((e) => (
              e.prescribed?.length || e.sets !== 4 || e.repMin !== 10 || e.repMax !== 12
                ? e
                : { ...e, ...STYLE_SCHEME.volume }
            )),
          }
        : styled;
      out.push({
        id: r.id,
        name: r.name,
        plan: next,
        createdAt: Number(r.created_at),
        folderId: r.folder_id,
      });
    }
    return out;
  }

  async function get(id: string): Promise<SavedOneOff | null> {
    return (await list()).find((row) => row.id === id) ?? null;
  }

  async function rename(id: string, name: string): Promise<void> {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) throw new Error("A saved workout needs a name");
    const row = await db.get("SELECT 1 AS x FROM saved_one_off WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!row) throw new Error("Unknown saved workout");
    await db.run("UPDATE saved_one_off SET name = ?, updated_at = ? WHERE id = ?", [clean, now(), id]);
  }

  /** Soft-deletes the saved workout and its folder membership. Logged history is untouched. */
  async function removeNow(id: string): Promise<void> {
    const row = await db.get("SELECT 1 AS x FROM saved_one_off WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!row) throw new Error("Unknown saved workout");
    const t = now();
    await db.run("UPDATE split_folder_item SET deleted_at = ?, updated_at = ? WHERE programme_id = ? AND deleted_at IS NULL", [t, t, id]);
    await db.run("UPDATE saved_one_off SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, id]);
  }

  async function remove(id: string): Promise<void> {
    await db.transaction(() => removeNow(id));
  }

  async function updatePlan(id: string, plan: SingleWorkoutPlan): Promise<void> {
    const parsed = parseSingleWorkoutPlan(JSON.stringify(plan));
    if (!parsed) throw new Error("Invalid single workout");
    const row = await db.get("SELECT 1 AS x FROM saved_one_off WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!row) throw new Error("Unknown saved workout");
    await db.run("UPDATE saved_one_off SET plan_json = ?, updated_at = ? WHERE id = ?", [JSON.stringify(parsed), now(), id]);
    await styles.set("saved_one_off", id, chosenStyleOfPlan(parsed));
  }

  async function setTrainingStyle(id: string, style: TrainingStyle): Promise<SavedOneOff> {
    const row = await get(id);
    if (!row) throw new Error("Unknown saved workout");
    const plan = applyStyleToPlan(row.plan, style);
    await updatePlan(id, plan);
    return (await get(id))!;
  }

  async function rememberSavedId(sessionId: string, savedOneOffId: string): Promise<void> {
    const t = now();
    await db.run(
      `INSERT INTO setting (id, value, created_at, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`,
      [singleWorkoutSavedKey(sessionId), savedOneOffId, t, t],
    );
  }

  async function snapshotPlan(sessionId: string, original: SingleWorkoutPlan): Promise<SingleWorkoutPlan | null> {
    const rows = await db.all<{ slot: string; removed: number; replaced_by: string | null; added: number; position: number | null; set_cap: number | null; superset: string | null }>(
      "SELECT slot_exercise_id AS slot, removed, replaced_by, added, position, set_cap, superset_group AS superset FROM session_exercise WHERE session_id = ? AND deleted_at IS NULL",
      [sessionId],
    );
    const states: Record<string, { slot: string; removed: boolean; added: boolean; position: number | null; superset: string | null; replacedBy: string | null; setCap: number | null }> = {};
    for (const r of rows) {
      states[r.slot] = {
        slot: r.slot,
        removed: r.removed === 1,
        added: r.added === 1,
        position: r.position,
        superset: r.superset,
        replacedBy: r.replaced_by,
        setCap: r.set_cap,
      };
    }
    const historyOrdered = rows.some((r) => r.position !== null && r.position < 0);
    const programmeSlots = rows.filter((r) => r.added !== 1).map((r) => r.slot);
    const order = historyOrdered
      ? rows
          .filter((r) => r.removed !== 1)
          .sort((a, b) => {
            const ar = a.position !== null && a.position < 0 ? -a.position : Number.MAX_SAFE_INTEGER;
            const br = b.position !== null && b.position < 0 ? -b.position : Number.MAX_SAFE_INTEGER;
            return ar - br;
          })
          .map((r) => r.slot)
      : orderSlots(programmeSlots, states);
    const exercises: SingleWorkoutExerciseRx[] = [];
    for (const slot of order) {
      const st = states[slot];
      if (!st || st.removed) continue;
      const exerciseId = st.replacedBy ?? slot;
      const fromSlot = original.exercises.find((e) => e.exerciseId === slot);
      const fromShown = original.exercises.find((e) => e.exerciseId === exerciseId);
      const kept = fromSlot ?? fromShown;
      const ad = kept ? null : await repos.adHocDayExercise(exerciseId);
      exercises.push({
        exerciseId,
        sets: st.setCap ?? kept?.sets ?? ad?.sets ?? 3,
        repMin: kept?.repMin ?? ad?.repMin ?? 8,
        repMax: kept?.repMax ?? ad?.repMax ?? 12,
      });
    }
    if (exercises.length === 0) return null;
    return { ...original, exercises };
  }

  async function defaultName(plan: SingleWorkoutPlan): Promise<string> {
    const lang = (await repos.getLanguage()) === "ar" ? "ar" : "en";
    const groups = lang === "ar" ? arProgramme : enProgramme;
    const months = lang === "ar" ? arDate : enDate;
    const d = new Date(now());
    const month = months[`date.month.${d.getMonth() + 1}` as keyof typeof enDate];
    const date = `${d.getDate()} ${month}`;
    const muscle = (g: LibraryGroup) => groups[`group.${g}` as keyof typeof enProgramme] ?? g;
    return defaultSavedOneOffName(plan, {
      date,
      muscles: plan.muscles.map(muscle).join(lang === "ar" ? "، " : ", "),
      random: groups["single.preview.random"],
      crazy: groups["single.preview.crazy"],
      split: groups[`single.split.${plan.split}` as keyof typeof enProgramme] ?? plan.split,
    });
  }

  async function folderName(): Promise<string> {
    return (await repos.getLanguage()) === "ar" ? arProgramme["single.oneOffs"] : enProgramme["single.oneOffs"];
  }

  /**
   * After a finished single workout: keep One-Offs in step with structural changes.
   * Discarded or empty sessions write nothing. Unmodified sessions leave One-Offs as they are.
   */
  async function applyAfterSession(sessionId: string): Promise<void> {
    const session = await db.get<{ status: string; deleted_at: number | null; single: number }>(
      `SELECT s.status, s.deleted_at, ${isSingleWorkoutSql("s")} AS single FROM session s WHERE s.id = ?`,
      [sessionId],
    );
    if (!session || session.deleted_at != null || session.status !== "finished" || Number(session.single) !== 1) return;
    const logged = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM workout_set WHERE session_id = ? AND deleted_at IS NULL", [sessionId]);
    if (Number(logged?.n ?? 0) === 0) return;
    const raw = await db.get<{ value: string }>("SELECT value FROM setting WHERE id = ? AND deleted_at IS NULL", [singleWorkoutPlanKey(sessionId)]);
    const original = parseSingleWorkoutPlan(raw?.value ?? null);
    if (!original) return;
    const snapshot = await snapshotPlan(sessionId, original);
    if (!snapshot || sameSingleWorkoutStructure(original, snapshot)) return;
    const savedId = (await db.get<{ value: string }>("SELECT value FROM setting WHERE id = ? AND deleted_at IS NULL", [singleWorkoutSavedKey(sessionId)]))?.value ?? null;
    if (savedId && (await get(savedId))) {
      await updatePlan(savedId, snapshot);
      return;
    }
    const row = await save(snapshot, await defaultName(snapshot), await folderName());
    await rememberSavedId(sessionId, row.id);
  }

  return { save, saveNow, list, get, rename, remove, removeNow, updatePlan, setTrainingStyle, ensureOneOffsFolder, oneOffsFolderId, folderName, applyAfterSession };
}

export type SavedOneOffRepo = ReturnType<typeof createSavedOneOffRepo>;
