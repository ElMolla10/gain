import { useFonts } from "expo-font";
import { SPORT_FONT_ASSETS } from "./sportFonts";

/** Registers the bundled TTFs (offline, from the app bundle). Returns true when they are ready; an error also returns true so the app opens with the system font rather than blocking. */
export function useBrandFonts(): boolean {
  const [loaded, error] = useFonts({
    IBMPlexSans_400Regular: require("../assets/fonts/IBMPlexSans_400Regular.ttf"),
    IBMPlexSans_600SemiBold: require("../assets/fonts/IBMPlexSans_600SemiBold.ttf"),
    IBMPlexSans_700Bold: require("../assets/fonts/IBMPlexSans_700Bold.ttf"),
    IBMPlexSansArabic_400Regular: require("../assets/fonts/IBMPlexSansArabic_400Regular.ttf"),
    IBMPlexSansArabic_600SemiBold: require("../assets/fonts/IBMPlexSansArabic_600SemiBold.ttf"),
    IBMPlexSansArabic_700Bold: require("../assets/fonts/IBMPlexSansArabic_700Bold.ttf"),
    Anton_Regular: require("../assets/fonts/Anton-Regular.ttf"),
    Fraunces_Bold: require("../assets/fonts/Fraunces-Bold.ttf"),
    CormorantGaramond_Bold: require("../assets/fonts/CormorantGaramond-Bold.ttf"),
    IBMPlexMono_Regular: require("../assets/fonts/IBMPlexMono-Regular.ttf"),
    IBMPlexMono_SemiBold: require("../assets/fonts/IBMPlexMono-SemiBold.ttf"),
    BigShouldersDisplay_Bold: require("../assets/fonts/BigShouldersDisplay-Bold.ttf"),
    Cinzel_Bold: require("../assets/fonts/Cinzel-Bold.ttf"),
    PlayfairDisplay_Bold: require("../assets/fonts/PlayfairDisplay-Bold.ttf"),
    SpaceMono_Bold: require("../assets/fonts/SpaceMono-Bold.ttf"),
    Syne_Bold: require("../assets/fonts/Syne-Bold.ttf"),
    Unbounded_Bold: require("../assets/fonts/Unbounded-Bold.ttf"),
    CinzelDecorative_Bold: require("../assets/fonts/CinzelDecorative-Bold.ttf"),
    DMSerifDisplay_Regular: require("../assets/fonts/DMSerifDisplay-Regular.ttf"),
    ChakraPetch_Bold: require("../assets/fonts/ChakraPetch-Bold.ttf"),
    JetBrainsMono_SemiBold: require("../assets/fonts/JetBrainsMono-SemiBold.ttf"),
    Oswald_Bold: require("../assets/fonts/Oswald-Bold.ttf"),
    Teko_Bold: require("../assets/fonts/Teko-Bold.ttf"),
    AbrilFatface_Regular: require("../assets/fonts/AbrilFatface-Regular.ttf"),
    Lalezar_Regular: require("../assets/fonts/Lalezar-Regular.ttf"),
    ElMessiri_Bold: require("../assets/fonts/ElMessiri-Bold.ttf"),
    Cairo_Bold: require("../assets/fonts/Cairo-Bold.ttf"),
    ...SPORT_FONT_ASSETS,
  });
  return loaded || !!error;
}
