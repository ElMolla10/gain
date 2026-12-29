import React, { type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDb } from "./helpers";
import { createMlEvaluationRepo } from "../src/db/mlEvaluationRepo";
import { translate } from "../src/i18n/format";
import { SET_DELETE_UNDO_MS, useWorkoutSession, type WorkoutSession } from "../src/hooks/useWorkoutSession";
import { MemoWorkoutSetRow, sameRowProps, WorkoutSetRow, type WorkoutSetRowProps } from "../src/components/WorkoutSetRow";
import { dockKey } from "../src/logic/dockModel";
import { OutlierCheckRow, WorkoutExerciseSection } from "../src/components/WorkoutExerciseSection";
import { REST_KEYS } from "../src/logic/restAlert";
import { elapsedMs } from "../src/logic/workoutClock";
import { sessionMinutes } from "../src/logic/historyRows";
import { plannedWorkRows } from "../src/logic/sessionLine";

// Run the session hook against the real SQLite repositories. Only React's host and
// native delivery are substituted; no logging, prescription, or rest logic is mocked.
const feedback = vi.hoisted(() => ({ tick: vi.fn(), untick: vi.fn() }));
const host = vi.hoisted(() => ({ values: [] as any[], writes: [] as number[], index: 0, effects: [] as (() => void)[], services: null as any, dayId: "" }));
vi.mock("../src/haptics", () => ({ haptics: { tick: feedback.tick, untick: feedback.untick, restOver: () => {}, celebrate: () => {} } }));
vi.mock("react", async original => {
  const actual = await original<typeof import("react")>();
  const same = (a: unknown[] | undefined, b: unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const useMemo = (fn: () => unknown, deps?: unknown[]) => {
    const index = host.index++;
    const prev = host.values[index];
    if (!prev || !same(prev.deps, deps)) host.values[index] = { value: fn(), deps };
    return host.values[index].value;
  };
  return { ...actual,
    useState: (initial: unknown) => {
      const index = host.index++;
      if (!(index in host.values)) host.values[index] = typeof initial === "function" ? initial() : initial;
      return [host.values[index], (update: any) => { host.writes.push(index); host.values[index] = typeof update === "function" ? update(host.values[index]) : update; }];
    },
    useRef: (initial: unknown) => { const index = host.index++; return host.values[index] ??= { current: initial }; },
    useMemo,
    useCallback: (fn: unknown, deps: unknown[]) => useMemo(() => fn, deps),
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
      const index = host.index++;
      const prev = host.values[index];
      if (prev && same(prev.deps, deps)) return;
      host.values[index] = { deps, cleanup: prev?.cleanup };
      host.effects.push(() => { prev?.cleanup?.(); host.values[index].cleanup = effect(); });
    },
  };
});
const native = vi.hoisted(() => ({ appState: [] as ((s: string) => void)[], alert: vi.fn(), sync: vi.fn(async (_p?: any) => {}), stop: vi.fn(async () => {}), reconcile: vi.fn(async (_open?: () => Promise<boolean>) => {}) }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { addEventListener: (_e: string, fn: (s: string) => void) => { native.appState.push(fn); return { remove: () => { native.appState.splice(native.appState.indexOf(fn), 1); } }; } }, Alert: { alert: native.alert }, Vibration: { vibrate: vi.fn() }, TextInput: "TextInput", Pressable: "Pressable", View: "View", useWindowDimensions: () => ({ fontScale: 1 }) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("expo-keep-awake", () => ({ activateKeepAwakeAsync: async () => undefined, deactivateKeepAwake: () => undefined }));
vi.mock("../src/native/appleHealth", () => ({ appleHealth: { isAvailable: () => false, saveWorkout: async () => "", requestWrite: async () => false, deleteWorkout: async () => undefined } }));
vi.mock("@react-navigation/native", () => ({ useRoute: () => ({ params: { dayId: host.dayId } }), useNavigation: () => ({ dispatch: vi.fn(), goBack: vi.fn() }), StackActions: { push: vi.fn(), replace: vi.fn() } }));
vi.mock("../src/AppContext", () => ({ useServices: () => host.services }));
vi.mock("../src/i18n", () => {
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate("en", key, params);
  return { useI18n: () => ({ t, lang: "en", unit: "kg", unitText: "kg", fmt: (kg: number) => String(kg) }) };
});
const recs = vi.hoisted(() => ({ n: 0 }));
vi.mock("../src/logic/liveAdaptation", async (orig) => {
  const actual = await orig<typeof import("../src/logic/liveAdaptation")>();
  return { ...actual, tryLiveRecommendation: (...args: Parameters<typeof actual.tryLiveRecommendation>) => { recs.n++; return actual.tryLiveRecommendation(...args); } };
});
vi.mock("../src/diagnostics", () => ({ diagnostics: { record: vi.fn() } }));
vi.mock("../src/native/workoutLiveActivity", () => ({ workoutLiveActivity: { sync: native.sync, stop: native.stop, reconcile: native.reconcile } }));
vi.mock("../src/theme", () => ({ radius: { button: 8 }, space: { xs: 4, sm: 8, md: 12 }, type: { section: 20, label: 13 }, useLogPalette: () => ({}) }));
vi.mock("../src/ui", () => ({ Sheet: "Sheet", AppText: "AppText", BigButton: "BigButton", IconButton: "IconButton", InlineStatus: "InlineStatus", Notice: "Notice", QuietAction: "QuietAction" }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));
vi.mock("../src/components/LogParts", () => ({ CellInput: "CellInput", CollapsingRows: ({ items, renderItem }: any) => items.map((item: any, i: number) => renderItem(item, i, items)), SetDeletedToast: "SetDeletedToast", RestToggle: "RestToggle", UnitToggle: "UnitToggle", TargetLine: "TargetLine" }));

type Node = ReactElement<Record<string, any>>;
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!React.isValidElement(value)) return [];
  const n = value as Node;
  if (typeof n.props.renderItem === "function" && Array.isArray(n.props.items)) {
    return [n, ...nodes(n.props.items.map((item: unknown, i: number) => n.props.renderItem(item, i, n.props.items)))];
  }
  return [n, ...nodes(n.props.children)];
}
function render() {
  host.index = 0;
  const result = useWorkoutSession();
  host.effects.splice(0).forEach(effect => effect());
  return result;
}
// Existing tests index the working sets; automatic placeholder warm-up rows sit above them now, so hide those from `rows` here.
const isPlaceholder = (r: { key: string; saved: boolean }) => !r.saved && /:awu\d+$/.test(r.key);
const withoutPlaceholderWarmups = (s: WorkoutSession): WorkoutSession => ({
  ...s,
  rows: Object.fromEntries(Object.entries(s.rows).map(([id, list]) => [id, list.filter(r => !isPlaceholder(r))])),
  exerciseProps: ((...args: Parameters<WorkoutSession["exerciseProps"]>) => {
    const props = s.exerciseProps(...args);
    return props ? { ...props, list: props.list.filter(r => !isPlaceholder(r)) } : props;
  }) as WorkoutSession["exerciseProps"],
});
function ready(hideWarmups = true): WorkoutSession {
  const result = render();
  expect(result.phase).toBe("ready");
  if (result.phase !== "ready") throw new Error("session is not ready");
  return hideWarmups ? withoutPlaceholderWarmups(result) : result;
}
async function fixture(opts: { restOn?: boolean } = {}) {
  const c = await freshDb();
  await c.repos.seedIfNeeded();
  const day = (await c.repos.getNextDay())!.day;
  const gymId = (await c.repos.getActiveGymId())!;
  const gym = await c.repos.loadGymFingerprint(gymId);
  const ex = (await c.repos.listDayExercises(day.id))[0]!;
  const baseline = await c.workout.startOrResumeSession(day.id, gymId);
  await c.workout.logSet({ sessionId: baseline.id, exerciseId: ex.exerciseId, load: 60, reps: 8 }, { gym, equipment: ex.equipment, setup: ex.setup });
  c.deps.tick();
  await c.workout.finishSession(baseline.id);
  c.deps.tick();
  if (opts.restOn) await c.repos.setSetting(REST_KEYS.auto, "1");
  host.dayId = day.id;
  host.services = { ...c, mlEvaluation: createMlEvaluationRepo(c.db, c.deps), restAlerts: { cancel: vi.fn(async () => {}), schedule: vi.fn(async () => {}) } };
  render();
  await vi.waitFor(() => { ready(); });
  if (opts.restOn) await vi.waitFor(() => { const s = ready(); expect(s.exerciseProps(s.shown[0]!, 0)!.st.restOff).toBe(false); });
  return c;
}
beforeEach(() => { host.values = []; host.effects = []; host.index = 0; vi.clearAllMocks(); vi.useFakeTimers(); });
afterEach(() => { host.values.forEach(v => v?.cleanup?.()); vi.useRealTimers(); });

