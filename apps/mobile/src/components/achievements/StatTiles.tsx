import React from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { radius, space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";
import { LARGE_TEXT } from "./LifetimePlate";

export interface StatTileProps {
  value: string;
  label: string;
  onPress?: () => void;
  /** Where the tile leads (screen readers). */
  hint?: string;
  /** Flat scorecard for read-only Progress metrics; other achievement tiles retain their cards. */
  flat?: boolean;
}

/** Minimum tile height (dp): a 48 dp target with room for a two-line label. */
export const STAT_TILE_MIN = 64;

/** One stat: the value (tabular, 20/26) over its label. A button only when it leads somewhere. */
export function StatTile({ value, label, onPress, hint, flat = false }: StatTileProps) {
  const p = usePalette();
  const body = (
    <>
      <AppText style={{ fontSize: flat ? ty.title : ty.section, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{value}</AppText>
      <AppText style={{ fontSize: ty.caption, color: p.muted }}>{label}</AppText>
    </>
  );
  const cardStyle = { flex: 1, minHeight: STAT_TILE_MIN, padding: space.md, gap: space.xs, borderRadius: radius.button, borderWidth: 1, borderColor: p.border, backgroundColor: p.card, justifyContent: "center" as const };
  const style = flat ? { flex: 1, minWidth: 0, minHeight: STAT_TILE_MIN, paddingVertical: space.sm, gap: space.xs, justifyContent: "flex-start" as const } : cardStyle;
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${value} ${label}`} style={style}>
        {body}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${value} ${label}`} accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [style, pressed ? { backgroundColor: p.raised } : null]}>
      {body}
    </Pressable>
  );
}

/** Qualified weeks · Verified PRs · Medals. Three across, flowing from the start edge; one column above fontScale 1.3 (spec §2, §8). */
export function StatTileRow({ tiles, flat = false }: { tiles: StatTileProps[]; flat?: boolean }) {
  const { fontScale, width } = useWindowDimensions();
  const p = usePalette();
  const stacked = fontScale > LARGE_TEXT || (flat && width < 360);
  return (
    <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm, ...(flat ? { borderTopWidth: 1, borderColor: p.border, paddingTop: space.sm } : {}) }}>
      {tiles.map((tile) => (
        <StatTile key={tile.label} {...tile} flat={flat} />
      ))}
    </View>
  );
}
