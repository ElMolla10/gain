import { describe, expect, it } from "vitest";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/migrations";
import { createSplitLibraryRepo, CurrentSplitDelete, SplitWorkoutOpen } from "../src/db/splitLibraryRepo";
import { copyAtVersion } from "./realData";
import { freshDb } from "./helpers";

const copyLabel = (name: string, n: number) => (n === 1 ? name + " (copy)" : name + " (copy " + n + ")");

async function setup() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const lib = createSplitLibraryRepo(ctx.db, ctx.deps, ctx.repos);
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const sample = (await ctx.programmes.getActive())!;
  const base = await ctx.programmes.loadDraft(sample.versionId);
  const make = async (name: string, activate: boolean) => {
    ctx.deps.tick();
    return (await ctx.programmes.createProgramme({ ...base, name }, { activate })).programmeId;
  };
  /** Finish one workout on the next day of the active split. */
  const train = async () => {
    const next = (await ctx.repos.getNextDay())!;
    const exs = await ctx.repos.listDayExercises(next.day.id);
    const { id } = await ctx.workout.startOrResumeSession(next.day.id, gymId);
    const e = exs[0]!;
    for (let i = 0; i < 3; i++) await ctx.workout.logSet({ sessionId: id, exerciseId: e.exerciseId, load: 40, reps: 8 }, { gym, equipment: e.equipment, setup: e.setup });
    ctx.deps.tick();
    await ctx.workout.finishSession(id);
    await ctx.finish.writeNextSessionTargets(id);
    ctx.deps.tick(86_400_000);
    return id;
  };
  const names = async () => (await ctx.programmes.listProgrammes()).map((p) => p.name).sort();
  return { ...ctx, lib, gymId, make, train, names, active: async () => (await ctx.programmes.getActive())!.programmeId };
}

describe("saved split folders", () => {
  it("creates one level of folders, files splits in them, moves them between folders and back out", async () => {
    const s = await setup();
    const a = await s.make("Push Pull Legs", false);
    const b = await s.make("Upper Lower", false);
    expect((await s.lib.listLibrary()).folders).toEqual([]);

    const bulk = await s.lib.createFolder("  Bulk ");
    const home = await s.lib.createFolder("Home");
    let view = await s.lib.listLibrary();
    expect(view.folders.map((f) => [f.name, f.splitIds.length, f.collapsed])).toEqual([["Bulk", 0, false], ["Home", 0, false]]);
    expect(view.folderOf[a]).toBeUndefined();

    await s.lib.moveSplitToFolder(a, bulk);
    await s.lib.moveSplitToFolder(b, bulk);
    view = await s.lib.listLibrary();
    expect(view.folders.find((f) => f.id === bulk)!.splitIds.sort()).toEqual([a, b].sort());

    // Moving to another folder leaves the first one: one folder per split.
    s.deps.tick();
    await s.lib.moveSplitToFolder(a, home);
    view = await s.lib.listLibrary();
    expect(view.folderOf[a]).toBe(home);
    expect(view.folders.find((f) => f.id === bulk)!.splitIds).toEqual([b]);
    expect(await s.db.all("SELECT id FROM split_folder_item WHERE programme_id = ? AND deleted_at IS NULL", [a])).toHaveLength(1);

    // Out of every folder = unfiled.
    s.deps.tick();
    await s.lib.moveSplitToFolder(a, null);
    view = await s.lib.listLibrary();
    expect(view.folderOf[a]).toBeUndefined();

    await expect(s.lib.createFolder("   ")).rejects.toThrow();
    await expect(s.lib.moveSplitToFolder(a, "no-such-folder")).rejects.toThrow();
  });

  it("remembers whether each folder is collapsed", async () => {
    const s = await setup();
    const f = await s.lib.createFolder("Cut");
    await s.lib.setFolderCollapsed(f, true);
    expect((await s.lib.listLibrary()).folders[0]!.collapsed).toBe(true);
    // A new repo on the same database (app reopened) still sees it collapsed.
    const again = createSplitLibraryRepo(s.db, s.deps, s.repos);
    expect((await again.listLibrary()).folders[0]!.collapsed).toBe(true);
    await s.lib.setFolderCollapsed(f, false);
    expect((await s.lib.listLibrary()).folders[0]!.collapsed).toBe(false);
  });

  it("renames a folder, and deleting a folder only unfiles its splits", async () => {
    const s = await setup();
    const a = await s.make("Push Pull Legs", false);
    const before = await s.names();
    const f = await s.lib.createFolder("Bluk");
    await s.lib.renameFolder(f, "Bulk");
    await s.lib.moveSplitToFolder(a, f);
    expect((await s.lib.listLibrary()).folders[0]!.name).toBe("Bulk");
    s.deps.tick();
    await s.lib.deleteFolder(f);
    const view = await s.lib.listLibrary();
    expect(view.folders).toEqual([]);
    expect(view.folderOf[a]).toBeUndefined();
    expect(await s.names()).toEqual(before);
  });
});