describe("one tap on the real session checkmark", () => {
  it.each([false, true])("logs ghost or edited values (edited: %s), starts rest, and refreshes the next card", async edited => {
    const c = await fixture({ restOn: true });
    let s = ready();
    const ex = s.shown[0]!;
    const row = s.rows[ex.exerciseId]![0]!;
    expect(row.ghostLoad).toBe(60);
    const expectedReps = row.ghostReps;
    if (edited) s.patch(ex.exerciseId, row.key, { load: 62.5, reps: 9 });
    s = ready();
    const section = s.exerciseProps(ex, 0)!;
    const checkedRow = s.rows[ex.exerciseId]![0]!;
    const tree = nodes(WorkoutSetRow({ ...section, row: checkedRow, label: 1, workingIndex: 0, lastSets: null, current: true, stacked: false }));
    tree.find(n => n.props.accessibilityRole === "checkbox")!.props.onPress();
    await vi.waitFor(async () => {
      const sets = await c.workout.listSessionSets(s.loaded.sessionId);
      expect(sets).toHaveLength(1);
      expect(sets[0]).toMatchObject({ load: edited ? 62.5 : 60, reps: edited ? 9 : expectedReps });
      const latest = ready();
      expect(latest.rows[ex.exerciseId]![0]!.saved).toBe(true);
      expect(latest.timer.endsAt).toBeGreaterThan(Date.now());
    });
    await vi.advanceTimersByTimeAsync(1);
    const next = ready().exerciseProps(ex, 0)!;
    expect(next.list[0]!.saved).toBe(true);
    expect(feedback.tick).toHaveBeenCalledTimes(1);
    expect(next.card?.key).toBe(next.list[1]!.key);
    expect(native.alert).not.toHaveBeenCalled();
    expect(native.sync).toHaveBeenLastCalledWith(expect.objectContaining({ setLine: "Set ⁦2⁩ of ⁦3⁩", rest: expect.objectContaining({ endsAt: ready().timer.endsAt }) }));
  });

  it("preserves an explicit rest-off choice", async () => {
    await fixture({ restOn: true });
    let s = ready(); const ex = s.shown[0]!; const row = s.rows[ex.exerciseId]![0]!;
    // The public toggle persists the session's off choice.
    await s.exerciseProps(ex, 0)!.onToggleRest();
    s = ready();
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    expect(ready().timer.endsAt).toBeNull();
  });

  it.each(["warmup", "drop"] as const)("does not auto-start rest for a %s set", async kind => {
    await fixture();
    let s = ready(); const ex = s.shown[0]!; const row = s.rows[ex.exerciseId]![0]!;
    s.patch(ex.exerciseId, row.key, kind === "warmup" ? { warmup: true } : { tags: ["drop"] });
    s = ready();
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    expect(ready().timer.endsAt).toBeNull();
    expect(ready().rows[ex.exerciseId]![0]!.saved).toBe(true);
  });

  it("keeps a failed save unchecked and leaves rest stopped", async () => {
    const c = await fixture();
    const s = ready(); const ex = s.shown[0]!;
    vi.spyOn(c.workout, "logSet").mockRejectedValueOnce(new Error("SQLITE_FULL"));
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    const result = ready();
    expect(result.rows[ex.exerciseId]![0]!.saved).toBe(false);
    expect(result.timer.endsAt).toBeNull();
    expect(feedback.tick).not.toHaveBeenCalled();
    expect(native.alert).toHaveBeenCalled();
  });

  it("ends the rest presentation at the deadline; leaving the logger keeps the alert and Live Activity", async () => {
    await fixture({ restOn: true });
    const s = ready(); const ex = s.shown[0]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    const running = ready();
    await vi.advanceTimersByTimeAsync(running.timer.durationMs);
    const ended = ready();
    expect(ended.restOver).toBe(true);
    expect(ended.timer.endsAt).toBeNull();
    expect(native.sync).toHaveBeenLastCalledWith(expect.objectContaining({ rest: null }));
    host.values.forEach(v => v?.cleanup?.());
    expect(native.stop).not.toHaveBeenCalled();
    expect(native.reconcile).toHaveBeenCalled();
  });

  it("persists a running rest, restores it after the logger is reopened, and finishing ends it (iOS audit 3)", async () => {
    const c = await fixture({ restOn: true });
    const s = ready(); const ex = s.shown[0]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    const endsAt = ready().timer.endsAt!;
    const label = ready().restFor;
    expect(label).toBeTruthy();
    await vi.waitFor(async () => expect(JSON.parse((await c.repos.getSetting("rest_running"))!)).toMatchObject({ sessionId: s.loaded.sessionId, endsAt }));
    const cancel = host.services.restAlerts.cancel as ReturnType<typeof vi.fn>;
    cancel.mockClear();
    // collapse: unmount and mount a fresh logger
    host.values.forEach(v => v?.cleanup?.());
    host.values = []; host.effects = [];
    expect(cancel).not.toHaveBeenCalled();
    render();
    await vi.waitFor(() => { expect(ready().timer.endsAt).toBe(endsAt); });
    const again = ready();
    expect(again.restFor).toBe(label);
    await again.doFinish(again.loaded);
    await vi.waitFor(async () => expect(await c.repos.getSetting("rest_running")).toBe(""));
    expect(cancel).toHaveBeenCalled();
    expect(native.stop).toHaveBeenCalled();
  });

});

describe("typed drafts survive iOS terminating the app (iOS audit 10)", () => {
  it("closing a failed resume does not replace the existing draft with an empty snapshot", async () => {
    const c = await fixture();
    const s = ready(); const ex = s.shown[0]!;
    const sid = s.loaded.sessionId;
    s.patch(ex.exerciseId, s.rows[ex.exerciseId]![1]!.key, { load: 62.5, reps: 8 });
    ready();
    host.values.forEach(v => v?.cleanup?.());
    await vi.waitFor(async () => expect(await c.repos.getSetting(`workout_drafts:${sid}`)).toContain("62.5"));
    const snapshot = await c.repos.getSetting(`workout_drafts:${sid}`);
    host.values = []; host.effects = [];
    vi.spyOn(c.repos, "listDayExercises").mockRejectedValueOnce(new Error("read failed"));
    render();
    await vi.waitFor(() => expect(render().phase).toBe("error"));
    host.values.forEach(v => v?.cleanup?.());
    await Promise.resolve();
    expect(await c.repos.getSetting(`workout_drafts:${sid}`)).toBe(snapshot);
  });
  it("collapsing and reopening keeps typed sets without a background event or logging them", async () => {
    const c = await fixture();
    const s = ready(); const ex = s.shown[0]!;
    const sid = s.loaded.sessionId;
    const before = await c.workout.listSessionSets(sid);
    s.patch(ex.exerciseId, s.rows[ex.exerciseId]![1]!.key, { load: 62.5, reps: 8 });
    ready();
    // Collapse navigates back while the app remains active, unmounting the logger.
    host.values.forEach(v => v?.cleanup?.());
    await vi.waitFor(async () => expect(await c.repos.getSetting(`workout_drafts:${sid}`)).toContain("62.5"));
    host.values = []; host.effects = [];
    render();
    await vi.waitFor(() => expect(ready().rows[ex.exerciseId]![1]).toMatchObject({ load: 62.5, reps: 8, saved: false }));
    expect(await c.workout.listSessionSets(sid)).toEqual(before);
  });
  it("backgrounding saves one draft snapshot; reopening restores it unticked; ticking logs exactly that; finishing clears it", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    const sid = s.loaded.sessionId;
    s.patch(ex.exerciseId, s.rows[ex.exerciseId]![1]!.key, { load: 62.5, reps: 8 });
    ready();
    native.appState.forEach(fn => fn("background"));
    await vi.waitFor(async () => expect(await c.repos.getSetting(`workout_drafts:${sid}`)).toContain("62.5"));
    // iOS killed the app: a fresh logger opens and resumes the same session.
    host.values.forEach(v => v?.cleanup?.());
    host.values = []; host.effects = [];
    render();
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]![1]!).toMatchObject({ load: 62.5, reps: 8, saved: false }); });
    s = ready();
    expect(s.rows[ex.exerciseId]![0]!.load).toBeNull();
    await s.logRow(ex, s.rows[ex.exerciseId]![1]!);
    const sets = await c.workout.listSessionSets(sid);
    expect(sets.at(-1)).toMatchObject({ load: 62.5, reps: 8 });
    s = ready();
    await s.doFinish(s.loaded);
    await vi.waitFor(async () => expect(await c.repos.getSetting(`workout_drafts:${sid}`)).toBe(""));
  });
});

