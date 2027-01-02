import React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { LibraryExercise } from "../../db/programmeRepo";
import { useI18n } from "../../i18n";
import { exerciseLabels, isolateLtr } from "../../i18n/format";
import type { GeneratedProgramme } from "../../logic/programGenerator";
import { space, type as ty, usePalette } from "../../theme";
import { AppText, BigButton } from "../../ui";

interface GeneratedProgrammeHeroProps {
  preview: GeneratedProgramme;
  library: LibraryExercise[];
  minutes: number;
  busy: boolean;
  onSave: () => Promise<void> | void;
  saveLabel?: string;
  /** Screen-level sticky action may own activation instead. */
  showAction?: boolean;
}

export function GeneratedProgrammeHero({
  preview,
  library,
  minutes,
  busy,
  onSave,
  saveLabel,
  showAction = true,
}: GeneratedProgrammeHeroProps) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const { fontScale, width } = useWindowDimensions();
  const stacked = fontScale > 1.3 || width < 340;

  const totalExercises = preview.draft.days.reduce((acc, d) => acc + d.exercises.length, 0);
  const totalWeeklySets = preview.draft.days.reduce(
    (acc, d) => acc + d.exercises.reduce((n, e) => n + e.sets, 0),
    0
  );

  return (
    <View style={styles.container}>
      <View style={styles.heroCard}>
        <View style={styles.topRow}>
          <AppText style={[styles.kicker, { color: p.muted }]}>
            {t("coach.blueprint.title")}
          </AppText>
        </View>

        <AppText style={[styles.title, { color: p.text }]} accessibilityRole="header">
          {preview.draft.name}
        </AppText>

        <View style={styles.statsRow}>
          <View style={[styles.statBadge, { borderColor: p.border }]}>
            <AppText style={[styles.statText, { color: p.text }]}>
              {isolateLtr(String(preview.draft.days.length))} {t("coach.days")}
            </AppText>
          </View>
          <View style={[styles.statBadge, { borderColor: p.border }]}>
            <AppText style={[styles.statText, { color: p.text }]}>
              {t("coach.preview.movements", { n: totalExercises })}
            </AppText>
          </View>
          <View style={[styles.statBadge, { borderColor: p.border }]}>
            <AppText style={[styles.statText, { color: p.text }]}>
              {t("coach.preview.weeklySets", { n: totalWeeklySets })}
            </AppText>
          </View>
        </View>

        {/* Days Breakdown */}
        <View style={styles.daysList}>
          {preview.draft.days.map((day, i) => {
            const daySets = day.exercises.reduce((n, e) => n + e.sets, 0);
            return (
              <View
                key={i}
                style={[
                  styles.dayCard,
                  { borderColor: p.border },
                ]}
              >
                <View style={styles.dayHeader}>
                  <AppText style={[styles.dayName, { color: p.text }]}>{day.name}</AppText>
                  <AppText style={[styles.dayMeta, { color: p.muted }]}>
                    {t("coach.preview.dayCounts", { exercises: day.exercises.length, sets: daySets })}
                  </AppText>
                </View>
                <View style={styles.dayExercisesList}>
                  {day.exercises.map((e, idx) => {
                    const ex = library.find((l) => l.id === e.exerciseId || l.seedKey === e.exerciseId);
                    const name = ex ? exerciseLabels(ex, lang).primary : e.exerciseId;
                    return (
                      <View key={`${e.exerciseId}-${idx}`} style={[styles.dayExerciseRow, { borderColor: p.border }, stacked && { flexDirection: "column", alignItems: "stretch" }]}>
                        <AppText style={[styles.dayExerciseName, { color: p.text }, stacked && { flex: 0 }]}>
                          {isolateLtr(String(idx + 1))}. {name}
                        </AppText>
                        <AppText style={[styles.dayExerciseSets, { color: p.muted }]}>
                          {isolateLtr(`${e.sets} × ${e.repMin}-${e.repMax}`)}
                        </AppText>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>

        {/* Dropped / Omitted Movements Rationale */}
        {preview.dropped.length > 0 ? (
          <View style={styles.droppedSection}>
            <AppText style={[styles.droppedTitle, { color: p.text }]} accessibilityRole="header">
              {t("ob.programme.dropped")}
            </AppText>
            {preview.dropped.map((d, i) => {
              const ex = library.find((e) => e.seedKey === d.key);
              const lift = ex ? exerciseLabels(ex, lang).primary : d.key;
              const line =
                d.reason === "avoid"
                  ? t("coach.dropped.avoid", { day: d.day, lift })
                  : d.reason === "equipment"
                    ? t("ob.programme.droppedEquipment", { day: d.day, lift })
                    : t("ob.programme.droppedTime", { day: d.day, lift, n: minutes });
              return (
                <View key={i} style={styles.droppedRow}>
                  <AppText style={[styles.droppedText, { color: p.muted }]}>• {line}</AppText>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Save CTA */}
        {showAction ? <BigButton
          hero
          label={busy ? t("coach.creating") : saveLabel ?? t("coach.blueprint.launch")}
          loading={busy}
          onPress={onSave}
        /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: space.md,
  },
  heroCard: {
    gap: space.md,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  kicker: {
    fontSize: ty.caption,
    fontWeight: "600",
  },
  title: {
    fontSize: ty.title,
    fontWeight: "600",
  },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.xs,
  },
  statBadge: {
    flexGrow: 1,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
  },
  statText: {
    fontSize: ty.label,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  daysList: {
    gap: space.xs,
    marginTop: space.xs,
  },
  dayCard: {
    paddingVertical: space.md,
    borderTopWidth: 1,
  },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: space.xs,
  },
  dayName: {
    fontSize: ty.section,
    fontWeight: "600",
    flexShrink: 1,
  },
  dayMeta: {
    fontSize: 13,
  },
  dayExercisesList: {
    marginTop: space.sm,
    gap: space.xs,
  },
  dayExerciseRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    gap: space.sm,
  },
  dayExerciseName: {
    fontSize: ty.body,
    fontWeight: "500",
    flex: 1,
  },
  dayExerciseSets: {
    fontSize: ty.label,
    fontVariant: ["tabular-nums"],
  },
  droppedSection: {
    gap: space.xs,
    paddingTop: space.xs,
  },
  droppedTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  droppedRow: {
    paddingVertical: 2,
  },
  droppedText: {
    fontSize: 13,
  },
});
