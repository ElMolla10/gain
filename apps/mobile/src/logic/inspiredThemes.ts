/**
 * Unique visual themes for the 15 "Inspired by athletes" pages (round 2 layouts + photos).
 * Display fonts are SIL OFL faces bundled in assets/fonts. Layout kinds drive both the list tile and the detail page.
 */
export type InspiredLayoutKind =
  | "industrial-ledger"
  | "magazine-poster"
  | "chemist-split"
  | "vegas-blocks"
  | "royal-timeline"
  | "varsity-grid"
  | "brutalist-manifesto"
  | "minimal-lookbook"
  | "crimson-monolith"
  | "artdeco-arch"
  | "scholar-book"
  | "camcorder-tape"
  | "athletic-scoreboard"
  | "tactical-pillars"
  | "sovereign-crest";

export interface InspiredTheme {
  id: string;
  num: string;
  slug: string;
  initials: string;
  tagEn: string;
  tagAr: string;
  layoutKind: InspiredLayoutKind;
  fontDisplayEn: string;
  fontDisplayAr: string;
  fontMono?: string;
  bg: string;
  card: string;
  border: string;
  accent: string;
  accentText: string;
  secondary: string;
  text: string;
  body: string;
  muted: string;
  ctaBg: string;
  ctaInk: string;
  photo: string;
  heroPos: { x: number; y: number };
  tilePos: { x: number; y: number };
}

