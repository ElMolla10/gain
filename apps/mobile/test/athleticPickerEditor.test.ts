import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryExercise } from "../src/db/programmeRepo";
import { newExercise } from "../src/logic/programmeDraft";
import { nodes, texts } from "./achievementRender";

const rt = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, effects: [] as (() => void)[],
  params: { programmeId: "p1" },
  nav: { goBack: vi.fn(), dispatch: vi.fn(), navigate: vi.fn() },
}));
const api = vi.hoisted(() => ({
  programmes: { listExercises: vi.fn(), listVersions: vi.fn(), loadDraft: vi.fn(), getActive: vi.fn(), saveNewVersion: vi.fn(), createProgramme: vi.fn(), createExercise: vi.fn() },
  repos: { getSetting: vi.fn(), getActiveGymId: vi.fn() }, gyms: { getGym: vi.fn() },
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
    useEffect: (effect: () => (() => void) | void, deps: readonly unknown[]) => {
      const i = rt.cursor++;
      const before = rt.slots[i];
      if (!before || deps.some((dep, j) => dep !== before.deps[j])) {
        rt.effects.push(() => { before?.cleanup?.(); rt.slots[i] = { deps, cleanup: effect() }; });
      }
    },
  });
});
vi.mock("react-native", () => ({ Keyboard: { dismiss: vi.fn() }, Alert: { alert: vi.fn() }, Modal: "Modal", Platform: { OS: "ios" }, Pressable: "Pressable", ScrollView: "ScrollView", View: "View", useWindowDimensions: () => ({ fontScale: 1.5 }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: () => {}, usePreventRemove: () => {}, useNavigation: () => rt.nav, useRoute: () => ({ params: rt.params }) }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: (key: string, values?: { n?: number }) => values?.n === undefined ? key : `${key}:${values.n}`, lang: "en" }) }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 }, type: { section: 20, caption: 13 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", ArDraftNote: "ArDraftNote", BigButton: "BigButton", Chip: "Chip", EmptyState: "EmptyState", ErrorState: "ErrorState", Field: "Field", FilterPanel: "FilterPanel", IconButton: "IconButton", InlineStatus: "InlineStatus", LoadingState: "LoadingState", Notice: "Notice", Screen: "Screen" }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));
vi.mock("../src/components/ProgrammeEditorView", () => ({ ProgrammeEditorView: "ProgrammeEditorView" }));
vi.mock("../src/numberPad", () => ({ adjustKeyboardInsets: true }));

import { ExercisePicker } from "../src/components/ExercisePicker";
import { ProgrammeEditScreen } from "../src/screens/ProgrammeEditScreen";
const exercise = (id: string, nameEn: string): LibraryExercise => ({
  id, nameEn, nameAr: nameEn, seedKey: null, aliasesAr: [], equipment: "machine", pattern: "other", setup: "free", measure: "reps", isCustom: true,
});
const library = [exercise("a", "Bench press"), exercise("b", "Leg press"), exercise("c", "Cable row")];
const draft = { name: "Saved split", days: [{ name: "Day 1", exercises: [newExercise("a")] }] };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = <T,>(fn: () => T) => { rt.cursor = 0; const result = fn(); rt.effects.splice(0).forEach(e => e()); return result; };
const pickerProps = () => ({ visible: true, exercises: library, onClose: vi.fn(), onPick: vi.fn(), onCreate: vi.fn(), exclude: ["b"], suggested: [library[0]!, library[1]!, library[0]!] });
const screen = () => render(ProgrammeEditScreen);
const saveButton = () => nodes(screen().props.footer).find(n => n.type === "BigButton")!;
beforeEach(() => {
  rt.slots = []; rt.cursor = 0; rt.effects = []; vi.resetAllMocks();
  api.programmes.listExercises.mockResolvedValue(library);
  api.programmes.listVersions.mockResolvedValue([{ versionId: "v1" }]);
  api.programmes.loadDraft.mockResolvedValue(draft);
  api.programmes.getActive.mockResolvedValue({ programmeId: "p1" });
  api.programmes.saveNewVersion.mockResolvedValue({ changed: true });
  api.repos.getSetting.mockResolvedValue("3"); api.repos.getActiveGymId.mockResolvedValue(null);
});
describe("Athletic picker", () => {
  it("lists search before recommendations, only shows eligible unique rows, and finds a different exercise by name", () => {
    const props = pickerProps();
    const pick = () => render(() => ExercisePicker(props));
    pick();
    const tree = pick();
    const all = nodes(tree);
    const search = all.find(n => n.type === "Field" && n.props.label === "pick.search")!;
    const rows = all.filter(n => n.type === "Pressable");
    expect(rows.map(n => n.key)).toEqual(["a", "c"]);
    expect(all.indexOf(search)).toBeLessThan(all.indexOf(rows[0]!));
    expect(texts(tree)).toContain("pick.count:2");
    search.props.onChangeText("row");
    expect(nodes(pick()).filter(n => n.type === "Pressable").map(n => n.key)).toEqual(["c"]);
  });
  it("promotes only eligible favorites once, keeps filters and incompatible swaps intact", () => {
    const props = { ...pickerProps(), favoriteIds: ["a", "b", "c"], favoriteOnlySimilar: true,
      ranked: library.map((ex, i) => ({ ex, inGym: i !== 1, similar: true, compatible: i !== 2, muscle: 1 as const, samePattern: true })) };
    const pick = () => render(() => ExercisePicker(props));
    pick();
    const tree = pick();
    expect(texts(tree)).toContain("fav.pickerTitle");
    expect(nodes(tree).filter(n => n.type === "Pressable").map(n => n.key)).toEqual(["a", "c"]);
    expect(nodes(tree).filter(n => n.type === "Pressable" && n.props.accessibilityLabel?.includes("fav.favorite"))).toHaveLength(2);
    expect(nodes(tree).filter(n => n.type === "Pressable" && n.key === "b")).toHaveLength(0);
    nodes(tree).find(n => n.type === "Field" && n.props.label === "pick.search")!.props.onChangeText("row");
    expect(texts(pick())).not.toContain("fav.pickerTitle");
    expect(nodes(pick()).filter(n => n.type === "Pressable").map(n => n.key)).toEqual(["c"]);
  });
  it("blocks duplicate creation and close, keeps failed input, and permits retry", async () => {
    const props = pickerProps();
    const pick = () => render(() => ExercisePicker(props));
    pick();
    nodes(pick()).find(n => n.type === "BigButton" && n.props.label === "pick.create")!.props.onPress();
    nodes(pick()).find(n => n.type === "Field" && n.props.label === "pick.name")!.props.onChangeText("New exercise");
    let reject!: (e: Error) => void;
    props.onCreate.mockReturnValueOnce(new Promise((_r, e) => { reject = e; }));
    const save = () => nodes(pick()).find(n => n.type === "BigButton" && n.props.label === "pick.save")!;
    const press = save().props.onPress;
    press(); press();
    expect(props.onCreate).toHaveBeenCalledOnce();
    expect(save().props.loading).toBe(true);
    pick().props.onRequestClose();
    expect(props.onClose).not.toHaveBeenCalled();
    reject(new Error("offline")); await flush();
    expect(nodes(pick()).find(n => n.type === "InlineStatus")?.props.text).toBe("pick.createFailed");
    expect(nodes(pick()).find(n => n.type === "Field" && n.props.label === "pick.name")?.props.value).toBe("New exercise");
    props.onCreate.mockResolvedValueOnce("b");
    save().props.onPress(); await flush();
    expect(props.onPick).not.toHaveBeenCalled();
    expect(nodes(pick()).find(n => n.type === "InlineStatus")?.props.text).toBe("pick.alreadyAdded");
    props.onCreate.mockResolvedValueOnce("new");
    save().props.onPress(); await flush();
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith("new");
  });
});
describe("Athletic editor save", () => {
  it("never substitutes an empty draft on failed edit read; retry loads the real draft", async () => {
    api.programmes.loadDraft.mockRejectedValueOnce(new Error("read"));
    screen(); await flush();
    const error = screen();
    expect(error.type).toBe("ErrorState");
    expect(api.programmes.saveNewVersion).not.toHaveBeenCalled();
    error.props.onRetry(); screen(); await flush();
    expect(nodes(screen()).find(n => n.type === "ProgrammeEditorView")?.props.draft).toEqual(draft);
    expect(screen().props.footerInline).toBe(true);
  });
  it("keeps edits after a failed write and blocks fast duplicate save presses", async () => {
    screen(); await flush();
    nodes(screen()).find(n => n.type === "ProgrammeEditorView")!.props.onChange({ ...draft, name: "Edited" });
    let reject!: (e: Error) => void;
    api.programmes.saveNewVersion.mockReturnValueOnce(new Promise((_r, e) => { reject = e; }));
    const press = saveButton().props.onPress;
    press(); press(); await flush();
    expect(api.programmes.saveNewVersion).toHaveBeenCalledOnce();
    expect(saveButton().props.loading).toBe(true);
    reject(new Error("write")); await flush();
    expect(nodes(screen().props.footer).find(n => n.type === "Notice")?.props.children).toBe("prog.saveFailed");
    expect(nodes(screen()).find(n => n.type === "ProgrammeEditorView")?.props.draft.name).toBe("Edited");
    saveButton().props.onPress(); await flush();
    expect(api.programmes.saveNewVersion).toHaveBeenLastCalledWith("p1", { ...draft, name: "Edited" }, { background: false });
    expect(rt.nav.goBack).toHaveBeenCalledOnce();
  });
});
