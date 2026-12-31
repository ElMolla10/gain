import { usePrivateEdition } from "../edition/edition";
import { usePalette } from "../theme";
import { useNavigation } from "@react-navigation/native";
import React from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { AthleteTile } from "../components/inspired/AthleteTile";
import { MidnightClouds } from "../components/inspired/MidnightClouds";
import { useI18n } from "../i18n";
import { INSPIRED_SPLITS } from "../logic/inspiredSplitCopy";

/** Midnight-cloud athletes list. Each unique tile opens that athlete's designed page. */
export function InspiredAthletesScreen() {
  const { t } = useI18n();
  const edition = usePrivateEdition();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<{ goBack: () => void; navigate: (n: "InspiredAthlete", params: { splitId: string }) => void }>();
  const { width, fontScale } = useWindowDimensions();
  const columns = edition ? 1 : width < 350 || fontScale >= 1.3 ? 1 : 2;
  const rows: (typeof INSPIRED_SPLITS)[] = [];
  for (let i = 0; i < INSPIRED_SPLITS.length; i += columns) rows.push(INSPIRED_SPLITS.slice(i, i + columns));
  return (
    <View style={{ flex: 1, backgroundColor: edition ? p.bg : "#08101E" }}>
      {edition ? null : <MidnightClouds />}
      <View style={{ paddingTop: insets.top, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", paddingHorizontal: 12, minHeight: 54 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("prog.title")} onPress={() => nav.goBack()} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
            <Icon name="chevron" color={edition ? p.text : "#F2F7FF"} size={22} back />
          </Pressable>
          <Text style={{ color: (edition ? p.muted : "#A8BFE2"), fontSize: 14, fontWeight: "500" }}>{t("prog.title")}</Text>
        </View>
        <View style={{ backgroundColor: (edition ? p.tint : "rgba(18,35,65,0.72)"), borderWidth: 1, borderColor: (edition ? p.border : "rgba(160,198,255,0.24)"), borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, marginEnd: 6 }}>
          <Text style={{ color: (edition ? p.accent : "#CFE2FF"), fontSize: 12, fontWeight: "600" }}>{t("insp.count", { n: INSPIRED_SPLITS.length })}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + insets.bottom, gap: 14 }}>
        <Text style={{ fontFamily: "ElMessiri_Bold", fontSize: 28, lineHeight: 38, color: (edition ? p.text : "#F4F8FF") }}>{t("insp.section")}</Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: (edition ? p.muted : "#A8BFE2") }}>{t("insp.intro")}</Text>
        <View style={{ gap: 12 }}>
          {rows.map((pair, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}>
              {pair.map((s) => (
                <AthleteTile key={s.id} split={s} onPress={() => nav.navigate("InspiredAthlete", { splitId: s.id })} />
              ))}
              {columns === 2 && pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
