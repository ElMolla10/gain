import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(__dirname, "../src", p), "utf8");

describe("Feeling tired selected state", () => {
  it("on: solid lime pill (Finish button's fill) with dark text; off: plain accent text, no background or border", () => {
    const screen = read("screens/WorkoutScreen.tsx");
    expect(screen).toContain('selected={!!loaded.tired} selectedFill onPress={() => void setTired(!loaded.tired)}');
    const ui = read("ui.tsx");
    expect(ui).toContain("const filled = !!props.selectedFill && !!props.selected;");
    expect(ui).toContain("const color = filled ? p.onFill : props.tone");
    expect(ui).toContain('backgroundColor: filled ? p.fill : pressed ? p.raised : "transparent"');
    expect(ui).toContain("borderRadius: filled ? radius.pill : radius.button");
  });
});
