import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { useSheetAction } from "../hooks/useSheetAction";
import { useI18n } from "../i18n";
import { numberPadAccessory } from "../numberPad";
import { Icon, type IconName } from "./Icon";
import { INPUT_HEIGHT, radius, space, type as ty, useLogPalette } from "../theme";
import { AppText, QuietAction, Sheet, useInputFont, useReducedMotion } from "../ui";
import { mergeExiting } from "../logic/collapsingRows";

/**
 * Small building blocks of the active workout screen (icons live in components/Icon.tsx).
 */

/**
 * A number the lifter types straight into the table cell: no label, no steppers. Keeps the text while typing ("62." on the way to "62.5"),
 * reports the parsed value (null for empty / invalid) and shows `placeholder` (the ghost target) while the box is empty.
 */
export function CellInput<T extends number>(props: {
  a11y: string;
  value: T | null;
  format: (v: T) => string;
  parse: (s: string, current: T | null) => T | null;
  onValue: (v: T | null, invalid: boolean) => void;
  placeholder?: string;
  decimal?: boolean;
  /** The row is ticked: the box loses its well so the row reads as finished, not as a form still to fill. */
  done?: boolean;
  /** The set the lifter is on: the box gets an outline so it stands out from the wash behind it. */
  current?: boolean;
  /** A small caption above the box (unit or column name). */
  unitLabel?: string;
  /** A typed value that is not saved yet (the row is not ticked): a 2 dp warn underline, because unticked rows are dropped at Finish. */
  pending?: boolean;
  style?: StyleProp<ViewStyle>;
  prominent?: boolean;
  invalid?: boolean;
  fontSize?: number;
  maxFontSizeMultiplier?: number;
  minHeight?: number;
  onFocus?: () => void;
  autoFocus?: boolean;
  focusNonce?: number;
}) {
  const p = useLogPalette();
  const font = useInputFont("600");
  const { t } = useI18n();
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(props.value === null ? "" : props.format(props.value));
  const seen = useRef<T | null>(props.value);
  const formatted = props.value === null ? "" : props.format(props.value);
  const seenFormat = useRef(formatted);
  useEffect(() => {
    if (props.value !== seen.current || formatted !== seenFormat.current) {
      seen.current = props.value;
      seenFormat.current = formatted;
      if (props.value !== props.parse(text, props.value)) setText(formatted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value, formatted]);
  useEffect(() => {
    if (props.autoFocus) inputRef.current?.focus();
  }, [props.autoFocus, props.focusNonce]);
  const bad = !!props.invalid || text.trim() !== "" && props.parse(text, props.value) === null;
  return (
    <View style={[{ flex: 1, gap: 2 }, props.style]}>
      {props.unitLabel ? <AppText style={{ color: p.muted, fontSize: 13, textAlign: "center" }}>{props.unitLabel}</AppText> : null}
      <TextInput
        ref={inputRef}
        maxFontSizeMultiplier={props.maxFontSizeMultiplier}
        accessibilityLabel={props.a11y}
        accessibilityHint={bad ? t("workout.input.invalid") : props.placeholder ? t("workout.input.target", { value: props.placeholder }) : undefined}
        value={text}
        onChangeText={(s) => {
          setText(s);
          const v = props.parse(s, props.value);
          seen.current = v;
          props.onValue(v, s.trim() !== "" && v === null);
        }}
        keyboardType={props.decimal ? "decimal-pad" : "number-pad"}
        {...numberPadAccessory(t)}
        selectTextOnFocus
        placeholder={bad ? "—" : props.placeholder ?? "—"}
        placeholderTextColor={props.prominent ? p.text : p.edge /* ghost targets are hints: quieter than a typed value (L-4) */}
        onFocus={() => { setFocused(true); props.onFocus?.(); }}
        onBlur={() => { setFocused(false); if (bad) AccessibilityInfo.announceForAccessibility(t("workout.input.invalid")); }}
        style={{
          ...font,
          minHeight: props.minHeight ?? INPUT_HEIGHT,
          borderRadius: radius.input,
          borderWidth: bad || focused ? 2 : props.current ? 1.5 : 0,
          borderColor: bad ? p.warn : focused ? p.accent : p.edge,
          ...(props.pending && !bad && !focused ? { borderBottomWidth: 2, borderBottomColor: p.warn } : null),
          paddingHorizontal: 4,
          paddingVertical: 0,
          // Typed weight and reps are the numbers read at arm's length: 20 semibold with tabular figures, so widths don't jump (L-1).
          fontSize: props.fontSize ?? ty.section,
          fontVariant: ["tabular-nums"],
          color: p.text,
          backgroundColor: props.done ? "transparent" : p.field,
          textAlign: "center",
          writingDirection: "ltr",
        }}
      />
    </View>
  );
}

/**
 * Keep just-removed items in the list long enough to collapse their height, so rows below slide up
 * instead of jumping. Reduce Motion skips the animation. Undo (the item returning) cancels the exit.
 */
export const ROW_COLLAPSE_MS = 180;
export { mergeExiting };

function CollapsingSlot(props: { collapsing: boolean; onGone: () => void; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const height = useRef(new Animated.Value(0)).current;
  const measured = useRef(0);
  useEffect(() => {
    if (!props.collapsing) return;
    if (reduced || measured.current <= 0) {
      props.onGone();
      return;
    }
    height.setValue(measured.current);
    const anim = Animated.timing(height, { toValue: 0, duration: ROW_COLLAPSE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    anim.start(({ finished }) => { if (finished) props.onGone(); });
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.collapsing, reduced]);
  if (!props.collapsing) {
    return <View onLayout={(e) => { measured.current = e.nativeEvent.layout.height; }}>{props.children}</View>;
  }
  return <Animated.View style={{ height, overflow: "hidden" }}>{props.children}</Animated.View>;
}

/** List wrapper that plays a short height collapse when an item is removed. */
export function CollapsingRows<T extends { key: string }>(props: {
  items: T[];
  renderItem: (item: T, index: number, visible: T[]) => React.ReactNode;
}) {
  const items = props.items;
  const prevRef = useRef(items);
  const [exiting, setExiting] = useState<{ key: string; item: T; index: number }[]>([]);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = items;
    const current = new Set(items.map((i) => i.key));
    setExiting((e) => {
      const kept = e.filter((x) => !current.has(x.key));
      const keptKeys = new Set(kept.map((x) => x.key));
      const gone = prev
        .map((item, index) => ({ key: item.key, item, index }))
        .filter((g) => !current.has(g.key) && !keptKeys.has(g.key));
      return gone.length === 0 && kept.length === e.length ? e : [...kept, ...gone];
    });
  }, [items]);
  const visible = mergeExiting(items, exiting);
  const visibleItems = visible.map((v) => v.item);
  return (
    <View>
      {visible.map((slot, i) => (
        <CollapsingSlot key={slot.item.key} collapsing={slot.exiting} onGone={() => setExiting((e) => e.filter((x) => x.key !== slot.item.key))}>
          {props.renderItem(slot.item, i, visibleItems)}
        </CollapsingSlot>
      ))}
    </View>
  );
}

/** Undo bar shown above Log set after a set is deleted. */
export function SetDeletedToast(props: { label: string; onUndo: () => void }) {
  const { t } = useI18n();
  const p = useLogPalette();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: "row", alignItems: "center", gap: space.sm, marginBottom: space.sm, paddingHorizontal: space.md, minHeight: 48, borderRadius: radius.card, backgroundColor: p.card, borderWidth: 1, borderColor: p.line }}
    >
      <AppText style={{ flex: 1, color: p.text, fontSize: ty.label, fontWeight: "600" }}>{t("workout.setDeleted", { n: props.label })}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("workout.setDeleted.undo")}
        onPress={props.onUndo}
        style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", paddingHorizontal: space.sm, opacity: pressed ? 0.7 : 1 })}
      >
        <AppText style={{ color: p.accent, fontWeight: "700", fontSize: ty.label }}>{t("workout.setDeleted.undo")}</AppText>
      </Pressable>
    </View>
  );
}