describe("rename, duplicate and delete a saved split", () => {
  it("renames a saved split", async () => {
    const s = await setup();
    const a = await s.make("PPL", false);
    await s.lib.renameSplit(a, " Push Pull Legs ");
    expect((await s.programmes.listProgrammes()).find((p) => p.programmeId === a)!.name).toBe("Push Pull Legs");
  });

  it("duplicates the current content into a new saved split in the same folder, with a name no other split has", async () => {
    const s = await setup();
    const a = await s.make("Upper Lower", false);
    const activeBefore = await s.active();
    const f = await s.lib.createFolder("Bulk");
    await s.lib.moveSplitToFolder(a, f);
    const src = (await s.programmes.listProgrammes()).find((p) => p.programmeId === a)!;

    const c1 = await s.lib.duplicateSplit(a, copyLabel);
    expect(c1.name).toBe("Upper Lower (copy)");
    s.deps.tick();
    const c2 = await s.lib.duplicateSplit(a, copyLabel);
    expect(c2.name).toBe("Upper Lower (copy 2)");

    const list = await s.programmes.listProgrammes();
    const copy = list.find((p) => p.programmeId === c1.programmeId)!;
    expect(copy.dayNames).toEqual(src.dayNames);
    expect(copy.isActive).toBe(false);
    expect(await s.active()).toBe(activeBefore);
    const view = await s.lib.listLibrary();
    expect(view.folderOf[c1.programmeId]).toBe(f);
    expect(view.folderOf[c2.programmeId]).toBe(f);
    // Same exercises and sets as the source's newest version.
    const srcV = (await s.programmes.listVersions(a))[0]!.versionId;
    const cpV = (await s.programmes.listVersions(c1.programmeId))[0]!.versionId;
    expect((await s.programmes.loadDraft(cpV)).days).toEqual((await s.programmes.loadDraft(srcV)).days);
  });

  it("duplicating the current split does not switch away from it", async () => {
    const s = await setup();
    const cur = await s.active();
    const c = await s.lib.duplicateSplit(cur, copyLabel);
    expect(await s.active()).toBe(cur);
    expect(c.programmeId).not.toBe(cur);
  });

  it("cannot delete the current split", async () => {
    const s = await setup();
    const cur = await s.active();
    await expect(s.lib.deleteSplit(cur)).rejects.toBeInstanceOf(CurrentSplitDelete);
    expect((await s.programmes.listProgrammes()).some((p) => p.programmeId === cur)).toBe(true);
  });

  it("cannot delete a non-current split that has an open workout", async () => {
    const s = await setup();
    const a = await s.make("Push Pull Legs", true);
    const next = (await s.repos.getNextDay())!;
    const { id } = await s.workout.startOrResumeSession(next.day.id, s.gymId);
    const b = await s.make("Upper Lower", false);
    // The lifter switched splits while a workout was open is refused by the app, so move the open workout onto b directly.
    const bDay = await s.db.get<{ id: string; v: string }>(
      "SELECT d.id, d.programme_version_id AS v FROM programme_day d JOIN programme_version v ON v.id = d.programme_version_id WHERE v.programme_id = ? ORDER BY d.position LIMIT 1",
      [b],
    );
    await s.db.run("UPDATE session SET programme_day_id = ?, programme_version_id = ? WHERE id = ?", [bDay!.id, bDay!.v, id]);
    expect(await s.active()).toBe(a);
    await expect(s.lib.deleteSplit(b)).rejects.toBeInstanceOf(SplitWorkoutOpen);
    expect((await s.programmes.listProgrammes()).some((p) => p.programmeId === b)).toBe(true);
  });

  it("deletes a saved split but keeps its workout history", async () => {
    const s = await setup();
    const a = await s.make("Push Pull Legs", true);
    const done = [await s.train(), await s.train()];
    const b = await s.make("Upper Lower", true);
    expect(await s.active()).toBe(b);
    const historyBefore = (await s.history.listSessions(100)).map((x) => x.id).sort();
    const countBefore = await s.history.countSessions();
    const f = await s.lib.createFolder("Old");
    await s.lib.moveSplitToFolder(a, f);

    s.deps.tick();
    await s.lib.deleteSplit(a);

    expect((await s.programmes.listProgrammes()).some((p) => p.programmeId === a)).toBe(false);
    expect((await s.history.listSessions(100)).map((x) => x.id).sort()).toEqual(historyBefore);
    expect(await s.history.countSessions()).toBe(countBefore);
    for (const id of done) expect(await s.history.getSession(id)).not.toBeNull();
    expect((await s.lib.listLibrary()).folders[0]!.splitIds).toEqual([]);
    expect(await s.active()).toBe(b);
    // Soft delete only: the split row and its versions are still there.
    expect(await s.db.get("SELECT deleted_at FROM programme WHERE id = ?", [a])).toMatchObject({ deleted_at: expect.any(Number) });
    expect((await s.db.all("SELECT id FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL", [a])).length).toBeGreaterThan(0);
  });
});

