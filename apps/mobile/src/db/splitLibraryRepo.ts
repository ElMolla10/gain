import type { Db, Deps } from "./driver";
import type { Repos } from "./repos";
import { createTrainingStyleRepo } from "./trainingStyleRepo";

/** The current split cannot be deleted: the lifter switches to another split first. Nothing is written. */
export class CurrentSplitDelete extends Error {
  constructor() {
    super("The current split cannot be deleted");
  }
}

/** A workout is open on the split being deleted. Finish or discard it first. Nothing is written. */
export class SplitWorkoutOpen extends Error {
  constructor() {
    super("Finish your open workout before deleting this split");
  }
}

export class FolderNameEmpty extends Error {
  constructor() {
    super("A folder needs a name");
  }
}

export interface SplitFolder {
  id: string;
  name: string;
  position: number;
  /** Saved splits filed in it (deleted splits not counted). */
  splitIds: string[];
  collapsed: boolean;
}

export interface SplitLibrary {
  folders: SplitFolder[];
  /** programmeId -> folderId, only for live splits filed in a live folder. */
  folderOf: Record<string, string>;
}

/** Device-only: which folders are collapsed on this phone. A view preference, not lifter data, so it is not synced. */
const COLLAPSED_KEY = "split_folders_collapsed";

const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase();

/**
 * Saved splits library: one level of folders, moving splits between them, and renaming, duplicating and deleting a saved split.
 * Everything is local SQLite first (offline-first). Folders and membership are ordinary synced rows (soft deletes, updated_at), so they
 * follow the lifter to another phone. Deleting a split only soft-deletes the split row: its versions, days and every logged session stay,
 * so workout history is kept.
 */
