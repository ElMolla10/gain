/**
 * Visual themes for the 15 sport pages. Layout, colour, motif, and display face follow the designer mockups.
 * Program content (days, muscles, exercises) comes from sportProgram.ts, not from the mockup example numbers.
 */
import type { SportId } from "./sportCatalog";

export interface SportTheme {
  num: string;
  tagEn: string;
  tagAr: string;
  fontEn: string;
  fontAr: string;
  mono: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  secondary: string;
  ctaBg: string;
  ctaText: string;
}

export const SPORT_THEMES: Record<SportId, SportTheme> = {
  football: {
    num: "01", tagEn: "PITCH POWER · SPRINT", tagAr: "قوة الملعب · سرعة",
    fontEn: "BebasNeue_Regular", fontAr: "Lalezar_Regular", mono: "JetBrainsMono_Bold",
    bg: "#0B1610", surface: "#12231A", surfaceAlt: "#172D21", border: "#254534",
    text: "#EDF9F1", muted: "#9EC2AC", accent: "#4ADE80", accentText: "#5EEB92", secondary: "#A3E635",
    ctaBg: "#B7F51B", ctaText: "#10120E",
  },
  cricket: {
    num: "02", tagEn: "ROTATIONAL DRIVE · PAVILION", tagAr: "قوة الدوران · مضرب ورمي",
    fontEn: "Fraunces_Italic", fontAr: "Amiri_BoldItalic", mono: "IBMPlexSans_600SemiBold",
    bg: "#0F1713", surface: "#17241D", surfaceAlt: "#1D2D24", border: "#344C3D",
    text: "#F5F2E8", muted: "#B5C4B6", accent: "#E6C27A", accentText: "#F0D08E", secondary: "#E86F6F",
    ctaBg: "#E6C27A", ctaText: "#101612",
  },
  basketball: {
    num: "03", tagEn: "VERTICAL LEAP · HARDWOOD", tagAr: "قفز عمودي · ملعب السلة",
    fontEn: "Graduate_Regular", fontAr: "Sport_Cairo_Bold", mono: "SpaceMono_Bold",
    bg: "#120E0B", surface: "#1D1712", surfaceAlt: "#261E17", border: "#423325",
    text: "#FAF4ED", muted: "#C9B7A5", accent: "#FF7A2F", accentText: "#FF9254", secondary: "#F2C97D",
    ctaBg: "#FF7A2F", ctaText: "#120E0B",
  },
  tennis: {
    num: "04", tagEn: "BASELINE TORQUE · CLAY", tagAr: "عزم الخط الخلفي · تنس",
    fontEn: "Sport_PlayfairDisplay_Bold", fontAr: "Sport_ElMessiri_Bold", mono: "IBMPlexSans_600SemiBold",
    bg: "#160E0C", surface: "#221613", surfaceAlt: "#2B1C18", border: "#4A2E27",
    text: "#FAF2EE", muted: "#D1B5AC", accent: "#E86A3C", accentText: "#FF895E", secondary: "#D7F25A",
    ctaBg: "#D7F25A", ctaText: "#160E0C",
  },
  volleyball: {
    num: "05", tagEn: "APPROACH JUMP · NET", tagAr: "قفز الساحق · الشبكة",
    fontEn: "ArchivoBlack_Regular", fontAr: "Changa_Bold", mono: "IBMPlexSans_600SemiBold",
    bg: "#0B1220", surface: "#121E33", surfaceAlt: "#192945", border: "#2A426B",
    text: "#F0F6FF", muted: "#A6BCD9", accent: "#38BDF8", accentText: "#60CEFA", secondary: "#FACC15",
    ctaBg: "#FACC15", ctaText: "#0B1220",
  },
  table_tennis: {
    num: "06", tagEn: "MICRO-SPEED · SPIN", tagAr: "سرعة رد الفعل · دوران",
    fontEn: "ChakraPetch_Bold", fontAr: "Alexandria_Bold", mono: "JetBrainsMono_Bold",
    bg: "#091418", surface: "#102229", surfaceAlt: "#162E38", border: "#254C5C",
    text: "#EFFBFA", muted: "#9EC2C7", accent: "#FF5A5F", accentText: "#FF7E82", secondary: "#5EEAD4",
    ctaBg: "#B7F51B", ctaText: "#091418",
  },
  badminton: {
    num: "07", tagEn: "LUNGE SNAP · OVERHEAD", tagAr: "اندفاع سريع · ضربة علوية",
    fontEn: "Syne_ExtraBold", fontAr: "Sport_ElMessiri_Bold", mono: "IBMPlexSans_600SemiBold",
    bg: "#120D18", surface: "#1C1526", surfaceAlt: "#251C33", border: "#3D2E54",
    text: "#F5F1FA", muted: "#BFB2D1", accent: "#6EE7B7", accentText: "#7CF0C2", secondary: "#C084FC",
    ctaBg: "#6EE7B7", ctaText: "#120D18",
  },
  running: {
    num: "08", tagEn: "STRIDE ECONOMY · TRACK", tagAr: "اقتصاد الخطوة · المضمار",
    fontEn: "RacingSansOne_Regular", fontAr: "Lalezar_Regular", mono: "SpaceMono_Bold",
    bg: "#130D0D", surface: "#1F1515", surfaceAlt: "#291C1C", border: "#4A2E2E",
    text: "#FAF2F0", muted: "#CFAFAF", accent: "#F45D48", accentText: "#FF7D6B", secondary: "#FCD34D",
    ctaBg: "#B7F51B", ctaText: "#130D0D",
  },
  swimming: {
    num: "09", tagEn: "STROKE PULL · 50M LANE", tagAr: "قوة السحب · حارة 50م",
    fontEn: "Sport_Unbounded_Bold", fontAr: "Sport_Cairo_Bold", mono: "IBMPlexSans_600SemiBold",
    bg: "#07141C", surface: "#0D2230", surfaceAlt: "#122D40", border: "#1F4963",
    text: "#ECFAFF", muted: "#9CC5D9", accent: "#22D3EE", accentText: "#4BE0F7", secondary: "#93C5FD",
    ctaBg: "#22D3EE", ctaText: "#07141C",
  },
  cycling: {
    num: "10", tagEn: "PEDAL TORQUE · WATTS", tagAr: "عزم الدواسة · واط",
    fontEn: "Orbitron_Bold", fontAr: "NotoKufiArabic_Bold", mono: "JetBrainsMono_Bold",
    bg: "#10110D", surface: "#1B1C16", surfaceAlt: "#24261E", border: "#3F4234",
    text: "#F7F8F2", muted: "#BDBFA8", accent: "#EAB308", accentText: "#F5C527", secondary: "#94A3B8",
    ctaBg: "#EAB308", ctaText: "#10110D",
  },
  boxing: {
    num: "11", tagEn: "PUNCH SNAP · RING", tagAr: "قوة اللكمة · الحلبة",
    fontEn: "BlackOpsOne_Regular", fontAr: "Lalezar_Regular", mono: "SpaceMono_Bold",
    bg: "#120C0D", surface: "#1D1315", surfaceAlt: "#26191B", border: "#4A2A2F",
    text: "#FAF5F5", muted: "#CCAFAF", accent: "#EF4444", accentText: "#FF6B6B", secondary: "#F5F5F4",
    ctaBg: "#B7F51B", ctaText: "#120C0D",
  },
  mma: {
    num: "12", tagEn: "CAGE GRAPPLE · STRIKE", tagAr: "مصارعة وضرب · القفص",
    fontEn: "Anton_Regular", fontAr: "Changa_Bold", mono: "JetBrainsMono_Bold",
    bg: "#0E1012", surface: "#181C20", surfaceAlt: "#20262B", border: "#36404A",
    text: "#F4F6F8", muted: "#AEB9C4", accent: "#F59E0B", accentText: "#FBB232", secondary: "#EF4444",
    ctaBg: "#F59E0B", ctaText: "#0E1012",
  },
  handball: {
    num: "13", tagEn: "JUMP THROW · 6M CREASE", tagAr: "رمية القفز · خط 6م",
    fontEn: "RussoOne_Regular", fontAr: "Sport_Cairo_Bold", mono: "IBMPlexSans_600SemiBold",
    bg: "#0B101C", surface: "#131C2E", surfaceAlt: "#1B263D", border: "#2E4063",
    text: "#F1F5FF", muted: "#A8B8D4", accent: "#FB923C", accentText: "#FDA762", secondary: "#60A5FA",
    ctaBg: "#FB923C", ctaText: "#0B101C",
  },
  padel: {
    num: "14", tagEn: "GLASS COURT · BANDEJA", tagAr: "ملعب الزجاج · بانديخا",
    fontEn: "Righteous_Regular", fontAr: "Alexandria_Bold", mono: "IBMPlexSans_600SemiBold",
    bg: "#09131C", surface: "#10202F", surfaceAlt: "#162C40", border: "#254969",
    text: "#EEF7FF", muted: "#A0BED6", accent: "#B7F51B", accentText: "#C5FA3C", secondary: "#38BDF8",
    ctaBg: "#B7F51B", ctaText: "#09131C",
  },
  squash: {
    num: "15", tagEn: "T-POSITION · DOUBLE DOT", tagAr: "مركز T · نقطتان صفراوان",
    fontEn: "Michroma_Regular", fontAr: "NotoKufiArabic_Bold", mono: "SpaceMono_Bold",
    bg: "#0E0F12", surface: "#181A20", surfaceAlt: "#20232B", border: "#363B47",
    text: "#F4F5F7", muted: "#B3B8C4", accent: "#FDE047", accentText: "#FEF066", secondary: "#F87171",
    ctaBg: "#FDE047", ctaText: "#0E0F12",
  },
};

export function displayFontFor(sportId: SportId, lang: "en" | "ar"): string {
  const t = SPORT_THEMES[sportId];
  return lang === "ar" ? t.fontAr : t.fontEn;
}
