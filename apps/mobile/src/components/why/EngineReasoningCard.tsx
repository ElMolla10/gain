import React from "react";
import { View } from "react-native";
import { useI18n } from "../../i18n";
import { space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";
import type { WhySection } from "../../logic/why";

/** Show the stored evidence verbatim rather than reclassifying a localized sentence. */
export function EngineReasoningCard({ sections }: { sections: WhySection[] }) {
  const { t } = useI18n();
  const p = usePalette();
  const sentence = sections.find(s => s.title === t("why.sentence"));
  const others = sections.filter(s => s.title !== t("why.sentence"));
  return (
    <View style={{ gap: space.lg }}>
      {sentence ? (
        <View style={{ gap: space.sm }}>
          <AppText accessibilityRole="header" style={{ fontSize: ty.label, color: p.muted, fontWeight: "600" }}>{t("why.verdict")}</AppText>
          {sentence.lines.map((line, i) => (
            <AppText key={i} style={i === 0 ? { fontSize: ty.section, fontWeight: "600" } : { color: p.muted }}>{line}</AppText>
          ))}
        </View>
      ) : null}
      {others.map(s => (
        <View key={s.title} style={{ gap: space.sm, borderTopWidth: 1, borderColor: p.border, paddingTop: space.md }}>
          <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{s.title}</AppText>
          {s.lines.map((line, i) => <AppText key={i}>{line}</AppText>)}
        </View>
      ))}
    </View>
  );
}
