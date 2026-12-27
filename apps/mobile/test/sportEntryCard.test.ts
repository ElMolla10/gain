import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ar, en } from "../src/i18n/strings";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("Train for your sport entry card on Plan", () => {
  const plan = src("screens/ProgrammeScreen.tsx");
  const card = src("components/sport/SportEntryCard.tsx");
  const art = src("components/sport/SportEntryArt.tsx");
  const empty = plan.slice(0, plan.indexOf("<Screen tab>"));
  const populated = plan.slice(plan.indexOf("<Screen tab>"));

  it("replaces the plain secondary button in both Plan cases and still opens SportProgram", () => {
    expect(plan).not.toMatch(/BigButton[^>]*sport\.ui\.entry/);
    expect(plan.match(/<SportEntryCard onPress=\{\(\) => nav\.navigate\("SportProgram"\)\} \/>/g)).toHaveLength(2);
    expect(empty).toContain("<SportEntryCard");
    expect(populated).toContain("<SportEntryCard");
    expect(empty.indexOf('t("coach.build")')).toBeLessThan(empty.indexOf("<SportEntryCard"));
    expect(populated.indexOf('t("coach.build")')).toBeLessThan(populated.indexOf("<SportEntryCard"));
    expect(populated.indexOf("<SportEntryCard")).toBeLessThan(populated.indexOf('t("prog.ruleMore")'));
  });

  it("keeps the approved labels in English and Arabic", () => {
    expect(en["sport.ui.entry"]).toBe("Train for your sport");
    expect(ar["sport.ui.entry"]).toBe("تدرّب لرياضتك");
    expect(en["sport.ui.sportsCount"]).toBe("15 sports");
    expect(ar["sport.ui.sportsCount"]).toBe("15 رياضة");
    expect(card).toContain('t("sport.ui.entry")');
    expect(card).toContain('t("sport.ui.sportsCount")');
    expect(card).toContain('accessibilityLabel={`${title}, ${count}`}');
  });

  it("draws the 1.5 dp border on the card itself, not inside the artwork SVG", () => {
    expect(card).toContain("minHeight: 150");
    expect(card).toContain("borderRadius: RADIUS");
    expect(card).toContain("borderWidth: BORDER_W");
    expect(card).toContain('borderColor: BORDER');
    expect(card).toContain('const BORDER = "#8A4A26"');
    expect(card).toContain("const BORDER_W = 1.5");
    expect(card).toContain("const RADIUS = 18");
    expect(card).toContain('backgroundColor: CARD_BG');
    expect(card).toContain('const CARD_BG = "#1E110B"');
    expect(art).not.toContain("#8A4A26");
    expect(art).not.toMatch(/stroke=\{?["']?#8A4A26/);
    expect(art).not.toContain("borderWidth");
  });

  it("uses the copper rail, chalk line, display fonts, pill, and mirrored end-side arrow", () => {
    expect(card).toContain("width: 6, backgroundColor: RAIL");
    expect(card).toContain('const RAIL = "#F08A3C"');
    expect(card).toContain("isRTL ? { right: 9 } : { left: 9 }");
    expect(card).toContain("rgba(246,231,210,0.35)");
    expect(card).toContain("BebasNeue_Regular");
    expect(card).toContain("Lalezar_Regular");
    expect(card).toContain("fontSize: arabic ? 40 : 46");
    expect(card).toContain("height: 28");
    expect(card).toContain("rgba(240,138,60,0.75)");
    expect(card).toContain("rgba(240,138,60,0.14)");
    expect(card).toContain('const PILL_TEXT = "#FFD9B0"');
    expect(card).toContain("width: 40, height: 40, borderRadius: 20");
    expect(card).toContain("isRTL ? { left: 12 } : { right: 12 }");
    expect(card).toContain('stroke={CHEVRON}');
    expect(card).toContain('const CHEVRON = "#1C100A"');
    expect(card).toContain("isRTL ? { transform: [{ scaleX: -1 }] }");
    expect(card).toContain("<SportEntryArt mirrored={isRTL} />");
  });

  it("paints the approved line markings and mirrors only the artwork in Arabic", () => {
    expect(art).toContain('stopColor="#2A170E"');
    expect(art).toContain('stopColor="#1E110B"');
    expect(art).toContain('stopColor="#170D08"');
    expect(art).toContain('stopColor="#F08A3C"');
    expect(art).toContain("cx={392} cy={168}");
    expect(art).toContain("cx={318} cy={30} r={24}");
    expect(art).toContain("x={330} y={96} width={54} height={54}");
    expect(art).toContain('strokeDasharray="5 4"');
    expect(art).toContain("mirrored ? { transform: [{ scaleX: -1 }] }");
    expect(art).not.toContain("MidnightClouds");
    expect(card).not.toContain("MidnightClouds");
    expect(card).not.toContain("#08101E");
  });

  it("does not restyle the Inspired by athletes doorway", () => {
    expect(plan).toContain("<InspiredDoorway");
    expect(src("components/inspired/InspiredDoorway.tsx")).toContain("MidnightClouds");
    expect(src("components/inspired/InspiredDoorway.tsx")).toContain('backgroundColor: "#08101E"');
  });
});
