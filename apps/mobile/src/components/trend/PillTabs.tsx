import React from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { MIN_TOUCH, radius, space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";

/**
 * A rounded track with a tinted, outlined selected option (the exercise screen's tabs and the chart range). Tabs semantics, 48 dp
 * touch height; follows the layout direction like any row.
 */
export function PillTabs<T extends string>({ value, options, onChange, compact }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; compact?: boolean }) {
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 340 || fontScale > 1.3;
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: stacked ? "column" : "row", alignSelf: "stretch", backgroundColor: p.raised, borderRadius: stacked ? radius.card : radius.pill, padding: space.xs }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            hitSlop={compact && !stacked ? { top: 2, bottom: 2 } : undefined}
            style={{ flex: 1, minHeight: MIN_TOUCH, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? p.accent : "transparent", backgroundColor: on ? p.tint : "transparent" }}
          >
            <AppText style={{ fontSize: ty.label, fontWeight: "600", textAlign: "center", color: on ? p.accent : p.muted }}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
