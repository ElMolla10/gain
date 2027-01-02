import { beforeEach, describe, expect, it, vi } from "vitest";
import type React from "react";
import { nodes, flat } from "./achievementRender";
import { CATALOG } from "../src/db/libraryDraft";
import { DEFAULT_REP_CEILINGS } from "@gain/engine";

const rt = vi.hoisted(() => ({
  cursor: 0, slots: [] as any[], effects: [] as (() => void)[],
  nav: { navigate: vi.fn(), goBack: vi.fn() },
  width: 390, fontScale: 1,
}));
const api = vi.hoisted(() => ({
  programmes: { seedKeyMap: vi.fn(), listExercises: vi.fn(), createProgramme: vi.fn() },
  repos: { getRepCeilingDefaults: vi.fn(), getActiveGymId: vi.fn() },
  gyms: { getGym: vi.fn() },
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
vi.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", useWindowDimensions: () => ({ width: rt.width, fontScale: rt.fontScale }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@react-navigation/native", () => ({ useNavigation: () => rt.nav, useRoute: () => ({ params: { splitId: "inspired_arnold" } }), usePreventRemove: () => {} }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: (key: string) => key, lang: "en" }), translate: (_lang: string, key: string) => key }));
vi.mock("../src/theme", () => ({ MIN_TOUCH: 48 }));
vi.mock("../src/ui", () => ({ Notice: "Notice" }));
vi.mock("../src/components/Icon", () => ({ Icon: "Icon" }));
vi.mock("../src/components/sport/SportTile", () => ({ SportTile: "SportTile" }));
vi.mock("../src/components/sport/SportMotif", () => ({ SportMotif: "SportMotif" }));
vi.mock("../src/components/sport/SportPreview", () => ({ SportPreview: "SportPreview", SportMeta: "SportMeta" }));
vi.mock("../src/components/inspired/AthletePage", () => ({ AthletePage: "AthletePage" }));
vi.mock("../src/db/programmeRepo", () => ({ DraftInvalid: class extends Error {}, SessionInProgress: class extends Error {} }));

import { SportProgramScreen } from "../src/screens/SportProgramScreen";
import { InspiredAthleteScreen } from "../src/screens/InspiredAthleteScreen";

const seed = new Map(CATALOG.map(c => [c.key, { exerciseId: "id-" + c.key, equipment: c.equipment }]));
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const render = (component: () => React.JSX.Element) => {
  rt.cursor = 0; rt.effects = [];
  return component();
};
const press = (tree: React.JSX.Element, label: string) => {
  const button = nodes(tree).find(n => n.type === "Pressable" && nodes(n.props.children).some(c => c.type === "Text" && flat(c.props.children).includes(label)));
  expect(button, label).toBeDefined();
  return button!;
};
const sport = () => render(SportProgramScreen);
const athlete = () => render(() => {
  const screen = InspiredAthleteScreen();
  return (screen.type as (p: typeof screen.props) => React.JSX.Element)(screen.props);
});
const chooseFootball = () => {
  nodes(sport()).find(n => n.type === "SportTile" && n.props.sportId === "football")!.props.onPress();
  press(sport(), "sport.ui.continue").props.onPress();
};
const preview = () => nodes(sport()).find(n => n.type === "SportPreview")!;

beforeEach(() => {
  rt.cursor = 0; rt.slots = []; rt.effects = []; rt.width = 390; rt.fontScale = 1;
  vi.resetAllMocks();
  api.programmes.seedKeyMap.mockResolvedValue(seed);
  api.programmes.listExercises.mockResolvedValue(CATALOG.map(c => ({ id: "id-" + c.key, seedKey: c.key, nameEn: c.en, nameAr: c.ar })));
  api.programmes.createProgramme.mockResolvedValue("saved");
  api.repos.getRepCeilingDefaults.mockResolvedValue(DEFAULT_REP_CEILINGS);
  api.repos.getActiveGymId.mockResolvedValue(null);
});