describe("rest timer default and workout pause", () => {
  it("the rest timer starts off; turning it on in the logger saves the preference for the next workout", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    expect(s.exerciseProps(ex, 0)!.st.restOff).toBe(true);
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    s = ready();
    expect(s.rows[ex.exerciseId]![0]!.saved).toBe(true);
    expect(s.timer.endsAt).toBeNull();
    expect(await c.repos.getSetting(REST_KEYS.auto)).toBeNull();
    await s.exerciseProps(ex, 0)!.onToggleRest();
    s = ready();
    expect(s.exerciseProps(ex, 0)!.st.restOff).toBe(false);
    expect(await c.repos.getSetting(REST_KEYS.auto)).toBe("1");
    await s.logRow(ex, s.rows[ex.exerciseId]![1]!);
    expect(ready().timer.endsAt).toBeGreaterThan(Date.now());
  });

  it("pause freezes the duration, resume continues, and Finish excludes the paused time", async () => {
    const c = await fixture();
    let s = ready();
    const sessionId = s.loaded.sessionId;
    await s.toggleDurationPause();
    s = ready();
    expect(s.loaded.pausedAt).not.toBeNull();
    expect((await c.workout.getSession(sessionId))!.paused_at).not.toBeNull();
    const frozen = elapsedMs(s.loaded.startedAt, s.loaded.pausedMs, s.loaded.pausedAt, Date.now());
    vi.advanceTimersByTime(3 * 60_000);
    c.deps.tick(3 * 60_000);
    expect(elapsedMs(s.loaded.startedAt, s.loaded.pausedMs, s.loaded.pausedAt, Date.now())).toBe(frozen);
    await s.toggleDurationPause();
    s = ready();
    expect(s.loaded.pausedAt).toBeNull();
    expect(s.loaded.pausedMs).toBeGreaterThanOrEqual(3 * 60_000);
    c.deps.tick(60_000);
    await c.workout.finishSession(sessionId);
    const done = (await c.workout.getSession(sessionId))!;
    expect(done.paused_ms).toBe(3 * 60_000);
    expect(sessionMinutes(done.started_at, done.finished_at!, false, done.paused_ms)).toBe(1);
  });
});

describe("untick and delete failures", () => {
  async function loggedRow() {
    const c = await fixture();
    const s = ready(); const ex = s.shown[0]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    const after = ready();
    const row = after.rows[ex.exerciseId]![0]!;
    expect(row.saved).toBe(true);
    native.alert.mockClear();
    return { c, ex, row };
  }

  it.each(["onUntick", "onDelete"] as const)("%s: a failed delete alerts and keeps the set visible and ticked", async action => {
    const { c, ex, row } = await loggedRow();
    vi.spyOn(c.workout, "deleteSet").mockRejectedValueOnce(new Error("SQLITE_BUSY"));
    ready().exerciseProps(ex, 0)![action](row);
    await vi.waitFor(() => { expect(native.alert).toHaveBeenCalledTimes(1); expect(ready().busy).toBeNull(); });
    const result = ready();
    expect(feedback.untick).not.toHaveBeenCalled();
    expect(result.rows[ex.exerciseId]!.find(r => r.key === row.key)?.saved).toBe(true);
    expect(result.status.kind).toBe("error");
    expect(await c.workout.listSessionSets(result.loaded.sessionId)).toHaveLength(1);
  });

  it("untick confirms only after the stored set is deleted", async () => {
    const { c, ex, row } = await loggedRow();
    ready().exerciseProps(ex, 0)!.onUntick(row);
    await vi.waitFor(async () => {
      expect(await c.workout.listSessionSets(ready().loaded.sessionId)).toHaveLength(0);
      expect(feedback.untick).toHaveBeenCalledTimes(1);
    });
  });

  it("untick: a failed reload after a successful delete alerts and leaves the row un-ticked", async () => {
    const { c, ex, row } = await loggedRow();
    const sessionId = ready().loaded.sessionId;
    vi.spyOn(c.workout, "listSessionSets").mockRejectedValue(new Error("SQLITE_BUSY"));
    ready().exerciseProps(ex, 0)!.onUntick(row);
    await vi.waitFor(() => { expect(native.alert).toHaveBeenCalledTimes(1); expect(ready().busy).toBeNull(); });
    vi.mocked(c.workout.listSessionSets).mockRestore();
    expect(ready().rows[ex.exerciseId]![0]!.saved).toBe(false);
    expect(ready().status.kind).toBe("error");
    expect(await c.workout.listSessionSets(sessionId)).toHaveLength(0);
  });

  it("a failing evaluation skip still removes an unsaved row", async () => {
    await fixture();
    const s = ready(); const ex = s.shown[0]!;
    const row = s.rows[ex.exerciseId]![0]!;
    vi.spyOn(host.services.mlEvaluation, "skip").mockRejectedValueOnce(new Error("SQLITE_FULL"));
    s.exerciseProps(ex, 0)!.onDelete(row);
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]!.some(r => r.key === row.key)).toBe(false); });
    expect(native.alert).not.toHaveBeenCalled();
    expect(ready().status.kind).not.toBe("error");
  });
});

describe("delete set and undo", () => {
  it("deletes a logged set, keeps focus on the same exercise, and undo restores values and position", async () => {
    const c = await fixture();
    const s0 = ready(); const ex = s0.shown[0]!;
    await s0.logRow(ex, s0.rows[ex.exerciseId]![0]!);
    const before = ready().rows[ex.exerciseId]!;
    const row = before[0]!;
    expect(row.saved).toBe(true);
    const index = 0;
    const values = { key: row.key, load: row.load, reps: row.reps };
    ready().exerciseProps(ex, 0)!.onDelete(row);
    await vi.waitFor(() => {
      const now = ready();
      expect(now.rows[ex.exerciseId]!.some(r => r.key === row.key)).toBe(false);
      expect(now.deletedToast?.label).toBe("1");
      expect(now.busy).toBeNull();
    });
    expect(ready().current?.exId).toBe(ex.exerciseId);
    expect(await c.workout.listSessionSets(ready().loaded.sessionId, ex.exerciseId).then(rows => rows.map(r => r.id))).not.toContain(values.key);
    await ready().undoDeletedSet();
    await vi.waitFor(() => {
      const now = ready();
      expect(now.rows[ex.exerciseId]![index]?.key).toBe(values.key);
      expect(now.busy).toBeNull();
      expect(now.deletedToast).toBeNull();
    });
    const restored = ready().rows[ex.exerciseId]![index]!;
    expect(restored).toMatchObject({ key: values.key, load: values.load, reps: values.reps, saved: true });
    const saved = await c.workout.listSessionSets(ready().loaded.sessionId, ex.exerciseId);
    expect(saved[0]).toMatchObject({ id: values.key, load: values.load, reps: values.reps });
  });

  it("deletes an unsaved row and undo restores its values and position", async () => {
    await fixture();
    const s = ready(); const ex = s.shown[0]!;
    const list = s.rows[ex.exerciseId]!;
    expect(list.length).toBeGreaterThan(1);
    const row = list[1]!;
    expect(row.saved).toBe(false);
    s.patch(ex.exerciseId, row.key, { load: 70, reps: 6 });
    const edited = ready().rows[ex.exerciseId]![1]!;
    ready().exerciseProps(ex, 0)!.onDelete(edited);
    await vi.waitFor(() => {
      const now = ready();
      expect(now.rows[ex.exerciseId]!.some(r => r.key === edited.key)).toBe(false);
      expect(now.deletedToast?.row.key).toBe(edited.key);
    });
    await ready().undoDeletedSet();
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]![1]?.key).toBe(edited.key); });
    expect(ready().rows[ex.exerciseId]![1]).toMatchObject({ key: edited.key, load: 70, reps: 6, saved: false });
    expect(ready().deletedToast).toBeNull();
  });

  it("clears the undo toast after a few seconds and leaves the set deleted", async () => {
    const c = await fixture();
    const s0 = ready(); const ex = s0.shown[0]!;
    await s0.logRow(ex, s0.rows[ex.exerciseId]![0]!);
    const row = ready().rows[ex.exerciseId]![0]!;
    ready().exerciseProps(ex, 0)!.onDelete(row);
    await vi.waitFor(() => { expect(ready().deletedToast).not.toBeNull(); });
    await vi.advanceTimersByTimeAsync(SET_DELETE_UNDO_MS);
    expect(ready().deletedToast).toBeNull();
    expect(ready().rows[ex.exerciseId]!.some(r => r.key === row.key)).toBe(false);
    expect(await c.workout.listSessionSets(ready().loaded.sessionId, ex.exerciseId).then(rows => rows.some(r => r.id === row.key))).toBe(false);
  });
});

