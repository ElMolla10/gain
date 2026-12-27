import React, { useState } from "react";
import { Pressable, View } from "react-native";
import type { LoggedSet } from "@gain/engine";
import type { Disp } from "../logic/workoutTypes";
import { useI18n } from "../i18n";
import { exerciseLabels, isolateLtr } from "../i18n/format";
import { unitLabel, weightText, type Unit } from "../logic/units";
import { isTimed, parseQuantityInput, setQuantity } from "../logic/quantity";
import { loadInputMode, previousForRow } from "../logic/currentSet";
import { beatLast } from "../logic/beatLast";
import { previousCellText } from "../logic/bidiText";
import { parseLoadInput, parseRepsInput } from "../logic/setInput";
import { effectiveOf, kindOf, rowCanLog, type SetRowDraft, type editRow } from "../logic/workoutRows";
import { isAutoWarmupPlaceholder } from "../logic/warmups";
import { pendingInputs, tickState } from "../logic/setRowState";
import { radius, space, type as ty, useLogPalette } from "../theme";
import { AppText } from "../ui";
import { Icon } from "./Icon";
import { CellInput } from "./LogParts";
import { haptics } from "../haptics";

export interface WorkoutSetRowProps {
  ex: Disp;
  row: SetRowDraft;
  label: string | number;
  workingIndex: number | null;
  lastSets: LoggedSet[] | null;
  current: boolean;
  stacked: boolean;
  busy: boolean;
  onSelect?: (key: string) => void;
  onPatch: (key: string, change: Parameters<typeof editRow>[2]) => void;
  onKind: (row: SetRowDraft) => void;
  onAskDelete: (row: SetRowDraft) => void;
  onDelete: (row: SetRowDraft) => void;
  onLog: (row: SetRowDraft) => void;
  onUntick: (row: SetRowDraft) => void;
  autoFocus?: boolean;
  focusNonce?: number;
  strengthPr?: boolean;
  /** Opens the reason for today's target. Given only when there is one: the Previous value then reads as tappable. Must be stable (memoised rows). */
  onWhy?: () => void;
  /** This exercise's own kg / lb choice; absent = the app-wide unit. The row always stores kilograms. */
  unit?: Unit;
}

