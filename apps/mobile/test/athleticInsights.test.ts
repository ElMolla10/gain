import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes } from "./achievementRender";
import { liftTrend } from "@gain/engine";
import type { LiftItem } from "../src/db/historyRepo";

const rt = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, focus: undefined as undefined | (() => void),
  t: (key: string) => key, nav: { navigate: vi.fn(), setOptions: vi.fn() },
}));
const api = vi.hoisted(() => ({
  history: { getLiftTrend: vi.fn(), listLifts: vi.fn() },
  repos: { getSetting: vi.fn(), getExerciseLoads: vi.fn(), getActiveGymId: vi.fn(), getNextDay: vi.fn(), setSetting: vi.fn() },
  programmes: { getExercisePrescription: vi.fn(), listExercises: vi.fn() },
  achievements: { getPin: vi.fn(), listCabinet: vi.fn() },
  weekly: {}, finish: {},
  decisions: { list: vi.fn(), count: vi.fn(), lifts: vi.fn() },
  rejections: { list: vi.fn(), bringBack: vi.fn(), undoBringBack: vi.fn() },
}));
vi.mock("react", async orig => {
  const state = <T,>(initial: T | (() => T)) => {
    const i = rt.cursor++;
    if (i >= rt.slots.length) rt.slots[i] = typeof initial === "function" ? (initial as () => T)() : initial;
    return [rt.slots[i] as T, (value: T | ((before: T) => T)) => {
      rt.slots[i] = typeof value === "function" ? (value as (before: T) => T)(rt.slots[i]) : value;
    }] as const;
  };
  return (await import("./achievementRender")).mockReactHooks(await orig(), {
    useState: state, useRef: <T,>(v: T) => state({ current: v })[0],
  });
});
vi.mock("react-native", () => ({ View: "View" }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: (fn: () => void) => { rt.focus = fn; }, useNavigation: () => rt.nav, useRoute: () => ({ params: { lineId: "line" } }) }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: rt.t, lang: "en", unit: "kg", unitText: "kg", fmt: (kg: number) => kg + " kg" }) }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12, lg: 16 }, type: { section: 20, label: 14, caption: 13 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", Chip: "Chip", ErrorState: "ErrorState", LoadingState: "LoadingState", Notice: "Notice", Screen: "Screen", EmptyState: "EmptyState", Field: "Field", IconButton: "IconButton", InlineStatus: "InlineStatus", ListRow: "ListRow", Sheet: "Sheet", FilterPanel: "FilterPanel" }));
vi.mock("../src/screens/LiftTrendView", () => ({ LiftTrendView: "LiftTrendView" }));
vi.mock("../src/components/why/DecisionCard10x", () => ({ DecisionCard10x: "DecisionCard10x" }));
vi.mock("../src/components/why/StoppedSuggestionCard10x", () => ({ StoppedSuggestionCard10x: "StoppedSuggestionCard10x" }));
vi.mock("../src/diagnostics", () => ({ diagnostics: { record: vi.fn() } }));

import { LiftTrendScreen } from "../src/screens/LiftTrendScreen";
import { DecisionLogScreen } from "../src/screens/DecisionLogScreen";
import { StoppedSuggestionsScreen } from "../src/screens/StoppedSuggestionsScreen";
const lift: LiftItem = { lineId: "line", exerciseId: "bench", nameEn: "Bench Press", nameAr: "", gymName: "Gym", gymId: "g", setup: "free", measure: "reps", sessions: 0, lastAt: 0, hasImported: false };
const result = { lift, trend: liftTrend([], "free"), sessions: [] };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = (screen: () => React.JSX.Element) => { rt.cursor = 0; return screen(); };
const init = async (screen: () => React.JSX.Element) => { render(screen); rt.focus!(); await flush(); };
const byType = (screen: () => React.JSX.Element, type: string) => nodes(render(screen)).find(n => n.type === type)!;

beforeEach(() => {
  rt.slots = []; rt.cursor = 0; rt.focus = undefined; vi.resetAllMocks();
  api.history.getLiftTrend.mockResolvedValue(result);
  api.history.listLifts.mockResolvedValue([lift]);
  api.repos.getSetting.mockResolvedValue("92.5");
  api.repos.getExerciseLoads.mockResolvedValue(null);
  api.repos.getActiveGymId.mockResolvedValue(null);
  api.repos.getNextDay.mockResolvedValue(null);
  api.repos.setSetting.mockResolvedValue(undefined);
  api.achievements.getPin.mockResolvedValue(null);
  api.achievements.listCabinet.mockResolvedValue([]);
  api.programmes.getExercisePrescription.mockResolvedValue(null);
  api.programmes.listExercises.mockResolvedValue([]);
  api.decisions.list.mockResolvedValue([]);
  api.decisions.count.mockResolvedValue(0);
  api.decisions.lifts.mockResolvedValue([]);
  api.rejections.list.mockResolvedValue([{ id: "rejection" }]);
  api.rejections.bringBack.mockResolvedValue(undefined);
  api.rejections.undoBringBack.mockResolvedValue(true);
});

describe("Athletic insight resilience", () => {
  it("retries a failed progression read without claiming no sets or fake PRs", async () => {
    api.achievements.listCabinet.mockRejectedValueOnce(new Error("read"));
    await init(LiftTrendScreen);
    expect(render(LiftTrendScreen).type).toBe("ErrorState");
    render(LiftTrendScreen).props.onRetry();
    await init(LiftTrendScreen);
    const view = byType(LiftTrendScreen, "LiftTrendView");
    expect(view.props.goalKg).toBe(92.5);
    expect(view.props.prSets).toEqual([]);
  });

  it("guards goal saves, exposes a failed write and confirms saved kg only after success", async () => {
    await init(LiftTrendScreen);
    const view = () => byType(LiftTrendScreen, "LiftTrendView");
    api.repos.setSetting.mockRejectedValueOnce(new Error("write"));
    const save = view().props.onGoalChange;
    save(100); save(105); await flush();
    expect(api.repos.setSetting).toHaveBeenCalledOnce();
    expect(view().props.goalKg).toBe(92.5);
    expect(view().props.goalError).toBe("trend.saveFailed");
    view().props.onGoalChange(100); await flush();
    expect(view().props.goalKg).toBe(100);
    expect(view().props.goalError).toBeNull();
  });

  it("distinguishes failed decisions reads from empty history", async () => {
    api.decisions.list.mockRejectedValueOnce(new Error("read"));
    await init(DecisionLogScreen);
    expect(render(DecisionLogScreen).type).toBe("ErrorState");
    render(DecisionLogScreen).props.onRetry();
    await init(DecisionLogScreen);
    expect(byType(DecisionLogScreen, "EmptyState")).toBeDefined();
  });

  it("guards restore and undo, and retries refresh rather than repeating the write", async () => {
    await init(StoppedSuggestionsScreen);
    api.rejections.list.mockRejectedValueOnce(new Error("refresh"));
    const restore = byType(StoppedSuggestionsScreen, "StoppedSuggestionCard10x").props.onBringBack;
    restore(); restore(); await flush();
    expect(api.rejections.bringBack).toHaveBeenCalledOnce();
    expect(render(StoppedSuggestionsScreen).type).toBe("ErrorState");
    api.rejections.list.mockResolvedValue([]);
    render(StoppedSuggestionsScreen).props.onRetry(); await flush();
    const undo = nodes(render(StoppedSuggestionsScreen)).find(n => n.props.label === "stop.undo")!;
    undo.props.onPress(); undo.props.onPress(); await flush();
    expect(api.rejections.undoBringBack).toHaveBeenCalledOnce();
    expect(byType(StoppedSuggestionsScreen, "Notice").props.children).toBe("stop.undone");
  });
});
