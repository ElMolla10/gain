import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { singleLineName, wrappingFieldHeight } from "../src/logic/fieldLayout";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("wrapping name fields", () => {
  it("grows the box to the wrapped text and never below the kit input height", () => {
    expect(wrappingFieldHeight(24, 48)).toBe(48);
    expect(wrappingFieldHeight(48, 48)).toBe(48);
    expect(wrappingFieldHeight(64.2, 48)).toBe(65);
    expect(wrappingFieldHeight(0, 48)).toBe(48);
    expect(wrappingFieldHeight(Number.NaN, 48)).toBe(48);
  });

  it("keeps a name on one logical line when a break is typed or pasted", () => {
    expect(singleLineName("Sunday: Upper back, shoulders\nand rotation")).toBe("Sunday: Upper back, shoulders and rotation");
    expect(singleLineName("الأحد: ظهر علوي\nوأكتاف")).toBe("الأحد: ظهر علوي وأكتاف");
  });

  it("the shared Field wraps a name, grows with the text, and does not shrink the type to force one line", () => {
    const ui = src("ui.tsx");
    const field = ui.slice(ui.indexOf("export function Field"), ui.indexOf("/** Compact neutral outline"));
    expect(field).toContain("wrap?: boolean");
    expect(field).toContain("const wraps = !!props.wrap || !!props.multiline");
    expect(field).toContain("multiline={wraps}");
    expect(field).toContain("scrollEnabled={props.wrap ? false : undefined}");
    expect(field).toContain("wrappingFieldHeight(e.nativeEvent.contentSize.height + padV * 2, INPUT_HEIGHT)");
    expect(field).toContain("height: Math.max(INPUT_HEIGHT, boxHeight)");
    expect(field).toContain("singleLineName(s)");
    expect(field).toContain("fontSize: props.wrap ? scaled.fontSize : ty.body");
    expect(field).toContain('familyFor({ weight: "400", arabic })');
    expect(field).not.toMatch(/adjustsFontSizeToFit|minimumFontScale/);
    expect(field).toContain('textAlign: props.numeric ? "left" : direction === "rtl" ? "right" : "left"');
    expect(field).toContain('writingDirection: props.numeric ? "ltr" : direction');
  });

  it("every name box uses wrap, including Edit program day names in English and Arabic", () => {
    const editor = src("components/ProgrammeEditorView.tsx");
    expect(editor).toContain('<Field wrap label={t("prog.name")}');
    expect(editor).toContain('<Field wrap label={t("prog.day.name")}');
    expect(src("screens/SaveWorkoutDayScreen.tsx")).toContain('<Field wrap label={t("prog.day.name")}');
    expect(src("screens/GymEditScreen.tsx")).toContain('<Field wrap label={t("gyms.name")}');
    expect(src("components/ExercisePicker.tsx")).toContain('<Field wrap label={t("pick.name")}');
    expect(src("components/ExercisePicker.tsx")).toContain('<Field wrap label={t("pick.nameAr")}');
    expect(src("screens/LiftTrendScreen.tsx")).toContain('<Field wrap label={t("pick.name")}');
    expect(src("screens/LiftTrendScreen.tsx")).toContain('<Field wrap label={t("pick.nameAr")}');
    expect(src("screens/ProgrammeSwitchScreen.tsx")).toMatch(/<Field\s+wrap\s+label=\{t\(nameSheet/);
  });

  it("search and numeric fields stay single-line", () => {
    const ui = src("ui.tsx");
    const field = ui.slice(ui.indexOf("export function Field"), ui.indexOf("/** Compact neutral outline"));
    expect(field).toContain("props.search ?");
    expect(field).toContain("multiline={wraps}");
    expect(src("components/ExercisePicker.tsx")).toContain('search={{ clearLabel: t("pick.clearSearch") }}');
    expect(src("components/ExercisePicker.tsx")).not.toContain('<Field wrap label={t("pick.search")}');
  });
});
