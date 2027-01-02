import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useI18n } from "../../i18n";
import type { StringKey } from "../../i18n/strings";
import type { LibraryGroup } from "../../db/library/types";
import {
  RANKABLE_MUSCLES,
  rankOf,
  type MusclePriorities,
  type MuscleRank,
} from "../../logic/musclePriority";
import { MIN_TOUCH, radius, space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";

export interface MusclePriorityGridProps {
  priorities: MusclePriorities;
  disabled?: boolean;
  onSetRank: (group: LibraryGroup, rank: MuscleRank) => void;
}

export function MusclePriorityGrid({ priorities, onSetRank, disabled = false }: MusclePriorityGridProps) {
  const { t } = useI18n();
  const p = usePalette();

  return (
    <View>
      {RANKABLE_MUSCLES.map((g, i) => {
        const currentRank = rankOf(priorities, g);
        const isPriority = currentRank === "priority";
        const isLast = i === RANKABLE_MUSCLES.length - 1;
        const muscleTitle = t(`muscle.${g}` as StringKey);
        const toggleLabel = t("coach.priority.toggle");

        return (
          <View
            key={g}
            style={[
              styles.row,
              { borderBottomColor: p.border, borderBottomWidth: isLast ? 0 : 1 },
            ]}
          >
            <AppText style={[styles.muscleName, { color: p.text }]}>
              {muscleTitle}
            </AppText>

            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={`${muscleTitle}, ${toggleLabel}`}
              accessibilityState={{ checked: isPriority, disabled }}
              disabled={disabled}
              accessibilityHint={t("coach.priority.note")}
              onPress={() => { if (!disabled) onSetRank(g, isPriority ? "normal" : "priority"); }}
              hitSlop={8}
              style={({ pressed }) => [
                styles.toggle,
                {
                  backgroundColor: isPriority ? p.tint : "transparent",
                  borderColor: isPriority ? p.accent : p.border,
                  opacity: disabled ? 0.6 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <AppText
                style={[
                  styles.toggleText,
                  {
                    color: isPriority ? p.accent : p.muted,
                    fontWeight: isPriority ? "700" : "500",
                  },
                ]}
              >
                {isPriority ? "✓ " : ""}{toggleLabel}
              </AppText>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space.sm,
    gap: space.md,
  },
  muscleName: {
    fontSize: ty.body,
    fontWeight: "600",
    flex: 1,
  },
  toggle: {
    minHeight: MIN_TOUCH,
    maxWidth: "55%",
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
  },
  toggleText: {
    fontSize: ty.label,
    flexShrink: 1,
    textAlign: "center",
  },
});
