import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes, texts } from "./achievementRender";

const runtime = vi.hoisted(() => ({
  slots: [] as unknown[], cursor: 0, width: 400, fontScale: 1,
  focus: undefined as undefined | (() => void | (() => void)),
}));
const gyms = vi.hoisted(() => ({ listGyms: vi.fn(), setActiveGym: vi.fn(), createGym: vi.fn() }));
const haptics = vi.hoisted(() => ({ selection: vi.fn(), celebrate: vi.fn() }));
vi.mock("react", async orig => {
  const state = <T,>(initial: T | (() => T)) => {
    const i = runtime.cursor++;
    if (i >= runtime.slots.length) runtime.slots[i] = typeof initial === "function" ? (initial as () => T)() : initial;
    return [runtime.slots[i] as T, (value: T | ((before: T) => T)) => {
      runtime.slots[i] = typeof value === "function" ? (value as (before: T) => T)(runtime.slots[i] as T) : value;
    }] as const;
  };
  return (await import("./achievementRender")).mockReactHooks(await orig(), {
    useState: state, useRef: <T,>(value: T) => state({ current: value })[0],
  });
});
vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable", Switch: "Switch",
  useWindowDimensions: () => ({ width: runtime.width, fontScale: runtime.fontScale }) }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: (cb: typeof runtime.focus) => { runtime.focus = cb; }, useNavigation: () => ({ navigate: vi.fn() }) }));
vi.mock("../src/AppContext", () => ({ useServices: () => ({ gyms }) }));
vi.mock("../src/haptics", () => ({ haptics }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ unit: "kg", t: (key: string) => key }) }));
vi.mock("../src/theme", () => ({ MIN_TOUCH: 48, space: { xs: 4, sm: 8, md: 12, lg: 16 },
  radius: { button: 12 }, type: { section: 20, body: 16, label: 14 }, useIsDark: () => false,
  usePalette: () => ({ accent: "accent", edge: "edge", border: "border", muted: "muted", tint: "tint", text: "text" }) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", CollapsibleCard: "CollapsibleCard",
  ErrorState: "ErrorState", InlineStatus: "InlineStatus", LoadingState: "LoadingState", Screen: "Screen",
  RadioGroup: "RadioGroup", RadioRow: "RadioRow" }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));
vi.mock("../src/components/today/RackRow", () => ({ RackGlyph: "RackGlyph", glyphFor: () => "barbell" }));

import { SelectRow } from "../src/components/SettingsRows";
import { SettingsSection } from "../src/components/settings/SettingsSection";
import { GymsScreen } from "../src/screens/GymsScreen";