describe("Delete Set button in the action row", () => {
  const sectionTree = (s: WorkoutSession, i = 0) => nodes(WorkoutExerciseSection(s.exerciseProps(s.shown[i]!, i)!));
  const quiet = (tree: Node[], label: string) => tree.find(n => n.type as unknown === "QuietAction" && n.props.label === label);
  const reopen = async () => {
    host.values.forEach(v => v?.cleanup?.());
    host.values = []; host.effects = [];
    render();
    await vi.waitFor(() => { ready(); });
  };

  it("sits right after Loads and is hidden when only one set remains", async () => {
    await fixture();
    const s = ready();
    const labels = sectionTree(s).filter(n => n.type as unknown === "QuietAction").map(n => n.props.label as string);
    // Loads moved into the exercise ⋮ options menu: the row is + Add Set, Delete Set, (Add warm-ups).
    expect(labels.some(l => l.startsWith("Loads"))).toBe(false);
    expect(labels.indexOf("Delete Set")).toBe(labels.indexOf("Add Set") + 1);
    expect(s.rows[s.shown[0]!.exerciseId]!.length).toBeGreaterThan(1);
  });

  it("removes an unlogged last set right away (no confirm) and it stays gone after reopening", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    const before = s.rows[ex.exerciseId]!;
    expect(before.length).toBeGreaterThan(1);
    expect(before.every(r => !r.saved)).toBe(true);
    s.exerciseProps(ex, 0)!.onDeleteLastSet!();
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]!).toHaveLength(before.length - 1); });
    expect(native.alert).not.toHaveBeenCalled();
    s = ready();
    expect(s.rows[ex.exerciseId]!.map(r => r.key)).toEqual(before.slice(0, -1).map(r => r.key));
    await reopen();
    expect(ready().rows[ex.exerciseId]!).toHaveLength(before.length - 1);
    const st = (await c.workout.listExerciseState(ready().loaded.sessionId)).find(x => x.slot === ex.slot);
    expect(st?.setCap).toBe(before.length - 1);
  });

  it("asks before removing a logged last set; confirming deletes it (soft delete), undo brings it and the count back", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    // Log every row so the last one is logged.
    for (let i = 0; i < s.rows[ex.exerciseId]!.length; i++) {
      s = ready();
      await s.logRow(ex, s.rows[ex.exerciseId]![i]!);
    }
    s = ready();
    const list = s.rows[ex.exerciseId]!;
    expect(list.every(r => r.saved)).toBe(true);
    const last = list[list.length - 1]!;
    s.exerciseProps(ex, 0)!.onDeleteLastSet!();
    expect(native.alert).toHaveBeenCalledTimes(1);
    expect(ready().rows[ex.exerciseId]!).toHaveLength(list.length);
    const buttons = native.alert.mock.calls[0]![2] as { text: string; onPress?: () => void }[];
    buttons.find(b => b.text === "Delete")!.onPress!();
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]!).toHaveLength(list.length - 1); });
    expect(await c.workout.listSessionSets(ready().loaded.sessionId, ex.exerciseId).then(r => r.map(x => x.id))).not.toContain(last.key);
    await reopen();
    expect(ready().rows[ex.exerciseId]!).toHaveLength(list.length - 1);
  });

  it("undo restores the deleted last set and the saved count", async () => {
    const c = await fixture();
    const s = ready(); const ex = s.shown[0]!;
    const before = s.rows[ex.exerciseId]!.length;
    s.exerciseProps(ex, 0)!.onDeleteLastSet!();
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]!).toHaveLength(before - 1); });
    await ready().undoDeletedSet();
    await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]!).toHaveLength(before); });
    const st = (await c.workout.listExerciseState(ready().loaded.sessionId)).find(x => x.slot === ex.slot);
    expect(st?.setCap ?? null).toBeNull();
    await reopen();
    expect(ready().rows[ex.exerciseId]!).toHaveLength(before);
  });

  it("hides the button when a single set remains", async () => {
    await fixture();
    const s = ready(); const ex = s.shown[0]!;
    let guard = 0;
    while (ready().rows[ex.exerciseId]!.length > 1 && guard++ < 10) {
      const n = ready().rows[ex.exerciseId]!.length;
      ready().exerciseProps(ex, 0)!.onDeleteLastSet!();
      await vi.waitFor(() => { expect(ready().rows[ex.exerciseId]!.length).toBe(n - 1); });
    }
    expect(quiet(sectionTree(ready()), "Delete Set")).toBeUndefined();
  });
});

describe("compact outlier check", () => {
  it("shows one small inline row under the flagged set with ✓ / ✕ wired to confirm / reject, and no box", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    s = ready();
    const flagged = s.rows[ex.exerciseId]![0]!.key;
    await c.workout.setOutlierStatus(flagged, "unconfirmed");
    await s.reload(s.loaded.sessionId);
    s = ready();
    const tree = nodes(WorkoutExerciseSection(s.exerciseProps(ex, 0)!));
    expect(tree.some(n => n.type as unknown === "Notice")).toBe(false);
    const checks = tree.filter(n => n.type as unknown === OutlierCheckRow);
    expect(checks).toHaveLength(1);
    const rowIndex = tree.findIndex(n => (n.type as { name?: string }).name === "MemoWorkoutSetRow" && n.props.row.key === s.rows[ex.exerciseId]![0]!.key);
    expect(tree.indexOf(checks[0]!)).toBeGreaterThan(rowIndex);
    const inner = nodes(OutlierCheckRow(checks[0]!.props as { onConfirm: () => void; onReject: () => void }));
    expect(inner.find(n => n.props.testID === "outlier-check")).toBeDefined();
    const texts = inner.filter(n => n.type as unknown === "AppText").map(n => n.props.children);
    expect(texts).toContain("Sure this is right?");
    const buttons = inner.filter(n => n.props.accessibilityRole === "button");
    expect(buttons.map(b => b.props.accessibilityLabel)).toEqual(["It is right", "Not right, remove it"]);
    buttons[0]!.props.onPress();
    await vi.waitFor(async () => {
      const sets = await c.workout.listSessionSets(ready().loaded.sessionId, ex.exerciseId);
      expect(sets[0]?.outlierStatus).toBe("confirmed");
    });
  });
});

