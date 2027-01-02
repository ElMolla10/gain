import { beforeEach, describe, expect, it, vi } from "vitest";
import { nodes } from "./achievementRender";

const runtime = vi.hoisted(() => ({
  slots: [] as unknown[], cursor: 0, focus: undefined as undefined | (() => void | (() => void)),
}));
const api = vi.hoisted(() => ({
  data: { counts: vi.fn(), inspectBackup: vi.fn(), exportJson: vi.fn(), exportCsv: vi.fn(), restoreJson: vi.fn(), deleteAll: vi.fn() },
  sync: { token: vi.fn(), disconnect: vi.fn() },
  restart: vi.fn(),
}));
const file = vi.hoisted(() => ({ pick: vi.fn(), text: "" }));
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
vi.mock("react-native", () => ({ View: "View", Platform: { OS: "ios" } }));
vi.mock("@react-navigation/native", () => ({ useFocusEffect: (cb: typeof runtime.focus) => { runtime.focus = cb; } }));
vi.mock("../src/AppContext", () => ({ useServices: () => api }));
vi.mock("../src/i18n", () => ({ useI18n: () => ({ t: (key: string) => key, lang: "en" }) }));
vi.mock("../src/theme", () => ({ space: { xs: 4, sm: 8, md: 12, lg: 16 }, type: { label: 14 }, usePalette: () => ({ border: "border", muted: "muted" }) }));
vi.mock("../src/ui", () => ({ AppText: "AppText", BigButton: "BigButton", InlineStatus: "InlineStatus", Notice: "Notice", Screen: "Screen" }));
vi.mock("../src/achievementTelemetry", () => ({ telemetry: { wipe: vi.fn() } }));
vi.mock("../src/diagnostics", () => ({ diagnostics: { clear: vi.fn() } }));
vi.mock("../src/db/preMigrate", () => ({ PRE_MIGRATION_FILE: "before-update.json", PRE_RESTORE_FILE: "before-restore.json" }));
vi.mock("../src/db/dataRepo", () => ({ RestoreFailed: Error }));
vi.mock("expo-file-system", () => ({ Paths: { document: "doc", cache: "cache" },
  File: class { static pickFileAsync = file.pick; exists = false; uri = "file"; create() {} write(s: string) { file.text = s; } textSync() { return file.text; } delete() {} } }));
vi.mock("expo-sharing", () => ({ isAvailableAsync: async () => true, shareAsync: async () => {} }));

import { DataScreen } from "../src/screens/DataScreen";

const render = () => { runtime.cursor = 0; return DataScreen(); };
const button = (label: string) => nodes(render()).find(n => n.type === "BigButton" && n.props.label === label);
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const focus = async () => { render(); runtime.focus!(); await flush(); };
beforeEach(() => {
  runtime.slots = []; runtime.cursor = 0;
  vi.resetAllMocks();
  api.data.counts.mockResolvedValue({ sessions: 1, sets: 2, programmes: 1, gyms: 1 });
  api.sync.token.mockResolvedValue(null);
  api.sync.disconnect.mockResolvedValue({ ok: true });
  api.data.deleteAll.mockResolvedValue(undefined);
  api.data.inspectBackup.mockResolvedValue({ file: { exportedAt: "2026-12-01T00:00:00Z" }, counts: { sessions: 1, sets: 2 } });
  api.data.restoreJson.mockResolvedValue({ sessions: 1, sets: 2 });
  file.pick.mockResolvedValue({ canceled: false, result: { text: async () => "backup" } });
});

describe("Data management screen action guards", () => {
  it("requires a known sync status before enabling deletion and supports retry", async () => {
    api.sync.token.mockRejectedValueOnce(new Error("keychain"));
    expect(button("data.delete.first")!.props.disabled).toBe(true);
    await focus();
    expect(button("data.delete.first")!.props.disabled).toBe(true);
    expect(button("data.retry")).toBeDefined();
    button("data.retry")!.props.onPress(); await flush();
    expect(button("data.delete.first")!.props.disabled).toBe(false);
    expect(api.data.deleteAll).not.toHaveBeenCalled();
  });
  it("requires a fresh confirmation when online backup state changes", async () => {
    await focus();
    button("data.delete.first")!.props.onPress();
    api.sync.token.mockResolvedValueOnce("token");
    button("data.delete.ask")!.props.onPress(); await flush();
    expect(api.data.deleteAll).not.toHaveBeenCalled();
    expect(api.sync.disconnect).not.toHaveBeenCalled();
    expect(button("data.delete.ask")).toBeUndefined();
    expect(nodes(render()).find(n => n.type === "Notice")?.props.children).toBe("data.delete.stateChanged");
  });
  it("keeps local data if online deletion fails and requires an explicit local-only choice", async () => {
    api.sync.token.mockResolvedValue("token");
    api.sync.disconnect.mockResolvedValue({ ok: false });
    await focus();
    button("data.delete.first")!.props.onPress();
    const confirm = button("data.delete.ask")!.props.onPress;
    confirm(); confirm(); await flush();
    expect(api.sync.disconnect).toHaveBeenCalledOnce();
    expect(api.data.deleteAll).not.toHaveBeenCalled();
    button("data.delete.localOnly")!.props.onPress(); await flush();
    expect(api.data.deleteAll).toHaveBeenCalledOnce();
    expect(api.restart).toHaveBeenCalledOnce();
  });
  it("keeps backup restore explicit and blocks duplicate writes or a concurrent export", async () => {
    await focus();
    button("data.restore")!.props.onPress(); await flush();
    expect(api.data.restoreJson).not.toHaveBeenCalled();
    let done!: (v: { sessions: number; sets: number }) => void;
    api.data.restoreJson.mockReturnValueOnce(new Promise(r => { done = r; }));
    const confirm = button("data.restore.confirm")!.props.onPress;
    confirm(); confirm();
    expect(button("data.exportJson")!.props.disabled).toBe(true);
    button("data.exportJson")!.props.onPress();
    expect(api.data.exportJson).not.toHaveBeenCalled();
    expect(api.data.restoreJson).toHaveBeenCalledOnce();
    done({ sessions: 1, sets: 2 }); await flush();
    expect(api.restart).toHaveBeenCalledOnce();
  });
});
