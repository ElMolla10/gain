import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes, texts } from "./achievementRender";
import type { SavedOneOff } from "../src/db/savedOneOffRepo";
import type { LibraryExercise } from "../src/db/programmeRepo";

const rt = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, focus: undefined as undefined | (() => void),
  t: (key: string) => key, nav: { navigate: vi.fn(), goBack: vi.fn() },
}));
const api = vi.hoisted(() => ({
  goals: { getPace: vi.fn(), listWeighIns: vi.fn(), setGoal: vi.fn(), addWeighIn: vi.fn(), clearGoal: vi.fn(), deleteWeighIn: vi.fn() },
  weekly: { listDecided: vi.fn() },
  repos: { getSetting: vi.fn(), setSetting: vi.fn(), getActiveGymId: vi.fn() },
  programmes: { listExercises: vi.fn(), listProgrammes: vi.fn(), setActiveProgramme: vi.fn() },
  splitLibrary: { listLibrary: vi.fn(), createFolder: vi.fn() },
  savedOneOffs: { list: vi.fn(), setTrainingStyle: vi.fn() },
  workout: { getOpenSession: vi.fn(), startSingleWorkout: vi.fn() },
  onboarding: {},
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
vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable", Alert: { alert: vi.fn() }, useWindowDimensions: () => ({ width: 390, fontScale: 1.5 }) }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: (fn: () => void) => { rt.focus = fn; }, useNavigation: () => rt.nav }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: rt.t, lang: "en", unit: "kg", unitText: "kg", direction: "ltr", fmt: (kg: number) => kg + " kg" }) }));
vi.mock("../src/theme", () => ({ MIN_TOUCH: 48, radius: { card: 12 }, space: { xs: 4, sm: 8, md: 12, lg: 16 }, type: { section: 20, label: 14 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", Chip: "Chip", ErrorState: "ErrorState", LoadingState: "LoadingState", Notice: "Notice", QuietAction: "QuietAction", Screen: "Screen", SectionTitle: "SectionTitle", Field: "Field", InlineStatus: "InlineStatus", ArDraftNote: "ArDraftNote", IconButton: "IconButton", RadioRow: "RadioRow", Sheet: "Sheet" }));
vi.mock("../src/components/ExercisePicker", () => ({ ExercisePicker: "ExercisePicker" }));
vi.mock("../src/components/DateSelect", () => ({ DateSelect: "DateSelect" }));
vi.mock("../src/components/HealthNote", () => ({ HealthNote: "HealthNote" }));
vi.mock("../src/components/WeeklyReviewCard", () => ({ changeText: () => "" }));
vi.mock("../src/components/coach/MusclePriorityGrid", () => ({ MusclePriorityGrid: "MusclePriorityGrid" }));
vi.mock("../src/components/goals/GoalHeroIronCard", () => ({ GoalHeroIronCard: "GoalHeroIronCard" }));
vi.mock("../src/components/TemplateBrowser", () => ({ TemplateBrowser: "TemplateBrowser" }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));
vi.mock("../src/diagnostics", () => ({ diagnostics: { record: vi.fn() } }));
vi.mock("../src/buildConfig", () => ({ activeTemplates: () => [] }));

import { GoalsScreen } from "../src/screens/GoalsScreen";
import { MusclePriorityScreen } from "../src/screens/MusclePriorityScreen";
import { ProgrammeSwitchScreen } from "../src/screens/ProgrammeSwitchScreen";

const bench: LibraryExercise = { id: "bench", nameEn: "Bench Press", nameAr: "", aliasesAr: [], seedKey: "bench_press", pattern: "horizontal_press", equipment: "barbell", setup: "free", measure: "reps", isCustom: false };
const saved: SavedOneOff = { id: "saved", name: "Push", folderId: null, createdAt: 1, plan: { mode: "guided", split: "custom", style: "volume", styleChosen: true, muscles: ["chest"], tired: true, exercises: [{ exerciseId: "bench", sets: 3, repMin: 8, repMax: 10 }] } };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = (screen: () => React.JSX.Element) => { rt.cursor = 0; return screen(); };
const all = (screen: () => React.JSX.Element) => { const tree = render(screen); return [...nodes(tree), ...nodes(tree.props.footer)]; };
const label = (screen: () => React.JSX.Element, name: string) => all(screen).find(n => n.props.label === name)!;
const init = async (screen: () => React.JSX.Element) => { render(screen); rt.focus!(); await flush(); };
const goal = GoalsScreen, muscle = MusclePriorityScreen, splits = ProgrammeSwitchScreen;
beforeEach(() => {
  rt.slots = []; rt.cursor = 0; rt.focus = undefined; vi.resetAllMocks();
  api.goals.getPace.mockResolvedValue({ kind: "none" });
  api.goals.listWeighIns.mockResolvedValue([]);
  api.goals.setGoal.mockResolvedValue(undefined);
  api.weekly.listDecided.mockResolvedValue([]);
  api.repos.getSetting.mockResolvedValue(JSON.stringify({ shoulders: "maintenance" }));
  api.repos.setSetting.mockResolvedValue(undefined);
  api.repos.getActiveGymId.mockResolvedValue("gym");
  api.programmes.listExercises.mockResolvedValue([bench]);
  api.programmes.listProgrammes.mockResolvedValue([]);
  api.splitLibrary.listLibrary.mockResolvedValue({ folders: [], folderOf: {} });
  api.savedOneOffs.list.mockResolvedValue([saved]);
  api.workout.getOpenSession.mockResolvedValue(null);
  api.workout.startSingleWorkout.mockResolvedValue({ dayId: "new" });
});

describe("Goals, priorities and saved library read/write safety", () => {
  it("retries failed goal reads and retains the edit on a failed save", async () => {
    api.goals.getPace.mockRejectedValueOnce(new Error("read"));
    await init(goal);
    expect(render(goal).type).toBe("ErrorState");
    render(goal).props.onRetry(); await flush();
    label(goal, "goals.edit").props.onPress();
    label(goal, "ob.goal.muscle").props.onPress();
    label(goal, "muscle.chest").props.onPress();
    expect(render(goal).props.footerInline).toBe(true);
    api.goals.setGoal.mockRejectedValueOnce(new Error("write"));
    const save = label(goal, "goals.save").props.onPress;
    save(); save(); await flush();
    expect(api.goals.setGoal).toHaveBeenCalledOnce();
    expect(label(goal, "muscle.chest").props.selected).toBe(true);
    expect(all(goal).some(n => n.props.text === "goals.saveFailed")).toBe(true);
  });

  it("does not publish a priority change until durable save and preserves legacy settings", async () => {
    await init(muscle);
    let resolve!: () => void;
    api.repos.setSetting.mockReturnValueOnce(new Promise<void>(r => { resolve = r; }));
    const grid = () => all(muscle).find(n => n.type === "MusclePriorityGrid")!;
    const onRank = grid().props.onSetRank;
    onRank("chest", "priority"); onRank("back", "priority");
    expect(api.repos.setSetting).toHaveBeenCalledOnce();
    expect(grid().props.disabled).toBe(true);
    expect(grid().props.priorities.chest).toBeUndefined();
    resolve(); await flush();
    expect(grid().props.priorities).toEqual({ shoulders: "maintenance", chest: "priority" });
  });

  it("retries a failed priority read and reloads confirmed state after a write failure", async () => {
    api.repos.getSetting.mockRejectedValueOnce(new Error("read"));
    await init(muscle);
    expect(render(muscle).type).toBe("ErrorState");
    render(muscle).props.onRetry(); await flush();
    api.repos.setSetting.mockRejectedValueOnce(new Error("write"));
    all(muscle).find(n => n.type === "MusclePriorityGrid")!.props.onSetRank("chest", "priority");
    await flush();
    expect(all(muscle).find(n => n.type === "MusclePriorityGrid")!.props.priorities.chest).toBeUndefined();
    expect(all(muscle).some(n => n.type === "Notice" && n.props.children === "coach.priority.writeFailed")).toBe(true);
  });

  it("does not substitute an empty library on failure and shows named prescriptions", async () => {
    api.savedOneOffs.list.mockRejectedValueOnce(new Error("read"));
    await init(splits);
    expect(render(splits).type).toBe("ErrorState");
    render(splits).props.onRetry(); await flush();
    all(splits).find(n => n.type === "Pressable" && String(n.props.accessibilityLabel).includes("Push"))!.props.onPress();
    expect(texts(render(splits))).toContain("Bench Press");
    expect(texts(render(splits)).some(t => t.includes("2 × 8–10"))).toBe(true);
    label(splits, "single.style.volume").props.onPress();
    expect(api.savedOneOffs.setTrainingStyle).not.toHaveBeenCalled();
    const start = label(splits, "single.startSaved").props.onPress;
    start(); start(); await flush();
    expect(api.workout.startSingleWorkout).toHaveBeenCalledOnce();
    expect(label(splits, "single.startSaved").props.disabled).toBe(false);
  });

  it("retains a folder name after a failed write and does not repeat a successful write on refresh failure", async () => {
    await init(splits);
    const title = all(splits).find(n => n.type === "SectionTitle" && n.props.children === "prog.switch.mine")!;
    title.props.action.props.onPress();
    const field = () => all(splits).find(n => n.type === "Field")!;
    field().props.onChangeText("Upper");
    api.splitLibrary.createFolder.mockRejectedValueOnce(new Error("write"));
    label(splits, "split.lib.create").props.onPress(); await flush();
    expect(field().props.value).toBe("Upper");
    expect(field().props.error).toBe("split.lib.error");
    api.splitLibrary.createFolder.mockResolvedValueOnce("folder");
    api.splitLibrary.listLibrary.mockRejectedValueOnce(new Error("refresh"));
    label(splits, "split.lib.create").props.onPress(); await flush();
    expect(render(splits).type).toBe("ErrorState");
    render(splits).props.onRetry(); await flush();
    expect(api.splitLibrary.createFolder).toHaveBeenCalledTimes(2);
  });

  it("resumes an existing workout rather than falsely starting the saved one", async () => {
    api.workout.getOpenSession.mockResolvedValue({ dayId: "open" });
    await init(splits);
    all(splits).find(n => n.type === "Pressable" && String(n.props.accessibilityLabel).includes("Push"))!.props.onPress();
    label(splits, "today.resume").props.onPress(); await flush();
    expect(api.workout.startSingleWorkout).not.toHaveBeenCalled();
    expect(rt.nav.navigate).toHaveBeenCalledWith("Workout", { dayId: "open" });
  });
});
