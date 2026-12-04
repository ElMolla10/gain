import type { Db } from "./driver";

/** Two programs are the same program when their names match after trimming, collapsing spaces and ignoring case. */
export const programmeNameKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** Added to the kept program's own version numbers while the moved ones are slotted in below them. */
const SHIFT = 1_000_000;

/**
 * One saved split = one entry. Older builds could leave several programs with the same name (the lifter sees them as one program).
 * This folds each such group into ONE program, keeping every row:
 *  - kept: the active program, else the one with the newest content (latest version written), else the one with the most finished
 *    workouts, else the oldest;
 *  - the other programs' versions are re-parented under the kept program, numbered BELOW its own, so the kept program's current
 *    content stays the latest and every logged session still points at the day it was done with;
 *  - short-week rows and the active-program setting follow the kept program;
 *  - the emptied program rows are soft-deleted (never hard-deleted).
 * Programs with different names are never touched, nor are samples merged with the lifter's own, nor the hidden import history.
 * Runs inside the migration's transaction. Safe to run again: with no duplicates left it changes nothing.
 */
export async function collapseDuplicatePrograms(db: Db, nowMs: number = Date.now()): Promise<{ groups: number; merged: number }> {
  const rows = await db.all<{ id: string; name: string; is_sample: number; created_at: number; newest: number | null; finished: number }>(
    `SELECT p.id, p.name, p.is_sample, p.created_at,
            (SELECT MAX(pv.created_at) FROM programme_version pv WHERE pv.programme_id = p.id AND pv.deleted_at IS NULL) AS newest,
            (SELECT COUNT(*) FROM session s JOIN programme_version pv ON pv.id = s.programme_version_id
              WHERE pv.programme_id = p.id AND s.status = 'finished' AND s.deleted_at IS NULL) AS finished
       FROM programme p
      WHERE p.deleted_at IS NULL AND p.kind = 'user'
        AND EXISTS (SELECT 1 FROM programme_version v WHERE v.programme_id = p.id AND v.deleted_at IS NULL)`,
  );
  const setting = await db.get<{ value: string }>("SELECT value FROM setting WHERE id = 'active_programme_id' AND deleted_at IS NULL");
  // The app's own rule: no setting means the oldest program is the active one.
  const oldest = [...rows].sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id))[0];
  const activeId = setting?.value && rows.some((r) => r.id === setting.value) ? setting.value : (oldest?.id ?? "");

  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = `${r.is_sample}|${programmeNameKey(r.name)}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  let merged = 0;
  let touched = 0;
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const ordered = [...members].sort(
      (a, b) =>
        Number(b.id === activeId) - Number(a.id === activeId) ||
        Number(b.newest ?? 0) - Number(a.newest ?? 0) ||
        Number(b.finished) - Number(a.finished) ||
        a.created_at - b.created_at ||
        a.id.localeCompare(b.id),
    );
    const keeper = ordered[0]!;
    const others = ordered.slice(1);
    const moved: string[] = [];
    for (const o of others) {
      const vs = await db.all<{ id: string }>("SELECT id FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL", [o.id]);
      moved.push(...vs.map((v) => v.id));
    }
    // Oldest first, so the numbers follow the order the content was written.
    const ranked = moved.length
      ? await db.all<{ id: string }>(`SELECT id FROM programme_version WHERE id IN (${moved.map(() => "?").join(",")}) ORDER BY created_at, id`, moved)
      : [];
    const m = ranked.length;
    // 1. lift the kept program's own numbers out of the way, 2. slot the moved versions in as 1..m, 3. put the kept ones back above them.
    await db.run("UPDATE programme_version SET version = version + ?, updated_at = ? WHERE programme_id = ? AND deleted_at IS NULL", [SHIFT, nowMs, keeper.id]);
    for (const [i, v] of ranked.entries()) {
      await db.run("UPDATE programme_version SET programme_id = ?, version = ?, updated_at = ? WHERE id = ?", [keeper.id, i + 1, nowMs, v.id]);
    }
    await db.run("UPDATE programme_version SET version = version - ?, updated_at = ? WHERE programme_id = ? AND deleted_at IS NULL AND version >= ?", [SHIFT - m, nowMs, keeper.id, SHIFT]);
    for (const o of others) {
      // One active short week per program: a duplicate's active one is left on the emptied program if the kept one already has one.
      await db.run(
        `UPDATE short_week SET programme_id = ?, updated_at = ?
          WHERE programme_id = ? AND deleted_at IS NULL
            AND NOT (status = 'active' AND EXISTS (SELECT 1 FROM short_week k WHERE k.programme_id = ? AND k.status = 'active' AND k.deleted_at IS NULL))`,
        [keeper.id, nowMs, o.id, keeper.id],
      );
      await db.run("UPDATE programme SET deleted_at = ?, updated_at = ? WHERE id = ?", [nowMs, nowMs, o.id]);
      merged++;
    }
    await db.run("UPDATE programme SET updated_at = ? WHERE id = ?", [nowMs, keeper.id]);
    if (activeId && others.some((o) => o.id === activeId)) await db.run("UPDATE setting SET value = ?, updated_at = ? WHERE id = 'active_programme_id'", [keeper.id, nowMs]);
    touched++;
  }
  return { groups: touched, merged };
}
