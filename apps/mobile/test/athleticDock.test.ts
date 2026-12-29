import { describe, expect, it } from "vitest";
import { showAthleticDockReadout, type DockModel } from "../src/logic/dockModel";

const model: DockModel = { exId: "bench", rowKey: "set2", label: "2", x: 2, y: 3, load: 67.5, reps: 8, measure: "reps", canLog: true, reason: null, update: false, change: null, mode: "compact", objKind: "barbell", perSide: [], restEndsAt: null };
const current = { exId: "bench", key: "set2" };
const layout = { width: 390, fontScale: 1, keyboardUp: false };

describe("athletic logger readout", () => {
  it("only shows the current editable draft; selection mismatches stay full-width", () => {
    expect(showAthleticDockReadout(model, current, "set2", layout)).toBe(true);
    expect(showAthleticDockReadout(model, { exId: "other", key: "set2" }, "set2", layout)).toBe(false);
    expect(showAthleticDockReadout(model, current, "set3", layout)).toBe(false);
    expect(showAthleticDockReadout(model, null, null, layout)).toBe(false);
  });
  it("keeps the action full-width when values cannot be logged or need more context", () => {
    for (const m of [{ ...model, canLog: false }, { ...model, measure: "time" as const }, { ...model, objKind: "assist" as const }]) {
      expect(showAthleticDockReadout(m, current, "set2", layout)).toBe(false);
    }
    for (const l of [{ ...layout, width: 320 }, { ...layout, fontScale: 1.5 }, { ...layout, keyboardUp: true }]) {
      expect(showAthleticDockReadout(model, current, "set2", l)).toBe(false);
    }
  });
});