describe("typing into set 2 after set 1 is ticked (Android scroll twitch)", () => {
  // The exercise section as the lifter sees it: every node's type in order, plus the Suggested weight / Next set details line.
  const layout = (s: WorkoutSession, i: number) => {
    const props = s.exerciseProps(s.shown[i]!, i)!;
    const tree = nodes(WorkoutExerciseSection(props));
    const target = tree.find(n => n.type as unknown === "TargetLine");
    const details = tree.find(n => n.type as unknown === "QuietAction" && n.props.label === "Next set details");
    return {
      types: tree.map(n => typeof n.type === "string" ? n.type : (n.type as { name?: string }).name ?? "?"),
      suggested: [target?.props.suggestedLabel, target?.props.suggestedValue, target?.props.moreLabel ?? details?.props.label],
      props,
    };
  };
  // Render (which schedules the suggestion effect) and let it run, a few rounds so follow-up row updates settle too.
  const settleAll = async () => { for (let n = 0; n < 3; n++) { ready(); await vi.advanceTimersByTimeAsync(1); } };
  async function setOneTicked(i: number) {
    await fixture();
    let s = ready(); const ex = s.shown[i]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    await settleAll();
    s = ready();
    const before = layout(s, i);
    expect(before.props.card?.key).toBe(before.props.list[1]!.key);
    expect(before.props.suggestionOpen).toBe(false);
    // Logger 10x §4: no "Suggested weight" line any more (the dock carries the number); the details toggle stays.
    expect(before.suggested[0]).toBeUndefined();
    expect(before.suggested[2]).toBeUndefined();
    return { ex, before };
  }

  it.each([0, 1])("exercise %i: the suggestion line stays mounted with the same value on every keystroke, and never copies the draft", async i => {
    const { ex, before } = await setOneTicked(i);
    const kg = before.props.card!.decision.suggestedWeightKg;
    const key = before.props.list[1]!.key;
    // "6", "65", "6.", "6.5", delete back to "6", clear, then reps "1", "12", delete.
    const keystrokes = [{ load: 6 }, { load: 65 }, { load: 6 }, { load: 6.5 }, { load: 6 }, { load: null }, { reps: 1 }, { reps: 12 }, { reps: 1 }, { reps: null }];
    for (const change of keystrokes) {
      ready().patch(ex.exerciseId, key, change);
      // The render straight after the keystroke (before the suggestion effect runs) and the one after it.
      for (const settle of [false, true]) {
        if (settle) await settleAll();
        const now = layout(ready(), i);
        expect(now.props.card, JSON.stringify({ change, settle })).toBeDefined();
        expect(now.props.card!.decision.suggestedWeightKg).toBe(kg);
        expect(now.types).toEqual(before.types);
        expect(now.suggested).toEqual(before.suggested);
      }
    }
    expect(ready().rows[ex.exerciseId]![1]!).toMatchObject({ load: null, reps: null, saved: false });
    expect(ready().status.kind).toBe("info");
  });

  it("logging set 2, changing readiness, or unticking set 1 still recalculates the suggestion", async () => {
    const { ex, before } = await setOneTicked(0);
    let s = ready();
    s.patch(ex.exerciseId, before.props.list[1]!.key, { load: 6 });
    s = ready();
    s.setReadiness("fatigued");
    await settleAll();
    const fatigued = layout(ready(), 0).props.candidate as unknown as { fatigueKey: string };
    expect(fatigued.fatigueKey).toContain("fatigued");
    s = ready();
    s.patch(ex.exerciseId, before.props.list[1]!.key, { load: null });
    s = ready();
    await s.logRow(ex, s.rows[ex.exerciseId]![1]!);
    await settleAll();
    const two = layout(ready(), 0).props;
    expect(two.card?.key).toBe(two.list[2]!.key);
    expect(two.card!.performance).not.toBe(before.props.card!.performance);
    s = ready();
    s.exerciseProps(ex, 0)!.onUntick(s.rows[ex.exerciseId]![1]!);
    await vi.waitFor(() => expect(ready().rows[ex.exerciseId]![1]!.saved).toBe(false));
    await settleAll();
    const back = layout(ready(), 0).props;
    expect(back.card?.key).toBe(back.list[1]!.key);
    expect(back.card!.performance).toBe(before.props.card!.performance);
  });

  it("typing into set 2 runs no recommendation, records no ML prediction and keeps the liveCards object (iOS audit 4); a tick does", async () => {
    const { ex, before } = await setOneTicked(1);
    const key = before.props.list[1]!.key;
    const record = vi.spyOn(host.services.mlEvaluation, "record");
    recs.n = 0;
    const cards = ready().exerciseProps(ex, 1)!.card;
    for (const change of [{ load: 6 }, { load: 65 }, { load: 6.5 }, { load: null }, { reps: 9 }, { reps: null }]) {
      ready().patch(ex.exerciseId, key, change);
      await settleAll();
      expect(ready().exerciseProps(ex, 1)!.card).toBe(cards);
    }
    expect(recs.n).toBe(0);
    expect(record).not.toHaveBeenCalled();
    const s = ready();
    await s.logRow(ex, s.rows[ex.exerciseId]![1]!);
    await settleAll();
    expect(recs.n).toBeGreaterThanOrEqual(1);
    expect(ready().exerciseProps(ex, 1)!.card).not.toBe(cards);
  });

  it("patch() for the same exercise only sets the rows after the first keystroke (no setPreferredExercise / clearStrengthPr)", async () => {
    const { ex, before } = await setOneTicked(0);
    const key = before.props.list[1]!.key;
    ready().patch(ex.exerciseId, key, { load: 6 });
    const after1 = ready();
    host.writes = [];
    after1.patch(ex.exerciseId, key, { load: 65 });
    // Only setRows: the preferred exercise is already this one and there is no PR note to clear.
    expect(host.writes).toHaveLength(1);
    expect(ready().rows[ex.exerciseId]![1]!.load).toBe(65);
  });
});

describe("Finish with typed but unticked rows (data-loss item 5)", () => {
  type Button = { text: string; style?: string; onPress?: () => void };
  const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, "");
  const statusOf = async (c: Awaited<ReturnType<typeof fixture>>, id: string) => (await c.db.get<{ status: string }>("SELECT status FROM session WHERE id = ?", [id]))!.status;
  // Nothing ticked: row 1 typed in full, row 2 a typed weight (reps from the ghost), row 3 invalid.
  async function typedNothingTicked() {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    const [r1, r2, r3] = s.rows[ex.exerciseId]!;
    s.patch(ex.exerciseId, r1!.key, { load: 62.5, reps: 9 });
    ready().patch(ex.exerciseId, r2!.key, { load: 61 });
    ready().patch(ex.exerciseId, r3!.key, { invalidLoad: true });
    s = ready();
    expect(s.sets).toHaveLength(0);
    s.askFinish(s.loaded);
    expect(native.alert).toHaveBeenCalledOnce();
    const [title, body, buttons] = native.alert.mock.calls[0]! as [string, string, Button[]];
    return { c, s, ex, r1: r1!, r2: r2!, title, body, buttons, ghostReps: r2!.ghostReps };
  }

  it("is never routed into 'Discard empty workout': three choices, the count only includes rows that will be saved", async () => {
    const { title, body, buttons } = await typedNothingTicked();
    expect(title).toBe(translate("en", "workout.finish.title"));
    expect(plain(body)).toBe("You have 2 sets with numbers that aren't logged. Log them before you finish?\n\n1 can't be logged (missing or invalid numbers) and will be left out.");
    expect(buttons.map(b => [plain(b.text), b.style])).toEqual([["Cancel", "cancel"], ["Don't log them", "destructive"], ["Log 2 and finish", undefined]]);
    expect(buttons.some(b => b.text === translate("en", "workout.discard.go"))).toBe(false);
  });

  it("'Log N and finish' logs each loggable row once with the typed/ghost values, then finishes", async () => {
    const { c, s, ghostReps, buttons } = await typedNothingTicked();
    const logSet = vi.spyOn(c.workout, "logSet");
    buttons.at(-1)!.onPress!();
    await vi.waitFor(async () => expect(await statusOf(c, s.loaded.sessionId)).toBe("finished"));
    expect(logSet).toHaveBeenCalledTimes(2);
    const sets = await c.workout.listSessionSets(s.loaded.sessionId);
    expect(sets.map(x => [x.load, x.reps])).toEqual([[62.5, 9], [61, ghostReps]]);
    expect(await c.repos.getSetting(`workout_drafts:${s.loaded.sessionId}`)).toBe("");
  });

  it("a failed save keeps the workout open: rows already saved stay saved, nothing is finished", async () => {
    const { c, s, ex, r1, r2, buttons } = await typedNothingTicked();
    const finish = vi.spyOn(c.workout, "finishSession");
    const real = c.workout.logSet;
    vi.spyOn(c.workout, "logSet").mockImplementationOnce(real).mockRejectedValueOnce(new Error("SQLITE_FULL"));
    buttons.at(-1)!.onPress!();
    await vi.waitFor(() => expect(native.alert).toHaveBeenCalledTimes(2));
    expect(native.alert.mock.calls[1]![0]).toBe(translate("en", "workout.saveFailed.title"));
    expect(finish).not.toHaveBeenCalled();
    expect(await statusOf(c, s.loaded.sessionId)).toBe("in_progress");
    const after = ready();
    expect(after.finishing).toBe(false);
    expect(after.status.kind).toBe("error");
    expect(after.rows[ex.exerciseId]!.find(r => r.key === r1.key)!.saved).toBe(true);
    expect(after.rows[ex.exerciseId]!.find(r => r.key === r2.key)).toMatchObject({ saved: false, load: 61 });
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toHaveLength(1);
  });

  it("'Don't log them' with no set logged falls through to the existing 'Nothing logged' dialog", async () => {
    const { c, s, buttons } = await typedNothingTicked();
    buttons.find(b => b.style === "destructive")!.onPress!();
    expect(native.alert).toHaveBeenCalledTimes(2);
    const [title, , discard] = native.alert.mock.calls[1]! as [string, string, Button[]];
    expect(title).toBe(translate("en", "workout.discard.title"));
    expect(discard.at(-1)!.text).toBe(translate("en", "workout.discard.go"));
    expect(await statusOf(c, s.loaded.sessionId)).toBe("in_progress");
  });

  it("with sets logged, 'Don't log them' finishes without saving the typed rows; nothing typed just finishes", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    s = ready();
    s.patch(ex.exerciseId, s.rows[ex.exerciseId]![1]!.key, { load: 70, reps: 5 });
    s = ready();
    native.alert.mockClear();
    s.askFinish(s.loaded);
    const buttons = native.alert.mock.calls[0]![2] as Button[];
    expect(plain(buttons.at(-1)!.text)).toBe("Log 1 and finish");
    buttons.find(b => b.style === "destructive")!.onPress!();
    await vi.waitFor(async () => expect(await statusOf(c, s.loaded.sessionId)).toBe("finished"));
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toHaveLength(1);
  });
});

