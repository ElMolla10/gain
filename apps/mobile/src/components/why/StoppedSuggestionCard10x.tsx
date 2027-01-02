import React from "react";
import { StyleSheet, View } from "react-native";
import { REJECTION_THRESHOLD } from "@gain/engine";
import type { StoppedSuggestion } from "../../db/rejectionRepo";
import { useI18n } from "../../i18n";
import { exerciseLabels } from "../../i18n/format";
import { formatDay } from "../../logic/dateText";
import { jumpKindText } from "../../logic/jumpText";
import { space, usePalette } from "../../theme";
import { AppText, BigButton, InlineStatus } from "../../ui";

interface StoppedSuggestionCard10xProps {
  item: StoppedSuggestion;
  disabled?: boolean;
  onBringBack: () => Promise<void> | void;
}

export function StoppedSuggestionCard10x({ item: it, onBringBack, disabled = false }: StoppedSuggestionCard10xProps) {
  const { t, lang, unit } = useI18n();
  const p = usePalette();

  const lastDateIso = formatDay(it.lastRejectedAt, lang);

  return (
    <View style={[styles.card, { borderTopWidth: 1, borderColor: p.border }]}>
      {/* Top row: Exercise Name & Status */}
      <View style={styles.headerRow}>
        <AppText style={[styles.exerciseName, { color: p.text }]} accessibilityRole="header">
          {exerciseLabels(it, lang).primary}
        </AppText>
        <InlineStatus
          kind={it.blocked ? "warn" : "info"}
          text={it.blocked ? t("stop.stopped") : t("stop.counting", { count: it.count, max: REJECTION_THRESHOLD })}
        />
      </View>

      <AppText style={{ color: p.muted }}>{it.gymName} · {t(`setup.${it.setup}` as never)}</AppText>
      {/* Jump Kind Title */}
      <View style={[styles.jumpKindBox, { backgroundColor: p.card, borderColor: p.border }]}>
        <AppText style={[styles.jumpKindText, { color: p.text }]}>
          {jumpKindText(it.jumpKind, unit, t as never)}
        </AppText>
      </View>

      {/* Rejection date & autonomy info */}
      <View style={styles.infoRow}>
        <AppText style={[styles.dateText, { color: p.muted }]}>
          {t("stop.last", { date: lastDateIso })}
        </AppText>
      </View>

      {/* Restore Button */}
      <BigButton label={t("stop.bringBack")} variant="secondary" disabled={disabled} onPress={onBringBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: space.md,
    gap: space.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: space.xs,
  },
  exerciseName: {
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
  },
  jumpKindBox: {
    paddingVertical: space.xs,
  },
  jumpKindText: {
    fontSize: 17,
    fontWeight: "700",
  },
  infoRow: {
    paddingVertical: 2,
  },
  dateText: {
    fontSize: 13,
  },
});
