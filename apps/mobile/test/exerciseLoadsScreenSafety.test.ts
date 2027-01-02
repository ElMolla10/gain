import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes } from "./achievementRender";

const runtime = vi.hoisted(() => ({
  slots: [] as unknown[], cursor: 0, focus: undefined as undefined | (() => void | (() => void)),
  params: { exerciseId: "bench" } as { exerciseId: string; gymId?: string; setup?: string },
}));
const api = vi.hoisted(() => ({
  repos: { getExerciseLoads: vi.fn(), getLineLoads: vi.fn() },
  programmes: { setExerciseLoads: vi.fn(), setLineLoads: vi.fn() },
  db: { get: vi.fn() },
}));
vi.mock("react", async orig => {
  const state = <T,>(initial: T | (() => T)) => {
    const i = runtime.cursor++;
    if (i >= runtime.slots.length) runtime.slots[i] = typeof initial === "function" ? (initial as () => T)() : initial;
    return [runtime.slots[i] as T, (value: T | ((before: T) => T)) => {
      runtime.slots[i] = typeof value === "function" ? (value as (before: T) => T)(runtime.slots[i] as T) : value;
    }] as const;
  };
  return (await import("./achievementRender")).mockReactHooks(await orig(), { useState: state, useRef: <T,>(v: T) => state({ current: v })[0] });
});
vi.mock("react-native", () => ({ View: "View", useWindowDimensions: () => ({ fontScale: 1 }) }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: (cb: typeof runtime.focus) => { runtime.focus = cb; }, useRoute: () => ({ params: runtime.params }) }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12 }, type: { label: 14, section: 20 }, usePalette: () => ({ border: "border", muted: "muted" }) }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: (key: string) => key, lang: "en", unit: "kg", unitText: "kg" }) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", EmptyState: "EmptyState", ErrorState: "ErrorState", Field: "Field", InlineStatus: "InlineStatus", LoadingState: "LoadingState", QuietAction: "QuietAction", Screen: "Screen" }));
vi.mock("../src/components/SettingsRows", () => ({ SelectRow: "SelectRow" }));
vi.mock("../src/components/loads/RackEquipmentPresets", () => ({ RackEquipmentPresets: "RackEquipmentPresets" }));
vi.mock("../src/components/loads/IronRackVisualizer", () => ({ IronRackVisualizer: "IronRackVisualizer" }));

import { ExerciseLoadsScreen } from "../src/screens/ExerciseLoadsScreen";
const render = () => { runtime.cursor = 0; return ExerciseLoadsScreen(); };
const all = () => { const tree = render(); return [...nodes(tree), ...nodes(tree.props.footer)]; };
const button = () => all().find(n => n.type === "BigButton" && n.props.label === "loads.save")!;
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const focus = async () => { render(); runtime.focus!(); await flush(); };
beforeEach(() => {
  runtime.slots = []; runtime.cursor = 0; runtime.params = { exerciseId: "bench" };
  vi.resetAllMocks();
  api.repos.getExerciseLoads.mockResolvedValue({ equipment: "barbell", spec: null });
  api.repos.getLineLoads.mockResolvedValue(null);
  api.db.get.mockResolvedValue({ name_en: "Bench press", name_ar: "بنش" });
  api.programmes.setExerciseLoads.mockResolvedValue(undefined);
  api.programmes.setLineLoads.mockResolvedValue(undefined);
});
describe("Weight editor save and retry", () => {
  it("retries a failed read rather than spinning indefinitely", async () => {
    api.repos.getExerciseLoads.mockRejectedValueOnce(new Error("read"));
    await focus();
    const error = render();
    expect(error.type).toBe("ErrorState");
    error.props.onRetry(); await flush();
    expect(button()).toBeDefined();
  });
  it("shows actual write progress, keeps failed input and guards a duplicate save", async () => {
    await focus();
    all().find(n=>n.type==="RackEquipmentPresets")!.props.onApplyPreset({ mode: "list", listText: "20, 30, 40" });
    let reject!: (e: Error) => void;
    api.programmes.setExerciseLoads.mockReturnValueOnce(new Promise((_r, e) => { reject = e; }));
    const save = button().props.onPress;
    save(); save();
    expect(button().props.loading).toBe(true);
    expect(api.programmes.setExerciseLoads).toHaveBeenCalledOnce();
    reject(new Error("save")); await flush();
    expect(all().find(n => n.type === "InlineStatus")?.props.text).toBe("loads.saveFailed");
    expect(all().find(n => n.type === "Field" && n.props.label === "loads.list")?.props.value).toBe("20, 30, 40");
    api.repos.getExerciseLoads.mockResolvedValueOnce({ equipment: "barbell", spec: { equipment: "barbell", loads: [20,30,40] } });
    button().props.onPress(); await flush();
    expect(all().find(n => n.type === "InlineStatus")?.props.text).toBe("loads.saved");
  });
  it("saves the same selected weights at the requested gym and setup", async () => {
    runtime.params = { exerciseId: "bench", gymId: "my-gym", setup: "free" };
    await focus();
    all().find(n=>n.type==="RackEquipmentPresets")!.props.onApplyPreset({ mode: "list", listText: "20, 30, 40" });
    button().props.onPress(); await flush();
    expect(api.programmes.setLineLoads).toHaveBeenCalledWith("bench", "my-gym", "free", expect.objectContaining({ loads: [20, 30, 40] }));
    expect(api.programmes.setExerciseLoads).not.toHaveBeenCalled();
  });
});
