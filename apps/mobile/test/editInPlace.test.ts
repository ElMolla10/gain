import { describe, expect, it } from "vitest";
import { updateExercise } from "../src/logic/programmeDraft";
import { freshDb } from "./helpers";

/**
 * Editing a program keeps it ONE program: same id, same single entry in Saved splits, nothing numbered or listed as a version.
 * Underneath, the edit is an internal revision so logged sessions keep the days they were done with.
 */
async function seeded() {
  const ctx = await freshDb();
  await ctx.repos.seedIfNeeded();
  const gymId = (await ctx.repos.getActiveGymId())!;
  const gym = await ctx.repos.loadGymFingerprint(gymId);
  const active = (await ctx.programmes.getActive())!;
  const v1 = await ctx.programmes.loadDraft(active.versionId);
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
  return { ...ctx, active, v1, train };
}

describe("editing a program keeps it the same program", () => {
  it("three edits leave one entry with the same id, name and active flag, and the newest content", async () => {
    const { programmes, active, v1 } = await seeded();
    const before = await programmes.listProgrammes();
    expect(before).toHaveLength(1);
    let draft = v1;
    for (const sets of [4, 5, 6]) {
      draft = updateExercise(draft, 0, 0, { sets });
      await programmes.saveNewVersion(active.programmeId, draft);
    }
    const after = await programmes.listProgrammes();
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ programmeId: active.programmeId, name: before[0]!.name, isActive: true, days: before[0]!.days });
    const now = (await programmes.getActive())!;
    expect(now.programmeId).toBe(active.programmeId);
    expect((await programmes.loadDraft(now.versionId)).days[0]!.exercises[0]!.sets).toBe(6);
  });

  it("an edit of a program that is not active changes that one entry and nothing else", async () => {
    const { programmes, active, v1 } = await seeded();
    const other = await programmes.createProgramme({ ...v1, name: "Upper body, 3 days" }, { activate: false });
    await programmes.saveNewVersion(other.programmeId, updateExercise(await programmes.loadDraft(other.versionId), 0, 0, { sets: 5 }), { background: true });
    const list = await programmes.listProgrammes();
    expect(list.map((p) => p.programmeId).sort()).toEqual([active.programmeId, other.programmeId].sort());
    expect(list.filter((p) => p.name === "Upper body, 3 days")).toHaveLength(1);
    expect((await programmes.getActive())!.programmeId).toBe(active.programmeId);
  });

  it("an unchanged save changes nothing", async () => {
    const { programmes, active, v1, db } = await seeded();
    const count = async () => Number((await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM programme_version WHERE deleted_at IS NULL"))!.n);
    const n = await count();
    const r = await programmes.saveNewVersion(active.programmeId, v1);
    expect(r.changed).toBe(false);
    expect(await count()).toBe(n);
  });

  it("the program list never carries a version number or revision count", async () => {
    const { programmes, active, v1 } = await seeded();
    await programmes.saveNewVersion(active.programmeId, updateExercise(v1, 0, 0, { sets: 5 }));
    const [entry] = await programmes.listProgrammes();
    expect(Object.keys(entry!).sort()).toEqual(["createdAt", "dayNames", "days", "finishedSessions", "isActive", "isSample", "name", "programmeId"]);
  });

  it("sessions logged before an edit stay linked to the program and its days", async () => {
    const { programmes, active, v1, db, train } = await seeded();
    const sessionId = await train();
    await programmes.saveNewVersion(active.programmeId, updateExercise(v1, 0, 0, { sets: 5 }));
    const row = await db.get<{ programme_id: string; day: string }>(
      "SELECT pv.programme_id, d.name AS day FROM session s JOIN programme_version pv ON pv.id = s.programme_version_id JOIN programme_day d ON d.id = s.programme_day_id WHERE s.id = ?",
      [sessionId],
    );
    expect(row!.programme_id).toBe(active.programmeId);
    expect(row!.day).toBeTruthy();
    expect((await programmes.listProgrammes())[0]!.finishedSessions).toBe(1);
  });
});
