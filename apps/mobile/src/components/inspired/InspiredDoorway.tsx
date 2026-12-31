import { usePrivateEdition } from "../../edition/edition";
import { usePalette } from "../../theme";
import React from "react";
import { Pressable, View } from "react-native";
import { useI18n } from "../../i18n";
import { INSPIRED_SPLITS } from "../../logic/inspiredSplitCopy";
import { AppText } from "../../ui";
import { MidnightClouds } from "./MidnightClouds";

/** Midnight-cloud doorway on the Plan tab. Opens the designed athletes list. */
export function InspiredDoorway({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  const edition = usePrivateEdition();
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("insp.section")}
      onPress={onPress}
      style={{ minHeight: 88, borderRadius: 16, overflow: "hidden", backgroundColor: "#08101E", ...(edition ? { backgroundColor: p.card, borderWidth: 1, borderColor: p.border } : {}) }}
    >
      {edition ? null : <MidnightClouds />}
      <View style={{ padding: 16, gap: 4 }}>
        <AppText style={{ color: edition ? p.text : "#F4F8FF", fontSize: 20, fontWeight: "700" }}>{t("insp.section")}</AppText>
        <AppText style={{ color: edition ? p.muted : "#A8BFE2" }}>{t("insp.count", { n: INSPIRED_SPLITS.length })}</AppText>
      </View>
    </Pressable>
  );
}
