import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes, flat } from "./achievementRender";
import { exportProgrammeShare } from "../src/logic/programmeShare";
import { newExercise } from "../src/logic/programmeDraft";
const rt = vi.hoisted(() => ({
  cursor: 0, slots: [] as any[], focus: undefined as undefined | (() => void), effects: [] as (() => void)[],
  nav: { goBack: vi.fn(), dispatch: vi.fn() }, unit: "kg" as "kg" | "lb",
  t: (k: string, values?: Record<string, string | number>) => values ? k + " " + Object.values(values).join(" ") : k,
  share: vi.fn(),
}));
const api = vi.hoisted(() => ({
  programmes: { getActive: vi.fn(), loadDraft: vi.fn(), listExercises: vi.fn(), createProgramme: vi.fn(), createExercise: vi.fn(), exposureOf: vi.fn(), previewWorkoutDay: vi.fn(), saveWorkoutAsDay: vi.fn() },
  shortWeek: { getActive: vi.fn(), preview: vi.fn(), apply: vi.fn(), undo: vi.fn() },
  sync: { getInfo: vi.fn(), connect: vi.fn(), syncNow: vi.fn(), disconnect: vi.fn(), useBackup: vi.fn(), startEmail: vi.fn(), verifyEmail: vi.fn(), getRecoveryCode: vi.fn() },
  restart: vi.fn(),
}));
vi.mock("react", async orig => {
  const state = <T,>(v: T | (() => T)) => {
    const i = rt.cursor++;
    if (i >= rt.slots.length) rt.slots[i] = typeof v === "function" ? (v as () => T)() : v;
    return [rt.slots[i] as T, (next: T | ((old: T) => T)) => {
      rt.slots[i] = typeof next === "function" ? (next as (old: T) => T)(rt.slots[i]) : next;
    }] as const;
  };
  return (await import("./achievementRender")).mockReactHooks(await orig(), {
    useState: state, useRef: <T,>(v: T) => state({ current: v })[0], useEffect: (cb: () => void) => rt.effects.push(cb),
  });
});
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", Share: { share: rt.share },
  useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
}));
vi.mock("@react-navigation/native", () => ({
  useFocusEffect: (cb: () => void) => { rt.focus = cb; },
  useNavigation: () => rt.nav, useRoute: () => ({ params: { sessionId: "s1" } }), usePreventRemove: () => {},
}));
vi.mock("expo-file-system", () => ({ File: { pickFileAsync: vi.fn() } }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/buildConfig", () => ({ buildFlags: { emailSignIn: true } }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: rt.t, lang: "en", unit: rt.unit, unitText: rt.unit }) }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12, lg: 16 }, radius: { input: 12 }, type: { section: 20, caption: 13, body: 16 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", Chip: "Chip", EmptyState: "EmptyState", ErrorState: "ErrorState", Field: "Field", InlineStatus: "InlineStatus", LoadingState: "LoadingState", Notice: "Notice", Screen: "Screen", SectionTitle: "SectionTitle", SegmentedTabs: "SegmentedTabs", Stepper: "Stepper", ArDraftNote: "ArDraftNote" }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));
vi.mock("../src/components/vault/CloudSyncCard", () => ({ CloudSyncCard: "CloudSyncCard" }));
vi.mock("../src/components/coach/ShortWeekImpactCard", () => ({ ShortWeekImpactCard: "ShortWeekImpactCard" }));
vi.mock("../src/components/today/BarArt", () => ({ BarArt: "BarArt" }));
vi.mock("../src/components/ExposureView", () => ({ ExposureView: "ExposureView" }));
vi.mock("../src/haptics", () => ({ haptics: { selection: vi.fn() } }));
vi.mock("../src/db/programmeRepo", () => ({
  DraftInvalid: class extends Error {}, NoActiveProgramme: class extends Error {}, ProgrammeChanged: class extends Error {}, ProgrammeDayLimit: class extends Error {},
  ProgrammeSaveNotUndone: class extends Error {}, ProgrammeSaveUndone: class extends Error {}, RepeatedExercise: class extends Error {}, SessionInProgress: class extends Error {},
}));
vi.mock("../src/db/shortWeekRepo", () => ({ ShortWeekActive: class extends Error {} }));

