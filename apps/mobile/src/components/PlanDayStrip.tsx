import { usePrivateEdition } from "../edition/edition";
import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { haptics } from "../haptics";
import { isolateLtr } from "../i18n/format";
import { useI18n } from "../i18n";
import { MIN_TOUCH, space, type as ty, usePalette } from "../theme";
import { AppText } from "../ui";

export interface PlanDayItem {
  name: string;
  exerciseCount: number;
  setsCount: number;
}

export function PlanDayStrip({
  days,
  selectedIndex,
  onSelect,
}: {
  days: PlanDayItem[];
  selectedIndex: number | null;
  onSelect: (index: number) => void;
}) {
  const { t } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  if (days.length === 0) return null;

  return (
    <View style={{ gap: space.xs }}>
      <AppText style={{ fontSize: ty.caption, fontWeight: "600", color: p.muted, letterSpacing: 0.4 }}>
        {t("prog.dayStrip.title")}
      </AppText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: edition ? space.sm : space.xs, paddingVertical: 2 }}
      >
        {days.map((day, i) => {
          const selected = selectedIndex === i;
          return (
            <Pressable
              key={i}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${day.name}, ${t("prog.dayMeta", { n: day.exerciseCount, sets: day.setsCount })}`}
              onPress={() => {
                haptics.selection();
                onSelect(i);
              }}
              style={{
                minHeight: MIN_TOUCH,
                minWidth: edition ? 104 : 80,
                paddingVertical: space.sm,
                paddingHorizontal: space.md,
                borderBottomWidth: 2,
                borderBottomColor: selected ? p.accent : p.border,
                ...(edition ? { borderRadius: 20, borderWidth: 1, borderBottomWidth: 1, borderColor: selected ? p.accent : p.border, backgroundColor: selected ? p.tint : p.card, paddingVertical: space.lg } : {}),
                justifyContent: "center",
                alignItems: "center",
                gap: 2,
              }}
            >
              <AppText
                style={{
                  fontSize: ty.label,
                  fontWeight: selected ? "600" : "500",
                  color: selected ? p.accent : p.text,
                }}
              >
                {day.name}
              </AppText>
              <AppText
                style={{
                  fontSize: ty.caption,
                  color: p.muted,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {t("prog.volumeRadar.sets", { n: isolateLtr(String(day.setsCount)) })}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
