import { usePrivateEdition } from "../edition/edition";
import { ProgressRhythmSleeve } from "../components/ProgressRhythmSleeve";
import { StatTileRow } from "../components/achievements/StatTiles";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useDeveloperMode } from "../DeveloperMode";
import { useServices } from "../AppContext";
import { telemetry } from "../achievementTelemetry";
import { createHistoryLoader, EMPTY_HISTORY_LOAD } from "../logic/historyLoad";
import { diagnostics } from "../diagnostics";
import { useI18n } from "../i18n";
import { en, type StringKey } from "../i18n/strings";
import { exerciseLabels, formatLoad, isolateLtr, NBSP } from "../i18n/format";
import { formatDay } from "../logic/dateText";
import { sessionMinutes } from "../logic/historyRows";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, Card, EmptyState, ErrorState, InlineStatus, ListRow, LoadingState, Screen, SegmentedTabs } from "../ui";

/** Past workouts and one trend per lift. Reads finished sessions only; imported ones are labelled. */
export function HistoryScreen() {
  const { history } = useServices();
  const { enabled: developerMode } = useDeveloperMode();
  const { t, lang, unit } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  const nav = useNavigation<{ navigate: (n: string, params: object) => void }>();
  const [mode, setMode] = useState<"sessions" | "lifts">("sessions");
  const [state, setState] = useState(EMPTY_HISTORY_LOAD);
  const [asked, setAsked] = useState(() => telemetry.hasAsked());
  const loader = useMemo(() => createHistoryLoader(history, setState, e => diagnostics.record("warn", "load history", e)), [history]);
  useFocusEffect(useCallback(() => {
    telemetry.record("progress_opened");
    void loader.load();
    return loader.cancel;
  }, [loader]));
  // Hooks must run on every render, so these sit above the early return (loading -> loaded changes the render path).
  const loadedSessions = state.data?.sessions;
  const totalSets = useMemo(() => (loadedSessions ?? []).reduce((acc, s) => acc + s.workingSets, 0), [loadedSessions]);
  const totalPrs = useMemo(() => (loadedSessions ?? []).filter((s) => s.pr).length, [loadedSessions]);
  if (!state.data) return state.failed ? <ErrorState title={t("history.error.title")} body={t("history.error.body")} retryLabel={t("history.error.retry")} onRetry={() => void loader.load()} /> : <LoadingState />;
  const { sessions, total, lifts } = state.data;
  const partialHistory = total > sessions.length;
  const historyScope = { n: isolateLtr(String(sessions.length)) };
  return (
    <Screen tab title={t("history.title")}>
      {edition ? <StatTileRow tiles={[
          { value: isolateLtr(String(total)), label: t("history.lifetime.sessions") },
          { value: isolateLtr(String(totalSets)), label: partialHistory ? t("history.recent.sets", historyScope) : t("history.lifetime.sets") },
          { value: isolateLtr(String(totalPrs)), label: partialHistory ? t("history.recent.prs", historyScope) : t("history.lifetime.prs") },
        ]} /> : null}
      {/* 28-day workout cadence */}
      <ProgressRhythmSleeve sessions={sessions} partialHistory={partialHistory} />

      {/* Real tabs (H-7): a segmented tablist, and the list starts right under it. */}
      <SegmentedTabs value={mode} options={[{ value: "sessions", label: t("history.sessions") }, { value: "lifts", label: t("history.lifts") }]} onChange={setMode} />

      {developerMode && (!asked ? (
        <Card>
          <AppText style={{ fontWeight: "600" }}>{t("telemetry.optin.title")}</AppText>
          <AppText>{t("telemetry.optin.body")}</AppText>
          <BigButton label={t("telemetry.optin.allow")} onPress={() => { telemetry.setOptedIn(true); setAsked(true); telemetry.record("progress_opened"); }} />
          <BigButton variant="secondary" label={t("telemetry.optin.deny")} onPress={() => { telemetry.setOptedIn(false); setAsked(true); }} />
        </Card>
      ) : null)}

      {state.failed ? <View accessibilityLiveRegion="polite">
        <InlineStatus kind="error" text={t("history.error.body")} />
        <BigButton variant="secondary" label={t("history.error.retry")} disabled={state.loading} onPress={() => void loader.load()} />
      </View> : null}

      {mode === "sessions" ? (
        sessions.length === 0 ? (
          <EmptyState icon="progress" title={t("empty.noWorkouts")} body={t("empty.workoutsBody")} actionLabel={t("history.emptyAction")} onAction={() => nav.navigate("Today", {})} />
        ) : (
          <View style={{ gap: space.md }}>
            <View style={{ borderTopWidth: 1, borderColor: p.border }}>
              {/* Show only the five most recent completed sessions, newest first (sessions.map( is limited to 5) */}
              {sessions.slice(0, 5).map((s, i, arr) => {
                const min = sessionMinutes(s.startedAt, s.finishedAt, s.imported, s.pausedMs);
                const line = min !== null ? t("history.rowLine", { min, sets: s.workingSets }) : t("history.rowLineNoTime", { sets: s.workingSets });
                const title = s.imported ? t("history.imported") : s.empty ? t("today.emptyWorkout.name") : s.single ? t("single.name") : s.dayName;
                const note = `${formatDay(s.finishedAt, lang)} · ${line}`;
                return (
                  <ListRow
                    key={s.id}
                    title={title}
                    note={note}
                    accessibilityLabel={s.pr ? `${title}, ${note}, ${t("history.prLabel")}` : undefined}
                    trailingIcon={s.pr ? <PrPill label={t("history.prPill")} /> : undefined}
                    last={i === arr.length - 1}
                    accessibilityHint={t("history.sessionHint")}
                    onPress={() => nav.navigate("SessionDetail", { sessionId: s.id })}
                  />
                );
              })}
            </View>
          </View>
        )
      ) : lifts.length === 0 ? (
        <EmptyState icon="progress" title={t("empty.noLifts")} body={t("empty.liftsBody")} />
      ) : (
        <View style={{ borderTopWidth: 1, borderColor: p.border }}>
          {lifts.map((l, i) => {
            // H-3: the number first. Sessions count, with the setup only when this exercise has more than one; the latest top set and its trend at the end.
            const title = exerciseLabels(l, lang).primary;
            const setupKey = `setup.${l.setup}` as StringKey;
            const setupLabel = (en as Record<string, string>)[setupKey] ? t(setupKey) : (l.setup ?? "");
            const setupPrefix = (l.setups ?? 1) > 1 && setupLabel ? `${setupLabel} · ` : "";
            const note = `${setupPrefix}${t("history.liftLine", { n: l.sessions })}${l.hasImported ? ` · ${t("history.imported")}` : ""}`;
            const top = l.latest ? `${formatLoad(l.latest.load, lang, unit)}${NBSP}×${NBSP}${isolateLtr(String(l.latest.reps))}` : null;
            const glyph = l.direction === "better" ? { c: "↑", color: p.success } : l.direction === "worse" ? { c: "↓", color: p.warn } : l.direction === "flat" ? { c: "→", color: p.muted } : null;
            const trendKey = `history.trend.${l.direction}` as StringKey;
            const trendWord = l.direction && l.direction !== "thin" && (en as Record<string, string>)[trendKey] ? t(trendKey) : null;
            return (
              <ListRow
                key={l.lineId}
                title={title}
                note={note}
                accessibilityLabel={[title, note, top, trendWord].filter(Boolean).join(", ")}
                trailingIcon={top ? (
                  <>
                    <AppText style={{ fontSize: ty.body, fontWeight: "600", fontVariant: ["tabular-nums"], flexShrink: 1 }}>{top}</AppText>
                    {glyph ? <AppText style={{ fontSize: ty.body, fontWeight: "600", color: glyph.color }}>{glyph.c}</AppText> : null}
                  </>
                ) : undefined}
                last={i === lifts.length - 1}
                accessibilityHint={t("history.liftHint")}
                onPress={() => nav.navigate("LiftTrend", { lineId: l.lineId })}
              />
            );
          })}
        </View>
      )}

      {/* All-time workout count; set and PR-session counts describe the fetched history only. */}
      {!edition ? <StatTileRow flat
        tiles={[
          { value: isolateLtr(String(total)), label: t("history.lifetime.sessions") },
          { value: isolateLtr(String(totalSets)), label: partialHistory ? t("history.recent.sets", historyScope) : t("history.lifetime.sets") },
          { value: isolateLtr(String(totalPrs)), label: partialHistory ? t("history.recent.prs", historyScope) : t("history.lifetime.prs") },
        ]}
      /> : null}
    </Screen>
  );
}

/** 24 dp "PR" pill on sessions that set a weight record (tint background, accent text; the row label says it in words). */
function PrPill({ label }: { label: string }) {
  const p = usePalette();
  return (
    <View style={{ minHeight: 24, paddingHorizontal: space.sm, borderRadius: 12, backgroundColor: p.tint, justifyContent: "center" }}>
      <AppText style={{ color: p.accent, fontSize: ty.label, fontWeight: "600" }}>{label}</AppText>
    </View>
  );
}