export const INSPIRED_THEMES: Record<string, InspiredTheme> = {
  inspired_dorian_yates: {
    id: "inspired_dorian_yates", num: "01", slug: "dorian-yates", initials: "DY",
    tagEn: "BIRMINGHAM IRON", tagAr: "حديد برمنجهام", layoutKind: "industrial-ledger",
    fontDisplayEn: "Anton_Regular", fontDisplayAr: "Lalezar_Regular", fontMono: "IBMPlexMono_SemiBold",
    bg: "#0B0C0E", card: "#15171B", border: "#303640", accent: "#E63939", accentText: "#FF7575", secondary: "#9BA6B6",
    text: "#F4F6F8", body: "#DCE1E8", muted: "#A6B0BF", ctaBg: "#B7F51B", ctaInk: "#0B0C0E",
    photo: "01-dorian-yates.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_arnold: {
    id: "inspired_arnold", num: "02", slug: "arnold-schwarzenegger", initials: "AS",
    tagEn: "VENICE GOLDEN ERA", tagAr: "العصر الذهبي · فينيس", layoutKind: "magazine-poster",
    fontDisplayEn: "Fraunces_Bold", fontDisplayAr: "ElMessiri_Bold",
    bg: "#15100A", card: "#221A10", border: "#61491F", accent: "#F0B429", accentText: "#FFD36B", secondary: "#D9A44B",
    text: "#FDF8EE", body: "#EFE3CC", muted: "#D4C1A0", ctaBg: "#F0B429", ctaInk: "#15100A",
    photo: "02-arnold-schwarzenegger-flex.png", heroPos: { x: 0.42, y: 0 }, tilePos: { x: 0.42, y: 0 },
  },
  inspired_frank_zane: {
    id: "inspired_frank_zane", num: "03", slug: "frank-zane", initials: "FZ",
    tagEn: "THE CHEMIST · SYMMETRY", tagAr: "الكيميائي · التناسق", layoutKind: "chemist-split",
    fontDisplayEn: "CormorantGaramond_Bold", fontDisplayAr: "ElMessiri_Bold", fontMono: "IBMPlexMono_SemiBold",
    bg: "#0A1618", card: "#122427", border: "#2B565C", accent: "#6FE3D2", accentText: "#8DF2E3", secondary: "#B8DCD7",
    text: "#F3F1EA", body: "#DCE9E7", muted: "#9EC4C0", ctaBg: "#B7F51B", ctaInk: "#0A1618",
    photo: "03-frank-zane-color.png", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_jay_cutler: {
    id: "inspired_jay_cutler", num: "04", slug: "jay-cutler", initials: "JC",
    tagEn: "VEGAS HEAVY IRON", tagAr: "حديد فيجاس الثقيل", layoutKind: "vegas-blocks",
    fontDisplayEn: "BigShouldersDisplay_Bold", fontDisplayAr: "Cairo_Bold",
    bg: "#0E0E11", card: "#1A1A20", border: "#4D3B14", accent: "#FFB81C", accentText: "#FFCB52", secondary: "#C8CCD8",
    text: "#F8F8FA", body: "#E2E4EB", muted: "#B4B9C7", ctaBg: "#FFB81C", ctaInk: "#0E0E11",
    photo: "04-jay-cutler.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_phil_heath: {
    id: "inspired_phil_heath", num: "05", slug: "phil-heath", initials: "PH",
    tagEn: "THE GIFT · 7× CHAMPION", tagAr: "الموهبة · 7× بطل", layoutKind: "royal-timeline",
    fontDisplayEn: "Cinzel_Bold", fontDisplayAr: "ElMessiri_Bold",
    bg: "#110A1B", card: "#1D122C", border: "#4A316B", accent: "#B78BFF", accentText: "#D4BAFF", secondary: "#E8C97A",
    text: "#F8F4FF", body: "#E6DDF5", muted: "#C4B4DC", ctaBg: "#B7F51B", ctaInk: "#110A1B",
    photo: "05-phil-heath.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_lee_haney: {
    id: "inspired_lee_haney", num: "06", slug: "lee-haney", initials: "LH",
    tagEn: "8× VARSITY HERITAGE", tagAr: "إرث 8× الكلاسيكي", layoutKind: "varsity-grid",
    fontDisplayEn: "PlayfairDisplay_Bold", fontDisplayAr: "ElMessiri_Bold",
    bg: "#0A1711", card: "#13281E", border: "#4E4928", accent: "#E0BA68", accentText: "#EED28F", secondary: "#77C9A4",
    text: "#F6F2E7", body: "#DFECE5", muted: "#A8C6B8", ctaBg: "#B7F51B", ctaInk: "#0A1711",
    photo: "06-lee-haney.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_mike_mentzer: {
    id: "inspired_mike_mentzer", num: "07", slug: "mike-mentzer", initials: "MM",
    tagEn: "1-SET HIT MANIFESTO", tagAr: "منهج المجموعة الواحدة", layoutKind: "brutalist-manifesto",
    fontDisplayEn: "SpaceMono_Bold", fontDisplayAr: "Cairo_Bold", fontMono: "SpaceMono_Bold",
    bg: "#0A0A0A", card: "#141414", border: "#D9D4CA", accent: "#F2EFE9", accentText: "#F2EFE9", secondary: "#EB5E3E",
    text: "#F5F3EE", body: "#DFDBD2", muted: "#B0ACA3", ctaBg: "#F2EFE9", ctaInk: "#0A0A0A",
    photo: "07-mike-mentzer.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_chris_bumstead: {
    id: "inspired_chris_bumstead", num: "08", slug: "chris-bumstead", initials: "CB",
    tagEn: "CLASSIC MINIMAL", tagAr: "كلاسيك هادئ", layoutKind: "minimal-lookbook",
    fontDisplayEn: "Syne_Bold", fontDisplayAr: "ElMessiri_Bold",
    bg: "#141311", card: "#1E1C19", border: "#4D4538", accent: "#DFC9A4", accentText: "#ECDCBF", secondary: "#A2B596",
    text: "#F7F4EE", body: "#E5E0D7", muted: "#C2BBB0", ctaBg: "#DFC9A4", ctaInk: "#141311",
    photo: "08-chris-bumstead-stage.png", heroPos: { x: 0.5, y: 0.08 }, tilePos: { x: 0.5, y: 0.06 },
  },
  inspired_big_ramy: {
    id: "inspired_big_ramy", num: "09", slug: "big-ramy", initials: "BR",
    tagEn: "EGYPTIAN PHENOM", tagAr: "الظاهرة المصرية", layoutKind: "crimson-monolith",
    fontDisplayEn: "Unbounded_Bold", fontDisplayAr: "Lalezar_Regular",
    bg: "#140809", card: "#230F12", border: "#6E2329", accent: "#F0444D", accentText: "#FF7D85", secondary: "#F0C15A",
    text: "#FFF5F5", body: "#F0DADC", muted: "#D9B0B4", ctaBg: "#F0C15A", ctaInk: "#140809",
    photo: "09-big-ramy-stage.png", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_mohamed_makkawy: {
    id: "inspired_mohamed_makkawy", num: "10", slug: "mohamed-makkawy", initials: "MK",
    tagEn: "THE MAGIC EGYPTIAN", tagAr: "الساحر المصري", layoutKind: "artdeco-arch",
    fontDisplayEn: "CinzelDecorative_Bold", fontDisplayAr: "ElMessiri_Bold",
    bg: "#0A101C", card: "#141E30", border: "#5C4D2A", accent: "#EBC26A", accentText: "#F6D68B", secondary: "#56D4CC",
    text: "#FAF6EC", body: "#E2E7F0", muted: "#B7C3D8", ctaBg: "#EBC26A", ctaInk: "#0A101C",
    photo: "10-mohamed-makkawy.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_nasser_el_sonbaty: {
    id: "inspired_nasser_el_sonbaty", num: "11", slug: "nasser-el-sonbaty", initials: "NS",
    tagEn: "THE PROFESSOR · TREATISE", tagAr: "البروفيسور · أطروحة", layoutKind: "scholar-book",
    fontDisplayEn: "DMSerifDisplay_Regular", fontDisplayAr: "ElMessiri_Bold",
    bg: "#160C10", card: "#24151A", border: "#5C4432", accent: "#DFB97A", accentText: "#EED09D", secondary: "#D9A3AE",
    text: "#F9F3EC", body: "#E9DCE0", muted: "#CBB5BB", ctaBg: "#DFB97A", ctaInk: "#160C10",
    photo: "11-nasser-el-sonbaty.jpg", heroPos: { x: 0.5, y: 0.1 }, tilePos: { x: 0.5, y: 0.08 },
  },
  inspired_sam_sulek: {
    id: "inspired_sam_sulek", num: "12", slug: "sam-sulek", initials: "SS",
    tagEn: "LATE-NIGHT TAPE", tagAr: "تسجيل آخر الليل", layoutKind: "camcorder-tape",
    fontDisplayEn: "ChakraPetch_Bold", fontDisplayAr: "Cairo_Bold", fontMono: "JetBrainsMono_SemiBold",
    bg: "#0E1216", card: "#171E25", border: "#265361", accent: "#5CE1F6", accentText: "#85ECFC", secondary: "#F5B749",
    text: "#F2F6FA", body: "#DBE4ED", muted: "#A7B7C7", ctaBg: "#B7F51B", ctaInk: "#0E1216",
    photo: "12-sam-sulek.jpg", heroPos: { x: 0.5, y: 0.2 }, tilePos: { x: 0.5, y: 0.1 },
  },
  inspired_lee_labrada: {
    id: "inspired_lee_labrada", num: "13", slug: "lee-labrada", initials: "LL",
    tagEn: "MASS WITH CLASS", tagAr: "كتلة برُقي", layoutKind: "athletic-scoreboard",
    fontDisplayEn: "Oswald_Bold", fontDisplayAr: "Cairo_Bold",
    bg: "#0D131B", card: "#161F2C", border: "#3A4B63", accent: "#F24949", accentText: "#FF8282", secondary: "#CBD5E1",
    text: "#F5F8FC", body: "#DCE5F0", muted: "#A7B7CA", ctaBg: "#B7F51B", ctaInk: "#0D131B",
    photo: "13-lee-labrada.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
  inspired_shaun_clarida: {
    id: "inspired_shaun_clarida", num: "14", slug: "shaun-clarida", initials: "SC",
    tagEn: "212 TACTICAL IRON", tagAr: "حديد 212 التكتيكي", layoutKind: "tactical-pillars",
    fontDisplayEn: "Teko_Bold", fontDisplayAr: "Cairo_Bold", fontMono: "IBMPlexMono_SemiBold",
    bg: "#0F130E", card: "#1B2118", border: "#44543B", accent: "#FF853D", accentText: "#FFA36B", secondary: "#A7C48E",
    text: "#F3F6F0", body: "#DDE6D8", muted: "#B1BEA8", ctaBg: "#B7F51B", ctaInk: "#0F130E",
    photo: "14-shaun-clarida.jpg", heroPos: { x: 0.56, y: 0 }, tilePos: { x: 0.56, y: 0 },
  },
  inspired_samson_dauda: {
    id: "inspired_samson_dauda", num: "15", slug: "samson-dauda", initials: "SD",
    tagEn: "NIGERIAN LION · 2024", tagAr: "الأسد النيجيري · 2024", layoutKind: "sovereign-crest",
    fontDisplayEn: "AbrilFatface_Regular", fontDisplayAr: "ElMessiri_Bold",
    bg: "#07140D", card: "#10261B", border: "#4E4D25", accent: "#34D399", accentText: "#62EBB8", secondary: "#F5C451",
    text: "#F2FBF6", body: "#DAF0E4", muted: "#A3C8B5", ctaBg: "#F5C451", ctaInk: "#07140D",
    photo: "15-samson-dauda.jpg", heroPos: { x: 0.5, y: 0 }, tilePos: { x: 0.5, y: 0 },
  },
};

export const INSPIRED_THEME_IDS = Object.keys(INSPIRED_THEMES);

export function inspiredTheme(id: string): InspiredTheme {
  const t = INSPIRED_THEMES[id];
  if (!t) throw new Error(`unknown inspired theme ${id}`);
  return t;
}

export function displayFontFor(theme: InspiredTheme, lang: "en" | "ar"): string {
  return lang === "ar" ? theme.fontDisplayAr : theme.fontDisplayEn;
}

/** Arabic warm-up wording on athlete notes: تسخين, never إحماء. */
export function inspiredNote(noteEn: string, noteAr: string, lang: "en" | "ar"): string {
  if (lang !== "ar") return noteEn;
  return noteAr.replace(/الإحماء/g, "التسخين").replace(/إحماء/g, "تسخين");
}

export function sourceDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
