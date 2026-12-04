import { describe, expect, it } from "vitest";
import { collapseDuplicatePrograms, programmeNameKey } from "../src/db/collapsePrograms";
import { LATEST_VERSION, migrate } from "../src/db/migrations";
import { updateExercise } from "../src/logic/programmeDraft";
import { freshDb } from "./helpers";

async function seeded() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const sample = (await ctx.programmes.getActive())!;
  const base = await ctx.programmes.loadDraft(sample.versionId);
  /** Trains the next day of whatever program is active, so a finished session sits on that program's current version. */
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
  const make = async (name: string, activate: boolean) => {
    ctx.deps.tick();
    return ctx.programmes.createProgramme({ ...base, name }, { activate });
  };
  const live = async () => (await ctx.db.all<{ id: string; name: string }>("SELECT id, name FROM programme WHERE deleted_at IS NULL AND kind = 'user' AND is_sample = 0")).map((r) => r.id);
  return { ...ctx, base, sample, make, train, live };
}

describe("collapse duplicate programs (migration v22)", () => {
  it("matches names trimmed, spaced once and case-insensitive", () => {
    expect(programmeNameKey("  Upper  body, 3 days ")).toBe(programmeNameKey("upper body, 3 DAYS"));
    expect(programmeNameKey("Upper body, 3 days")).not.toBe(programmeNameKey("Upper body, 4 days"));
  });

  it("folds same-name programs into the active one; sessions stay linked; versions are kept", async () => {
    const s = await seeded();
    const a = await s.make("Upper body, 3 days", true);
    const sessionA = await s.train(); // logged on the old duplicate while it was active
    const b = await s.make("upper body, 3 days ", false);
    const c = await s.make("Upper body, 3 days", true); // the active one, newest
    const sessionC = await s.train();
    await s.programmes.saveNewVersion(c.programmeId, updateExercise(await s.programmes.loadDraft(c.versionId), 0, 0, { sets: 6 })); // "Version 2"
    const latestBefore = (await s.programmes.getActive())!;
    const contentBefore = await s.programmes.loadDraft(latestBefore.versionId);
    const verCount = async () => Number((await s.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM programme_version WHERE deleted_at IS NULL"))!.n);
    const versionsBefore = await verCount();
    expect(await s.live()).toHaveLength(3);

    const r = await collapseDuplicatePrograms(s.db, 9_000_000_000_000);
    expect(r).toEqual({ groups: 1, merged: 2 });

    expect(await s.live()).toEqual([c.programmeId]);
    const list = await s.programmes.listProgrammes();
    expect(list.filter((p) => p.name === "Upper body, 3 days")).toHaveLength(1);
    // The active program is kept as is: same id, same current version, same content.
    const active = (await s.programmes.getActive())!;
    expect(active.programmeId).toBe(c.programmeId);
    expect(active.versionId).toBe(latestBefore.versionId);
    expect(await s.programmes.loadDraft(active.versionId)).toEqual(contentBefore);
    // Nothing was dropped: every version survives, under the kept program, with unique numbers and the kept program's on top.
    expect(await verCount()).toBe(versionsBefore);
    const nums = await s.db.all<{ version: number }>("SELECT version FROM programme_version WHERE programme_id = ? AND deleted_at IS NULL ORDER BY version", [c.programmeId]);
    const owned = nums.length;
    expect(nums.map((n) => n.version)).toEqual(Array.from({ length: owned }, (_, i) => i + 1));
    expect((await s.programmes.getActive())!.version).toBe(owned);
    // Logged sessions still resolve to their days, now under the one program.
    for (const id of [sessionA, sessionC]) {
      const row = await s.db.get<{ pid: string; day: string; status: string }>(
        "SELECT pv.programme_id AS pid, d.name AS day, s.status FROM session s JOIN programme_version pv ON pv.id = s.programme_version_id JOIN programme_day d ON d.id = s.programme_day_id WHERE s.id = ?",
        [id],
      );
      expect(row).toMatchObject({ pid: c.programmeId, status: "finished" });
      expect(row!.day).toBeTruthy();
    }
    expect(list.find((p) => p.programmeId === c.programmeId)!.finishedSessions).toBe(2);
    // The emptied rows are soft-deleted, not removed.
    const gone = await s.db.all<{ id: string; deleted_at: number | null }>("SELECT id, deleted_at FROM programme WHERE id IN (?, ?)", [a.programmeId, b.programmeId]);
    expect(gone).toHaveLength(2);
    expect(gone.every((g) => g.deleted_at === 9_000_000_000_000)).toBe(true);
    // The next workout still plans from the kept program.
    expect((await s.repos.getNextDay())!.programmeName).toBe("Upper body, 3 days");
  });

  it("with no active duplicate, keeps the one with the newest content and the active setting still resolves", async () => {
    const s = await seeded();
    const old = await s.make("Push / Pull / Legs", false);
    const newer = await s.make("push / pull / legs", false);
    await s.programmes.saveNewVersion(old.programmeId, updateExercise(await s.programmes.loadDraft(old.versionId), 0, 0, { sets: 5 }), { background: true }); // old gets the newest write
    const r = await collapseDuplicatePrograms(s.db);
    expect(r.merged).toBe(1);
    expect(await s.live()).toEqual([old.programmeId]);
    expect(newer.programmeId).not.toBe(old.programmeId);
    expect((await s.programmes.getActive())!.programmeId).toBe(s.sample.programmeId);
  });

  it("never merges programs with different names, the sample with a same-named program of the lifter's, or runs twice into a change", async () => {
    const s = await seeded();
    const x = await s.make("Upper body, 3 days", false);
    const y = await s.make("Upper body, 4 days", false);
    const z = await s.make(s.sample.programmeName, false); // same name as the starter program, but one is a sample
    const r = await collapseDuplicatePrograms(s.db);
    expect(r).toEqual({ groups: 0, merged: 0 });
    expect((await s.live()).sort()).toEqual([x.programmeId, y.programmeId, z.programmeId].sort());
    expect((await s.programmes.listProgrammes()).some((p) => p.programmeId === s.sample.programmeId)).toBe(true);
  });

  it("runs as migration 22 on an existing database and leaves a current one alone", async () => {
    const s = await seeded();
    await s.make("Upper body, 3 days", true);
    await s.train();
    await s.make("Upper body, 3 days", false);
    await s.make("UPPER BODY, 3 DAYS", false);
    await s.db.exec("PRAGMA user_version = 21");
    const m = await migrate(s.db);
    expect(m).toMatchObject({ from: 21, to: LATEST_VERSION });
    expect(await s.live()).toHaveLength(1);
    expect((await s.programmes.listProgrammes()).find((p) => p.name === "Upper body, 3 days")!.finishedSessions).toBe(1);
    expect(await migrate(s.db)).toEqual({ from: LATEST_VERSION, to: LATEST_VERSION });
    expect(await s.live()).toHaveLength(1);
  });
});
