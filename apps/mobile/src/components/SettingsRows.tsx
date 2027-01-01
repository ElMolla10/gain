import { usePrivateEdition } from "../edition/edition";
import React from "react";
import { Pressable, Switch, useWindowDimensions, View } from "react-native";
import { Icon } from "./Icon";
import { switchColors } from "../logic/stateColors";
import { MIN_TOUCH, radius, space, type as ty, useIsDark, usePalette } from "../theme";
import { AppText, RadioGroup, RadioRow } from "../ui";

/** A titled group of settings rows (Training, Display, Data, About) with rows separated by hairlines. */
export function Group(props: { title: string; children: React.ReactNode }) {
  const edition = usePrivateEdition();
  const p = usePalette();
  return (
    <View style={{ gap: space.sm }}>
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>
        {props.title}
      </AppText>
      <View style={edition ? { backgroundColor: p.card, borderRadius: 24, paddingHorizontal: space.lg, borderColor: p.border, borderWidth: 1 } : undefined}>{props.children}</View>
    </View>
  );
}

/** A block inside a group that holds its own controls (steppers, chips). */
export function Block(props: { title?: string; note?: string; children?: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ paddingVertical: space.md, gap: space.sm, borderBottomWidth: 1, borderColor: p.border }}>
      {props.title ? <AppText accessibilityRole="header" style={{ fontSize: ty.body, fontWeight: "600" }}>{props.title}</AppText> : null}
      {props.note ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{props.note}</AppText> : null}
      {props.children}
    </View>
  );
}

/** A tappable row that opens another screen. */
export function LinkRow(props: { label: string; note?: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: p.border, backgroundColor: pressed ? p.raised : "transparent" })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <AppText style={{ fontSize: ty.body }}>{props.label}</AppText>
        {props.note ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{props.note}</AppText> : null}
      </View>
      <Icon name="chevron" color={p.muted} size={20} mirror />
    </Pressable>
  );
}

/** An on/off setting: the whole row is the target. The switch is the picture; the row carries the role and state for TalkBack. */
export function SwitchRow(props: { label: string; note?: string; value: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const p = usePalette();
  const sw = switchColors(p, !useIsDark(), props.value);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={props.label}
      accessibilityHint={props.note}
      accessibilityState={{ checked: props.value, disabled: props.disabled === true }}
      disabled={props.disabled}
      onPress={() => props.onChange(!props.value)}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: p.border, backgroundColor: pressed ? p.raised : "transparent" })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <AppText style={{ fontSize: ty.body }}>{props.label}</AppText>
        {props.note ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{props.note}</AppText> : null}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch accessibilityLabel={props.label} value={props.value} trackColor={{ true: sw.trackOn, false: sw.trackOff }} thumbColor={sw.thumb} ios_backgroundColor={sw.iosBackground} />
      </View>
    </Pressable>
  );
}

/** Compact segments at ordinary sizes; full-width radio rows when labels need room. */
export function SelectRow<T extends string>(props: { label: string; note?: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.3 || width < 340 || (props.options.length >= 5 && width < 370);
  return (
    <View style={{ paddingVertical: space.md, gap: space.sm, borderBottomWidth: 1, borderColor: p.border }}>
      <AppText style={{ fontSize: ty.body }}>{props.label}</AppText>
      {stacked ? (
        <RadioGroup label={props.label}>
          {props.options.map(o => <RadioRow key={o.value} label={o.label} selected={o.value === props.value} onPress={() => props.onChange(o.value)} />)}
        </RadioGroup>
      ) : (
        <View accessibilityRole="radiogroup" accessibilityLabel={props.label} style={{ flexDirection: "row", borderWidth: 1.5, borderColor: p.edge, borderRadius: radius.button, overflow: "hidden" }}>
          {props.options.map((o, i) => {
            const on = o.value === props.value;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => props.onChange(o.value)}
                style={{ flex: 1, minHeight: MIN_TOUCH, flexDirection: "row", gap: space.xs, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm, paddingVertical: space.xs, backgroundColor: on ? p.tint : "transparent", borderStartWidth: i === 0 ? 0 : 1.5, borderColor: p.edge }}
              >
                {on ? <Icon name="check" color={p.accent} size={16} /> : null}
                <AppText style={{ fontSize: ty.bodySmall, fontWeight: "600", textAlign: "center", color: p.text, flexShrink: 1 }}>{o.label}</AppText>
              </Pressable>
            );
          })}
        </View>
      )}
      {props.note ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{props.note}</AppText> : null}
    </View>
  );
}
