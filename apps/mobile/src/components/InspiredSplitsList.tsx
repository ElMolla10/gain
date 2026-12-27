import React from "react";
import { View } from "react-native";
import { INSPIRED_SPLITS, type InspiredSplit } from "../logic/inspiredSplitCopy";
import { AthleteTile } from "./inspired/AthleteTile";

/**
 * Unique tiles for the Inspired by athletes list. Kept so existing exercise-list checks can find the designed pages;
 * opening a tile is handled by the athletes list screen.
 */
export function InspiredSplitsList(props: { splits?: readonly InspiredSplit[]; disabled?: boolean; onAdd?: (s: InspiredSplit) => void; onOpen?: (s: InspiredSplit) => void }) {
  const splits = props.splits ?? INSPIRED_SPLITS;
  const rows: InspiredSplit[][] = [];
  for (let i = 0; i < splits.length; i += 2) rows.push(splits.slice(i, i + 2) as InspiredSplit[]);
  return (
    <View style={{ gap: 12 }}>
      {rows.map((pair, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12 }}>
          {pair.map((s) => (
            <AthleteTile key={s.id} split={s} onPress={() => props.onOpen?.(s)} />
          ))}
        </View>
      ))}
    </View>
  );
}
