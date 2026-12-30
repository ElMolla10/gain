import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes } from "./achievementRender";

const rt = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, effects: [] as (() => void)[],
  width: 390, fontScale: 1, reduced: false,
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
vi.mock("react-native", () => ({
  Animated: { View: "Animated.View", Value: class { setValue() {} } },
  Modal: "Modal", ScrollView: "ScrollView", View: "View",
  PanResponder: { create: () => ({ panHandlers: {} }) },
  useWindowDimensions: () => ({ width: rt.width, fontScale: rt.fontScale }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: (key: string, params?: { exercise?: string }) => params?.exercise ? `${key}:${params.exercise}` : key }) }));
vi.mock("../src/theme", () => ({ MIN_TOUCH: 48, space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 }, radius: { button: 12 }, type: { section: 20, label: 14, body: 16 }, usePalette: () => ({}) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", IconButton: "IconButton", InlineStatus: "InlineStatus", useReducedMotion: () => rt.reduced }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));

import { ExerciseReorderModal } from "../src/components/ExerciseReorderModal";
const items = [{ id: "a", name: "Bench" }, { id: "b", name: "Row" }, { id: "c", name: "Curl" }];
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
function fixture() {
  const props = { visible: true, items: [...items], busy: false, onCancel: vi.fn(), onDone: vi.fn() };
  const render = () => {
    rt.cursor = 0;
    const result = ExerciseReorderModal(props);
    rt.effects.splice(0).forEach(effect => effect());
    return result;
  };
  const all = () => nodes(render());
  const button = (label: string) => all().find(n => n.props.label === label)!;
  const order = () => all().filter(n => n.type === "Animated.View").map(n => n.key);
  render();
  return { props, render, all, button, order };
}
beforeEach(() => { rt.slots = []; rt.cursor = 0; rt.effects = []; rt.width = 390; rt.fontScale = 1; rt.reduced = false; });
describe("athletic reorder modal", () => {
  it("keeps drag transactional and commits the latest dragged order", async () => {
    const { props, all, button, order } = fixture();
    const handle = all().find(n => typeof n.type === "function" && n.props.item?.id === "a")!;
    handle.props.begin("a", 0);
    handle.props.move(200);
    expect(button("prog.reorder.done").props.disabled).toBe(true);
    handle.props.end();
    expect(order()).toEqual(["b", "c", "a"]);
    expect(props.onDone).not.toHaveBeenCalled();
    button("prog.reorder.done").props.onPress(); await flush();
    expect(props.onDone).toHaveBeenCalledExactlyOnceWith(["b", "c", "a"]);
    expect(props.items).toEqual(items);
  });
  it("shows wrapped names with explicit accessible movement buttons at large text", async () => {
    rt.fontScale = 1.7;
    const { props, all, button, order } = fixture();
    expect(button("prog.reorder.moveUp:Bench").props.disabled).toBe(true);
    expect(button("prog.reorder.moveDown:Curl").props.disabled).toBe(true);
    expect(all().find(n => n.type === "AppText" && n.props.children === "Bench")!.props.numberOfLines).toBeUndefined();
    const down = button("prog.reorder.moveDown:Bench").props.onPress;
    down(); down(); // Both target the same ID, even before a re-render.
    expect(order()).toEqual(["b", "c", "a"]);
    const scroll = all().find(n => n.type === "ScrollView")!;
    expect(nodes(scroll.props.children).some(n => n.props.label === "prog.reorder.done")).toBe(true);
    button("prog.reorder.cancel").props.onPress();
    expect(props.onCancel).toHaveBeenCalledOnce();
    expect(props.onDone).not.toHaveBeenCalled();
  });
  it("offers move buttons for long names, narrow width and reduced motion", () => {
    rt.reduced = true;
    const { props, render, button } = fixture();
    expect(render().props.animationType).toBe("none");
    expect(button("prog.reorder.moveDown:Bench")).toBeDefined();
    rt.reduced = false; rt.width = 340;
    expect(button("prog.reorder.moveDown:Bench")).toBeDefined();
    rt.width = 390; props.visible = false; render();
    props.items = [{ id: "a", name: "A very long superset combining multiple different exercises" }, ...items.slice(1)];
    props.visible = true; render();
    expect(button("prog.reorder.moveDown:A very long superset combining multiple different exercises")).toBeDefined();
  });
  it("locks save, moves and dismiss during an async write, retains order on failure, then retries", async () => {
    rt.fontScale = 1.7;
    const { props, render, button, order, all } = fixture();
    button("prog.reorder.moveDown:Bench").props.onPress();
    let reject!: (e: Error) => void;
    props.onDone.mockReturnValueOnce(new Promise((_r, e) => { reject = e; }));
    const save = button("prog.reorder.done").props.onPress;
    save(); save();
    expect(props.onDone).toHaveBeenCalledOnce();
    expect(button("prog.reorder.done").props.loading).toBe(true);
    expect(button("prog.reorder.moveDown:Bench").props.disabled).toBe(true);
    render().props.onRequestClose();
    expect(props.onCancel).not.toHaveBeenCalled();
    reject(new Error("write")); await flush();
    expect(all().find(n => n.type === "InlineStatus")?.props.text).toBe("prog.reorder.failed");
    expect(order()).toEqual(["b", "a", "c"]);
    button("prog.reorder.done").props.onPress(); await flush();
    expect(props.onDone).toHaveBeenLastCalledWith(["b", "a", "c"]);
  });
  it("does not write an order for a stale list, resets it for review", async () => {
    const { props, all, button, order } = fixture();
    props.items = [items[0]!, items[2]!];
    button("prog.reorder.done").props.onPress(); await flush();
    expect(props.onDone).not.toHaveBeenCalled();
    expect(order()).toEqual(["a", "c"]);
    expect(all().find(n => n.type === "InlineStatus")?.props.text).toBe("prog.reorder.changed");
  });
});
