import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes } from "./achievementRender";
import type { ImportPreview } from "../src/db/importRepo";

const rt = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, effects: [] as (() => void)[], focus: undefined as undefined | (() => void),
  t: (key: string) => key, goBack: vi.fn(), navigate: vi.fn(),
}));
const api = vi.hoisted(() => ({
  file: vi.fn(), imports: { listBatches: vi.fn(), preview: vi.fn(), importHistory: vi.fn(), previousProgrammeDraft: vi.fn(), refreshAfterImport: vi.fn(), undoBatch: vi.fn() },
  repos: { getActiveGymId: vi.fn(), loadGymFingerprint: vi.fn() }, programmes: { listExercises: vi.fn(), createExercise: vi.fn() },
  savedOneOffs: { get: vi.fn(), updatePlan: vi.fn() },
}));
vi.mock("react", async orig => {
  const state = <T,>(initial: T | (() => T)) => {
    const i = rt.cursor++;
    if (i >= rt.slots.length) rt.slots[i] = typeof initial === "function" ? (initial as () => T)() : initial;
    return [rt.slots[i] as T, (value: T | ((before: T) => T)) => {
      rt.slots[i] = typeof value === "function" ? (value as (before: T) => T)(rt.slots[i]) : value;
    }] as const;
  };
  const memo = <T,>(factory: () => T, deps: readonly unknown[]) => {
    const i = rt.cursor++;
    if (!rt.slots[i] || deps.some((dep, j) => dep !== rt.slots[i].deps[j])) rt.slots[i] = { deps, value: factory() };
    return rt.slots[i].value as T;
  };
  return (await import("./achievementRender")).mockReactHooks(await orig(), {
    useState: state, useRef: <T,>(v: T) => state({ current: v })[0],
    useMemo: memo, useCallback: <T,>(fn: T, deps: readonly unknown[]) => memo(() => fn, deps),
    useEffect: (effect: () => (() => void) | void, deps: readonly unknown[]) => {
      const i = rt.cursor++;
      const before = rt.slots[i];
      if (!before || deps.some((dep, j) => dep !== before.deps[j])) {
        rt.effects.push(() => { before?.cleanup?.(); rt.slots[i] = { deps, cleanup: effect() }; });
      }
    },
  });
});
vi.mock("react-native", () => ({ Alert: { alert: vi.fn() }, Keyboard: { dismiss: vi.fn() }, View: "View", useWindowDimensions: () => ({ width: 390, fontScale: 1.5 }) }));
vi.mock("@react-navigation/native", () => ({
  useFocusEffect: (fn: () => void) => { rt.focus = fn; }, usePreventRemove: () => {},
  useNavigation: () => ({ goBack: rt.goBack, navigate: rt.navigate }), useRoute: () => ({ params: { oneOffId: "saved" } }),
}));
vi.mock("expo-file-system", () => ({ File: { pickFileAsync: api.file } }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: rt.t, lang: "en" }) }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 }, type: { section: 20, label: 14 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", ArDraftNote: "ArDraftNote", BigButton: "BigButton", Chip: "Chip", ErrorState: "ErrorState", IconButton: "IconButton", InlineStatus: "InlineStatus", LoadingState: "LoadingState", Notice: "Notice", QuietAction: "QuietAction", Screen: "Screen", SectionTitle: "SectionTitle", Stepper: "Stepper" }));
vi.mock("../src/components/ExercisePicker", () => ({ ExercisePicker: "ExercisePicker" }));
vi.mock("../src/components/ExerciseReorderModal", () => ({ ExerciseReorderModal: "ExerciseReorderModal" }));
vi.mock("../src/components/vault/ImportBatchHero", () => ({ ImportBatchHero: "ImportBatchHero", ImportPreviewSummary: "ImportPreviewSummary" }));
vi.mock("../src/diagnostics", () => ({ diagnostics: { record: vi.fn() } }));

import { ImportScreen } from "../src/screens/ImportScreen";
import { OneOffEditScreen } from "../src/screens/OneOffEditScreen";
const preview: ImportPreview = {
  source: "csv", fileWorkouts: 1, newWorkouts: 1, duplicateWorkouts: 0, emptyWorkouts: 0, newSets: 1,
  plannedWorkouts: 1, plannedSplitName: null, firstDate: "2026-12-29", lastDate: "2026-12-29", warnings: [],
  titles: [{ title: "Bench Press", workouts: 1, sets: 1, unfit: 0, suggestion: { kind: "library", exerciseId: "bench", exerciseName: "Bench Press" } }],
};
const csv = "exercise,date,weight,reps,set,workout,status\nBench Press,2026-12-29,40,10,1,Push,planned\n";
const file = { canceled: false, result: { name: "push.csv", text: async () => csv } };
const plan = { mode: "guided", tired: false, style: "volume", split: "push", muscles: ["chest"], exercises: [{ exerciseId: "bench", sets: 3, repMin: 8, repMax: 10 }] };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = <T,>(fn: () => T) => { rt.cursor = 0; const result = fn(); rt.effects.splice(0).forEach(e => e()); return result; };
const imp = () => render(ImportScreen);
const one = () => render(OneOffEditScreen);
const button = (renderScreen: () => any, label: string) => { const tree = renderScreen(); return [...nodes(tree), ...nodes(tree.props.footer)].find(n => n.props.label === label)!; };
beforeEach(() => {
  rt.slots = []; rt.cursor = 0; rt.effects = []; rt.focus = undefined; vi.resetAllMocks();
  api.repos.getActiveGymId.mockResolvedValue("g");
  api.repos.loadGymFingerprint.mockResolvedValue({ loads: [] });
  api.programmes.listExercises.mockResolvedValue([]);
  api.imports.listBatches.mockResolvedValue([]);
  api.imports.preview.mockResolvedValue(preview);
  api.file.mockResolvedValue(file);
  api.savedOneOffs.get.mockResolvedValue({ id: "saved", name: "Push", plan });
});
async function prepareImport() {
  imp(); await flush();
  button(imp, "import.pick").props.onPress(); await flush();
  button(imp, "import.unit.kg").props.onPress(); imp(); await flush(); imp();
}
describe("import safety", () => {
  it("guards native file picker and preserves staged preview if picker is cancelled", async () => {
    imp(); await flush();
    let resolve!: (a: unknown) => void;
    api.file.mockReturnValueOnce(new Promise(r => { resolve = r; }));
    const pick = button(imp, "import.pick").props.onPress;
    pick(); pick();
    expect(api.file).toHaveBeenCalledOnce();
    resolve(file); await flush();
    button(imp, "import.unit.kg").props.onPress(); imp(); await flush();
    expect(nodes(imp()).filter(n => n.type === "ImportPreviewSummary")).toHaveLength(1);
    api.file.mockResolvedValueOnce({ canceled: true });
    button(imp, "import.pickAnother").props.onPress(); await flush();
    expect(nodes(imp()).filter(n => n.type === "ImportPreviewSummary")).toHaveLength(1);
  });
  it("does not submit stale unit preview, and prevents duplicate import writes", async () => {
    await prepareImport();
    api.imports.preview.mockReturnValueOnce(new Promise(() => {}));
    button(imp, "import.unit.lb").props.onPress();
    expect(nodes(imp()).some(n => n.props.label === "import.go")).toBe(false);
    button(imp, "import.unit.kg").props.onPress(); imp(); await flush();
    let reject!: (e: Error) => void;
    api.imports.importHistory.mockReturnValueOnce(new Promise((_r, e) => { reject = e; }));
    const go = button(imp, "import.go").props.onPress;
    go(); go();
    expect(api.imports.importHistory).toHaveBeenCalledOnce();
    reject(new Error("write")); await flush();
    expect(button(imp, "import.go").props.disabled).toBe(false);
    expect(nodes(imp()).find(n => n.type === "Notice" && n.props.kind === "error")?.props.children).toBe("import.failed");
  });
});
describe("saved workout edit safety", () => {
  it("retries a failed read without opening an empty workout", async () => {
    api.savedOneOffs.get.mockRejectedValueOnce(new Error("read"));
    one(); rt.focus!(); await flush();
    const screen = one();
    expect(screen.type).toBe("ErrorState");
    screen.props.onRetry(); await flush();
    expect(nodes(one()).find(n => n.type === "Stepper")?.props.value).toBe(3);
  });
  it("retains local edits after failure and guards the save", async () => {
    one(); rt.focus!(); await flush();
    nodes(one()).find(n => n.type === "Stepper")!.props.onChange(5);
    let reject!: (e: Error) => void;
    api.savedOneOffs.updatePlan.mockReturnValueOnce(new Promise((_r, e) => { reject = e; }));
    const press = button(one, "single.editSave").props.onPress;
    press(); press(); expect(api.savedOneOffs.updatePlan).toHaveBeenCalledOnce();
    expect(button(one, "single.editSave").props.loading).toBe(true);
    reject(new Error("write")); await flush();
    expect(nodes(one().props.footer).find(n => n.type === "Notice")?.props.children).toBe("single.editFailed");
    expect(nodes(one()).find(n => n.type === "Stepper")?.props.value).toBe(5);
    api.savedOneOffs.updatePlan.mockResolvedValueOnce(undefined);
    button(one, "single.editSave").props.onPress(); await flush();
    expect(rt.goBack).toHaveBeenCalledOnce();
  });
});
