import { usePrivateEdition } from "../../edition/edition";
import { EditionArt } from "../../edition/art";
import { editionSportTheme } from "../../edition/subthemes";
import React from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import type { SportId } from "../../logic/sportCatalog";
import { displayFontFor, SPORT_THEMES } from "../../logic/sportThemes";
import { useI18n } from "../../i18n";
import { SportMotif } from "./SportMotif";

export function SportTile(props: {
  sportId: SportId;
  name: string;
  tag: string;
  liftLabel: string;
  lang: "en" | "ar";
  onPress: () => void;
}) {
  const { t: tr } = useI18n();
  const edition = usePrivateEdition();
  const t = editionSportTheme(props.sportId, !!edition);
  const font = displayFontFor(props.sportId, props.lang);
  const motif = <SportMotif sportId={props.sportId} theme={t} compact />;
  const nameStyle = { fontFamily: font, color: t.text } as const;

  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale >= 1.3;
  if (edition) return <Pressable accessibilityRole="button" accessibilityLabel={`${props.name}, ${props.liftLabel}`} onPress={props.onPress} style={{ flex: 1, minHeight: 148, backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border, borderRadius: 18, padding: 12, gap: 6 }}>
    {props.sportId === "boxing" ? <EditionArt kind="boxing" size={88} /> : <View style={{ height: 74, overflow: "hidden" }}>{motif}</View>}
    <Text style={{ color: t.text, fontSize: 20, fontWeight: "700" }}>{props.name}</Text>
    <Text style={{ color: t.muted, fontSize: 13 }}>{props.liftLabel}</Text>
  </Pressable>;
  const body = (() => {
    if (stacked) return (
      <View style={{ backgroundColor: t.bg, borderBottomWidth: 1, borderColor: t.border, paddingBottom: 12, gap: 8 }}>
        <View style={{ height: 130, overflow: "hidden" }}>{motif}</View>
        <View style={{ paddingHorizontal: 12, gap: 4 }}>
          <Text style={{ fontSize: 18, fontWeight: "700", color: t.text }}>{props.name}</Text>
          <Text style={{ fontSize: 13, color: t.accentText }}>{props.tag}</Text>
          <Text style={{ fontSize: 13, color: t.muted }}>{props.liftLabel}</Text>
        </View>
      </View>
    );
    switch (props.sportId) {
      case "football":
        return (
          <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10, overflow: "hidden", minHeight: 196 }}>
            <View style={{ width: 6, backgroundColor: t.accent }} />
            <View style={{ flex: 1 }}>
              <View style={{ height: 106, borderBottomWidth: 1, borderColor: t.border }}>{motif}</View>
              <View style={{ padding: 10, gap: 2 }}>
                <Text style={{ fontSize: 9, fontWeight: "700", letterSpacing: 0.8, color: t.accentText }}>{props.tag}</Text>
                <Text style={{ ...nameStyle, fontSize: 23, letterSpacing: 0.4 }}>{props.name}</Text>
                <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
              </View>
            </View>
          </View>
        );
      case "cricket":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1.5, borderColor: t.accent, borderRadius: 12, padding: 10, minHeight: 196, gap: 8, alignItems: "center" }}>
            <Text style={{ fontFamily: font, color: t.accentText, fontSize: 19, fontStyle: "italic", fontWeight: "700" }}>{props.name}</Text>
            <View style={{ height: 98, width: "100%", borderWidth: 1, borderColor: t.border, borderRadius: 8, overflow: "hidden", backgroundColor: t.surface }}>{motif}</View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", width: "100%" }}>
              <Text style={{ fontSize: 10.5, color: t.muted }}>{props.liftLabel}</Text>
              <Text style={{ fontSize: 10.5, color: t.accentText, fontWeight: "700" }}>{t.num}</Text>
            </View>
          </View>
        );
      case "basketball":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 108, backgroundColor: t.surface, padding: 4 }}>{motif}</View>
            <View style={{ backgroundColor: t.accent, padding: 10 }}>
              <Text style={{ fontSize: 9, fontWeight: "800", letterSpacing: 0.7, color: "#120E0B", opacity: 0.85 }}>{props.tag}</Text>
              <Text style={{ fontFamily: font, fontSize: 17, color: "#120E0B", marginTop: 2 }}>{props.name}</Text>
              <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#120E0B", marginTop: 2 }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "tennis":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderTopWidth: 3, borderTopColor: t.secondary, borderRadius: 12, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 104, backgroundColor: t.surface, borderBottomWidth: 1, borderColor: t.border }}>{motif}</View>
            <View style={{ padding: 10, alignItems: "center", gap: 2 }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.secondary }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 20 }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "volleyball":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 14, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 108 }}>{motif}</View>
            <View style={{ padding: 10, gap: 2 }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.secondary }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 16, textTransform: "uppercase" }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "table_tennis":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1.5, borderColor: t.secondary, minHeight: 196 }}>
            <View style={{ backgroundColor: t.secondary, paddingHorizontal: 8, paddingVertical: 4, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 10, fontWeight: "700", color: "#091418" }}>[06]</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 10, fontWeight: "700", color: "#091418" }}>{props.liftLabel}</Text>
            </View>
            <View style={{ height: 98 }}>{motif}</View>
            <View style={{ padding: 10, gap: 2 }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 16 }}>{props.name}</Text>
            </View>
          </View>
        );
      case "badminton":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 22, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 106 }}>{motif}</View>
            <View style={{ padding: 10, gap: 2 }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 17 }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "running":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 12, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 106, backgroundColor: t.surface }}>{motif}</View>
            <View style={{ padding: 10, gap: 2, borderTopWidth: 2, borderColor: t.accent }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.secondary }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 20 }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "swimming":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1.5, borderColor: t.accent, borderRadius: 14, padding: 5, minHeight: 196 }}>
            <View style={{ flex: 1, borderWidth: 1, borderColor: t.border, borderRadius: 10, overflow: "hidden" }}>
              <View style={{ height: 98 }}>{motif}</View>
              <View style={{ padding: 10, gap: 2 }}>
                <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText }}>{props.tag}</Text>
                <Text style={{ ...nameStyle, fontSize: 14.5 }}>{props.name}</Text>
                <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
              </View>
            </View>
          </View>
        );
      case "cycling":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 8, overflow: "hidden", minHeight: 196 }}>
            <View style={{ backgroundColor: t.accent, paddingHorizontal: 9, paddingVertical: 5, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 10, fontWeight: "800", color: "#10110D" }}>{tr("sport.ui.watts")}</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 10, fontWeight: "800", color: "#10110D" }}>{props.liftLabel}</Text>
            </View>
            <View style={{ height: 102 }}>{motif}</View>
            <View style={{ padding: 10 }}>
              <Text style={{ ...nameStyle, fontSize: 15 }}>{props.name}</Text>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText, marginTop: 2 }}>{props.tag}</Text>
            </View>
          </View>
        );
      case "boxing":
        return (
          <View style={{ flexDirection: "row", backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 6, overflow: "hidden", minHeight: 196 }}>
            <View style={{ width: 24, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 10, fontWeight: "800", color: "#120C0D", transform: [{ rotate: "-90deg" }], width: 48, textAlign: "center" }}>{tr("sport.ui.ring")}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ height: 102, backgroundColor: t.surface }}>{motif}</View>
              <View style={{ padding: 10 }}>
                <Text style={{ ...nameStyle, fontSize: 19 }}>{props.name}</Text>
                <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
              </View>
            </View>
          </View>
        );
      case "mma":
        return (
          <View style={{ backgroundColor: t.accent, padding: 1.5, minHeight: 196 }}>
            <View style={{ flex: 1, backgroundColor: t.bg, overflow: "hidden" }}>
              <View style={{ height: 104 }}>{motif}</View>
              <View style={{ padding: 10, alignItems: "center", gap: 2 }}>
                <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText }}>{props.tag}</Text>
                <Text style={{ ...nameStyle, fontSize: 22, letterSpacing: 1 }}>{props.name}</Text>
                <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
              </View>
            </View>
          </View>
        );
      case "handball":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 12, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 106, backgroundColor: t.surface }}>{motif}</View>
            <View style={{ padding: 10, gap: 2, borderTopWidth: 1, borderStyle: "dashed", borderColor: t.secondary }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 17 }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "padel":
        return (
          <View style={{ backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.secondary, borderRadius: 16, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 106 }}>{motif}</View>
            <View style={{ padding: 10, gap: 2 }}>
              <Text style={{ fontSize: 9, fontWeight: "700", color: t.accentText }}>{props.tag}</Text>
              <Text style={{ ...nameStyle, fontSize: 19 }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
      case "squash":
        return (
          <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderTopWidth: 3, borderTopColor: t.secondary, borderRadius: 4, overflow: "hidden", minHeight: 196 }}>
            <View style={{ height: 104 }}>{motif}</View>
            <View style={{ padding: 10 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 9, fontWeight: "700", color: t.secondary }}>{props.tag}</Text>
                <View style={{ flexDirection: "row", gap: 3 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.accent }} />
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.accent }} />
                </View>
              </View>
              <Text style={{ ...nameStyle, fontSize: 14, marginTop: 4 }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "600", color: t.muted }}>{props.liftLabel}</Text>
            </View>
          </View>
        );
    }
  })();

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${props.name}, ${props.tag}, ${props.liftLabel}`} onPress={props.onPress} style={{ flex: 1, minHeight: 196 }}>
      {body}
    </Pressable>
  );
}