describe("compact logger direct entry", () => {
  it("selects a later edited row and logs that row while leaving set 1 untouched", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!; const key = s.rows[ex.exerciseId]![1]!.key;
    const firstKey = s.rows[ex.exerciseId]![0]!.key;
    s.exerciseProps(ex, 0)!.onSelect?.(key);
    s = ready();
    s.patch(ex.exerciseId, key, { load: 67.5, reps: 8 });
    s = ready();
    expect(s.exerciseProps(ex, 0)!.selectedRowKey).toBe(key);
    expect(s.dock).toMatchObject({ rowKey: key, x: 2, load: 67.5, reps: 8, canLog: true });
    s.dockLog();
    await vi.waitFor(async () => expect((await c.workout.listSessionSets(s.loaded.sessionId)).map(x => [x.id, x.load, x.reps])).toEqual([[key, 67.5, 8]]));
    s = ready();
    expect(s.rows[ex.exerciseId]!.find(row => row.key === firstKey)!.saved).toBe(false);
    expect(s.dock.rowKey).toBe(firstKey);
  });
  it("logs exactly the displayed effective values while the keyboard is open", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!; const key = s.rows[ex.exerciseId]![0]!.key;
    s.setKeyboardUp(true);
    s.patch(ex.exerciseId, key, { load: 67.5, reps: 8 });
    s = ready();
    expect(s.dock).toMatchObject({ load: 67.5, reps: 8, canLog: true, mode: "compact" });
    s.dockLog();
    await vi.waitFor(async () => expect((await c.workout.listSessionSets(s.loaded.sessionId)).map(x => [x.load, x.reps])).toEqual([[67.5, 8]]));
  });
});

describe("a keystroke re-renders only one row (logger 10x render count)", () => {
  // Every memoised set row on screen, with the props React.memo compares; and the dock's memo inputs.
  const rowProps = (s: WorkoutSession) => s.shown.flatMap((ex, i) => {
    const props = s.exerciseProps(ex, i);
    return props ? nodes(WorkoutExerciseSection(props)).filter(n => n.type === MemoWorkoutSetRow).map(n => n.props as unknown as WorkoutSetRowProps) : [];
  });
  const dockInputs = (s: WorkoutSession) => [dockKey(s.dock), s.dockName, s.sets.length, s.timer.endsAt, s.timer.durationMs, s.restFor, s.busy].join("|");
  const rerendered = (a: WorkoutSetRowProps[], b: WorkoutSetRowProps[]) => a.filter((p, i) => !b[i] || !sameRowProps(p, b[i]!)).length;

  it.each([0, 1])("typing into row %i of the first exercise: one row re-renders, the dock reads the current draft", async (rowIndex) => {
    await fixture();
    ready().setKeyboardUp(true);
    let s = ready();
    const ex = s.shown[0]!;
    const key = s.rows[ex.exerciseId]![rowIndex]!.key;
    // The first keystroke can flip the row's "pending" look; count from there, the way a lifter types "6", "62", "62.", "62.5".
    s.patch(ex.exerciseId, key, { load: 6 });
    s = ready();
    for (const load of [62, 62, 62.5]) {
      const rowsBefore = rowProps(s);
      const dockBefore = dockInputs(s);
      s.patch(ex.exerciseId, key, { load });
      s = ready();
      const rowsAfter = rowProps(s);
      expect(rowsAfter.length).toBe(rowsBefore.length);
      expect(rowsBefore.length).toBeGreaterThan(2);
      expect(rerendered(rowsBefore, rowsAfter)).toBe(1);
      expect(s.dock.rowKey).toBe(key);
      expect(s.dock.load).toBe(load);
    }
  });
});

// Native image/SVG drawing is covered separately; these tests exercise workout wiring.
vi.mock("../src/components/ExerciseDemoIllustration", () => ({ ExerciseDemoIllustration: "ExerciseDemoIllustration" }));

describe("focused logger session navigation", () => {
  it("switches exercises mid-exercise, restores the cursor and edited values after restart", async () => {
    const c = await fixture(); let s = ready(); const a = s.shown[0]!, b = s.shown[1]!;
    const key = s.rows[a.exerciseId]![0]!.key;
    s.patch(a.exerciseId, key, { load: 72.5, reps: 7 });
    s = ready(); s.jumpExercise(b.exerciseId); s = ready();
    expect(s.current?.exId).toBe(b.exerciseId);
    expect(s.rows[a.exerciseId]![0]).toMatchObject({ load: 72.5, reps: 7 });
    for (const callback of [...native.appState]) callback("background");
    await vi.waitFor(async () => expect(await c.repos.getSetting(`workout_drafts:${s.loaded.sessionId}`)).toContain('"version":2'));
    host.values = []; host.effects = []; native.appState = [];
    await vi.waitFor(() => expect(render().phase).toBe("ready")); s = ready();
    expect(s.current?.exId).toBe(b.exerciseId);
    expect(s.rows[a.exerciseId]!.find(row => row.key === key)).toMatchObject({ load: 72.5, reps: 7 });
  });
  it("revisits a completed set, updates it once, and advances without finishing", async () => {
    const c = await fixture(); let s = ready(); const ex = s.shown[0]!;
    const key = s.rows[ex.exerciseId]![0]!.key;
    s.patch(ex.exerciseId, key, { load: 65, reps: 8 }); s = ready(); s.activeLog();
    await vi.waitFor(() => expect(ready().sets).toHaveLength(1)); s = ready();
    s.exerciseProps(ex, 0)!.onSelect?.(key); s = ready();
    expect(s.current?.key).toBe(key); expect(s.activeCanLog).toBe(false);
    s.patch(ex.exerciseId, key, { load: 67.5, reps: 9 }); s = ready();
    await vi.advanceTimersByTimeAsync(500); s.activeLog();
    await vi.waitFor(async () => expect((await c.workout.listSessionSets(s.loaded.sessionId))[0]).toMatchObject({ id: key, load: 67.5, reps: 9 }));
    expect((await c.workout.getSession(s.loaded.sessionId))!.status).toBe("in_progress");
  });
  it("ignores a rapid double tap even when the first save completes before the second press", async () => {
    const c = await fixture(); let s = ready(); const ex = s.shown[0]!;
    const key = s.rows[ex.exerciseId]![0]!.key; s.patch(ex.exerciseId, key, { load: 62.5, reps: 8 }); s = ready();
    s.activeLog(); s.activeLog();
    await vi.waitFor(() => expect(ready().sets).toHaveLength(1)); ready().activeLog();
    await vi.advanceTimersByTimeAsync(50);
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toHaveLength(1);
    expect(feedback.tick).toHaveBeenCalledTimes(1);
  });
  it("keeps add/reorder/remove session-only and preserves logged sets when reordered", async () => {
    const c = await fixture(); let s = ready();
    const programmeBefore = await c.repos.listDayExercises(host.dayId);
    const first = s.shown[0]!; await s.logRow(first, s.rows[first.exerciseId]![0]!); s = ready();
    const originalSets = await c.workout.listSessionSets(s.loaded.sessionId);
    const extra = (await c.programmes.listExercises()).find(ex => !s.shown.some(item => item.exerciseId === ex.id))!;
    await s.addExerciseToday(extra.id); s = ready();
    expect(s.shown.some(ex => ex.exerciseId === extra.id)).toBe(true);
    await s.commitReorder(s.reorderGroups.map(group => group.id).reverse()); s = ready();
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toEqual(originalSets);
    expect(await c.repos.listDayExercises(host.dayId)).toEqual(programmeBefore);
    const expectedOrder = s.shown.map(ex => ex.exerciseId);
    for (const callback of [...native.appState]) callback("background");
    await vi.waitFor(async () => expect(await c.repos.getSetting(`workout_drafts:${s.loaded.sessionId}`)).toContain(extra.id));
    host.values = []; host.effects = []; native.appState = [];
    await vi.waitFor(() => expect(render().phase).toBe("ready")); s = ready();
    expect(s.shown.map(ex => ex.exerciseId)).toEqual(expectedOrder);
    expect(s.current?.exId).toBe(extra.id);
    expect(s.sets).toHaveLength(originalSets.length);
    const added = s.shown.find(ex => ex.exerciseId === extra.id)!;
    s.askRemove(added, added.nameEn); const buttons = native.alert.mock.calls.at(-1)![2];
    await buttons.find((button: { style?: string }) => button.style === "destructive").onPress(); s = ready();
    expect(s.shown.some(ex => ex.exerciseId === extra.id)).toBe(false);
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toEqual(originalSets);
    s.askRemove(s.shown.find(ex => ex.exerciseId === first.exerciseId)!, first.nameEn);
    expect(native.alert.mock.calls.at(-1)![1]).toContain(translate("en", "workout.remove.body"));
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toEqual(originalSets);
    await native.alert.mock.calls.at(-1)![2].find((button: { style?: string }) => button.style === "destructive").onPress();
    expect(await c.workout.listSessionSets(s.loaded.sessionId)).toHaveLength(0);
    expect(await c.repos.listDayExercises(host.dayId)).toEqual(programmeBefore);
    for (const callback of [...native.appState]) callback("background");
    await vi.advanceTimersByTimeAsync(250);
    host.values = []; host.effects = []; native.appState = [];
    await vi.waitFor(() => expect(render().phase).toBe("ready")); s = ready();
    expect(s.shown.some(ex => [first.exerciseId, extra.id].includes(ex.exerciseId))).toBe(false);
    expect(s.shown.some(ex => ex.exerciseId === s.current?.exId)).toBe(true);
    expect(s.sets).toHaveLength(0);

  });
});

