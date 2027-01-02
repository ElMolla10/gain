import type { Measure } from "@gain/engine";
import { useNavigation, usePreventRemove, useRoute, type NavigationAction } from "@react-navigation/native";
import React, { useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useServices } from "../AppContext";
import { DraftInvalid, NoActiveProgramme, ProgrammeChanged, ProgrammeDayLimit, ProgrammeSaveNotUndone, ProgrammeSaveUndone, RepeatedExercise, SessionInProgress, type ReviewedProgramme, type WorkoutDayExercisePreview } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { MAX_DAYS, MAX_SETS } from "../logic/programmeDraft";
import { draftExerciseFromPreview, repeatedExerciseIds } from "../logic/workoutDay";
import { space, type as ty, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, Chip, EmptyState, ErrorState, Field, LoadingState, Notice, Screen, Stepper } from "../ui";

/** Letters that still mark two exercises. Removing one of a pair hides the letter; the group is never saved. */
function liveSuperset(rows: readonly WorkoutDayExercisePreview[], letter: string | null): string | null {
  if (!letter) return null;
  return rows.filter((r) => r.superset === letter).length >= 2 ? letter : null;
}

/**
 * Review one finished workout as a new program day, then save it on purpose.
 * Edits here change only this day. Nothing is written until Save.
 */
