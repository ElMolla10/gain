import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes, texts } from "./achievementRender";
import type { LibraryExercise } from "../src/db/programmeRepo";

const rt = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, focus: undefined as undefined | (() => void),
  t: (key: string) => key, nav: { navigate: vi.fn(), setOptions: vi.fn() },
}));
const api = vi.hoisted(() => ({
  db: { all: vi.fn() },
  repos: { getActiveGymId: vi.fn(), loadGymFingerprint: vi.fn(), getSetting: vi.fn(), adHocDayExercise: vi.fn() },
  programmes: { listExercises: vi.fn(), createExercise: vi.fn() },
  workout: { getOpenSession: vi.fn(), startSingleWorkout: vi.fn() },
  savedOneOffs: { save: vi.fn() },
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
vi.mock("react-native", () => ({ View: "View", useWindowDimensions: () => ({ width: 390, fontScale: 1.5 }) }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: (fn: () => void) => { rt.focus = fn; }, useNavigation: () => rt.nav }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: rt.t, lang: "en", unit: "kg" }) }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12, lg: 16 }, type: { section: 20, label: 14 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", Chip: "Chip", ErrorState: "ErrorState", LoadingState: "LoadingState", Notice: "Notice", QuietAction: "QuietAction", Screen: "Screen", SectionTitle: "SectionTitle" }));
vi.mock("../src/components/ExercisePicker", () => ({ ExercisePicker: "ExercisePicker" }));

import { SingleWorkoutScreen } from "../src/screens/SingleWorkoutScreen";

const bench: LibraryExercise = { id: "bench", nameEn: "Bench Press", nameAr: "", aliasesAr: [], seedKey: "bench_press", pattern: "horizontal_press", equipment: "barbell", setup: "free", measure: "reps", isCustom: false };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = () => { rt.cursor = 0; return SingleWorkoutScreen(); };
const all = () => { const tree = render(); return [...nodes(tree), ...nodes(tree.props.footer)]; };
const byLabel = (label: string) => all().find(n => n.props.label === label)!;
const press = (label: string) => byLabel(label).props.onPress();
const initialize = async () => { render(); rt.focus!(); await flush(); };
const choices = () => { press("group.chest"); press("single.style.volume"); press("single.tired.no"); };
const build = async () => { await initialize(); choices(); press("single.build"); await flush(); };

beforeEach(() => {
  rt.slots = []; rt.cursor = 0; rt.focus = undefined; vi.resetAllMocks();
  api.programmes.listExercises.mockResolvedValue([bench]);
  api.repos.getActiveGymId.mockResolvedValue("gym");
  api.repos.loadGymFingerprint.mockResolvedValue({ loads: [{ equipment: "barbell" }] });
  api.repos.getSetting.mockResolvedValue(null);
  api.repos.adHocDayExercise.mockResolvedValue(null);
  api.workout.getOpenSession.mockResolvedValue(null);
  api.workout.startSingleWorkout.mockResolvedValue({ dayId: "one-off" });
  api.savedOneOffs.save.mockResolvedValue("saved");
  api.db.all.mockResolvedValue([]);
});

describe("single workout setup and review", () => {
  it("retries a failed initial read and separates choices from the exact review", async () => {
    api.programmes.listExercises.mockRejectedValueOnce(new Error("read"));
    await initialize();
    expect(render().type).toBe("ErrorState");
    render().props.onRetry(); await flush();
    choices();
    press("single.build"); await flush();
    const review = render();
    expect(review.props.footerInline).toBe(true);
    expect(texts(review)).toContain("Bench Press");
    expect(byLabel("single.start").props.hero).toBe(true);
    expect(byLabel("group.chest")).toBeUndefined();
    press("coach.editChoices");
    expect(byLabel("group.chest").props.selected).toBe(true);
    expect(byLabel("single.tired.no").props.selected).toBe(true);
  });

  it("keeps the old review if a style preview fails and blocks concurrent actions", async () => {
    await build();
    let reject!: (e: Error) => void;
    api.repos.adHocDayExercise.mockReturnValueOnce(new Promise((_resolve, r) => { reject = r; }));
    const switchStyle = byLabel("single.style.intensity").props.onPress;
    switchStyle(); switchStyle();
    expect(byLabel("single.start").props.disabled).toBe(true);
    expect(byLabel("single.save").props.disabled).toBe(true);
    await flush(); reject(new Error("preview")); await flush();
    expect(byLabel("single.style.volume").props.selected).toBe(true);
    expect(texts(render())).toContain("Bench Press");
    expect(all().some(n => n.type === "Notice" && n.props.children === "single.buildFailed")).toBe(true);
    expect(byLabel("single.start").props.disabled).toBe(false);
  });

  it("can build and save during an existing session and resumes it without starting a new one", async () => {
    api.workout.getOpenSession.mockResolvedValue({ dayId: "open" });
    await build();
    expect(byLabel("today.resume").props.hero).toBe(true);
    const save = byLabel("single.save").props.onPress;
    save(); save(); await flush();
    expect(api.savedOneOffs.save).toHaveBeenCalledOnce();
    expect(byLabel("single.save").props.disabled).toBe(true);
    press("today.resume"); await flush();
    expect(api.workout.startSingleWorkout).not.toHaveBeenCalled();
    expect(rt.nav.navigate).toHaveBeenCalledWith("Workout", { dayId: "open" });
  });

  it("retains the last usable review on a failed regeneration", async () => {
    await build();
    api.programmes.listExercises.mockRejectedValueOnce(new Error("library"));
    press("single.again"); await flush();
    expect(texts(render())).toContain("Bench Press");
    expect(byLabel("single.start").props.disabled).toBe(false);
    expect(all().some(n => n.type === "Notice" && n.props.children === "single.buildFailed")).toBe(true);
  });

  it("refreshes the custom exercise library and allows removing a preference", async () => {
    await initialize();
    press("single.include");
    const picker = all().find(n => n.type === "ExercisePicker")!;
    const custom = { ...bench, id: "custom", nameEn: "Custom Press", seedKey: null, isCustom: true };
    api.programmes.createExercise.mockResolvedValue("custom");
    api.programmes.listExercises.mockResolvedValue([bench, custom]);
    const id = await picker.props.onCreate({});
    picker.props.onPick(id);
    expect(byLabel("Custom Press").props.selected).toBe(true);
    press("Custom Press");
    expect(byLabel("Custom Press")).toBeUndefined();
  });

  it("deduplicates build and start presses", async () => {
    await initialize(); choices();
    const generate = byLabel("single.build").props.onPress;
    generate(); generate(); await flush();
    expect(api.programmes.listExercises).toHaveBeenCalledTimes(2);
    const start = byLabel("single.start").props.onPress;
    start(); start(); await flush();
    expect(api.workout.startSingleWorkout).toHaveBeenCalledOnce();
    expect(rt.nav.navigate).toHaveBeenCalledWith("Workout", { dayId: "one-off" });
  });
});