describe("Feeling tired (same as the details panel's Unusually fatigued)", () => {
  const reopen = async () => {
    host.values.forEach(v => v?.cleanup?.());
    host.values = []; host.effects = [];
    render();
    await vi.waitFor(() => { ready(); });
  };
  const work = (s: WorkoutSession, id: string) => s.rows[id]!.filter(r => !r.warmup && !(r.tags ?? []).includes("drop"));

  it("turning it on eases unlogged sets (count and ghost load) like Ease In stage 1; off restores them", async () => {
    const c = await fixture();
    let s = ready(); const ex = s.shown[0]!;
    const before = work(s, ex.exerciseId);
    expect(before.length).toBeGreaterThanOrEqual(3);
    await s.setTired(true);
    await vi.waitFor(() => { expect(ready().loaded.tired).toBe(true); });
    s = ready();
    const eased = work(s, ex.exerciseId);
    expect(eased.length).toBe(Math.max(1, Math.round(before.length * 0.67)));
    expect(eased[0]!.ghostLoad!).toBeLessThan(before[0]!.ghostLoad!);
    expect(s.readiness).toBe("fatigued");
    const row = await c.workout.getSession(s.loaded.sessionId);
    expect(row?.tired).toBe(1);
    expect(row?.readiness).toBe("fatigued");
    // The tired reduction is not written into set_cap.
    const st = (await c.workout.listExerciseState(s.loaded.sessionId)).find(x => x.slot === ex.slot);
    expect(st?.setCap ?? null).toBeNull();
    await reopen();
    expect(ready().loaded.tired).toBe(true);
    expect(work(ready(), ex.exerciseId)).toHaveLength(eased.length);
    await ready().setTired(false);
    await vi.waitFor(() => { expect(ready().loaded.tired).toBe(false); });
    s = ready();
    expect(work(s, ex.exerciseId)).toHaveLength(before.length);
    expect(work(s, ex.exerciseId)[0]!.ghostLoad).toBe(before[0]!.ghostLoad);
    expect(s.readiness).toBeNull();
  });

  it("never changes a logged set", async () => {
    await fixture();
    let s = ready(); const ex = s.shown[0]!;
    await s.logRow(ex, s.rows[ex.exerciseId]![0]!);
    s = ready();
    const logged = s.rows[ex.exerciseId]!.find(r => r.saved)!;
    await s.setTired(true);
    await vi.waitFor(() => { expect(ready().loaded.tired).toBe(true); });
    const after = ready().rows[ex.exerciseId]!.find(r => r.key === logged.key)!;
    expect(after.saved).toBe(true);
    expect(after.load).toBe(logged.load);
    expect(after.reps).toBe(logged.reps);
  });

  it("the details panel's Unusually fatigued chip and the toggle stay in sync", async () => {
    const c = await fixture();
    let s = ready();
    await s.changeReadiness("fatigued");
    await vi.waitFor(() => { expect(ready().loaded.tired).toBe(true); });
    s = ready();
    expect(s.readiness).toBe("fatigued");
    expect((await c.workout.getSession(s.loaded.sessionId))?.tired).toBe(1);
    await s.setTired(false);
    await vi.waitFor(() => { expect(ready().readiness).toBeNull(); });
    expect((await c.workout.getSession(ready().loaded.sessionId))?.tired).toBe(0);
  });
});

