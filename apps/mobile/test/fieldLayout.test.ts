import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { singleLineName, wrappingFieldHeight, wrappingNameBoxHeight, wrappingNameBoxHeightAfterLayout } from "../src/logic/fieldLayout";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

const MIN = 48;
const PAD_V = 8;
const BORDER_UNFOCUSED = 1.5;
const BORDER_FOCUSED = 2;
const LATIN_LINE = 24;
const ARABIC_LINE = 27;
const padWithBorder = (border: number) => PAD_V + border;
/** Text area left inside the box after iOS insets the text view by padding and border. */
const textAreaHeight = (boxHeight: number, border: number) => boxHeight - 2 * padWithBorder(border);

/** iOS UITextView.contentSize.height tracks the current TextInput box, not the text. */
function iosContentSizeEcho(currentBoxHeight: number): number {
  return currentBoxHeight;
}

describe("wrapping name fields", () => {
  it("grows the box to the wrapped text and never below the kit input height", () => {
    expect(wrappingFieldHeight(24, 48)).toBe(48);
    expect(wrappingFieldHeight(48, 48)).toBe(48);
    expect(wrappingFieldHeight(64.2, 48)).toBe(65);
    expect(wrappingFieldHeight(0, 48)).toBe(48);
    expect(wrappingFieldHeight(Number.NaN, 48)).toBe(48);
  });

  it("keeps a short name at the kit height and grows only enough for every wrapped line", () => {
    expect(wrappingNameBoxHeight(LATIN_LINE, padWithBorder(BORDER_UNFOCUSED), MIN)).toBe(MIN);
    expect(wrappingNameBoxHeight(LATIN_LINE, padWithBorder(BORDER_FOCUSED), MIN)).toBe(MIN);
    expect(wrappingNameBoxHeight(ARABIC_LINE, padWithBorder(BORDER_UNFOCUSED), MIN)).toBe(MIN);
    expect(wrappingNameBoxHeight(ARABIC_LINE, padWithBorder(BORDER_FOCUSED), MIN)).toBe(MIN);
    expect(wrappingNameBoxHeight(0, padWithBorder(BORDER_UNFOCUSED), MIN)).toBe(MIN);
    // 24 + 16 + 3 = 43 and 27 + 16 + 4 = 47, both still under the 48 pt kit height.
    expect(LATIN_LINE + PAD_V * 2 + BORDER_UNFOCUSED * 2).toBeLessThan(MIN);
    expect(ARABIC_LINE + PAD_V * 2 + BORDER_FOCUSED * 2).toBeLessThan(MIN);
  });

  it("includes the border in a two-line box so Latin and Arabic lines keep their full height", () => {
    for (const border of [BORDER_UNFOCUSED, BORDER_FOCUSED]) {
      const latin = wrappingNameBoxHeight(LATIN_LINE * 2, padWithBorder(border), MIN);
      const arabic = wrappingNameBoxHeight(ARABIC_LINE * 2, padWithBorder(border), MIN);
      expect(latin).toBe(LATIN_LINE * 2 + 2 * padWithBorder(border));
      expect(arabic).toBe(ARABIC_LINE * 2 + 2 * padWithBorder(border));
      expect(textAreaHeight(latin, border)).toBeGreaterThanOrEqual(LATIN_LINE * 2);
      expect(textAreaHeight(arabic, border)).toBeGreaterThanOrEqual(ARABIC_LINE * 2);
      // Leaving the border out is the 3 to 4 pt shortfall: 64 pt leaves only 45 or 44 pt for two 24 pt lines.
      const missingBorder = wrappingNameBoxHeight(LATIN_LINE * 2, PAD_V, MIN);
      expect(missingBorder).toBe(64);
      expect(textAreaHeight(missingBorder, border)).toBeLessThan(LATIN_LINE * 2);
    }
    expect(textAreaHeight(64, BORDER_UNFOCUSED)).toBe(45);
    expect(textAreaHeight(64, BORDER_FOCUSED)).toBe(44);
  });

  it("does not grow without bound when iOS contentSize echoes the current box", () => {
    // The wrap fix set height from contentSize.height + padding. Replaying iOS echoes
    // through that rule is the unbounded growth Mohamed hit on Edit program.
    let runaway = MIN;
    for (let pass = 0; pass < 40; pass++) {
      runaway = wrappingFieldHeight(iosContentSizeEcho(runaway) + PAD_V * 2, MIN);
    }
    expect(runaway).toBeGreaterThan(600);

    let shortName = MIN;
    let longEnglish = MIN;
    let longArabic = MIN;
    for (let pass = 0; pass < 40; pass++) {
      shortName = wrappingNameBoxHeightAfterLayout({
        measuredTextHeight: LATIN_LINE,
        reportedContentHeight: iosContentSizeEcho(shortName),
        currentBoxHeight: shortName,
        verticalPadding: padWithBorder(BORDER_FOCUSED),
        minHeight: MIN,
      });
      longEnglish = wrappingNameBoxHeightAfterLayout({
        measuredTextHeight: LATIN_LINE * 2,
        reportedContentHeight: iosContentSizeEcho(longEnglish),
        currentBoxHeight: longEnglish,
        verticalPadding: padWithBorder(BORDER_FOCUSED),
        minHeight: MIN,
      });
      longArabic = wrappingNameBoxHeightAfterLayout({
        measuredTextHeight: ARABIC_LINE * 3,
        reportedContentHeight: iosContentSizeEcho(longArabic),
        currentBoxHeight: longArabic,
        verticalPadding: padWithBorder(BORDER_UNFOCUSED),
        minHeight: MIN,
      });
    }
    expect(shortName).toBe(MIN);
    expect(longEnglish).toBe(LATIN_LINE * 2 + 2 * padWithBorder(BORDER_FOCUSED));
    expect(longArabic).toBe(ARABIC_LINE * 3 + 2 * padWithBorder(BORDER_UNFOCUSED));
  });

  it("shrinks back to one line when a long name is shortened", () => {
    let box = wrappingNameBoxHeight(LATIN_LINE * 3, padWithBorder(BORDER_UNFOCUSED), MIN);
    expect(box).toBeGreaterThan(MIN);
    box = wrappingNameBoxHeightAfterLayout({
      measuredTextHeight: LATIN_LINE,
      reportedContentHeight: iosContentSizeEcho(box),
      currentBoxHeight: box,
      verticalPadding: padWithBorder(BORDER_UNFOCUSED),
      minHeight: MIN,
    });
    expect(box).toBe(MIN);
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
    expect(field).toContain("wrappingNameBoxHeightAfterLayout");
    expect(field).toContain("setWrapTextHeight");
    expect(field).toContain("wrapTextWidth");
    expect(field).toContain("onTextLayout");
    expect(field).toContain("lines.length");
    expect(field).toContain("measuredTextHeight: wrapTextHeight");
    expect(field).toContain("verticalPadding: padV + borderW");
    expect(field).not.toContain("onContentSizeChange");
    expect(field).not.toContain("contentSize.height");
    expect(field).toContain("height: Math.max(INPUT_HEIGHT, boxHeight)");
    expect(field).toContain("singleLineName(s)");
    expect(field).toContain("fontSize: props.wrap ? scaled.fontSize : ty.body");
    expect(field).toContain('familyFor({ weight: "400", arabic })');
    expect(field).not.toMatch(/adjustsFontSizeToFit|minimumFontScale/);
    expect(field).toContain('textAlign: props.numeric ? "left" : direction === "rtl" ? "right" : "left"');
    expect(field).toContain('writingDirection: props.numeric ? "ltr" : direction');
    expect(field).toContain('writingDirection: direction');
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
