import React, { useState } from "react";
import { Modal, Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../i18n";
import { MAX_SETS, updateExercise, type DraftDay } from "../logic/programmeDraft";
import { applyStyleToDay, parseTrainingStyle, type TrainingStyle } from "../logic/trainingStyle";
import { space, type as ty, usePalette } from "../theme";
import { adjustKeyboardInsets } from "../numberPad";
import { AppText, BigButton, Chip, IconButton, Stepper, useReducedMotion } from "../ui";

/** One workout's style and working-set counts. Cancel discards edits; Done updates the program draft. */
export function WorkoutSettingsModal(props: {
  day: DraftDay;
  nameOf: (id: string) => string;
  programmeStyle?: TrainingStyle | null;
  measureOf?: (id: string) => "reps" | "time" | "distance";
  onCancel: () => void;
  onDone: (day: DraftDay) => void;
}) {
  const { t } = useI18n();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const inlineFooter = fontScale > 1.3;
  const [day, setDay] = useState(() => props.day);
  const measureOf = props.measureOf ?? (() => "reps" as const);
  const selected = parseTrainingStyle(day.trainingStyle) ?? parseTrainingStyle(props.programmeStyle);
  const choose = (style: TrainingStyle) => setDay((current) => parseTrainingStyle(current.trainingStyle) === style ? current : applyStyleToDay({ ...current, trainingStyle: style }, style, measureOf));
  const totalSets = day.exercises.reduce((sum, ex) => sum + ex.sets, 0);
  const footer = <BigButton label={t("prog.reorder.done")} onPress={() => props.onDone(day)} />;
  return (
    <Modal visible animationType={reduced ? "none" : "slide"} onRequestClose={props.onCancel} {...(Platform.OS === "ios" ? { presentationStyle: "pageSheet" as const, allowSwipeDismissal: true } : {})}>
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: Platform.OS === "ios" ? 0 : insets.top }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingStart: space.lg, paddingEnd: space.xs, gap: space.sm, borderBottomWidth: 1, borderColor: p.border }}>
          <AppText accessibilityRole="header" style={{ flex: 1, fontSize: ty.section, fontWeight: "600" }}>{t("prog.workout.settings", { workout: day.name })}</AppText>
          <IconButton icon="close" label={t("prog.reorder.cancel")} onPress={props.onCancel} />
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.lg + (inlineFooter ? insets.bottom : 0), gap: space.lg }} keyboardShouldPersistTaps="never" automaticallyAdjustKeyboardInsets={adjustKeyboardInsets}>
          <View style={{ gap: space.sm }}>
            <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("prog.style.label")}</AppText>
            <View style={{ gap: space.sm, flexDirection: width < 360 || fontScale > 1.3 ? "column" : "row", flexWrap: "wrap" }}>
              <Chip radio label={t("single.style.volume")} selected={selected === "volume"} onPress={() => choose("volume")} />
              <Chip radio label={t("single.style.intensity")} selected={selected === "intensity"} onPress={() => choose("intensity")} />
            </View>
            {props.programmeStyle && !parseTrainingStyle(day.trainingStyle) ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("prog.style.fromProgram")}</AppText> : null}
          </View>
          <View style={{ gap: space.sm }}>
            <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{t("prog.workout.totalSets", { n: totalSets })}</AppText>
            <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("prog.workout.setsHint")}</AppText>
          </View>
          <View>
            {day.exercises.map((exercise, i) => (
              <View key={exercise.exerciseId} style={{ borderTopWidth: 1, borderColor: p.border, paddingVertical: space.md }}>
                <Stepper stacked={width < 360 || fontScale > 1.3} label={`${props.nameOf(exercise.exerciseId)} · ${t("prog.ex.sets")}`} value={exercise.sets} min={1} max={MAX_SETS}
                  onChange={(sets) => setDay(current => updateExercise({ name: "", days: [current] }, 0, i, { sets }).days[0]!)} />
              </View>
            ))}
          </View>
          {inlineFooter ? footer : null}
        </ScrollView>
        {!inlineFooter ? <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: insets.bottom + space.md, borderTopWidth: 1, borderColor: p.border }}>
          {footer}
        </View> : null}
      </View>
    </Modal>
  );
}
