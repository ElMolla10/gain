import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enSport, arSport } from "../src/i18n/strings.sport";
import { en, ar } from "../src/i18n/strings";
import { RANKABLE_MUSCLES } from "../src/logic/musclePriority";
import {
  SPORT_DAY_CHOICES,
  canBuildCustom,
  customPrioritiesFromSelection,
  previewLiftDays,
  sportDefaultSelection,
  weeklyRhythm,
} from "../src/logic/sportFlow";
import { SPORT_IDS, SPORTS, suggestedLiftingDays } from "../src/logic/sportProgram";
import { SPORT_THEMES } from "../src/logic/sportThemes";

const AR = /[\u0600-\u06FF]/;
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("sport flow decisions", () => {
  it("offers sport days 1 through 7, including the day the mockup omitted", () => {
    expect(SPORT_DAY_CHOICES).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("uses the sport logic lifting-day table, not the mockup example counts", () => {
    expect(previewLiftDays("football", 3)).toBe(2);
    expect(suggestedLiftingDays("football", 3)).toBe(2);
    expect(previewLiftDays("swimming", 2)).toBe(4);
    expect(previewLiftDays("cycling", 4)).toBe(2);
    for (const id of SPORT_IDS) {
      for (const days of SPORT_DAY_CHOICES) {
        expect(previewLiftDays(id, days)).toBe(suggestedLiftingDays(id, days));
      }
    }
  });

  it("builds a 7-day Sport / Lift / Rest strip from sport days and suggested lifting days", () => {
    const football = weeklyRhythm(3, suggestedLiftingDays("football", 3));
    expect(football).toHaveLength(7);
    expect(football.filter((d) => d.kind === "sport" || d.kind === "both")).toHaveLength(3);
    expect(football.filter((d) => d.kind === "lift" || d.kind === "both")).toHaveLength(2);
    const everyDay = weeklyRhythm(7, suggestedLiftingDays("football", 7));
    expect(everyDay.every((d) => d.kind === "sport" || d.kind === "both")).toBe(true);
    expect(everyDay.filter((d) => d.kind === "both")).toHaveLength(suggestedLiftingDays("football", 7));
  });

  it("custom muscle selection becomes priorities without changing the lifting-day count", () => {
    const selected = sportDefaultSelection(SPORTS.football);
    expect(selected).toEqual(expect.arrayContaining(["hamstrings", "quads", "glutes"]));
    const custom = customPrioritiesFromSelection(["chest", "biceps"]);
    expect(custom.chest).toBe("priority");
    expect(custom.biceps).toBe("priority");
    expect(custom.hamstrings).toBe("maintenance");
    expect(canBuildCustom([])).toBe(false);
    expect(canBuildCustom(["chest"])).toBe(true);
    expect(RANKABLE_MUSCLES.every((g) => custom[g])).toBe(true);
    expect(suggestedLiftingDays("football", 3)).toBe(2);
  });
});

describe("sport program UI wiring", () => {
  it("opens from Plan next to Build me a program and keeps accept from changing the current program until the tap", () => {
    const plan = read("src/screens/ProgrammeScreen.tsx");
    expect(plan).toMatch(/coach\.build/);
    expect(plan).toMatch(/SportEntryCard/);
    expect(plan).toMatch(/SportProgram/);
    expect(read("src/components/sport/SportEntryCard.tsx")).toMatch(/sport\.ui\.entry/);
    const screen = read("src/screens/SportProgramScreen.tsx");
    expect(screen).toMatch(/suggestSportProgram/);
    expect(screen).toMatch(/sportStylePlan/);
    expect(screen).toMatch(/sport\.style\.title/);
    expect(screen).toMatch(/chooseStyle/);
    expect(screen).toMatch(/SPORT_DAY_CHOICES/);
    expect(screen).toMatch(/activate: false/);
    expect(screen).toMatch(/createProgramme/);
    expect(screen).toMatch(/meta=\{/);
    expect(screen).toMatch(/<SportMeta/);
    const preview = read("src/components/sport/SportPreview.tsx");
    expect(preview.indexOf("{hero}")).toBeLessThan(preview.indexOf("{props.meta}"));
    expect(preview.indexOf("{props.meta}")).toBeLessThan(preview.indexOf("{dayBlocks}"));
    const app = read("App.tsx");
    expect(app).toMatch(/SportProgram/);
  });

  it("gives every sport its own theme, display font, and preview layout branch", () => {
    const preview = read("src/components/sport/SportPreview.tsx");
    const tiles = read("src/components/sport/SportTile.tsx");
    const motifs = read("src/components/sport/SportMotif.tsx");
    for (const id of SPORT_IDS) {
      expect(SPORT_THEMES[id].fontEn.length).toBeGreaterThan(0);
      expect(SPORT_THEMES[id].fontAr.length).toBeGreaterThan(0);
      expect(preview).toContain(`case "${id}"`);
      expect(tiles).toContain(`case "${id}"`);
      expect(motifs).toContain(`case "${id}"`);
    }
    expect(new Set(SPORT_IDS.map((id) => SPORT_THEMES[id].fontEn)).size).toBeGreaterThan(10);
  });

  it("English and Arabic UI copy is complete, Arabic is Arabic, warm-up uses تسخين, and English says program", () => {
    expect(Object.keys(arSport).sort()).toEqual(Object.keys(enSport).sort());
    for (const [k, v] of Object.entries(arSport)) expect(v, k).toMatch(AR);
    for (const v of Object.values(enSport)) expect(/programme/i.test(v)).toBe(false);
    expect(enSport["sport.ui.warmupCue"]).toMatch(/warm-up/);
    expect(arSport["sport.ui.warmupCue"]).toMatch(/تسخين/);
    expect(arSport["sport.ui.warmupLine"]).toMatch(/تسخين/);
    expect(JSON.stringify(arSport)).not.toMatch(/إحماء/);
    expect(en["sport.ui.pickerTitle"]).toBe(enSport["sport.ui.pickerTitle"]);
    expect(ar["sport.ui.backPlan"]).toBe("الخطة");
  });
});
