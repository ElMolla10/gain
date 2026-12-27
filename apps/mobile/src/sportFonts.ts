/** Bundled OFL display faces for the 15 sport pages. Loaded with the rest of the brand fonts; never fetched at runtime. */
/** Anton, Chakra Petch, Lalezar, and Space Mono match the athlete-page files, so those family names stay on the shared registration. */
/** Differing Fraunces, Playfair, Unbounded, El Messiri, and Cairo files use a Sport_ prefix so athlete pages keep their own faces. */
export const SPORT_FONT_ASSETS = {
  BebasNeue_Regular: require("../assets/fonts/sport/BebasNeue-Regular.ttf"),
  Sport_Fraunces_Bold: require("../assets/fonts/sport/Fraunces-Bold.ttf"),
  Fraunces_Italic: require("../assets/fonts/sport/Fraunces-Italic.ttf"),
  Graduate_Regular: require("../assets/fonts/sport/Graduate-Regular.ttf"),
  Sport_PlayfairDisplay_Bold: require("../assets/fonts/sport/PlayfairDisplay-Bold.ttf"),
  ArchivoBlack_Regular: require("../assets/fonts/sport/ArchivoBlack-Regular.ttf"),
  Syne_ExtraBold: require("../assets/fonts/sport/Syne-ExtraBold.ttf"),
  RacingSansOne_Regular: require("../assets/fonts/sport/RacingSansOne-Regular.ttf"),
  Sport_Unbounded_Bold: require("../assets/fonts/sport/Unbounded-Bold.ttf"),
  Orbitron_Bold: require("../assets/fonts/sport/Orbitron-Bold.ttf"),
  BlackOpsOne_Regular: require("../assets/fonts/sport/BlackOpsOne-Regular.ttf"),
  RussoOne_Regular: require("../assets/fonts/sport/RussoOne-Regular.ttf"),
  Righteous_Regular: require("../assets/fonts/sport/Righteous-Regular.ttf"),
  Michroma_Regular: require("../assets/fonts/sport/Michroma-Regular.ttf"),
  Amiri_Bold: require("../assets/fonts/sport/Amiri-Bold.ttf"),
  Amiri_BoldItalic: require("../assets/fonts/sport/Amiri-BoldItalic.ttf"),
  Sport_Cairo_Bold: require("../assets/fonts/sport/Cairo-Bold.ttf"),
  Sport_ElMessiri_Bold: require("../assets/fonts/sport/ElMessiri-Bold.ttf"),
  Changa_Bold: require("../assets/fonts/sport/Changa-Bold.ttf"),
  Alexandria_Bold: require("../assets/fonts/sport/Alexandria-Bold.ttf"),
  NotoKufiArabic_Bold: require("../assets/fonts/sport/NotoKufiArabic-Bold.ttf"),
  JetBrainsMono_Bold: require("../assets/fonts/sport/JetBrainsMono-Bold.ttf"),
} as const;
