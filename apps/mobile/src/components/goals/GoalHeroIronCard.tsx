import React from "react";
import { View } from "react-native";
import type { PaceStatus } from "@gain/engine";
import { useI18n } from "../../i18n";
import { e1rmText } from "../../logic/loadText";
import { formatDay } from "../../logic/dateText";
import { isolateLtr, isolateParam } from "../../i18n/format";
import { goalHeroModel } from "../../logic/goalHero";
import type { Unit } from "../../logic/units";
import { space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";

export interface GoalHeroIronCardProps {
  exerciseName: string;
  currentE1rm: number | null;
  targetE1rm: number;
  unit: Unit;
  projectedDate?: string | null;
  paceStatus?: PaceStatus | null;
  ratePerExposure?: number | null;
  exposuresLeft?: number | null;
}

/** Estimated strength, not physical plates: goals can target machines, dumbbells or assisted lifts too. */
export function GoalHeroIronCard({ exerciseName, currentE1rm, targetE1rm, unit, projectedDate, paceStatus }: GoalHeroIronCardProps) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const fmt = (kg: number) => e1rmText(kg, lang, unit);
  const model = goalHeroModel(currentE1rm, targetE1rm);
  return (
    <View style={{ gap: space.md, paddingVertical: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: p.border }}>
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{isolateParam(exerciseName)}</AppText>
      <View style={{ gap: space.xs }}>
        <AppText style={{ color: p.muted }}>{t("goals.hero.target")}</AppText>
        <AppText style={{ fontSize: ty.load, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{fmt(targetE1rm)}</AppText>
      </View>
      {model.kind === "progress" ? (
        <>
          <View style={{ gap: space.xs }}>
            <AppText style={{ color: p.muted }}>{t("goals.hero.current")}</AppText>
            <AppText style={{ fontSize: ty.section, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{fmt(currentE1rm!)}</AppText>
          </View>
          <AppText style={{ fontWeight: "600", color: p.accent }}>{t("goals.progressPercent", { percent: isolateLtr(String(model.percent)) })}</AppText>
          <View accessible accessibilityRole="progressbar" accessibilityLabel={t("goals.hero.target")} accessibilityValue={{ min: 0, max: 100, now: model.percent }} style={{ height: 8, backgroundColor: p.border, borderRadius: 4, overflow: "hidden" }}>
            <View style={{ height: "100%", width: `${model.percent}%`, backgroundColor: p.accent, borderRadius: 4 }} />
          </View>
          <AppText style={{ color: p.muted }}>{model.deltaKg > 0 ? t("goals.deltaEarn", { delta: fmt(model.deltaKg) }) : t("goals.milestoneReached")}</AppText>
          {projectedDate ? <AppText style={{ color: p.muted }}>{t("goals.projectedDate", { date: formatDay(projectedDate, lang) })}</AppText> : null}
        </>
      ) : (
        <AppText style={{ color: p.muted }}>{t("goals.hero.noData", { exercise: isolateParam(exerciseName) })}</AppText>
      )}
      {paceStatus ? <AppText style={{ color: p.muted }}>{t(`pace.status.${paceStatus}`)}</AppText> : null}
    </View>
  );
}