describe("athletic sport and inspired saves", () => {
  it("blocks duplicate builds and preserves the reviewed style when a regeneration fails", async () => {
    chooseFootball();
    const build = press(sport(), "sport.ui.useFocus").props.onPress;
    build(); build(); await flush();
    expect(api.programmes.seedKeyMap).toHaveBeenCalledTimes(1);
    const days = preview().props.days;
    const auto = press(sport(), "sport.style.automatic");
    expect(auto.props.accessibilityState.checked).toBe(true);
    expect(press(sport(), "sport.style.useIntensity").props.accessibilityState.checked).toBe(false);
    api.programmes.seedKeyMap.mockRejectedValueOnce(new Error("read"));
    press(sport(), "sport.style.useVolume").props.onPress(); await flush();
    expect(preview().props.days).toEqual(days);
    expect(press(sport(), "sport.style.automatic").props.accessibilityState.checked).toBe(true);
    press(sport(), "sport.style.useVolume").props.onPress(); await flush();
    expect(press(sport(), "sport.style.useVolume").props.accessibilityState.checked).toBe(true);
    expect(press(sport(), "sport.style.automatic").props.accessibilityState.checked).toBe(false);
  });

  it("switches to one-column sport tiles and presents custom selection as checkboxes", async () => {
    rt.fontScale = 1.5;
    const tiles = nodes(sport()).filter(n => n.type === "SportTile");
    expect(tiles).toHaveLength(15);
    const rows = nodes(sport()).filter(n => n.type === "View" && Array.isArray(n.props.children) && n.props.children.flat().some((c: any) => c?.type === "SportTile"));
    expect(rows).toHaveLength(15);
    chooseFootball();
    press(sport(), "sport.ui.customize").props.onPress();
    const boxes = nodes(sport()).filter(n => n.props.accessibilityRole === "checkbox");
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every(n => n.props.style.width === "100%")).toBe(true);
    const was = boxes[0]!.props.accessibilityState.checked;
    boxes[0]!.props.onPress();
    expect(nodes(sport()).find(n => n.props.accessibilityRole === "checkbox")!.props.accessibilityState.checked).toBe(!was);
    press(sport(), "sport.ui.buildCustom").props.onPress(); await flush();
    expect(preview().props.meta.props.focusLabel).toBe("sport.ui.selected");
    expect(preview().props.meta.props.summary).toBe("sport.ui.customSummary");
  });

  it("saves one sport split, without activating it, only after explicit review", async () => {
    chooseFootball();
    press(sport(), "sport.ui.useFocus").props.onPress(); await flush();
    expect(api.programmes.createProgramme).not.toHaveBeenCalled();
    const add = press(sport(), "sport.ui.add").props.onPress;
    api.programmes.createProgramme.mockRejectedValueOnce(new Error("save"));
    add(); add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledTimes(1);
    expect(rt.nav.navigate).not.toHaveBeenCalled();
    add(); add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledTimes(2);
    expect(api.programmes.createProgramme.mock.calls[1]![1]).toEqual({ activate: false });
    expect(press(sport(), "common.saved").props.disabled).toBe(true);
    rt.effects.forEach(cb => cb());
    expect(rt.nav.navigate).toHaveBeenCalledOnce();
    add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledTimes(2);
  });

  it("does not save an incomplete inspired split, and prevents duplicate copies after retry", async () => {
    api.programmes.seedKeyMap.mockResolvedValueOnce(new Map());
    press(athlete(), "insp.add").props.onPress(); await flush();
    expect(api.programmes.createProgramme).not.toHaveBeenCalled();
    expect(nodes(athlete()).some(n => n.type === "Notice" && flat(n.props.children) === "insp.libraryMissing")).toBe(true);
    const add = press(athlete(), "insp.add").props.onPress;
    api.programmes.createProgramme.mockRejectedValueOnce(new Error("save"));
    add(); add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledTimes(1);
    add(); add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledTimes(2);
    expect(api.programmes.createProgramme.mock.calls[1]![1]).toEqual({ activate: false });
    expect(press(athlete(), "common.saved").props.disabled).toBe(true);
    add(); await flush();
    expect(api.programmes.createProgramme).toHaveBeenCalledTimes(2);
  });
});