export function createSplitLibraryRepo(db: Db, deps: Deps, repos: Repos) {
  const styles = createTrainingStyleRepo(db, deps);
  const { newId, now } = deps;

  async function activeProgrammeId(): Promise<string | null> {
    return (await repos.getLatestProgrammeVersion())?.programmeId ?? null;
  }

  async function collapsedIds(): Promise<Set<string>> {
    try {
      const raw = await repos.getSetting(COLLAPSED_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  }

  async function listLibrary(): Promise<SplitLibrary> {
    const folders = await db.all<{ id: string; name: string; position: number }>(
      "SELECT id, name, position FROM split_folder WHERE deleted_at IS NULL ORDER BY position, created_at, id",
    );
    const items = await db.all<{ folder_id: string; programme_id: string }>(
      `SELECT i.folder_id, i.programme_id FROM split_folder_item i
         JOIN split_folder f ON f.id = i.folder_id AND f.deleted_at IS NULL
         JOIN programme p ON p.id = i.programme_id AND p.deleted_at IS NULL AND p.kind = 'user'
        WHERE i.deleted_at IS NULL`,
    );
    const collapsed = await collapsedIds();
    const folderOf: Record<string, string> = {};
    for (const it of items) folderOf[it.programme_id] = it.folder_id;
    return {
      folders: folders.map((f) => ({
        id: f.id,
        name: f.name,
        position: Number(f.position),
        splitIds: items.filter((it) => it.folder_id === f.id).map((it) => it.programme_id),
        collapsed: collapsed.has(f.id),
      })),
      folderOf,
    };
  }

  async function setFolderCollapsed(folderId: string, collapsed: boolean): Promise<void> {
    const set = await collapsedIds();
    if (collapsed) set.add(folderId);
    else set.delete(folderId);
    await repos.setSetting(COLLAPSED_KEY, JSON.stringify([...set].sort()));
  }

  async function liveFolder(folderId: string): Promise<boolean> {
    return !!(await db.get("SELECT 1 AS x FROM split_folder WHERE id = ? AND deleted_at IS NULL", [folderId]));
  }

  async function createFolder(name: string): Promise<string> {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) throw new FolderNameEmpty();
    const id = newId();
    await db.transaction(async () => {
      const t = now();
      const pos = await db.get<{ n: number }>("SELECT COALESCE(MAX(position), -1) + 1 AS n FROM split_folder WHERE deleted_at IS NULL");
      await db.run("INSERT INTO split_folder (id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [id, clean, Number(pos?.n ?? 0), t, t]);
    });
    return id;
  }

  async function renameFolder(folderId: string, name: string): Promise<void> {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) throw new FolderNameEmpty();
    await db.run("UPDATE split_folder SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", [clean, now(), folderId]);
  }

  /** Removes the folder only. The splits inside go back to the plain list (unfiled); none of them is deleted. */
  async function deleteFolder(folderId: string): Promise<void> {
    await db.transaction(async () => {
      const t = now();
      await db.run("UPDATE split_folder_item SET deleted_at = ?, updated_at = ? WHERE folder_id = ? AND deleted_at IS NULL", [t, t, folderId]);
      await db.run("UPDATE split_folder SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", [t, t, folderId]);
    });
  }

  /** Files a saved split in a folder, or takes it out of every folder (folderId null). One folder per split. */
  async function moveSplitToFolder(programmeId: string, folderId: string | null): Promise<void> {
    const split = await db.get("SELECT 1 AS x FROM programme WHERE id = ? AND deleted_at IS NULL AND kind = 'user'", [programmeId]);
    if (!split) throw new Error("Unknown split");
    if (folderId !== null && !(await liveFolder(folderId))) throw new Error("Unknown folder");
    await db.transaction(async () => {
      const t = now();
      const cur = await db.all<{ id: string; folder_id: string }>("SELECT id, folder_id FROM split_folder_item WHERE programme_id = ? AND deleted_at IS NULL", [programmeId]);
      if (folderId !== null && cur.length === 1 && cur[0]!.folder_id === folderId) return;
      for (const c of cur) await db.run("UPDATE split_folder_item SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, c.id]);
      if (folderId !== null) {
        await db.run("INSERT INTO split_folder_item (id, folder_id, programme_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [newId(), folderId, programmeId, t, t]);
      }
    });
  }

  async function renameSplit(programmeId: string, name: string): Promise<void> {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) throw new Error("A split needs a name");
    const p = await db.get("SELECT 1 AS x FROM programme WHERE id = ? AND deleted_at IS NULL AND kind = 'user'", [programmeId]);
    if (!p) throw new Error("Unknown split");
    await db.run("UPDATE programme SET name = ?, updated_at = ? WHERE id = ?", [clean, now(), programmeId]);
  }

  /**
   * Copies a saved split's current content (its newest version) into a NEW saved split, in the same folder. The active split does not
   * change. The copy gets a name no other saved split has ("X (copy)", then "X (copy 2)"...), because two saved splits with one name read
   * as one split.
   */
  async function duplicateSplit(programmeId: string, copyLabel: (name: string, n: number) => string): Promise<{ programmeId: string; name: string }> {
    const src = await db.get<{ name: string; is_sample: number }>("SELECT name, is_sample FROM programme WHERE id = ? AND deleted_at IS NULL AND kind = 'user'", [programmeId]);
    if (!src) throw new Error("Unknown split");
    const v = await db.get<{ id: string }>("SELECT id FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL ORDER BY version DESC LIMIT 1", [programmeId]);
    if (!v) throw new Error("Unknown split");
    return db.transaction(async () => {
      const t = now();
      const taken = new Set((await db.all<{ name: string }>("SELECT name FROM programme WHERE deleted_at IS NULL AND kind = 'user'")).map((r) => nameKey(r.name)));
      let n = 1;
      let name = copyLabel(src.name, n);
      while (taken.has(nameKey(name))) name = copyLabel(src.name, ++n);
      const copyId = newId();
      await db.run("INSERT INTO programme (id, name, is_sample, created_at, updated_at) VALUES (?, ?, 0, ?, ?)", [copyId, name, t, t]);
      await styles.copy("programme", programmeId, copyId);
      const versionId = newId();
      await db.run("INSERT INTO programme_version (id, programme_id, version, created_at, updated_at) VALUES (?, ?, 1, ?, ?)", [versionId, copyId, t, t]);
      const days = await db.all<{ id: string; name: string; position: number }>("SELECT id, name, position FROM programme_day WHERE programme_version_id = ? AND deleted_at IS NULL ORDER BY position", [v.id]);
      for (const d of days) {
        const dayId = newId();
        await db.run("INSERT INTO programme_day (id, programme_version_id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [dayId, versionId, d.name, d.position, t, t]);
        await styles.copy("programme_day", d.id, dayId);
        const ex = await db.all<{ exercise_id: string; position: number; sets: number; rep_min: number; rep_max: number; rep_ceiling: number | null; top_sets: number | null; is_goal_lift: number; track_effort: number }>(
          "SELECT exercise_id, position, sets, rep_min, rep_max, rep_ceiling, top_sets, is_goal_lift, track_effort FROM programme_day_exercise WHERE programme_day_id = ? AND deleted_at IS NULL ORDER BY position",
          [d.id],
        );
        for (const e of ex) {
          await db.run(
            `INSERT INTO programme_day_exercise (id, programme_day_id, exercise_id, position, sets, rep_min, rep_max, rep_ceiling, top_sets, is_goal_lift, track_effort, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [newId(), dayId, e.exercise_id, e.position, e.sets, e.rep_min, e.rep_max, e.rep_ceiling, e.top_sets, e.is_goal_lift, e.track_effort, t, t],
          );
        }
      }
      const folder = await db.get<{ folder_id: string }>(
        "SELECT i.folder_id FROM split_folder_item i JOIN split_folder f ON f.id = i.folder_id AND f.deleted_at IS NULL WHERE i.programme_id = ? AND i.deleted_at IS NULL",
        [programmeId],
      );
      if (folder) await db.run("INSERT INTO split_folder_item (id, folder_id, programme_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [newId(), folder.folder_id, copyId, t, t]);
      return { programmeId: copyId, name };
    });
  }

  /**
   * Removes a saved split from Saved splits. The current split is refused, and so is a split with an open workout. Only the split row (and
   * its folder membership) is soft-deleted: versions, days, exercises and every session logged on it stay, so history keeps them.
   */
  async function deleteSplit(programmeId: string): Promise<void> {
    const p = await db.get("SELECT 1 AS x FROM programme WHERE id = ? AND deleted_at IS NULL AND kind = 'user'", [programmeId]);
    if (!p) throw new Error("Unknown split");
    if ((await activeProgrammeId()) === programmeId) throw new CurrentSplitDelete();
    const open = await db.get(
      "SELECT 1 AS x FROM session s JOIN programme_version pv ON pv.id = s.programme_version_id WHERE pv.programme_id = ? AND s.status = 'in_progress' AND s.deleted_at IS NULL LIMIT 1",
      [programmeId],
    );
    if (open) throw new SplitWorkoutOpen();
    await db.transaction(async () => {
      const t = now();
      // Planned (never started) sessions of this split are voided with their targets, as when the plan changes.
      const planned = await db.all<{ id: string }>(
        "SELECT s.id FROM session s JOIN programme_version pv ON pv.id = s.programme_version_id WHERE pv.programme_id = ? AND s.status = 'planned' AND s.deleted_at IS NULL",
        [programmeId],
      );
      for (const s of planned) {
        await db.run("UPDATE decision_log SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND target_id IN (SELECT id FROM target WHERE session_id = ?)", [t, t, s.id]);
        await db.run("UPDATE target SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL", [t, t, s.id]);
        await db.run("UPDATE session SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, s.id]);
      }
      await db.run("UPDATE split_folder_item SET deleted_at = ?, updated_at = ? WHERE programme_id = ? AND deleted_at IS NULL", [t, t, programmeId]);
      await db.run("UPDATE programme SET deleted_at = ?, updated_at = ? WHERE id = ?", [t, t, programmeId]);
    });
  }

  return { listLibrary, createFolder, renameFolder, deleteFolder, moveSplitToFolder, setFolderCollapsed, renameSplit, duplicateSplit, deleteSplit };
}

export type SplitLibraryRepo = ReturnType<typeof createSplitLibraryRepo>;