import { ProgrammeShareScreen } from "../src/screens/ProgrammeShareScreen";
import { ShortWeekScreen } from "../src/screens/ShortWeekScreen";
import { SyncScreen } from "../src/screens/SyncScreen";
import { ProgrammeExposureScreen } from "../src/screens/ProgrammeMoreScreens";
import { SaveWorkoutDayScreen } from "../src/screens/SaveWorkoutDayScreen";
import { BarbellPlateStudio } from "../src/components/BarbellPlateStudio";

const draft = { name: "Push", days: [{ name: "A", exercises: [newExercise("ex1")] }, { name: "B", exercises: [newExercise("ex1")] }] };
const exercise = { id: "ex1", nameEn: "Bench Press", nameAr: "Bench Press", equipment: "barbell" as const, setup: "free" as const, pattern: "horizontal_push" };
const json = JSON.stringify(exportProgrammeShare(draft, new Map([[exercise.id, exercise]])));
const active = { programmeId: "p1", versionId: "v1" };
const off = { status: "off", accountId: null, email: null, lastSyncAt: null, lastError: null, pendingOut: 0, parked: { waiting_parent: 0, conflict: 0, newer_app: 0 }, rejectedTotal: 0 };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = (screen: () => React.JSX.Element) => { rt.cursor = 0; rt.effects = []; return screen(); };
const focused = async (screen: () => React.JSX.Element) => { render(screen); rt.focus!(); await flush(); };
const effect = async (screen: () => React.JSX.Element) => { render(screen); rt.effects.forEach(cb => cb()); await flush(); };
const byType = (tree: React.JSX.Element, type: string) => nodes(tree).find(n => n.type === type)!;
const button = (tree: React.JSX.Element, label: string) => {
  const found = nodes(tree).find(n => n.type === "BigButton" && n.props.label === label);
  expect(found, label).toBeDefined(); return found!;
};

beforeEach(() => {
  rt.cursor = 0; rt.slots = []; rt.effects = []; rt.focus = undefined; rt.unit = "kg"; vi.resetAllMocks();
  api.programmes.getActive.mockResolvedValue(active);
  api.programmes.loadDraft.mockResolvedValue(draft);
  api.programmes.listExercises.mockResolvedValue([exercise]);
  api.programmes.createProgramme.mockResolvedValue("new");
  api.shortWeek.getActive.mockResolvedValue(null);
  api.shortWeek.preview.mockResolvedValue({ programmeId: "p1", originalVersionId: "v1" });
  api.sync.getInfo.mockResolvedValue(off);
});