describe("migration 26: folders for saved splits", () => {
  it("is the latest schema, adds empty folder tables, and keeps every saved split, unfiled", async () => {
    const s = await setup();
    await s.make("Push Pull Legs", false);
    await s.make("Upper Lower", true);
    await s.train();
    expect(LATEST_VERSION).toBeGreaterThanOrEqual(26);
    const before = (await s.programmes.listProgrammes()).map((p) => [p.programmeId, p.name, p.isActive]).sort();
    expect(before.length).toBeGreaterThanOrEqual(3);

    const old = await copyAtVersion(s.db, 25);
    expect(await old.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'split_folder%'")).toEqual([]);
    await old.run("INSERT INTO sync_state (id, value) VALUES ('cursor', '42')");
    expect(await migrate(old, MIGRATIONS.filter((m) => m.version <= 26))).toEqual({ from: 25, to: 26 });
    expect(await old.all("SELECT * FROM split_folder")).toEqual([]);
    expect(await old.all("SELECT * FROM split_folder_item")).toEqual([]);
    const after = (await old.all<{ id: string; name: string }>("SELECT id, name FROM programme WHERE deleted_at IS NULL AND kind = 'user'")).map((r) => [r.id, r.name]).sort();
    expect(after).toEqual(before.map(([id, name]) => [id, name]).sort());
    // Sync reads from the start once, so folder rows an older version skipped are fetched.
    expect(await old.get("SELECT value FROM sync_state WHERE id = 'cursor'")).toEqual({ value: "0" });
    expect(await migrate(old, MIGRATIONS.filter((m) => m.version <= 26))).toEqual({ from: 26, to: 26 });
    expect(MIGRATIONS.some((m) => m.version === 26)).toBe(true);
  });
});