describe("warm-up rows added from the exercise menu", () => {
  const placeholders = (s: WorkoutSession, id: string) => s.rows[id]!.filter(r => !r.saved && /:awu\d+$/.test(r.key));
  const isWorkRow = (r: { warmup: boolean; tags?: readonly string[] }) => !r.warmup && !(r.tags ?? []).includes("drop");
  const reopen = async () => {
    host.values.forEach(v => v?.cleanup?.());
    host.values = []; host.effects = [];
    render();
    await vi.waitFor(() => { ready(); });
    await settle();
  };
  const settle = async () => { for (let n = 0; n < 4; n++) { await vi.advanceTimersByTimeAsync(1); render(); } };
  /** Tap "Add warm-ups" in the exercise menu and wait for the gray rows. */
  const addWarmups = async (i = 0) => {
    const s = ready(false); const ex = s.shown[i]!;
    const item = s.warmupMenuFor(ex);
    expect(item?.mode).toBe("add");
    item!.onPress();
    await vi.waitFor(async () => { await settle(); expect(placeholders(ready(false), ex.exerciseId).length).toBeGreaterThan(0); });
    return ex;
  };

  it("no warm-up rows by default; the menu offers Add warm-ups, and tapping it puts the gray placeholders above the working sets at once, unsaved", async () => {
    const c = await fixture();
    await settle();
    let s = ready(false);
    for (const ex of s.shown) expect(placeholders(s, ex.exerciseId)).toHaveLength(0);
    const ex = s.shown[0]!;
    expect(s.warmupMenuFor(ex)?.mode).toBe("add");
    const before = s.rows[ex.exerciseId]!.length;
    await addWarmups();
    s = ready(false);
    const wu = placeholders(s, ex.exerciseId);
    const list = s.rows[ex.exerciseId]!;
    expect(list.slice(0, wu.length)).toEqual(wu);
    expect(list.length).toBe(before + wu.length);
    expect(wu.every(r => r.warmup && r.load === null && r.reps === null && r.ghostLoad !== null)).toBe(true);
    expect(await c.workout.listSessionSets(s.loaded.sessionId, ex.exerciseId)).toHaveLength(0);
    expect(plannedWorkRows(s.rows, [ex.exerciseId])).toBe(list.length - wu.length);
    expect(s.warmupMenuFor(ex)?.mode).toBe("remove");
    // Other exercises are untouched.
    for (const other of s.shown.slice(1)) expect(placeholders(s, other.exerciseId)).toHaveLength(0);
  });

  it("the choice survives a reopen of the in-progress workout; Remove warm-ups clears the rows and the choice", async () => {
    const c = await fixture();
    const ex = await addWarmups();
    const wu = placeholders(ready(false), ex.exerciseId).map(r => r.key);
    const sid = ready(false).loaded.sessionId;
    await reopen();
    expect(ready(false).loaded.sessionId).toBe(sid);
    expect(placeholders(ready(false), ex.exerciseId).map(r => r.key)).toEqual(wu);
    const item = ready(false).warmupMenuFor(ready(false).shown[0]!);
    expect(item?.mode).toBe("remove");
    item!.onPress();
    await vi.waitFor(async () => { await settle(); expect(placeholders(ready(false), ex.exerciseId)).toHaveLength(0); });
    expect(ready(false).warmupMenuFor(ready(false).shown[0]!)?.mode).toBe("add");
    await reopen();
    expect(placeholders(ready(false), ex.exerciseId)).toHaveLength(0);
    expect((await c.workout.listExerciseState(sid)).find(x => x.slot === ex.slot)?.warmupsAdded ?? false).toBe(false);
  });

  it("logging a warm-up saves it with warmup=true and keeps it on top; the rest stay unlogged; it is left out of the set counter", async () => {
    const c = await fixture();
    const ex = await addWarmups();
    let s = ready(false);
    const wu = placeholders(s, ex.exerciseId);
    const planned = plannedWorkRows(s.rows, [ex.exerciseId]);
    await s.logRow(ex, wu[0]!);
    await vi.waitFor(() => { expect(ready(false).rows[ex.exerciseId]![0]!.saved).toBe(true); });
    await settle();
    s = ready(false);
    const first = s.rows[ex.exerciseId]![0]!;
    expect(first.key).toBe(wu[0]!.key);
    expect(first.warmup).toBe(true);
    expect(placeholders(s, ex.exerciseId).map(r => r.key)).toEqual(wu.slice(1).map(r => r.key));
    const saved = await c.workout.listSessionSets(s.loaded.sessionId, ex.exerciseId);
    expect(saved.map(x => [x.id, x.warmup])).toEqual([[wu[0]!.key, true]]);
    expect(plannedWorkRows(s.rows, [ex.exerciseId])).toBe(planned);
    // Reopen: the logged warm-up stays on top and the unlogged steps come back, none twice.
    await reopen();
    const after = ready(false).rows[ex.exerciseId]!;
    expect(after[0]!.key).toBe(wu[0]!.key);
    expect(placeholders(ready(false), ex.exerciseId).map(r => r.key)).toEqual(wu.slice(1).map(r => r.key));
  });

  it("a logged working set leaves the unlogged warm-up rows in place; after it, Add warm-ups is no longer offered", async () => {
    await fixture();
    const ex = await addWarmups();
    let s = ready(false);
    const wu = placeholders(s, ex.exerciseId);
    const work = s.rows[ex.exerciseId]!.find(r => !r.warmup)!;
    await s.logRow(ex, work);
    await vi.waitFor(() => { expect(ready(false).rows[ex.exerciseId]!.some(r => r.key === work.key && r.saved)).toBe(true); });
    await settle();
    s = ready(false);
    expect(placeholders(s, ex.exerciseId).map(r => r.key)).toEqual(wu.map(r => r.key));
    expect(s.rows[ex.exerciseId]!.slice(0, wu.length).map(r => r.key)).toEqual(wu.map(r => r.key));
    const other = s.shown[1]!;
    const otherWork = s.rows[other.exerciseId]!.find(isWorkRow)!;
    await s.logRow(other, otherWork);
    await vi.waitFor(() => { expect(ready(false).rows[other.exerciseId]!.some(r => r.key === otherWork.key && r.saved)).toBe(true); });
    expect(ready(false).warmupMenuFor(ready(false).shown[1]!)).toBeNull();
  });

  it("Delete Set removes the last working set, never a warm-up", async () => {
    await fixture();
    const ex = await addWarmups();
    const s = ready(false);
    const before = s.rows[ex.exerciseId]!;
    const wuCount = placeholders(s, ex.exerciseId).length;
    s.exerciseProps(ex, 0)!.onDeleteLastSet!();
    await vi.waitFor(() => { expect(ready(false).rows[ex.exerciseId]!).toHaveLength(before.length - 1); });
    const after = ready(false).rows[ex.exerciseId]!;
    expect(after[after.length - 1]!.warmup).toBe(false);
    expect(placeholders(ready(false), ex.exerciseId)).toHaveLength(wuCount);
  });

  it("Finish does not warn about unlogged placeholder warm-ups", async () => {
    await fixture();
    await addWarmups();
    const s = ready(false);
    s.askFinish(s.loaded);
    const calls = native.alert.mock.calls.map(c => String(c[1] ?? ""));
    expect(calls.join(" ")).not.toMatch(/unlogged|not logged/i);
  });

  it("focus: with no working set logged, Log set and the dock land on the first unlogged warm-up; after a working set, they skip them", async () => {
    await fixture();
    const ex = await addWarmups();
    let s = ready(false);
    const wu = placeholders(s, ex.exerciseId);
    expect(s.current?.key).toBe(wu[0]!.key);
    expect(s.dock.rowKey).toBe(wu[0]!.key);
    const work = s.rows[ex.exerciseId]!.filter(isWorkRow);
    await s.logRow(ex, work[0]!);
    await vi.waitFor(() => { expect(ready(false).rows[ex.exerciseId]!.some(r => r.key === work[0]!.key && r.saved)).toBe(true); });
    await settle();
    s = ready(false);
    expect(placeholders(s, ex.exerciseId).length).toBeGreaterThan(0);
    expect(s.current?.key).toBe(work[1]!.key);
    expect(s.dock.rowKey).toBe(work[1]!.key);
  });

  it("focus: unlogged placeholder warm-ups never make the exercise unfinished", async () => {
    await fixture();
    const a = await addWarmups();
    const s = ready(false);
    expect(s.shown.length).toBeGreaterThan(1);
    const b = s.shown[1]!;
    const workA = s.rows[a.exerciseId]!.filter(x => !x.saved && isWorkRow(x));
    for (const r of workA) await ready(false).logRow(a, r);
    await vi.waitFor(() => { expect(ready(false).current?.exId).toBe(b.exerciseId); });
    expect(ready(false).rows[a.exerciseId]!.filter(x => isWorkRow(x)).every(x => x.saved)).toBe(true);
    expect(placeholders(ready(false), a.exerciseId).length).toBeGreaterThan(0);
  });

  it("Feeling tired toggled re-computes the placeholder warm-ups from the eased working load", async () => {
    await fixture();
    const ex = await addWarmups();
    let s = ready(false);
    const wuBefore = placeholders(s, ex.exerciseId).map(r => [r.ghostLoad, r.ghostReps]);
    const workBefore = s.rows[ex.exerciseId]!.filter(isWorkRow)[0]!.ghostLoad!;
    await s.setTired(true);
    await vi.waitFor(() => { expect(ready(false).loaded.tired).toBe(true); });
    await settle();
    s = ready(false);
    const workAfter = s.rows[ex.exerciseId]!.filter(isWorkRow)[0]!.ghostLoad!;
    expect(workAfter).toBeLessThan(workBefore);
    const wuAfter = placeholders(s, ex.exerciseId);
    expect(wuAfter.every(r => r.ghostLoad! < workAfter)).toBe(true);
    expect(wuAfter.map(r => [r.ghostLoad, r.ghostReps])).not.toEqual(wuBefore);
  });

  it("replacing the exercise clears its added warm-ups", async () => {
    const c = await fixture();
    const ex = await addWarmups();
    const s = ready(false);
    const sid = s.loaded.sessionId;
    const lib = await c.programmes.listExercises();
    const inDay = new Set(s.loaded.slots.map(x => x.exerciseId));
    const other = lib.find(e => !inDay.has(e.id) && e.measure === "reps")!;
    await c.workout.replaceExercise(sid, ex.slot, ex.exerciseId, other.id, false);
    expect((await c.workout.listExerciseState(sid)).find(x => x.slot === ex.slot)?.warmupsAdded).toBe(false);
    await reopen();
    const now = ready(false);
    expect(now.shown[0]!.exerciseId).toBe(other.id);
    expect(placeholders(now, other.id)).toHaveLength(0);
  });

  it("swapping the remaining sets to another exercise clears the added warm-ups", async () => {
    const c = await fixture();
    const ex = await addWarmups();
    const s = ready(false);
    const sid = s.loaded.sessionId;
    const lib = await c.programmes.listExercises();
    const inDay = new Set(s.loaded.slots.map(x => x.exerciseId));
    const other = lib.find(e => !inDay.has(e.id) && e.measure === "reps")!;
    await c.workout.swapRemainingSets(sid, ex.slot, ex.exerciseId, other.id, ex.sets);
    const st = await c.workout.listExerciseState(sid);
    expect(st.find(x => x.slot === ex.slot)?.warmupsAdded).toBe(false);
    expect(st.find(x => x.slot === other.id)?.warmupsAdded).toBe(false);
  });
});
