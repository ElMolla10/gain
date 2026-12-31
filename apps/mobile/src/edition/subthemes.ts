import { editionPalette as p } from "../palettes";
import { type SportTheme, SPORT_THEMES } from "../logic/sportThemes";
import { inspiredTheme, type InspiredTheme } from "../logic/inspiredThemes";
import type { SportId } from "../logic/sportCatalog";

/** The bespoke athlete and sport catalogs retain their actual source photos, copy and schedules. */
export function editionSportTheme(id: SportId, enabled: boolean): SportTheme {
  const t = SPORT_THEMES[id];
  if (!enabled) return t;
  return { ...t, bg: p.bg, surface: p.card, surfaceAlt: p.tint, border: p.border, text: p.text, muted: p.muted,
    accent: p.fill, accentText: p.accent, secondary: p.accent, ctaBg: p.fill, ctaText: p.onFill,
    fontEn: "IBMPlexSans_700Bold", fontAr: "IBMPlexSansArabic_700Bold" };
}
export function editionInspiredTheme(id: string, enabled: boolean): InspiredTheme {
  const t = inspiredTheme(id);
  if (!enabled) return t;
  return { ...t, bg: p.bg, card: p.card, border: p.border, text: p.text, body: p.text, muted: p.muted,
    accent: p.fill, accentText: p.accent, secondary: p.accent, ctaBg: p.fill, ctaInk: p.onFill,
    fontDisplayEn: "IBMPlexSans_700Bold", fontDisplayAr: "IBMPlexSansArabic_700Bold" };
}