export function SaveWorkoutDayScreen() {
  const { programmes } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const nav = useNavigation<{ goBack: () => void; dispatch: (action: NavigationAction) => void }>();
  const { fontScale, width } = useWindowDimensions();
  const stacked = width < 350 || fontScale >= 1.3;
  const sessionId = (useRoute().params as { sessionId: string }).sessionId;
  const [state, setState] = useState<"loading" | "none" | "ready" | "error">("loading");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<WorkoutDayExercisePreview[]>([]);
  const [atLimit, setAtLimit] = useState(false);
  const [groupingNotSaved, setGroupingNotSaved] = useState(false);
  const [reviewed, setReviewed] = useState<ReviewedProgramme>({ programmeId: null, versionId: null });
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  const committed = useRef(false);
  usePreventRemove(saving, ({ data }) => { if (committed.current) nav.dispatch(data.action); });
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<DraftInvalid["problems"]>([]);

  useEffect(() => {
    let live = true;
    setState("loading");
    setMessage(null); setAtLimit(false);
    (async () => {
      const [preview, active] = await Promise.all([programmes.previewWorkoutDay(sessionId), programmes.getActive()]);
      if (!live) return;
      if (!preview) {
        setState("none");
        return;
      }
      setName(preview.empty ? t("today.emptyWorkout.name") : preview.dayName === "Single workout" ? t("single.name") : preview.dayName);
      setRows(preview.exercises);
      setGroupingNotSaved(preview.groupingNotSaved);
      setReviewed(active ? { programmeId: active.programmeId, versionId: active.versionId } : { programmeId: null, versionId: null });
      if (active) {
        const draft = await programmes.loadDraft(active.versionId);
        if (!live) return;
        if (draft.days.length >= MAX_DAYS) { setAtLimit(true); setMessage(t("history.saveAsDay.dayLimit")); }
      } else setMessage(t("history.saveAsDay.noProgram"));
      setState("ready");
    })().catch(() => {
      if (live) setState("error");
    });
    return () => {
      live = false;
    };
  }, [programmes, sessionId, t, attempt]);

  if (state === "loading") return <LoadingState />;
  if (state === "error") return <ErrorState title={t("common.error")} retryLabel={t("history.error.retry")} onRetry={() => setAttempt(n => n + 1)} />;
  if (state === "none") return <EmptyState icon="progress" title={t("history.saveAsDay.missing")} />;

  const patch = (index: number, partial: Partial<WorkoutDayExercisePreview>) => {
    if (lock.current) return;
    setRows((curr) => curr.map((r, i) => (i === index ? { ...r, ...partial } : r)));
  };
  const move = (from: number, to: number) => {
    if (lock.current) return;
    setRows((curr) => {
      if (to < 0 || to >= curr.length || from === to) return curr;
      const next = [...curr];
      const [row] = next.splice(from, 1);
      next.splice(to, 0, row!);
      return next;
    });
  };
  const range = (measure: Measure): { from: StringKey; to: StringKey; step: number; max: number } =>
    measure === "time"
      ? { from: "prog.ex.secFrom", to: "prog.ex.secTo", step: 5, max: 3600 }
      : measure === "distance"
        ? { from: "prog.ex.metresFrom", to: "prog.ex.metresTo", step: 5, max: 5000 }
        : { from: "prog.ex.repsFrom", to: "prog.ex.repsTo", step: 1, max: 100 };

  async function save() {
    if (lock.current || committed.current || !reviewed.programmeId || atLimit || !name.trim() || rows.length === 0 || repeatedExerciseIds(rows.map(r => r.exerciseId)).size > 0) return;
    lock.current = true;
    setSaving(true);
    setProblems([]);
    setMessage(null);
    try {
      const result = await programmes.saveWorkoutAsDay({ name, exercises: rows.map((r) => draftExerciseFromPreview(r)) }, reviewed);
      if (!result.changed) {
        setMessage(t("prog.noChange"));
        return;
      }
      committed.current = true;
      nav.goBack();
    } catch (e) {
      if (e instanceof RepeatedExercise) setMessage(t("history.saveAsDay.repeated"));
      else if (e instanceof ProgrammeChanged) setMessage(t("history.saveAsDay.programmeChanged"));
      else if (e instanceof ProgrammeDayLimit) setMessage(t("history.saveAsDay.dayLimit"));
      else if (e instanceof SessionInProgress) setMessage(t("prog.openWorkout"));
      else if (e instanceof NoActiveProgramme) setMessage(t("history.saveAsDay.noProgram"));
      else if (e instanceof ProgrammeSaveUndone) setMessage(t("history.saveAsDay.saveUndone"));
      else if (e instanceof ProgrammeSaveNotUndone) setMessage(t("history.saveAsDay.saveNotUndone"));
      else if (e instanceof DraftInvalid) setProblems(e.problems);
      else setMessage(t("prog.saveFailed"));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  const repeated = repeatedExerciseIds(rows.map((r) => r.exerciseId));

  return (
    <Screen
      footerInline={stacked}
      footer={
        <View style={{ gap: space.sm }}>
          <AppText style={{ color: p.muted, fontSize: ty.caption }}>{t("history.saveAsDay.keeps")}</AppText>
          {message ? <Notice kind="warn">{message}</Notice> : null}
          {problems[0] ? <Notice kind="error">{t(`prog.problem.${problems[0].code}` as StringKey, { day: (problems[0].day ?? 0) + 1 })}</Notice> : null}
          <BigButton label={t("history.saveAsDay")} disabled={saving || !reviewed.programmeId || atLimit || !name.trim() || !rows.length || repeated.size > 0} loading={saving} onPress={() => void save()} />
        </View>
      }
    >
      <Notice kind="info">{t("history.saveAsDay.straight")}</Notice>
      {groupingNotSaved ? <Notice kind="info">{t("history.saveAsDay.supersetNote")}</Notice> : null}
      {repeated.size > 0 ? <Notice kind="warn">{t("history.saveAsDay.repeated")}</Notice> : null}
      <Field wrap label={t("prog.day.name")} value={name} onChangeText={value => { if (!lock.current) setName(value); }} />
      {rows.length === 0 ? <Notice kind="warn">{t("history.saveAsDay.empty")}</Notice> : null}
      {rows.map((r, i) => {
        const spec = range(r.measure);
        const letter = liveSuperset(rows, r.superset);
        return (
          <View key={r.slot} style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{exerciseLabels(r, lang).primary}</AppText>
            {letter ? <AppText style={{ color: p.muted }}>{t("history.saveAsDay.superset", { letter })}</AppText> : null}
            {repeated.has(r.exerciseId) ? <AppText style={{ color: p.muted }}>{t("history.saveAsDay.repeatedRow")}</AppText> : null}
            {r.sets > MAX_SETS ? <Notice kind="warn">{t("history.saveAsDay.setsOver", { n: r.sets })}</Notice> : null}
            <Stepper stacked={stacked} label={t("prog.ex.sets")} value={r.sets} min={1} max={Math.max(MAX_SETS, r.sets)} onChange={(n) => patch(i, { sets: n })} />
            <Stepper stacked={stacked} label={t(spec.from)} value={r.repMin} min={1} max={spec.max} step={spec.step} onChange={(n) => patch(i, { repMin: n, repMax: Math.max(r.repMax, n) })} />
            <Stepper stacked={stacked} label={t(spec.to)} value={r.repMax} min={r.repMin} max={spec.max} step={spec.step} onChange={(n) => patch(i, { repMax: n })} />
            <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
              <Chip disabled={saving || i === 0} label={t("prog.up")} onPress={() => move(i, i - 1)} />
              <Chip disabled={saving || i === rows.length - 1} label={t("prog.down")} onPress={() => move(i, i + 1)} />
              <Chip label={t("prog.ex.remove")} disabled={saving} tone="danger" onPress={() => { if (!lock.current) setRows((curr) => curr.filter((_, j) => j !== i)); }} />
            </View>
          </View>
        );
      })}
      {problems.slice(1).map((pr, i) => (
        <Notice key={`${pr.code}-${i}`} kind="error">{t(`prog.problem.${pr.code}` as StringKey, { day: (pr.day ?? 0) + 1 })}</Notice>
      ))}
      <ArDraftNote />
    </Screen>
  );
}