const first = { id: "first", name: "First gym", isActive: false, equipment: ["barbell"], finishedSessions: 2 };
const active = { id: "current", name: "Current gym", isActive: true, equipment: ["barbell"], finishedSessions: 10 };
const render = () => { runtime.cursor = 0; return GymsScreen(); };
const button = (label: string) => nodes(render()).find(n => n.type === "BigButton" && n.props.label === label)!;
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const selectProps = { label: "Units", value: "kg", options: [{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }], onChange: vi.fn() };
beforeEach(() => {
  runtime.slots = []; runtime.cursor = 0; runtime.width = 400; runtime.fontScale = 1;
  vi.resetAllMocks();
  gyms.listGyms.mockResolvedValue([first, active]);
});
describe("Athletic secondary screens", () => {
  it("keeps collapsed settings accessible and expands the same content", () => {
    const section = () => { runtime.cursor = 0; return SettingsSection({ title: "Display", note: "Language and units", icon: "phone", children: "Controls" }); };
    const press = () => nodes(section()).find(n => n.type === "Pressable")!;
    expect(press().props.accessibilityState.expanded).toBe(false);
    press().props.onPress();
    expect(press().props.accessibilityState.expanded).toBe(true);
    expect(JSON.stringify(section())).toContain("Controls");
  });
  it("compact segments use radios with one checked state and a non-colour check", () => {
    const tree = nodes(SelectRow(selectProps));
    const radios = tree.filter(n => n.props.accessibilityRole === "radio");
    expect(radios.map(n => n.props.accessibilityState.checked)).toEqual([true, false]);
    expect(tree.filter(n => n.type === "Icon" && n.props.name === "check")).toHaveLength(1);
    radios[1]!.props.onPress();
    expect(selectProps.onChange).toHaveBeenCalledWith("lb");
  });
  it.each([{ width: 320, fontScale: 1 }, { width: 400, fontScale: 1.5 }])("stacks choices at $width px, $fontScale scale", size => {
    Object.assign(runtime, size);
    const rows = nodes(SelectRow(selectProps)).filter(n => n.type === "RadioRow");
    expect(rows.map(n => n.props.selected)).toEqual([true, false]);
    rows[1]!.props.onPress();
    expect(selectProps.onChange).toHaveBeenCalledWith("lb");
  });
  it("shows active gym first and one primary action, without changing records", async () => {
    expect(render().type).toBe("LoadingState");
    runtime.focus!(); await flush();
    const tree = render();
    expect(texts(tree).indexOf("Current gym")).toBeLessThan(texts(tree).indexOf("First gym"));
    expect(nodes(tree).filter(n => n.type === "BigButton" && !n.props.variant).map(n => n.props.label)).toEqual(["gyms.add"]);
    expect(gyms.setActiveGym).not.toHaveBeenCalled();
  });
  it("recovers from a failed list read", async () => {
    gyms.listGyms.mockRejectedValueOnce(new Error("read"));
    render(); runtime.focus!(); await flush();
    const failure = render();
    expect(failure.type).toBe("ErrorState");
    failure.props.onRetry(); await flush();
    expect(button("gyms.add")).toBeTruthy();
  });
  it("guards duplicate switches and gives feedback only after the save, then reloads", async () => {
    let resolve!: () => void;
    gyms.setActiveGym.mockReturnValueOnce(new Promise<void>(r => { resolve = r; }));
    render(); runtime.focus!(); await flush();
    const press = button("gyms.use").props.onPress;
    press(); press();
    expect(gyms.setActiveGym).toHaveBeenCalledExactlyOnceWith("first");
    expect(button("gyms.use").props.loading).toBe(true);
    expect(haptics.selection).not.toHaveBeenCalled();
    gyms.listGyms.mockResolvedValueOnce([{ ...first, isActive: true }, { ...active, isActive: false }]);
    resolve(); await flush();
    expect(haptics.selection).toHaveBeenCalledOnce();
    expect(texts(render()).indexOf("First gym")).toBeLessThan(texts(render()).indexOf("Current gym"));
  });
  it("does not let gym switching overlap a weight-step update", async () => {
    render(); runtime.focus!(); await flush();
    const weights = nodes(render()).find(n => typeof n.type === "function" && n.props.begin)!;
    expect(weights.props.begin()).toBe(true);
    expect(weights.props.begin()).toBe(false);
    expect(button("gyms.use").props.disabled).toBe(true);
    button("gyms.use").props.onPress();
    expect(gyms.setActiveGym).not.toHaveBeenCalled();
    weights.props.end();
    expect(button("gyms.use").props.disabled).toBe(false);
  });
  it("creates a preset once, without activating it", async () => {
    let done!: (id: string) => void;
    gyms.createGym.mockReturnValueOnce(new Promise<string>(r => { done = r; }));
    render(); runtime.focus!(); await flush();
    const press = button("gyms.preset.commercial").props.onPress;
    press(); press();
    expect(gyms.createGym).toHaveBeenCalledOnce();
    expect(gyms.createGym.mock.calls[0]![0]).toMatchObject({ activate: false });
    expect(haptics.celebrate).not.toHaveBeenCalled();
    done("new"); await flush();
    expect(haptics.celebrate).toHaveBeenCalledOnce();
    expect(gyms.setActiveGym).not.toHaveBeenCalled();
  });
  it("reports a switch failure, refreshes the truth and stays silent", async () => {
    gyms.setActiveGym.mockRejectedValueOnce(new Error("switch"));
    render(); runtime.focus!(); await flush();
    button("gyms.use").props.onPress(); await flush();
    expect(nodes(render()).find(n => n.type === "InlineStatus")?.props.text).toBe("gyms.switchFailed");
    expect(haptics.selection).not.toHaveBeenCalled();
    expect(gyms.listGyms).toHaveBeenCalledTimes(2);
  });
});
