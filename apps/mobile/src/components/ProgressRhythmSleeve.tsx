import { usePrivateEdition } from "../edition/edition";
import { EditionArt } from "../edition/art";
import { Icon } from "./Icon";
import React from "react";
import { View } from "react-native";
import { useI18n } from "../i18n";
import { countKey } from "../logic/achievementCopy";
import { formatNumber } from "../logic/dateText";
import { isolateLtr } from "../i18n/format";
import { radius, space, type as ty, usePalette } from "../theme";
import { AppText, Card } from "../ui";

export interface RhythmSession {
  finishedAt: number;
  pr?: boolean;
}

export interface ProgressRhythmSleeveProps {
  sessions: RhythmSession[];
  now?: number;
  /** The history loader caps the list; disclose when older days may be outside the sample. */
  partialHistory?: boolean;
}

/** 04:00 rollover logical day key (same logical day boundary as Today and Achievements). */
export function rhythmDayKey(ms: number): string {
  const d = new Date(ms - 4 * 3600 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 28-Day Training Rhythm Sleeve (Page 3: The Lifter's Chronicle).
 * Streakless, zero-shame, evidence-first visualizer of volume and cadence.
 * Shows 4 rolling 7-day microcycles with workout dots, PR glows and recovery rings.
 */
export function ProgressRhythmSleeve({ sessions, now, partialHistory = false }: ProgressRhythmSleeveProps) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  const ref = now ?? Date.now();

  const sessionMap = new Map<string, { count: number; hasPr: boolean }>();
  for (const s of sessions) {
    const k = rhythmDayKey(s.finishedAt);
    const existing = sessionMap.get(k);
    if (!existing) {
      sessionMap.set(k, { count: 1, hasPr: !!s.pr });
    } else {
      existing.count += 1;
      if (s.pr) existing.hasPr = true;
    }
  }

  const points: { key: string; dayIndex: number; hasWorkout: boolean; hasPr: boolean; isToday: boolean }[] = [];
  const todayLogical = rhythmDayKey(ref);

  for (let offset = 27; offset >= 0; offset--) {
    const dayMs = ref - offset * 86_400_000;
    const k = rhythmDayKey(dayMs);
    const entry = sessionMap.get(k);
    points.push({
      key: k,
      dayIndex: 27 - offset,
      hasWorkout: !!entry && entry.count > 0,
      hasPr: !!entry && entry.hasPr,
      isToday: k === todayLogical,
    });
  }

  const workoutsInWindow = points.filter((pt) => pt.hasWorkout).length;
  const weeklyCadence = (workoutsInWindow / 28) * 7;
  const cadenceFormatted = formatNumber(weeklyCadence, lang, 1);

  const sampleIncomplete = partialHistory && sessions.length > 0 && sessions.every((s) => rhythmDayKey(s.finishedAt) > points[0]!.key);
  const scopeNote = sampleIncomplete ? t("history.rhythm.sample", { n: isolateLtr(String(sessions.length)) }) : null;
  const weeks: (typeof points)[] = [];
  for (let w = 0; w < 4; w++) {
    weeks.push(points.slice(w * 7, (w + 1) * 7));
  }

  return (
    <Card tone={edition ? "tint" : "default"} style={{ padding: edition ? space.lg : space.md, gap: space.sm }}>
      <View
        accessible
        accessibilityRole="summary"
        accessibilityLabel={[t("history.rhythm.a11y", { workouts: workoutsInWindow, avg: cadenceFormatted }), scopeNote].filter(Boolean).join(". ")}
        style={{ gap: space.sm }}
      >
      {edition ? <View style={{ alignSelf: "center" }}><EditionArt kind="flower" size={94} /></View> : null}
      <AppText style={{ fontSize: ty.label, fontWeight: "600", color: p.muted }}>
        {t("history.rhythm.title")}
      </AppText>
      <AppText style={{ fontSize: ty.title, fontWeight: "600", fontVariant: ["tabular-nums"], color: p.text }}>
        {t("history.rhythm.cadence", { n: isolateLtr(cadenceFormatted) })}
      </AppText>
      {/* Four seven-day blocks, in chronological order. Wrap naturally on narrow screens. */}
      <View style={{ flexDirection: edition ? "column" : "row", flexWrap: edition ? "nowrap" : "wrap", gap: space.sm, paddingVertical: space.xs }}>
        {weeks.map((week, wIdx) => (
          <View key={wIdx} style={{ flexGrow: 1, flexBasis: edition ? "auto" : 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
            {week.map((day) => {
              const bg = day.hasPr ? p.fill : day.hasWorkout ? p.text : "transparent";
              const border = day.isToday ? p.accent : day.hasPr ? p.fillEdge : day.hasWorkout ? "transparent" : p.edge;
              return edition ? (
                <View key={day.dayIndex} style={{ flex: 1, aspectRatio: 1, maxWidth: 38, borderRadius: 24, backgroundColor: day.hasPr ? p.fill : day.hasWorkout ? p.card : "transparent", borderWidth: day.isToday ? 2 : 1, borderColor: day.isToday ? p.accent : p.edge, alignItems: "center", justifyContent: "center" }}>
                  {day.hasWorkout ? <Icon name={day.hasPr ? "sunflower" : "check"} color={p.accent} size={16} /> : null}
                </View>
              ) : (
                <View key={day.dayIndex} style={{ width: 6, height: 16, borderRadius: radius.pill, backgroundColor: bg, borderColor: border, borderWidth: day.isToday ? 2 : day.hasPr ? 1 : day.hasWorkout ? 0 : 1 }} />
              );
            })}
          </View>
        ))}
      </View>

      <AppText style={{ fontSize: ty.caption, color: p.muted }}>
        {workoutsInWindow === 0 ? t("history.rhythm.empty") : t(countKey(workoutsInWindow, lang, "history.rhythm.subtext.one", "history.rhythm.subtext.few"), { count: isolateLtr(String(workoutsInWindow)) })}
      </AppText>
      {scopeNote ? <AppText style={{ fontSize: ty.caption, color: p.muted }}>{scopeNote}</AppText> : null}
      </View>
    </Card>
  );
}
