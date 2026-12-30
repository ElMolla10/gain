import React from "react";
import { View } from "react-native";
import type { BatchInfo, ImportPreview } from "../../db/importRepo";
import { useI18n } from "../../i18n";
import { isolateLtr } from "../../i18n/format";
import type { StringKey } from "../../i18n/strings";
import { formatDay } from "../../logic/dateText";
import { dateRange } from "../../logic/importFlow";
import { space, type as ty, usePalette } from "../../theme";
import { AppText, BigButton, InlineStatus } from "../../ui";

/** One preview, using triaged counts (planned workouts are never represented as finished history). */
export function ImportPreviewSummary({ preview, heaviestKg }: { preview: ImportPreview; heaviestKg: number | null }) {
  const { t, fmt, lang } = useI18n();
  const p = usePalette();
  const completed = preview.newWorkouts - preview.plannedWorkouts;
  const range = dateRange(preview.firstDate, preview.lastDate, lang);
  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderColor: p.border, paddingTop: space.lg }}>
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{t("import.preview.title")}</AppText>
      {preview.newWorkouts > 0 ? <>
        <View style={{ gap: space.sm }}>
          <AppText style={{ fontSize: ty.load, fontWeight: "600", fontVariant: ["tabular-nums"] }} ltr>{String(preview.newWorkouts)}</AppText>
          <AppText style={{ color: p.muted }}>{t("import.preview.newCount")}</AppText>
          <AppText>{t("import.preview.completed", { n: completed })}</AppText>
          {preview.plannedSplitName ? <AppText>{t("import.preview.split", { n: preview.plannedWorkouts, name: preview.plannedSplitName })}</AppText>
            : preview.plannedWorkouts > 0 ? <AppText>{t("import.preview.planned", { n: preview.plannedWorkouts })}</AppText> : null}
          <AppText style={{ color: p.muted }}>{t("import.preview.estimatedSets", { n: preview.newSets })}</AppText>
          {range ? <AppText style={{ color: p.muted }}>{t("import.preview.range", { range })}</AppText> : null}
          {heaviestKg !== null ? <AppText style={{ color: p.muted }}>{t("import.preview.heaviest", { load: fmt(heaviestKg) })}</AppText> : null}
        </View>
      </> : <AppText>{t("import.preview.nothing")}</AppText>}
      {preview.duplicateWorkouts > 0 ? <InlineStatus kind="info" text={t("import.preview.duplicates", { n: preview.duplicateWorkouts })} /> : null}
      {preview.emptyWorkouts > 0 ? <InlineStatus kind="info" text={t("import.preview.empty", { n: preview.emptyWorkouts })} /> : null}
      {preview.warnings.length > 0 ? <View style={{ gap: space.xs }}>
        <InlineStatus kind="warn" text={t("import.preview.warnings", { n: preview.warnings.length })} />
        <AppText selectable style={{ color: p.muted, fontSize: ty.label }}>{preview.warnings[0]}</AppText>
      </View> : null}
    </View>
  );
}

/** Earlier imports are distinct from the pending preview; undo always goes through the caller's confirmation. */
export function ImportBatchHero({ batches, onUndoBatch, busy }: { batches: BatchInfo[]; onUndoBatch: (batch: BatchInfo) => void; busy: boolean }) {
  const { t, lang } = useI18n();
  const p = usePalette();
  if (!batches.length) return null;
  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderColor: p.border, paddingTop: space.lg }}>
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{t("import.history.title")}</AppText>
      {batches.map(b => (
        <View key={b.id} style={{ gap: space.sm, borderBottomWidth: 1, borderColor: p.border, paddingBottom: space.md }}>
          <AppText style={{ fontWeight: "600" }}>{t("import.history.row", { source: t(`import.source.${b.source}` as StringKey), workouts: b.workouts, sets: b.sets })}</AppText>
          <AppText style={{ color: p.muted, fontSize: ty.label }}>{formatDay(b.createdAt, lang)}{b.fileName ? ` · ${isolateLtr(b.fileName)}` : ""}</AppText>
          <BigButton label={t("import.undo")} variant="danger" disabled={busy} onPress={() => onUndoBatch(b)} />
        </View>
      ))}
    </View>
  );
}
