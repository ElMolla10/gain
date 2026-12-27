import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { singleLineName, wrappingFieldHeight, wrappingNameBoxHeight, wrappingNameBoxHeightAfterLayout } from "../src/logic/fieldLayout";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

const MIN = 48;
const PAD_V = 8;
const LATIN_LINE = 24;
const ARABIC_LINE = 27;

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
    expect(wrappingNameBoxHeight(LATIN_LINE, PAD_V, MIN)).toBe(MIN);
    expect(wrappingNameBoxHeight(LATIN_LINE * 2, PAD_V, MIN)).toBe(LATIN_LINE * 2 + PAD_V * 2 + 4);
    expect(wrappingNameBoxHeight(ARABIC_LINE, PAD_V, MIN)).toBe(MIN);
    expect(wrappingNameBoxHeight(ARABIC_LINE * 2, PAD_V, MIN)).toBe(ARABIC_LINE * 2 + PAD_V * 2 + 4);
    expect(wrappingNameBoxHeight(0, PAD_V, MIN)).toBe(MIN);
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
        verticalPadding: PAD_V,
        minHeight: MIN,
      });
      longEnglish = wrappingNameBoxHeightAfterLayout({
        measuredTextHeight: LATIN_LINE * 2,
        reportedContentHeight: iosContentSizeEcho(longEnglish),
        currentBoxHeight: longEnglish,
        verticalPadding: PAD_V,
        minHeight: MIN,
      });
      longArabic = wrappingNameBoxHeightAfterLayout({
        measuredTextHeight: ARABIC_LINE * 3,
        reportedContentHeight: iosContentSizeEcho(longArabic),
        currentBoxHeight: longArabic,
        verticalPadding: PAD_V,
        minHeight: MIN,
      });
    }
    expect(shortName).toBe(MIN);
    expect(longEnglish).toBe(LATIN_LINE * 2 + PAD_V * 2 + 4);
    expect(longArabic).toBe(ARABIC_LINE * 3 + PAD_V * 2 + 4);
  });

  it("shrinks back to one line when a long name is shortened", () => {
    let box = wrappingNameBoxHeight(LATIN_LINE * 3, PAD_V, MIN);
    expect(box).toBeGreaterThan(MIN);
    box = wrappingNameBoxHeightAfterLayout({
      measuredTextHeight: LATIN_LINE,
      reportedContentHeight: iosContentSizeEcho(box),
      currentBoxHeight: box,
      verticalPadding: PAD_V,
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