/**
 * An action sheet built on the shared Sheet: heading, explicit close button, Android back dismisses. Ordinary choices are rows in the
 * body; destructive ones (danger) are set apart in the footer.
 */
export function MenuSheet(props: { visible: boolean; title: string; /** Kept for callers: sheet headings always wrap. */ wrapTitle?: boolean; onClose: () => void; children?: React.ReactNode; items: { label: string; danger?: boolean; selected?: boolean; icon?: IconName; onPress: () => void }[] }) {
  const p = useLogPalette();
  const action = useSheetAction(props.visible, props.onClose);
  const row = (it: { label: string; danger?: boolean; selected?: boolean; icon?: IconName; onPress: () => void }, i: number) => (
    <Pressable
      key={`${i}:${it.label}`}
      accessibilityRole="button"
      accessibilityState={{ selected: !!it.selected }}
      onPress={() => {
        action.dismissThen(it.onPress);
      }}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.button, backgroundColor: pressed ? p.field : "transparent" })}
    >
      {it.icon ? <Icon name={it.icon} color={it.danger ? p.danger : p.text} size={22} /> : null}
      <AppText style={{ flex: 1, fontSize: 16, fontWeight: it.selected ? "600" : "400", color: it.danger ? p.danger : p.text }}>{it.label}</AppText>
      {it.selected ? <Icon name="check" color={p.accent} size={22} /> : null}
    </Pressable>
  );
  const normal = props.items.filter((x) => !x.danger);
  const danger = props.items.filter((x) => x.danger);
  return (
    <Sheet visible={props.visible} title={props.title} onClose={props.onClose} onDismiss={action.onDismiss} footer={danger.length > 0 ? <>{danger.map((d, i) => row(d, i))}</> : undefined}>
      <View style={{ gap: 2 }}>{props.children}{normal.map((it, i) => row(it, i))}</View>
    </Sheet>
  );
}