/** Inputs and actions for one set. Persistence and draft state belong to the logger. */
export function WorkoutSetRow({ ex, row, label, workingIndex, lastSets, current, stacked, busy, onPatch, onKind, onDelete, onLog, onUntick, autoFocus, focusNonce, strengthPr = false, onSelect, onWhy, unit: unitOverride }: WorkoutSetRowProps) {
  const { t, lang, unit: appUnit } = useI18n();
  const unit = unitOverride ?? appUnit;
  const unitText = unitLabel(unit, lang);
  const p = useLogPalette();
  const labels = exerciseLabels(ex, lang);
  const timed = isTimed(ex.measure);
  const qUnits = { s: t("qty.s"), m: t("qty.m") };
  const colSet = { width: 48, alignItems: "center" as const };
  const colTick = { width: 48, alignItems: "center" as const };

  const [addedWeight, setAddedWeight] = useState(false);
  const [focusAddedWeight, setFocusAddedWeight] = useState(false);
  const loadMode = loadInputMode(ex, effectiveOf(row).load);
  const loadLabel = t(loadMode === "assistance" ? "workout.current.assistance" : ex.setup === "bodyweight_plus_added" ? "workout.current.addedWeight" : "workout.load");
  const done = row.saved && !row.dirty;
  // Auto warm-up rows: gray and faded until logged, so they read as a hint, not as done. A logged warm-up stays slightly muted.
  const placeholderWarmup = isAutoWarmupPlaceholder(row);
  const canTick = rowCanLog(row);
  const state = tickState(row, canTick);
  const pending = pendingInputs(row);
  const tickDisabled = busy || (!done && !canTick);
  // Ticked rows get only a quiet wash (the muted green check says "done"; lime stays for the current set and primary actions); the set being worked on is the one with the strong wash, bar and outlined boxes.
  const bg = done ? p.doneBg : current ? p.activeBg : p.bg;
  // Every small control says which exercise and which set it belongs to (a screen reader hears a list of identical boxes otherwise).
  const ctx = t("workout.setContext", { exercise: labels.primary, n: label });
  const setButton = (
    <View style={colSet}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("workout.setOptions.a11y", { n: label })}. ${t(`workout.kind.${kindOf(row)}` as never)}. ${ctx}`}
        accessibilityState={{ selected: kindOf(row) !== "normal" }}
        onPress={() => onKind(row)}
        accessibilityActions={[{ name: "delete", label: t("workout.deleteSet") }]}
        onAccessibilityAction={event => { if (event.nativeEvent.actionName === "delete") onDelete(row); }}
        style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.button, backgroundColor: pressed ? p.line : p.field, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
      >
        <AppText maxFontSizeMultiplier={1.3} ltr style={{ fontWeight: "600", fontSize: ty.body, color: row.warmup ? p.warn : kindOf(row) === "normal" ? p.text : p.accent }}>{label}</AppText>
      </Pressable>
    </View>
  );
  // Previous performance wraps instead of shrinking or cutting off. Unitless "55 × 10" (the KG column header names the unit): pure
  // Latin digits, so ltr is safe here (L-3). At large text it is a 13 caption above the kg box instead of a column (L-8).
  // "↑" + text 600 when this logged set beat the same set last time (logger spec §4; plain comparison, no colour, no "best").
  const lastSet = lastSets && workingIndex !== null ? lastSets[workingIndex] ?? null : null;
  const comparablePrevious = previousForRow(lastSets, workingIndex, ex.measure);
  const beat = !!comparablePrevious && !!lastSet && row.saved && !row.dirty && row.load !== null && row.reps !== null
    && beatLast({ load: row.load, reps: row.reps, warmup: row.warmup, tags: row.tags }, { load: lastSet.load, reps: setQuantity(lastSet, ex.measure) }, ex.measure);
  const previousValue = comparablePrevious ? `${beat ? "↑ " : ""}${previousCellText(lastSets, workingIndex, ex.measure, unit, qUnits)}` : "—";
  const previousA11y = beat ? `${previousValue}, ${t("rack.beatLast")}` : undefined;
  const whyA11y = onWhy ? `${t("workout.whyTarget")}${previousValue === "—" ? "" : `: ${previousA11y ?? previousValue}`}` : previousA11y;
  const previousText = (size: number, align: "center" | "left", caption?: string) => (
    <AppText maxFontSizeMultiplier={1.3} ltr={!caption} accessibilityLabel={onWhy ? undefined : previousA11y}
      style={{ color: beat ? p.text : p.muted, fontWeight: beat ? "600" : undefined, fontSize: size, textAlign: align, textDecorationLine: onWhy ? "underline" : "none" }}>
      {caption ? `${caption}: ${previousValue}` : previousValue}
    </AppText>
  );
  const previous = (
    <View style={{ flex: 1.1 }}>
      {onWhy ? (
        <Pressable accessibilityRole="button" accessibilityLabel={whyA11y} onPress={onWhy} hitSlop={4} style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", borderRadius: radius.button, backgroundColor: pressed ? p.field : "transparent" })}>
          {previousText(ty.label, "center")}
        </Pressable>
      ) : previousText(ty.label, "center")}
    </View>
  );
  const loadCell = loadMode === "bodyweight" && !addedWeight && !row.invalidLoad ? (
    <Pressable testID="bodyweight-input" accessibilityRole="button" accessibilityLabel={`${t("workout.current.addWeight")}. ${ctx}`}
      onPress={() => { setAddedWeight(true); setFocusAddedWeight(true); onSelect?.(row.key); }} style={{ flex: 1, minHeight: 48, borderRadius: radius.input, backgroundColor: p.field, justifyContent: "center", alignItems: "center" }}>
      <AppText maxFontSizeMultiplier={1.3} style={{ fontSize: ty.label }}>{t("workout.bodyweightShort")}</AppText>
    </Pressable>
  ) : (
    <CellInput<number>
      a11y={`${loadLabel} (${unitText}). ${ctx}`}
      maxFontSizeMultiplier={1.5}
      invalid={row.invalidLoad}
      value={row.load}
      format={(v) => weightText(v, unit)}
      parse={(txt, cur) => parseLoadInput(txt, unit, cur)}
      onValue={(v, invalid = false) => onPatch(row.key, { load: v, invalidLoad: invalid })}
      placeholder={row.ghostLoad !== null ? weightText(row.ghostLoad, unit) : undefined}
      pending={pending.load}
      decimal
      done={done}
      current={current}
      onFocus={() => { setFocusAddedWeight(false); onSelect?.(row.key); }}
      autoFocus={autoFocus || focusAddedWeight}
      focusNonce={focusNonce}
    />
  );
  const repsCell = (
    <CellInput<number>
      a11y={`${timed ? (ex.measure === "time" ? t("workout.seconds") : t("workout.metres")) : t("workout.reps")}. ${ctx}`}
      maxFontSizeMultiplier={1.5}
      invalid={row.invalidReps}
      value={row.reps}
      format={(v) => String(v)}
      parse={(txt) => (timed ? parseQuantityInput(txt, ex.measure) : parseRepsInput(txt))}
      decimal={ex.measure === "distance"}
      onValue={(v, invalid = false) => onPatch(row.key, { reps: v, invalidReps: invalid })}
      placeholder={row.ghostReps !== null ? String(row.ghostReps) : undefined}
      pending={pending.reps}
      done={done}
      current={current}
      onFocus={() => onSelect?.(row.key)}
    />
  );
  // The current set: a 6 dp accent bar on the start edge (right in Arabic; check on device, react-native-web draws it left) (L-6).
  const bar = current ? <View pointerEvents="none" style={{ position: "absolute", start: 0, top: 4, bottom: 4, width: 3, borderRadius: 2, backgroundColor: p.accent }} /> : null;
  // Tick states (L-2): hollow = not ready, field = ready, SOLID = done (inverted check), accent ring + pencil = edited after save.
  const tickFill = state === "done" ? p.doneSolid : state === "notReady" ? "transparent" : p.field;
  const tickBorderWidth = state === "done" ? 0 : state === "edited" || (state === "ready" && current) ? 2 : 1.5;
  const tickBorderColor = placeholderWarmup ? p.muted : state === "edited" || (state === "ready" && current) ? p.accent : p.edge;
  const tick = (
    <View style={colTick}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done, disabled: tickDisabled }}
        accessibilityLabel={`${done ? t("workout.untick") : row.saved ? t("workout.tickUpdate") : t("workout.tick")}. ${ctx}`}
        disabled={tickDisabled}
        // The full row pitch is tappable (L-15): the most-tapped control sits at the far left in Arabic.
        hitSlop={{ top: 4, bottom: 4 }}
        onPress={() => { if (done) { haptics.untick(); onUntick(row); } else { haptics.tick(); onLog(row); } }}
        style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.button, alignItems: "center", justifyContent: "center", backgroundColor: tickFill, borderWidth: tickBorderWidth, borderColor: tickBorderColor, opacity: busy ? 0.6 : pressed ? 0.7 : 1 })}
      >
        {state === "edited" ? <Icon name="edit" color={p.accent} size={20} /> : state === "done" ? <Icon name="check" color={p.onDoneSolid} size={22} /> : state === "ready" || (placeholderWarmup && state === "notReady") ? <Icon name="check" color={p.muted} size={22} /> : null}
      </Pressable>
    </View>
  );
  return (
    <View key={row.key} testID={placeholderWarmup ? "warmup-placeholder" : undefined} style={{ backgroundColor: bg, opacity: placeholderWarmup ? 0.48 : row.saved && row.warmup ? 0.78 : 1 }}>
      {stacked ? (
        // Large text (L-8): set | kg | reps | tick stay on ONE line (the tick beside the values it confirms); Previous is a caption above
        // the kg box. Column heads are shown once per exercise, not per row.
        // The caption sits directly on its own row (no gap) and rows are divided, so it never reads as the row above's (C-R3).
        <View style={{ gap: 0, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.xs, borderBottomWidth: 1, borderColor: p.line }}>
          {bar}
          <View style={{ paddingStart: 48 + space.sm, paddingEnd: space.sm }}>
            {onWhy ? (
              <Pressable accessibilityRole="button" accessibilityLabel={whyA11y} onPress={onWhy} hitSlop={4} style={{ minHeight: 48, justifyContent: "center" }}>
                {previousText(ty.caption, "left", t("workout.col.prev"))}
              </Pressable>
            ) : previousText(ty.caption, "left", t("workout.col.prev"))}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            {setButton}
            {loadCell}
            {repsCell}
            {tick}
          </View>
        </View>
      ) : (
        // 56 dp row pitch: 8 dp between the 48 dp targets of consecutive rows, 8 dp between columns (L-5).
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs }}>
          {bar}
          {setButton}
          {previous}
          {loadCell}
          {repsCell}
          {tick}
        </View>
      )}
      {done && strengthPr ? <AppText accessibilityLiveRegion="polite" style={{ color: p.accent, fontSize: 13, paddingHorizontal: space.md, paddingBottom: space.xs }}>{t("achv.strengthPr")}</AppText> : null}
    </View>
  );
}

/** The row's view of the exercise: only these fields are read, so a fresh `ex` object with the same values is the same row. */
const sameEx = (a: Disp, b: Disp) => a === b || (a.exerciseId === b.exerciseId && a.nameEn === b.nameEn && a.nameAr === b.nameAr && a.measure === b.measure && a.setup === b.setup && a.equipment === b.equipment && a.trackEffort === b.trackEffort);

/** Shallow compare, except `ex` (rebuilt each logger render) by the fields above. Handlers must be stable (WorkoutExerciseSection passes ref-backed ones). */
export function sameRowProps(a: WorkoutSetRowProps, b: WorkoutSetRowProps): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof WorkoutSetRowProps>;
  for (const k of keys) {
    if (k === "ex") { if (!sameEx(a.ex, b.ex)) return false; }
    else if (!Object.is(a[k], b[k])) return false;
  }
  return true;
}

/** Memoised row: a keystroke re-renders only the edited row, not every row of every exercise. */
export const MemoWorkoutSetRow = React.memo(WorkoutSetRow, sameRowProps);
