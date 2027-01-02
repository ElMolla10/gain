import { usePrivateEdition } from "../../edition/edition";
import { EditionArt } from "../../edition/art";
import { usePalette } from "../../theme";
import React from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Polyline } from "react-native-svg";
import { useI18n } from "../../i18n";
import { SportEntryArt } from "./SportEntryArt";

const BORDER = "#8A4A26";
const CARD_BG = "#1E110B";
const RAIL = "#F08A3C";
const TITLE = "#FFF4E6";
const PILL_TEXT = "#FFD9B0";
const CHEVRON = "#1C100A";
const RADIUS = 18;
const BORDER_W = 1.5;

/** English display title sits on two lines, matching the approved Plan card. Arabic stays one line. */
export function sportEntryDisplayTitle(title: string, lang: "en" | "ar"): string {
  if (lang === "ar") return title;
  return title.replace(/ for /i, " for\n");
}

/**
 * Plan-tab doorway into the 15 sport programs. Copper track artwork, not the navy Inspired by athletes clouds.
 * The 1.5 dp border lives on this card so it stays visible on all four sides in English and Arabic.
 */
export function SportEntryCard({ onPress }: { onPress: () => void }) {
  const { t, lang, isRTL } = useI18n();
  const title = t("sport.ui.entry");
  const count = t("sport.ui.sportsCount");
  const arabic = lang === "ar";
  const edition = usePrivateEdition();
  const p = usePalette();
  if (edition) return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={{ minHeight: 116, flexDirection: "row", alignItems: "center", gap: 10, padding: 16, borderRadius: 18, backgroundColor: p.tint, borderWidth: 1, borderColor: p.border }}>
    <View style={{ flex: 1, gap: 4 }}><Text style={{ color: p.text, fontSize: 25, fontWeight: "700" }}>{t("sport.name.boxing")}</Text><Text style={{ color: p.muted, fontSize: 14 }}>{title}</Text><Text style={{ color: p.accent, fontWeight: "600" }}>{count}</Text></View>
    <EditionArt kind="boxing" size={94} />
  </Pressable>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${count}`}
      onPress={onPress}
      style={{
        minHeight: 150,
        borderRadius: RADIUS,
        borderWidth: BORDER_W,
        borderColor: BORDER,
        backgroundColor: CARD_BG,
      }}
    >
      <View
        style={{
          flex: 1,
          minHeight: 150 - BORDER_W * 2,
          borderRadius: RADIUS - BORDER_W,
          overflow: "hidden",
          justifyContent: "center",
        }}
      >
        <SportEntryArt mirrored={isRTL} />
        {/* start/end do not flip on every renderer, so the rail and arrow follow isRTL explicitly. */}
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, width: 6, backgroundColor: RAIL, ...(isRTL ? { right: 0 } : { left: 0 }) }} />
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, width: 1.5, backgroundColor: "rgba(246,231,210,0.35)", ...(isRTL ? { right: 9 } : { left: 9 }) }} />
        <View
          style={{
            zIndex: 1,
            alignSelf: "flex-start",
            paddingTop: arabic ? 22 : 20,
            paddingBottom: arabic ? 22 : 20,
            ...(isRTL ? { paddingRight: 26, paddingLeft: 18 } : { paddingLeft: 26, paddingRight: 18 }),
            maxWidth: "66%",
            gap: 8,
          }}
        >
          <Text
            style={{
              fontFamily: arabic ? "Lalezar_Regular" : "BebasNeue_Regular",
              fontSize: arabic ? 40 : 46,
              lineHeight: arabic ? 60 : 50,
              letterSpacing: arabic ? 0 : 0.92,
              color: TITLE,
              paddingTop: arabic ? 0 : 4,
              writingDirection: arabic ? "rtl" : "ltr",
            }}
          >
            {sportEntryDisplayTitle(title, lang)}
          </Text>
          <View style={{ alignSelf: "flex-start" }}>
            <View
              style={{
                height: 28,
                paddingHorizontal: 12,
                borderRadius: 999,
                borderWidth: 1.5,
                borderColor: "rgba(240,138,60,0.75)",
                backgroundColor: "rgba(240,138,60,0.14)",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  color: PILL_TEXT,
                  fontSize: 14,
                  fontWeight: "600",
                  fontFamily: arabic ? "IBMPlexSansArabic_600SemiBold" : "IBMPlexSans_600SemiBold",
                }}
              >
                {count}
              </Text>
            </View>
          </View>
        </View>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            zIndex: 1,
            bottom: 12,
            ...(isRTL ? { left: 12 } : { right: 12 }),
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: "rgba(240,138,60,0.18)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: RAIL, alignItems: "center", justifyContent: "center" }}>
            <Svg
              width={20}
              height={20}
              viewBox="0 0 24 24"
              fill="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={isRTL ? { transform: [{ scaleX: -1 }] } : undefined}
            >
              <Polyline points="9 6 15 12 9 18" stroke={CHEVRON} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
        </View>
      </View>
    </Pressable>
  );
}
