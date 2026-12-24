import type { Db, Deps } from "./driver";
import type { Repos } from "./repos";
import type { SplitLibraryRepo } from "./splitLibraryRepo";
import { parseSingleWorkoutPlan, type SingleWorkoutPlan } from "../logic/singleWorkout";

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

  async function save(plan: SingleWorkoutPlan, name: string, folderName: string): Promise<SavedOneOff> {
    const parsed = parseSingleWorkoutPlan(JSON.stringify(plan));
    if (!parsed) throw new Error("Invalid single workout");
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) throw new Error("A saved workout needs a name");
    const folderId = await ensureOneOffsFolder(folderName);
    const id = newId();
    const t = now();
    await db.transaction(async () => {
      await db.run(
        "INSERT INTO saved_one_off (id, name, plan_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        [id, clean, JSON.stringify(parsed), t, t],
      );
      await fileInFolder(id, folderId);
    });
    return { id, name: clean, plan: parsed, createdAt: t, folderId };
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
      out.push({ id: r.id, name: r.name, plan, createdAt: Number(r.created_at), folderId: r.folder_id });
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
  async function remove(id: string): Promise<void> {
    const row = await db.get("SELECT 1 AS x FROM saved_one_off WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!row) throw new Error("Unknown saved workout");
    await db.transaction(async () => {
      const t = now();
      await db.run("UPDATE split_folder_item SET deleted_at = ?, updated_at = ? WHERE programme_id = ? AND deleted_at IS NULL", [t, t, id]);
      await db.run("UPDATE saved_one_off SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, id]);
    });
  }

  return { save, list, get, rename, remove, ensureOneOffsFolder, oneOffsFolderId };
}

export type SavedOneOffRepo = ReturnType<typeof createSavedOneOffRepo>;
