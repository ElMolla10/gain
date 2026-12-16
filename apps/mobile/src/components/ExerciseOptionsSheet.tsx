import React from "react";
import { Pressable, View } from "react-native";
import { radius, space, type as ty, useLogPalette } from "../theme";
import { AppText, Sheet } from "../ui";
import { useSheetAction } from "../hooks/useSheetAction";
import { Icon, type IconName } from "./Icon";

export interface ExerciseOptionsLabels {
  replace: string;
  rest: string;
  notes: string;
  remove: string;
}

/**
 * The ⋮ menu of one exercise in the logger: four everyday rows (Replace, Rest timer, Notes, Remove) plus "Loads · kg" when the exercise has editable loads and "Add warm-ups" (or "Remove warm-ups") when warm-ups can be added, each with an accent icon tile, a label
 * and, where it has one, its current value. Remove is last and red. Two quiet text links sit under the rows for things that are not
 * everyday actions (superset, and the pain / dizziness safety path, which stays one tap away). Rows hand off only after the sheet is gone.
 */
export function ExerciseOptionsSheet(props: {
  visible: boolean;
  title: string;
  labels: ExerciseOptionsLabels;
  restValue: string;
  /** Short value shown on the Notes row when there is a note. */
  noteValue?: string;
  onClose: () => void;
  onReplace: () => void;
  onRest: () => void;
  onNotes: () => void;
  onRemove: () => void;
  /** Quiet links under the rows. */
  links: { label: string; onPress: () => void }[];
  /** "Loads · kg": opens the exercise's loads sheet. Absent when this exercise has no editable loads. */
  loads?: { label: string; onPress: () => void };
  /** "Add warm-ups" / "Remove warm-ups". Absent when this exercise has no warm-ups to offer and none are showing. */
  warmups?: { label: string; onPress: () => void };
}) {
  const p = useLogPalette();
  const action = useSheetAction(props.visible, props.onClose);
  const row = (icon: IconName, label: string, onPress: () => void, o: { value?: string; chevron?: boolean; danger?: boolean } = {}) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={o.value ? `${label}, ${o.value}` : label}
      onPress={() => action.dismissThen(onPress)}
      style={({ pressed }) => ({ minHeight: 60, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, borderRadius: radius.card, backgroundColor: pressed ? p.field : "transparent" })}
    >
      <View style={{ width: 40, height: 40, borderRadius: radius.button, alignItems: "center", justifyContent: "center", backgroundColor: o.danger ? "transparent" : p.field }}>
        <Icon name={icon} color={o.danger ? p.danger : p.accent} size={22} />
      </View>
      <AppText style={{ flex: 1, fontSize: 17, fontWeight: "600", color: o.danger ? p.danger : p.text }}>{label}</AppText>
      {o.value ? <AppText style={{ color: p.muted, fontSize: ty.label, fontVariant: ["tabular-nums"] }}>{o.value}</AppText> : null}
      {o.chevron ? <Icon name="chevron" color={p.muted} size={18} mirror /> : null}
    </Pressable>
  );
  return (
    <Sheet
      visible={props.visible}
      title={props.title}
      onClose={props.onClose}
      onDismiss={action.onDismiss}
      footer={props.links.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: space.lg }}>
          {props.links.map((l) => (
            <Pressable key={l.label} accessibilityRole="button" accessibilityLabel={l.label} onPress={() => action.dismissThen(l.onPress)} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: space.xs }}>
              <AppText style={{ color: p.muted, fontSize: ty.label, textDecorationLine: "underline" }}>{l.label}</AppText>
            </Pressable>
          ))}
        </View>
      ) : undefined}
    >
      <View style={{ gap: 2 }}>
        {row("swap", props.labels.replace, props.onReplace, { chevron: true })}
        {row("timer", props.labels.rest, props.onRest, { value: props.restValue })}
        {row("edit", props.labels.notes, props.onNotes, { value: props.noteValue, chevron: !props.noteValue })}
        {props.loads ? row("dumbbell", props.loads.label, props.loads.onPress, { chevron: true }) : null}
        {props.warmups ? row("layers", props.warmups.label, props.warmups.onPress) : null}
        <View style={{ height: 1, backgroundColor: p.line, marginVertical: space.xs }} />
        {row("trash", props.labels.remove, props.onRemove, { danger: true })}
      </View>
    </Sheet>
  );
}
