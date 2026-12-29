import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ar, en } from "../src/i18n/strings";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("2.1 Plan tab (P-1, P-2, P-6, P-7)", () => {
  const f = src("screens/ProgrammeScreen.tsx");
  const rows = f.slice(f.indexOf("? day.exercises.map((e) => {"), f.indexOf("prog.workoutSettings"));
  it("the rule sentence is not inside the per-exercise map; it is available in details", () => {
    expect(rows).not.toContain("rangeText(");
    expect(f.match(/t\("prog\.ruleNote"\)/g)).toHaveLength(1);
    expect(f.indexOf("prog.ruleNote")).toBeGreaterThan(f.indexOf("? day.exercises.map((e) => {"));
  });
  it("the scheme is one isolated run with an en dash", () => {
    expect(rows).toMatch(/isolateLtr\(`\$\{e\.sets\}\$\{NBSP\}×\$\{NBSP\}\$\{range\.min\}\$\{EN_DASH\}\$\{range\.max\}`\)/);
  });
  it("Build is the first prominent action; Edit stays below the active plan and Reorder stays in the editor", () => {
    const populated = f.slice(f.indexOf("<Screen tab>"));
    expect(populated).toMatch(/<BigButton hero label=\{t\("coach\.build"\)\}/);
    expect(populated).toMatch(/<BigButton variant="secondary" icon="edit"/);
    expect(populated.indexOf('label={t("coach.build")}')).toBeLessThan(populated.indexOf("<PlanDayStrip"));
    expect(populated.match(/label=\{t\("coach\.build"\)\}/g)).toHaveLength(1);
    expect(populated.indexOf('<PlanDayStrip')).toBeLessThan(populated.indexOf('variant="secondary" icon="edit"'));
    expect(populated).not.toContain("prog.workouts.reorder");
    expect(src("components/ProgrammeEditorView.tsx")).toContain("setReorderWorkouts(true)");
  });
  it("opens workout import from the bottom of Plan without a subtitle, with and without an active program", () => {
    expect(f.match(/<BigButton(?: variant="secondary")? label=\{t\("import.entry"\)\} onPress=\{\(\) => nav.navigate\("Import"\)\}/g)).toHaveLength(2);
    expect(f).not.toContain('t("import.entryNote")');
    expect(f.indexOf('t("import.entry")')).toBeLessThan(f.indexOf('<Screen tab>'));
    const populated = f.slice(f.indexOf('<Screen tab>'));
    expect(populated.indexOf('t("import.entry")')).toBeGreaterThan(populated.indexOf('SectionTitle>{t("prog.more")}</SectionTitle>'));
    expect(populated.indexOf('t("import.entry")')).toBeGreaterThan(populated.indexOf('<PlanMuscleRadar'));
  });
  it("shows no version anywhere on Plan: no 'Version N' header, no versions screen, details list has no versions row", () => {
    const more = f.slice(f.indexOf('SectionTitle>{t("prog.more")}</SectionTitle>'));
    const listCard = more.slice(0, more.indexOf("</View>"));
    expect(listCard).not.toContain('t("prog.exposure.title")');
    expect(listCard).not.toContain("version");
    expect(f).not.toMatch(/prog\.version/);
    expect(f).not.toContain("ProgrammeVersions");
    expect(listCard).toContain('nav.navigate("ShortWeek")');
  });
  it("no gear in collapsed headers; workout settings is a row inside the open card", () => {
    expect(f).not.toMatch(/icon="settings"/);
    expect(f).toMatch(/expanded \? <ListRow title=\{t\("prog\.workoutSettings"\)\}/);
  });
  it("ceiling override is a pill with a spoken label; overrides explained in a sheet", () => {
    expect(f).toContain('accessibilityLabel={t("prog.ceilingUp", { n: range.max })}');
    expect(f).toMatch(/<Sheet visible=\{ruleOpen\}/);
    expect(ar["prog.ceilingUp"]).toMatch(/[\u0600-\u06FF]/);
  });
});

