import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useServices } from "../AppContext";
import { SessionInProgress, type LibraryExercise } from "../db/programmeRepo";
import { ShortWeekActive, type ActiveShortWeek, type ShortWeekPreview } from "../db/shortWeekRepo";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { space, usePalette } from "../theme";
import { AppText, Chip, EmptyState, ErrorState, LoadingState, Notice, Screen, SectionTitle } from "../ui";
import { ShortWeekImpactCard } from "../components/coach/ShortWeekImpactCard";

const MINUTES = [30, 45, 60, 75, 90];
type Snapshot = { active: ActiveShortWeek | null; maxDays: number; library: Map<string, LibraryExercise>; programmeId: string; versionId: string };
type Reviewed = { value: ShortWeekPreview; days: number; minutes: number | null; snapshot: Snapshot };

export function ShortWeekScreen() {
  const { shortWeek, programmes } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const [snapshot, setSnapshot] = useState<Snapshot | null | undefined>(undefined);
  const [days, setDays] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [preview, setPreview] = useState<Reviewed | null>(null);
  const [failed, setFailed] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [msg, setMsg] = useState<StringKey | null>(null);
  const [error, setError] = useState<StringKey | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const request = useRef(0);
  const currentReview = useRef<ShortWeekPreview | null>(null);

  const refresh = useCallback(async () => {
    const seq = ++request.current;
    currentReview.current = null;
    setSnapshot(undefined); setPreview(null); setFailed(false);
    try {
      const [a, lib, v] = await Promise.all([shortWeek.getActive(), programmes.listExercises(), programmes.getActive()]);
      const draft = v ? await programmes.loadDraft(a ? a.originalVersionId : v.versionId) : null;
      if (seq !== request.current) return;
      setSnapshot(v && draft ? { active: a, maxDays: draft.days.length, library: new Map(lib.map(e => [e.id, e])), programmeId: v.programmeId, versionId: v.versionId } : null);
      setDays(cur => draft ? Math.max(1, Math.min(draft.days.length, cur ?? draft.days.length)) : null);
    } catch { if (seq === request.current) setFailed(true); }
  }, [shortWeek, programmes]);
  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { request.current++; };
  }, [refresh, attempt]));
  useEffect(() => {
    if (!snapshot || snapshot.active || days === null || busy) return;
    let live = true;
    currentReview.current = null;
    setPreview(null); setPreviewFailed(false);
    void shortWeek.preview(days, minutes).then(value => {
      if (!live) return;
      if (value.programmeId !== snapshot.programmeId || value.originalVersionId !== snapshot.versionId) { setPreviewFailed(true); return; }
      currentReview.current = value;
      setPreview({ value, days, minutes, snapshot });
    }).catch(() => { if (live) setPreviewFailed(true); });
    return () => { live = false; };
  }, [shortWeek, snapshot, days, minutes, previewAttempt, busy]);
  const reviewed = preview && preview.snapshot === snapshot && preview.days === days && preview.minutes === minutes ? preview.value : null;

  async function mutate(undo: boolean) {
    if (!snapshot || lock.current || (undo ? !snapshot.active : !reviewed || currentReview.current !== reviewed || days === null)) return;
    lock.current = true; setBusy(true); setMsg(null); setError(null);
    try {
      const [current, active] = await Promise.all([programmes.getActive(), shortWeek.getActive()]);
      if (current?.programmeId !== snapshot.programmeId || current.versionId !== snapshot.versionId || active?.id !== snapshot.active?.id) {
        setError("short.changed"); await refresh(); return;
      }
      if (undo) { const r = await shortWeek.undo(); setMsg(r.restored ? "short.undone" : "short.undoneKept"); }
      else { await shortWeek.apply(days!, minutes); setMsg("short.applied"); }
      await refresh();
    } catch (e) {
      setError(e instanceof SessionInProgress ? "short.openWorkout" : e instanceof ShortWeekActive ? "short.alreadyActive" : "short.writeFailed");
      await refresh();
    } finally { lock.current = false; setBusy(false); }
  }
  if (failed) return <Screen>{msg ? <Notice kind="info">{t(msg)}</Notice> : null}<ErrorState title={t("common.error")} retryLabel={t("history.error.retry")} onRetry={() => setAttempt(n => n + 1)} /></Screen>;
  if (snapshot === undefined) return <LoadingState />;
  if (!snapshot) return <EmptyState icon="progress" title={t("history.saveAsDay.noProgram")} />;
  const nameOf = (id?: string) => (id && snapshot.library.get(id) ? exerciseLabels(snapshot.library.get(id)!, lang).primary : id ?? "");

  return (
    <Screen>
      {msg ? <Notice kind="info">{t(msg)}</Notice> : null}
      {error ? <Notice kind="error">{t(error)}</Notice> : null}
      {!snapshot.active ? <>
        <AppText style={{ color: p.muted }}>{t("short.intro")}</AppText>
        <SectionTitle>{t("short.days")}</SectionTitle>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {Array.from({ length: snapshot.maxDays }, (_, i) => i + 1).map(d => <Chip key={d} radio label={String(d)} selected={days === d} disabled={busy} onPress={() => { if (!lock.current && days !== d) { currentReview.current = null; setDays(d); } }} />)}
        </View>
        <SectionTitle>{t("short.minutes")}</SectionTitle>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <Chip radio label={t("short.minutes.none")} selected={minutes === null} disabled={busy} onPress={() => { if (!lock.current && minutes !== null) { currentReview.current = null; setMinutes(null); } }} />
          {MINUTES.map(m => <Chip key={m} radio label={t("short.minutesValue", { n: m })} selected={minutes === m} disabled={busy} onPress={() => { if (!lock.current && minutes !== m) { currentReview.current = null; setMinutes(m); } }} />)}
        </View>
        <AppText style={{ color: p.muted, fontSize: 13 }}>{t("short.estimate")}</AppText>
        {previewFailed ? <Notice kind="error" actionLabel={t("history.error.retry")} onAction={() => { if (!lock.current) { setPreviewAttempt(n => n + 1); void refresh(); } }}>{t("short.previewFailed")}</Notice> : !reviewed ? <AppText style={{ color: p.muted }}>{t("common.loading")}</AppText> : null}
      </> : null}
      <ShortWeekImpactCard preview={snapshot.active ? null : reviewed} minutes={minutes} active={snapshot.active} nameOf={nameOf} busy={busy} onApply={() => mutate(false)} onUndo={() => mutate(true)} />
    </Screen>
  );
}
