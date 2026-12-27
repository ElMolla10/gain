import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INSPIRED_SPLITS } from "../src/logic/inspiredSplits";
import { INSPIRED_THEMES, inspiredNote, inspiredTheme } from "../src/logic/inspiredThemes";
import { INSPIRED_DISPLAY_FONT_FILES } from "../src/inspired/displayFonts";
import { enInspired, arInspired } from "../src/i18n/strings.inspired";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("inspired designs: unique athlete pages", () => {
  it("covers all 15 athletes with a unique layout, display font, photo and tags", () => {
    expect(INSPIRED_SPLITS).toHaveLength(15);
    expect(Object.keys(INSPIRED_THEMES).sort()).toEqual(INSPIRED_SPLITS.map((s) => s.id).sort());
    const layouts = new Set(Object.values(INSPIRED_THEMES).map((t) => t.layoutKind));
    expect(layouts.size).toBe(15);
    const photos = new Set(Object.values(INSPIRED_THEMES).map((t) => t.photo));
    expect(photos.size).toBe(15);
    for (const s of INSPIRED_SPLITS) {
      const theme = inspiredTheme(s.id);
      expect(theme.tagEn.length).toBeGreaterThan(2);
      expect(theme.tagAr).toMatch(/[\u0600-\u06FF]/);
      expect(theme.fontDisplayEn).toBeTruthy();
      expect(theme.fontDisplayAr).toBeTruthy();
    }
  });

  it("bundles the original athlete photos, including the sharper Big Ramy stage photo", () => {
    const dir = join(root, "assets/inspired");
    const files = readdirSync(dir);
    expect(files).not.toContain("09-big-ramy.jpg");
    expect(files).not.toContain("_unused-stage-big-ramy.png");
    for (const theme of Object.values(INSPIRED_THEMES)) {
      const p = join(dir, theme.photo);
      expect(existsSync(p), theme.photo).toBe(true);
      expect(statSync(p).size, theme.photo).toBeGreaterThan(20_000);
    }
    expect(INSPIRED_THEMES.inspired_big_ramy!.photo).toBe("09-big-ramy-stage.png");
    expect(statSync(join(dir, "09-big-ramy-stage.png")).size).toBeGreaterThan(200_000);
  });

  it("bundles the OFL display fonts named in the spec and registers them without a runtime download", () => {
    const cfg = JSON.parse(read("app.json"));
    const plugin = JSON.stringify(cfg.expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === "expo-font"));
    const fontsSrc = read("src/useBrandFonts.ts");
    expect(fontsSrc).not.toMatch(/https?:\/\/|fetch\(/);
    for (const f of INSPIRED_DISPLAY_FONT_FILES) {
      const p = join(root, "assets/fonts", f);
      expect(existsSync(p), f).toBe(true);
      expect(statSync(p).size, f).toBeGreaterThan(20_000);
      expect(plugin).toContain(f);
      expect(fontsSrc).toContain(f);
    }
    expect(read("assets/fonts/OFL-DISPLAY.txt")).toMatch(/SIL Open Font License/);
  });

  it("opens the designed list from Saved splits and each athlete page from a tile", () => {
    expect(read("App.tsx")).toContain('name="InspiredAthletes"');
    expect(read("App.tsx")).toContain('name="InspiredAthlete"');
    expect(read("src/screens/ProgrammeSwitchScreen.tsx")).toContain('navigate("InspiredAthletes")');
    expect(read("src/screens/InspiredAthletesScreen.tsx")).toContain("AthleteTile");
    expect(read("src/screens/InspiredAthletesScreen.tsx")).toContain("MidnightClouds");
    expect(read("src/screens/InspiredAthleteScreen.tsx")).toContain("AthletePage");
    expect(read("src/screens/InspiredAthleteScreen.tsx")).toContain("activate: false");
    expect(read("src/components/inspired/AthletePage.tsx")).toContain("industrial-ledger");
    expect(read("src/components/inspired/AthletePage.tsx")).toContain("sovereign-crest");
    expect(read("src/components/inspired/AthleteTile.tsx")).toContain("royal-timeline");
  });

  it("Arabic copy uses تسخين and never إحماء, and English says program never programme", () => {
    for (const s of INSPIRED_SPLITS) {
      expect(inspiredNote(s.noteEn, s.noteAr, "ar")).not.toMatch(/إحماء/);
      expect(s.noteAr).not.toMatch(/إحماء/);
    }
    for (const v of Object.values(arInspired)) expect(v).not.toMatch(/إحماء/);
    for (const v of Object.values(enInspired)) expect(/programme/i.test(v)).toBe(false);
    expect(inspiredNote("warm-ups", "بعد الإحماء", "ar")).toBe("بعد التسخين");
  });
});
