import { useNavigation } from "@react-navigation/native";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { AthleteTile } from "../components/inspired/AthleteTile";
import { MidnightClouds } from "../components/inspired/MidnightClouds";
import { useI18n } from "../i18n";
import { INSPIRED_SPLITS } from "../logic/inspiredSplitCopy";

/** Midnight-cloud athletes list. Each unique tile opens that athlete's designed page. */
export function InspiredAthletesScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<{ goBack: () => void; navigate: (n: "InspiredAthlete", params: { splitId: string }) => void }>();
  const rows: (typeof INSPIRED_SPLITS)[] = [];
  for (let i = 0; i < INSPIRED_SPLITS.length; i += 2) rows.push(INSPIRED_SPLITS.slice(i, i + 2));
  return (
    <View style={{ flex: 1, backgroundColor: "#08101E" }}>
      <MidnightClouds />
      <View style={{ paddingTop: insets.top, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, minHeight: 54 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("prog.switch.title")} onPress={() => nav.goBack()} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
            <Icon name="chevron" color="#F2F7FF" size={22} back />
          </Pressable>
          <Text style={{ color: "#A8BFE2", fontSize: 14, fontWeight: "500" }}>{t("prog.switch.title")}</Text>
        </View>
        <View style={{ backgroundColor: "rgba(18,35,65,0.72)", borderWidth: 1, borderColor: "rgba(160,198,255,0.24)", borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, marginEnd: 6 }}>
          <Text style={{ color: "#CFE2FF", fontSize: 12, fontWeight: "600" }}>{t("insp.count", { n: INSPIRED_SPLITS.length })}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + insets.bottom, gap: 14 }}>
        <Text style={{ fontFamily: "ElMessiri_Bold", fontSize: 28, lineHeight: 34, color: "#F4F8FF" }}>{t("insp.section")}</Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: "#A8BFE2" }}>{t("insp.intro")}</Text>
        <View style={{ gap: 12 }}>
          {rows.map((pair, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}>
              {pair.map((s) => (
                <AthleteTile key={s.id} split={s} onPress={() => nav.navigate("InspiredAthlete", { splitId: s.id })} />
              ))}
              {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
