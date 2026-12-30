import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { calculatePlates, platesOf, type GymLoadSpec } from "@gain/engine";
import { useI18n } from "../i18n";
import { formatLoad, isolateLtr } from "../i18n/format";
import { parseNumber } from "../logic/gymInput";
import { kgToUnit, unitToKgKnown } from "../logic/units";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, Chip, Field, Notice, SegmentedTabs } from "../ui";
import { BarArt } from "./today/BarArt";
import { haptics } from "../haptics";

export interface BarbellPlateStudioProps { spec: GymLoadSpec | null | undefined }
const BARS = [
  { id: "mens", kg: 20, labelKey: "plates.bar.mens" as const },
  { id: "womens", kg: 15, labelKey: "plates.bar.womens" as const },
  { id: "power", kg: 25, labelKey: "plates.bar.power" as const },
  { id: "ez", kg: 10, labelKey: "plates.bar.ez" as const },
];
// Bound the calculator's allocation for impossible inputs. This is a calculator limit, not a training target.
const MAX_TARGET_KG = 2000;

export function BarbellPlateStudio({ spec }: BarbellPlateStudioProps) {
  const { t, lang, unit, unitText } = useI18n();
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale >= 1.3;
  const [mode, setMode] = useState<"target" | "tally">("target");
  const [barKg, setBarKg] = useState(spec?.min ?? 20);
  const [targetInput, setTargetInput] = useState("100");
  const [tallyPlates, setTallyPlates] = useState<number[]>([]);
  const targetSpec: GymLoadSpec = { ...spec, equipment: "barbell", min: barKg, increment: spec?.increment ?? 2.5 };
  const denominations = platesOf(targetSpec).filter(n => Number.isFinite(n) && n > 0 && n <= MAX_TARGET_KG).sort((a, b) => b - a);
  const parsedTarget = parseNumber(targetInput);
  const targetKg = parsedTarget === null ? null : unitToKgKnown(parsedTarget, unit, [barKg]);
  const valid = targetKg !== null && Number.isFinite(targetKg) && targetKg >= barKg && targetKg <= MAX_TARGET_KG;
  const targetCalc = mode === "target" && valid ? calculatePlates(targetKg, barKg, denominations) : null;
  const tallyTotalKg = barKg + 2 * tallyPlates.reduce((acc, plate) => acc + plate, 0);
  const activePerSide = mode === "target" ? targetCalc?.perSide ?? [] : tallyPlates;
  const activeTotal = mode === "target" ? targetCalc?.load ?? null : tallyTotalKg;
  const steps = unit === "lb" ? [-10, -5, 5, 10] : [-10, -2.5, 2.5, 10];
  const adjustTarget = (delta: number) => {
    haptics.selection();
    const current = parsedTarget !== null && Number.isFinite(parsedTarget) ? parsedTarget : kgToUnit(barKg, unit);
    const next = Math.max(kgToUnit(barKg, unit), Math.min(kgToUnit(MAX_TARGET_KG, unit), current + delta));
    setTargetInput(String(Math.round(next * 1000) / 1000));
  };
  const chooseBar = (kg: number) => { if (kg !== barKg) { haptics.selection(); setBarKg(kg); } };

  return (
    <View style={{ gap: space.md }}>
      <SegmentedTabs value={mode} options={[{ value: "target", label: t("plates.mode.target") }, { value: "tally", label: t("plates.mode.tally") }]} onChange={setMode} />
      <View style={{ paddingVertical: space.md, borderBottomWidth: 1, borderColor: p.border, gap: space.sm }}>
        <AppText style={{ fontSize: ty.caption, fontWeight: "600", color: p.muted }}>{t("plates.totalWeight")}</AppText>
        <AppText accessibilityLiveRegion="polite" style={{ fontSize: 36, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{activeTotal === null ? "—" : formatLoad(activeTotal, lang, unit)}</AppText>
        {activeTotal !== null ? <>
          <BarArt perSide={activePerSide} unit={unit} height={105} width="100%" />
          <AppText style={{ color: p.muted }}>{activePerSide.length === 0 ? t("plates.bar") : t("plates.each", { plates: activePerSide.map(k => formatLoad(k, lang, unit)).join(" + ") })}</AppText>
          {targetCalc && !targetCalc.exact ? <Notice kind="warn">{t("plates.closest", { load: formatLoad(targetCalc.load, lang, unit) })}</Notice> : null}
        </> : null}
      </View>
      <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("plates.barWeight", { weight: formatLoad(barKg, lang, unit) })}</AppText>
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        {spec?.min !== undefined && !BARS.some(b => b.kg === spec.min) ? <Chip radio label={t("plates.gymBar", { weight: formatLoad(spec.min, lang, unit) })} selected={barKg === spec.min} onPress={() => chooseBar(spec.min!)} /> : null}
        {BARS.map(b => <Chip key={b.id} radio label={t(b.labelKey, { weight: formatLoad(b.kg, lang, unit) })} selected={barKg === b.kg} onPress={() => chooseBar(b.kg)} />)}
      </View>
      {mode === "target" ? (
        <View style={{ gap: space.sm, borderTopWidth: 1, borderColor: p.border, paddingTop: space.md }}>
          <Field label={t("plates.load")} value={targetInput} onChangeText={setTargetInput} numeric hint={unitText} error={!valid ? t("plates.invalid", { min: formatLoad(barKg, lang, unit), max: formatLoad(MAX_TARGET_KG, lang, unit) }) : undefined} />
          <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
            {steps.map(delta => <Chip key={delta} label={isolateLtr(`${delta > 0 ? "+" : ""}${delta}`) + " " + unitText} onPress={() => adjustTarget(delta)} />)}
          </View>
        </View>
      ) : (
        <View style={{ gap: space.md, borderTopWidth: 1, borderColor: p.border, paddingTop: space.md }}>
          <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("gyms.platePalette.title")}</AppText>
          {denominations.length === 0 ? <AppText style={{ color: p.muted }}>{t("plates.noPlates")}</AppText> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            {denominations.map(kg => <Chip key={kg} label={t("plates.pair", { weight: formatLoad(kg, lang, unit) })} onPress={() => { haptics.selection(); setTallyPlates(cur => [...cur, kg]); }} />)}
          </View>
          <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm }}>
            <View style={{ flex: 1 }}><BigButton variant="secondary" label={t("plates.stripOuter")} disabled={!tallyPlates.length} onPress={() => setTallyPlates(cur => cur.slice(0, -1))} /></View>
            <View style={{ flex: 1 }}><BigButton variant="secondary" label={t("plates.clearBar")} disabled={!tallyPlates.length} onPress={() => setTallyPlates([])} /></View>
          </View>
        </View>
      )}
    </View>
  );
}