describe("Train for your sport entry on Plan", () => {
  const f = src("screens/ProgrammeScreen.tsx");
  it("uses the sport entry card under Build me a program, with and without an active plan", () => {
    expect(f).not.toMatch(/BigButton[^>]*label=\{t\("sport\.ui\.entry"\)\}/);
    expect(f.match(/<SportEntryCard onPress=\{\(\) => nav\.navigate\("SportProgram"\)\} \/>/g)).toHaveLength(2);
    const empty = f.slice(0, f.indexOf("<Screen tab>"));
    const populated = f.slice(f.indexOf("<Screen tab>"));
    expect(empty.indexOf('label={t("coach.build")}')).toBeLessThan(empty.indexOf("<SportEntryCard"));
    expect(populated.indexOf('label={t("coach.build")}')).toBeLessThan(populated.indexOf("<SportEntryCard"));
  });
});

describe("Inspired by athletes entry on Plan", () => {
  const f = src("screens/ProgrammeScreen.tsx");
  const populated = f.slice(f.indexOf("<Screen tab>"));
  it("shows the midnight-cloud doorway on Plan above the day list, and not on Saved splits", () => {
    expect(populated).toContain("<InspiredDoorway");
    expect(populated.indexOf("<InspiredDoorway")).toBeLessThan(populated.indexOf("<PlanDayStrip"));
    expect(populated.indexOf("<InspiredDoorway")).toBeLessThan(populated.indexOf("data.draft.days.map((day, i)"));
    expect(populated).toMatch(/<InspiredDoorway onPress=\{\(\) => nav\.navigate\("InspiredAthletes"\)\}/);
    expect(src("screens/ProgrammeSwitchScreen.tsx")).not.toContain("InspiredDoorway");
    expect(src("components/inspired/InspiredDoorway.tsx")).toContain("MidnightClouds");
    expect(src("components/inspired/InspiredDoorway.tsx")).toContain('t("insp.section")');
  });
});

describe("Saved splits entry on Plan", () => {
  const f = src("screens/ProgrammeScreen.tsx");
  const card = src("components/SavedSplitsCard.tsx");
  const populated = f.slice(f.indexOf("<Screen tab>"));
  it("is a card after the current split's day cards, not a floating text link under the title", () => {
    expect(f).not.toMatch(/<QuietAction label=\{t\("prog\.switch\.entry"\)\}/);
    expect(populated).toContain("<SavedSplitsCard");
    expect(populated.indexOf("<SavedSplitsCard")).toBeGreaterThan(populated.indexOf("data.draft.days.map((day, i)"));
    expect(populated.indexOf("<SavedSplitsCard")).toBeLessThan(populated.indexOf('variant="secondary" icon="edit"'));
    expect(populated.indexOf("<PlanDayStrip")).toBeLessThan(populated.indexOf("<SavedSplitsCard"));
  });
  it("opens Saved splits and is one button with a spoken title and count", () => {
    expect(populated).toMatch(/<SavedSplitsCard count=\{data\.savedCount\} onPress=\{\(\) => nav\.navigate\("ProgrammeSwitch"\)\}/);
    expect(card).toContain('accessibilityRole="button"');
    expect(card).toContain("accessibilityLabel={`${title}, ${sub}`}");
  });
  it("retains a distinct saved-splits navigation card (radius, edge, surface) and mirrors its chevron in right-to-left", () => {
    expect(card).toContain("borderRadius: radius.card");
    expect(card).toContain("borderColor: p.border");
    expect(card).toContain("backgroundColor: pressed ? p.raised : p.card");
    expect(card).toMatch(/<Icon name="chevron"[^>]*mirror/);
    expect(card).toContain("minHeight: 72");
  });
  it("has English and Arabic copy for every count line", () => {
    for (const k of ["prog.switch.entry.sub.one", "prog.switch.entry.sub.few", "prog.switch.entry.sub.none"] as const) {
      expect(en[k]).toBeTruthy();
      expect(ar[k]).toMatch(/[\u0600-\u06FF]/);
    }
    expect(en["prog.switch.entry.sub.one"]).toContain("{n}");
    expect(ar["prog.switch.entry.sub.few"]).toContain("{n}");
  });
});
