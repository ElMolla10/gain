import React from "react";
import { Pressable, View } from "react-native";
import { useI18n } from "../../i18n";
import { INSPIRED_SPLITS } from "../../logic/inspiredSplitCopy";
import { AppText } from "../../ui";
import { MidnightClouds } from "./MidnightClouds";

/** Midnight-cloud doorway on Saved splits. Opens the designed athletes list. */
export function InspiredDoorway({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("insp.section")}
      onPress={onPress}
      style={{ minHeight: 88, borderRadius: 16, overflow: "hidden", backgroundColor: "#08101E" }}
    >
      <MidnightClouds />
      <View style={{ padding: 16, gap: 4 }}>
        <AppText style={{ color: "#F4F8FF", fontSize: 20, fontWeight: "700" }}>{t("insp.section")}</AppText>
        <AppText style={{ color: "#A8BFE2" }}>{t("insp.count", { n: INSPIRED_SPLITS.length })}</AppText>
      </View>
    </Pressable>
  );
}
