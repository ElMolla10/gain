import React, { useMemo } from "react";
import { View, useWindowDimensions } from "react-native";
import { isTrustedWorkingSet } from "@gain/engine";
import { useI18n } from "../../i18n";
import { setText, tonnageInUnit } from "../../logic/loadText";
import { formatDay, formatNumber } from "../../logic/dateText";
import { exerciseLabels, isolateLtr } from "../../i18n/format";
import { sessionMinutes } from "../../logic/historyRows";
import { unitLabel, type Unit } from "../../logic/units";
import { space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";
import type { SessionDetail } from "../../db/historyRepo";
import type { SessionSummary } from "../../db/finishRepo";
import { personalBestExercises } from "../../logic/workoutRecap";

export interface SessionPostMortemHeroProps {
  detail: SessionDetail;
  summary: SessionSummary | null;
  unit: Unit;
}

/** Read-only session scorecard: the same trusted, rep-based volume as the finish recap.
 * History has no historical plate inventory, so show the recorded load, not a hypothetical bar. */
export function SessionPostMortemHero({ detail, summary, unit }: SessionPostMortemHeroProps) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.3;
  const metrics = useMemo(() => {
    let totalKg = 0, workSets = 0, warmups = 0;
    let apexSet: { load: number; reps: number; name: string } | null = null;
    const distribution: { id: string; name: string; kg: number }[] = [];
    for (const ex of detail.exercises) {
      let kg = 0;
      const name = exerciseLabels(ex, lang).primary;
      for (const s of ex.sets) {
        if (s.warmup) { warmups++; continue; }
        if (!isTrustedWorkingSet(s)) continue;
        workSets++;
        if (ex.measure !== "reps") continue;
        kg += s.load * s.reps;
        if (s.load > 0 && (!apexSet || s.load > apexSet.load)) apexSet = { load: s.load, reps: s.reps, name };
      }
      totalKg += kg;
      if (kg > 0) distribution.push({ id: ex.exerciseId, name, kg });
    }
    return { totalKg, workSets, warmups, apexSet, distribution: distribution.sort((a,b) => b.kg-a.kg) };
  }, [detail, lang]);
  const duration = sessionMinutes(detail.startedAt, detail.finishedAt, detail.imported, detail.pausedMs);
  const count = (n: number) => isolateLtr(formatNumber(n, lang));
  const volume = count(tonnageInUnit(metrics.totalKg, unit));
  const prs = summary ? personalBestExercises(summary).length : null;
  const tiles = [
    { value: count(metrics.workSets), label: t("history.postmortem.workSets"), note: metrics.warmups ? t("history.postmortem.warmups", { n: count(metrics.warmups) }) : undefined },
    ...(prs === null ? [] : [{ value: count(prs), label: t("history.postmortem.prs"), note: undefined }]),
  ];
  return (
    <View style={{ gap: space.md }}>
      <AppText style={{ color: p.muted, fontSize: ty.label }}>
        {[detail.gymName, formatDay(detail.finishedAt, lang), duration === null ? null : t("history.postmortem.duration", { min: count(duration) })].filter(Boolean).join(" · ")}
      </AppText>
      <View style={{ gap: space.xs }}>
        <AppText accessibilityRole="header" style={{ color: p.muted, fontSize: ty.label, fontWeight: "600" }}>{t("history.postmortem.tonnage")}</AppText>
        <AppText style={{ fontSize: ty.display, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{volume}</AppText>
        <AppText style={{ color: p.muted, fontSize: ty.label }}>{unitLabel(unit, lang)} · {t("history.postmortem.volumeScope")}</AppText>
      </View>
      <View style={{ flexDirection: stacked ? "column" : "row", gap: space.md, borderTopWidth: 1, borderColor: p.border, paddingTop: space.sm }}>
        {tiles.map(tile => <View key={tile.label} style={{ flex: stacked ? undefined : 1, gap: space.xs }}>
          <AppText style={{ fontSize: ty.title, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{tile.value}</AppText>
          <AppText style={{ color: p.muted, fontSize: ty.label }}>{tile.label}</AppText>
          {tile.note ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{tile.note}</AppText> : null}
        </View>)}
      </View>
      {metrics.apexSet ? <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.xs }}>
        <AppText style={{ color: p.muted, fontSize: ty.label, fontWeight: "600" }}>{t("history.postmortem.apexLift")}</AppText>
        <AppText style={{ fontSize: ty.section, fontWeight: "600" }}>{metrics.apexSet.name}</AppText>
        <AppText style={{ fontSize: ty.title, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{setText(metrics.apexSet.load, metrics.apexSet.reps, lang, unit)}</AppText>
      </View> : null}
      {metrics.distribution.length > 1 ? <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
        <AppText accessibilityRole="header" style={{ fontSize: ty.label, fontWeight: "600" }}>{t("history.postmortem.tonnageDist")}</AppText>
        {metrics.distribution.map(d => {
          const percent = 100 * d.kg / metrics.totalKg;
          return <View key={d.id} style={{ gap: space.xs }}>
            <AppText style={{ color: p.muted, fontSize: ty.label }}>{d.name} · {isolateLtr(formatNumber(percent, lang, 1) + "%")}</AppText>
            <View accessible={false} style={{ height: 4, backgroundColor: p.border }}>
              <View style={{ backgroundColor: p.accent, height: 4, width: `${percent}%` }} />
            </View>
          </View>;
        })}
      </View> : null}
    </View>
  );
}