/**
 * The target of one exercise as a single compact line: "Target  55 kg × 9  [Why]". It wraps onto a second line when the text is large and
 * is never cut off. "Why" is quiet (accent text, no frame) but keeps a 48 dp touch area. The suggested weight follows it when available; `reason` shows under the line while `expanded`.
 */
export function TargetLine(props: { label: string; value: string; whyLabel: string; whyA11y: string; suggestedLabel?: string; suggestedValue?: string; onWhy: () => void; onWhyLong?: () => void; expanded?: boolean; reason?: string;
  /** Optional compact toggle for the Next-set details (closed by default). */ moreLabel?: string; moreA11y?: string; moreExpanded?: boolean; onMore?: () => void }) {
  const p = useLogPalette();
  const { direction } = useI18n();
  return (
    <View style={{ gap: 2 }}>
      {/* Line 1: label, value, Why. Line 2 (only when the card exists): "Next set details" with an end chevron. The two controls never
          share a wrap row (L-11). */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm }}>
        <AppText style={{ fontSize: ty.label, color: p.muted }}>{props.label}</AppText>
        <AppText style={{ fontSize: ty.section, fontWeight: "600", flexShrink: 1, fontVariant: ["tabular-nums"] }}>{props.value}</AppText>
        <QuietAction label={props.whyLabel} icon="why" accessibilityLabel={props.whyA11y} expanded={props.expanded} onPress={props.onWhy} onLongPress={props.onWhyLong} />
      </View>
      {props.suggestedLabel ? (
        <AppText style={{ fontSize: 13, color: p.muted }}>
          {props.suggestedLabel}{props.suggestedValue ? <AppText style={{ color: p.accent, fontSize: 13, fontWeight: "600" }}> {props.suggestedValue}</AppText> : null}
        </AppText>
      ) : null}
      {props.moreLabel && props.onMore ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.moreA11y ?? props.moreLabel}
          accessibilityState={{ expanded: !!props.moreExpanded }}
          onPress={props.onMore}
          style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, borderRadius: radius.button, backgroundColor: pressed ? p.field : "transparent" })}
        >
          <AppText style={{ flex: 1, fontSize: ty.label, fontWeight: "600", color: p.accent }}>{props.moreLabel}</AppText>
          <View style={{ transform: [{ rotate: props.moreExpanded ? (direction === "rtl" ? "-90deg" : "90deg") : "0deg" }] }}>
            <Icon name="chevron" color={p.accent} size={18} mirror />
          </View>
        </Pressable>
      ) : null}
      {props.expanded && props.reason ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{props.reason}</AppText> : null}
    </View>
  );
}

/** The per-exercise kg / lb switch: both units shown, the one in use highlighted. Loads stay stored in kg; 48 dp tall. */
export function UnitToggle(props: { unit: "kg" | "lb"; kgText: string; lbText: string; a11y: string; onPress: () => void }) {
  const p = useLogPalette();
  const word = (on: boolean) => ({ color: on ? p.accent : p.muted, fontWeight: on ? ("700" as const) : ("500" as const), fontSize: ty.label });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={props.a11y} onPress={props.onPress} style={({ pressed }) => ({ minHeight: 48, minWidth: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs, paddingHorizontal: space.sm, borderRadius: radius.button, backgroundColor: pressed ? p.field : "transparent" })}>
      <AppText style={word(props.unit === "kg")}>{props.kgText}</AppText>
      <AppText style={{ color: p.muted, fontSize: ty.label }}>/</AppText>
      <AppText style={word(props.unit === "lb")}>{props.lbText}</AppText>
    </Pressable>
  );
}

/** The per-exercise rest-timer switch: timer icon + the length (or "Off"). The spoken label says it all; 48 dp tall. */
export function RestToggle(props: { text: string; off: boolean; a11y: string; onPress: () => void }) {
  const p = useLogPalette();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={props.a11y} accessibilityState={{ checked: !props.off }} onPress={props.onPress} style={({ pressed }) => ({ minHeight: 48, minWidth: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs, paddingHorizontal: space.sm, borderRadius: radius.button, backgroundColor: pressed ? p.field : "transparent" })}>
      <Icon name="timer" color={props.off ? p.muted : p.accent} size={18} />
      <AppText ltr={!props.off} style={{ color: props.off ? p.muted : p.accent, fontWeight: "600", fontSize: ty.label }}>{props.text}</AppText>
    </Pressable>
  );
}