describe("final utility screen guards", () => {
  it("keeps import available after export read failure, rejects stale/corrupt previews and blocks duplicate copy", async () => {
    api.programmes.getActive.mockRejectedValueOnce(new Error("read"));
    await focused(ProgrammeShareScreen);
    const s = () => render(ProgrammeShareScreen);
    const input = (text: string) => byType(s(), "Field").props.onChangeText(text);
    expect(byType(s(), "Notice")).toBeDefined();
    input(json);
    button(s(), "prog.share.preview").props.onPress();
    const stale = button(s(), "prog.share.add").props.onPress;
    input("bad");
    stale(); await flush();
    expect(api.programmes.createProgramme).not.toHaveBeenCalled();
    button(s(), "prog.share.preview").props.onPress();
    expect(nodes(s()).some(n => n.type === "Notice" && flat(n.props.children) === "prog.share.invalid")).toBe(true);
    input(json); button(s(), "prog.share.preview").props.onPress();
    const add = button(s(), "prog.share.add").props.onPress;
    add(); add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledOnce();
    expect(api.programmes.createProgramme.mock.calls[0]![1]).toEqual({ activate: false });
    add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledOnce();
  });

  it("does not apply an obsolete short-week preview; retries a failed preview and guards duplicate writes", async () => {
    await focused(ShortWeekScreen);
    await effect(ShortWeekScreen);
    const card = () => byType(render(ShortWeekScreen), "ShortWeekImpactCard");
    expect(card().props.preview).toBeTruthy();
    const old = card().props.onApply;
    const oneDay = nodes(render(ShortWeekScreen)).find(n => n.type === "Chip" && n.props.label === "1")!;
    oneDay.props.onPress();
    await old();
    expect(api.shortWeek.apply).not.toHaveBeenCalled();
    api.shortWeek.preview.mockRejectedValueOnce(new Error("preview"));
    await effect(ShortWeekScreen);
    expect(card().props.preview).toBeNull();
    const retry = nodes(render(ShortWeekScreen)).find(n => n.type === "Notice" && flat(n.props.children) === "short.previewFailed")!;
    retry.props.onAction(); await flush(); await effect(ShortWeekScreen);
    const apply = card().props.onApply;
    api.shortWeek.apply.mockResolvedValueOnce({ id: "w" });
    await Promise.all([apply(), apply()]);
    expect(api.shortWeek.apply).toHaveBeenCalledOnce();
    expect(api.shortWeek.apply).toHaveBeenCalledWith(1, null);
  });

  it("never offers sync activation for unknown status, and gates simultaneous connect/email actions", async () => {
    expect(render(SyncScreen).type).toBe("LoadingState");
    api.sync.getInfo.mockRejectedValueOnce(new Error("read"));
    await focused(SyncScreen);
    expect(byType(render(SyncScreen), "ErrorState")).toBeDefined();
    await focused(SyncScreen);
    let release!: (v: unknown) => void;
    api.sync.connect.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const t = render(SyncScreen);
    const on = button(t, "sync.on").props.onPress;
    const send = button(t, "sync.email.send").props.onPress;
    on(); send(); on();
    expect(api.sync.connect).toHaveBeenCalledOnce();
    expect(api.sync.startEmail).not.toHaveBeenCalled();
    release({ ok: false, error: "offline" }); await flush();
    expect(nodes(render(SyncScreen)).some(n => n.type === "Notice" && flat(n.props.children) === "sync.err.offline")).toBe(true);
  });

  it("distinguishes muscle-exposure read errors from a genuinely empty program", async () => {
    api.programmes.exposureOf.mockRejectedValueOnce(new Error("read"));
    await focused(ProgrammeExposureScreen);
    expect(render(ProgrammeExposureScreen).type).toBe("ErrorState");
    api.programmes.exposureOf.mockResolvedValue([]);
    await focused(ProgrammeExposureScreen);
    expect(byType(render(ProgrammeExposureScreen), "EmptyState")).toBeDefined();
  });

  it("retries a failed saved-day read and blocks duplicate writes", async () => {
    api.programmes.previewWorkoutDay.mockRejectedValueOnce(new Error("read"));
    await effect(SaveWorkoutDayScreen);
    expect(render(SaveWorkoutDayScreen).type).toBe("ErrorState");
    api.programmes.previewWorkoutDay.mockResolvedValue({ dayName: "Push", empty: false, groupingNotSaved: false, exercises: [{ ...exercise, exerciseId: exercise.id, slot: "slot", sets: 3, repMin: 6, repMax: 10, measure: "reps", superset: null }] });
    await effect(SaveWorkoutDayScreen);
    const tree = render(SaveWorkoutDayScreen);
    const save = button(tree.props.footer, "history.saveAsDay").props.onPress;
    api.programmes.saveWorkoutAsDay.mockResolvedValue({ changed: true });
    save(); save(); await flush();
    expect(api.programmes.saveWorkoutAsDay).toHaveBeenCalledOnce();
    expect(rt.nav.goBack).toHaveBeenCalledOnce();
  });

  it("rejects invalid plate loads, steps in the displayed unit and uses actual gym denominations", () => {
    rt.unit = "lb";
    const studio = () => render(() => BarbellPlateStudio({ spec: { equipment: "barbell", min: 20, increment: 2.5, plates: [10, 2.5] } }));
    byType(studio(), "Field").props.onChangeText("9999999999999");
    expect(byType(studio(), "BarArt")).toBeUndefined();
    expect(byType(studio(), "Field").props.error).toBeTruthy();
    byType(studio(), "Field").props.onChangeText("100");
    const plus5 = nodes(studio()).find(n => n.type === "Chip" && n.props.label.includes("+5") && n.props.label.includes("lb"))!;
    plus5.props.onPress();
    expect(byType(studio(), "Field").props.value).toBe("105");
    byType(studio(), "SegmentedTabs").props.onChange("tally");
    const tally = studio();
    expect(byType(tally, "BarArt").props.perSide).toEqual([]);
    expect(nodes(tally).filter(n => n.type === "Chip" && n.props.label.startsWith("plates.pair"))).toHaveLength(2);
  });
});
