import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import React, { useCallback, useRef, useState } from "react";
import { Alert, Platform, Share, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useServices } from "../AppContext";
import { telemetry } from "../achievementTelemetry";
import { diagnostics } from "../diagnostics";
import { perfMarks } from "../perfMarks";
import type { PerfSummary } from "../logic/perfMarks";
import { TELEMETRY_EVENTS, type GateCounters, type TelemetryState } from "../logic/achievementTelemetry";
import { buildFeedbackMessage } from "../logic/diagnostics";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n/strings";
import { formatDayFull } from "../logic/dateText";
import { localDateText } from "../logic/trendChart";
import { space, usePalette } from "../theme";
import { AppText, BigButton, Chip, InlineStatus, Screen } from "../ui";

/**
 * Diagnostics (Step 18, draft): a crash log kept ON THIS PHONE (on by default, can be switched off and cleared) and a report the lifter can
 * read first and then share by hand. This diagnostic report is never automatically uploaded.
 */
export function DiagnosticsScreen() {
  const { db } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [on, setOn] = useState(true);
  const [report, setReport] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [notes, setNotes] = useState<TelemetryState>(() => telemetry.snapshot());
  const [gates, setGates] = useState<GateCounters>(() => telemetry.gates());

  const context = useCallback(async () => {
    let schema: number | null = null;
    try {
      schema = Number((await db.get<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? null);
    } catch {
      schema = null;
    }
    return { appVersion: Constants.expoConfig?.version ?? "?", platform: Platform.OS, osVersion: Platform.Version, language: lang, schemaVersion: schema };
  }, [db, lang]);
  const build = useCallback(async () => diagnostics.report(await context()), [context]);

  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { await job(); }
    catch (e) { setMsg(t("data.shareFailed", { detail: e instanceof Error ? e.message : String(e) })); }
    finally { lock.current = false; setBusy(false); }
  }
  const confirm = (label: StringKey, body: StringKey, action: () => void) => {
    if (lock.current) return;
    Alert.alert(t(label), t(body), [
      { text: t("sync.offDelete.cancel"), style: "cancel" },
      { text: t(label), style: "destructive", onPress: () => { if (!lock.current) action(); } },
    ]);
  };

  /** Text-only share sheet: the lifter edits the message and picks where it goes; the app sends nothing. */
  async function sendFeedback() {
    setMsg(null);
    try {
      const message = buildFeedbackMessage(diagnostics.entries(), await context(), {
        title: t("diag.fb.title"),
        did: t("diag.fb.did"),
        expected: t("diag.fb.expected"),
        lost: t("diag.fb.lost"),
        tech: t("diag.fb.tech"),
        crashNotes: t("diag.fb.crashNotes"),
        latest: t("diag.fb.latest"),
      });
      await Share.share({ message, title: t("diag.fb.title") });
    } catch (e) {
      setMsg(t("data.shareFailed", { detail: e instanceof Error ? e.message : String(e) }));
    }
  }

  const [timings, setTimings] = useState<PerfSummary[]>(() => perfMarks.summary());
  useFocusEffect(
    useCallback(() => {
      setOn(diagnostics.isEnabled());
      setCount(diagnostics.entries().length);
      setNotes(telemetry.snapshot());
      setGates(telemetry.gates());
      setTimings(perfMarks.summary());
      setReport(null);
    }, []),
  );

  async function share() {
    setMsg(null);
    try {
      const body = report ?? (await build());
      const name = `gain-diagnostics-${localDateText(Date.now())}.txt`;
      const f = new File(Paths.cache, name);
      f.create({ overwrite: true });
      f.write(body);
      if (!(await Sharing.isAvailableAsync())) return setMsg(t("data.noSharing"));
      await Sharing.shareAsync(f.uri, { mimeType: "text/plain", dialogTitle: name });
    } catch (e) {
      setMsg(t("data.shareFailed", { detail: e instanceof Error ? e.message : String(e) }));
    }
  }

  return (
    <Screen>
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <AppText style={{ color: p.muted }}>{t("diag.intro")}</AppText>
        <AppText style={{ color: p.muted }}>{t("diag.draft")}</AppText>
      </View>
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <AppText style={{ fontWeight: "600" }}>{t("diag.log")}</AppText>
        <AppText style={{ color: p.muted }}>{t("diag.logNote")}</AppText>
        <AppText>{t("diag.count", { n: count })}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <Chip radio label={t("diag.on")} disabled={busy} selected={on} onPress={() => { if (!lock.current) { diagnostics.setEnabled(true); setOn(diagnostics.isEnabled()); setReport(null); } }} />
          <Chip radio label={t("diag.off")} disabled={busy} selected={!on} onPress={() => { if (!lock.current) { diagnostics.setEnabled(false); setOn(diagnostics.isEnabled()); setReport(null); } }} />
        </View>
      </View>
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <BigButton label={t("diag.preview")} variant="secondary" disabled={busy} onPress={() => void run(async () => { setMsg(null); setReport(await build()); })} />
        {report ? (
          <AppText ltr selectable style={{ fontSize: 13, color: p.text }}>
            {report}
          </AppText>
        ) : null}
        <BigButton label={t("diag.share")} variant="secondary" disabled={busy} onPress={() => void run(share)} />
        <AppText style={{ color: p.muted, fontSize: 13 }}>{t("diag.shareNote")}</AppText>
        <BigButton label={t("diag.feedback")} variant="secondary" disabled={busy} onPress={() => void run(sendFeedback)} />
        <AppText style={{ color: p.muted, fontSize: 13 }}>{t("diag.feedbackNote")}</AppText>
        <BigButton
          label={t("diag.clear")}
          variant="danger"
          disabled={busy}
          onPress={() => confirm("diag.clear", "diag.clearConfirm", () => {
            diagnostics.clear();
            const n = diagnostics.entries().length;
            setCount(n); setReport(null);
            setMsg(t(n === 0 ? "diag.cleared" : "diag.clearFailed"));
          })}
        />
        {msg ? <InlineStatus kind="info" text={msg} /> : null}
      </View>
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("diag.perf.title")}</AppText>
        <AppText style={{ color: p.muted }}>{t("diag.perf.note")}</AppText>
        {timings.length === 0 ? <AppText>{t("diag.perf.empty")}</AppText> : timings.map((r) => (
          <AppText key={r.name}>{t("diag.perf.row", { name: r.name, n: r.n, median: r.median, p90: r.p90 })}</AppText>
        ))}
        <BigButton label={t("diag.perf.clear")} variant="secondary" disabled={busy} onPress={() => confirm("diag.perf.clear", "diag.clearConfirm", () => { perfMarks.clear(); setTimings(perfMarks.summary()); })} />
      </View>
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <AppText style={{ fontWeight: "600" }}>{t("telemetry.title")}</AppText>
        <AppText style={{ color: p.muted }}>{t("telemetry.intro")}</AppText>
        <AppText>{t("telemetry.enabled")}: {notes.optedIn ? t("diag.on") : t("diag.off")}</AppText>
        {TELEMETRY_EVENTS.map((event) => {
          const row = notes.events[event];
          const when = row.lastAt ? formatDayFull(row.lastAt, lang) : t("telemetry.never");
          return (
            <View key={event} style={{ gap: 2 }}>
              <AppText>
                {t(`telemetry.event.${event}` as StringKey)}: {row.count}
              </AppText>
              <AppText style={{ color: p.muted, fontSize: 13 }}>{t("telemetry.last", { when })}</AppText>
            </View>
          );
        })}
        <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("telemetry.gates.title")}</AppText>
        <AppText style={{ color: p.muted }}>{t("telemetry.gates.note")}</AppText>
        <AppText>{t("telemetry.gates.comprehension", { n: gates.comprehension })}</AppText>
        <AppText>{t("telemetry.gates.rest", { n: gates.restDaySafety })}</AppText>
        <AppText>{t("telemetry.gates.integrity", { n: gates.engineIntegrity })}</AppText>
        <AppText>{t("telemetry.gates.engagement", { progress: gates.engagement.progressOpened28d, shares: gates.engagement.shareCards28d })}</AppText>
        <BigButton
          label={t("telemetry.clear")}
          variant="danger"
          disabled={busy}
          onPress={() => confirm("telemetry.clear", "diag.clearConfirm", () => {
            telemetry.clear();
            const next = telemetry.snapshot();
            setNotes(next); setGates(telemetry.gates());
            setMsg(t(TELEMETRY_EVENTS.every(e => next.events[e].count === 0) && next.checklist.savedAt === null ? "telemetry.cleared" : "diag.clearFailed"));
          })}
        />
      </View>
    </Screen>
  );
}
