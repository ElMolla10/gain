import React, { useCallback, useMemo, useRef, useState } from "react";
import { Alert, View, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useServices } from "../AppContext";
import type { LibraryExercise } from "../db/programmeRepo";
import type { PaceResult, WeighIn } from "../db/goalRepo";
import type { StoredReview } from "../db/weeklyRepo";
import { changeText } from "../components/WeeklyReviewCard";
import { GoalHeroIronCard } from "../components/goals/GoalHeroIronCard";
import { DateSelect } from "../components/DateSelect";
import { ExercisePicker } from "../components/ExercisePicker";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { buildGoal, emptyGoalForm, keepOriginalKg, parseWeighIn, prefillFromGoal, type GoalForm, type GoalPrefillKg } from "../logic/goalForm";
import { parseNumber } from "../logic/gymInput";
import { MUSCLE_GROUPS } from "../logic/exposure";
import { describePace } from "../logic/paceText";
import { unitToKg } from "../logic/units";
import { formatDay } from "../logic/dateText";
import { footerMode } from "../logic/onboardingLayout";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, Chip, ErrorState, Field, InlineStatus, LoadingState, Notice, Screen, SectionTitle } from "../ui";
import { HealthNote } from "../components/HealthNote";
import { diagnostics } from "../diagnostics";

/** Goals and pace: the one goal, how it stands, and weigh-ins. Pace is an estimate from the lifter's logs and says so. */
export function GoalsScreen() {
  const { goals, programmes, weekly } = useServices();
  const { t, lang, fmt, unit, unitText } = useI18n();
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const [pace, setPace] = useState<PaceResult | null>(null);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [weighIns, setWeighIns] = useState<WeighIn[]>([]);
  const [form, setForm] = useState<GoalForm>(emptyGoalForm());
  const [kept, setKept] = useState<GoalPrefillKg>({});
  const [editing, setEditing] = useState(false);
  const [picker, setPicker] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [weighText, setWeighText] = useState("");
  const [weighBad, setWeighBad] = useState(false);
  const [saved, setSaved] = useState(false);
  const [decided, setDecided] = useState<StoredReview[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"goal" | "weigh" | null>(null);
  const busyRef = useRef(false);

  const [reading, setReading] = useState(true);
  const [readFailed, setReadFailed] = useState(false);
  const readVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++readVersion.current;
    setReadFailed(false);
    setReading(true);
    try {
      const [nextPace, weights, exercises, reviews] = await Promise.all([
        goals.getPace(Date.now()), goals.listWeighIns(10), programmes.listExercises(), weekly.listDecided(10),
      ]);
      if (version !== readVersion.current) return;
      setPace(nextPace);
      setWeighIns(weights);
      setLibrary(exercises);
      setDecided(reviews);
    } catch (e) {
      if (version !== readVersion.current) return;
      diagnostics.record("warn", "goals refresh", e);
      setReadFailed(true);
    } finally {
      if (version === readVersion.current) setReading(false);
    }
  }, [goals, programmes, weekly]);
  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { readVersion.current++; };
  }, [refresh]));

  function edit() {
    if (busyRef.current || !pace || readFailed || reading) return;
    const pre = pace.kind === "none" ? { form: emptyGoalForm(), kept: {} } : prefillFromGoal(pace.goal, unit);
    setForm(pre.form);
    setKept(pre.kept);
    setProblems([]);
    setFailed(null);
    setSaved(false);
    setEditing(true);
  }

  const byId = useMemo(() => new Map(library.map((e) => [e.id, e])), [library]);
  const nameOf = (id: string | null) => (id && byId.get(id) ? exerciseLabels(byId.get(id)!, lang).primary : "");
  const text = pace ? describePace(pace, { t, fmt, exerciseName: pace.kind === "lift" ? nameOf(pace.goal.exerciseId) : "", muscleName: (m) => t(`muscle.${m}` as StringKey) }) : null;
  const set = (patch: Partial<GoalForm>) => {
    if (busyRef.current) return;
    setSaved(false);
    setForm((f) => ({ ...f, ...patch }));
  };
  const row = (children: React.ReactNode) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{children}</View>;

  /** One Goals write at a time (a double tap does nothing); a failure is recorded and shown next to its card, never an unhandled rejection. */
  async function run(action: "save" | "weigh" | "clear" | "delete", fn: () => Promise<void>) {
    if (busyRef.current || reading || readFailed) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      diagnostics.record("error", `goals ${action}`, e);
      setFailed(action === "save" || action === "clear" ? "goal" : "weigh");
      return;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (busyRef.current) return;
    const r = buildGoal(form, unit, Date.now());
    setProblems(r.problems);
    if (!r.goal) return;
    const goal = keepOriginalKg(r.goal, form, kept); // an untouched field saves the stored kg exactly
    await run("save", async () => {
      await goals.setGoal(goal);
      setSaved(true);
      setEditing(false);
    });
  }
  async function weigh() {
    if (busyRef.current) return;
    const kg = parseWeighIn(weighText, unit, unitToKg, parseNumber);
    setWeighBad(kg === null);
    if (kg === null) return;
    await run("weigh", async () => {
      await goals.addWeighIn(kg);
      setWeighText("");
    });
  }
  // Destructive actions ask first (no undo).
  const askClear = () => {
    Alert.alert(t("goals.clear.confirmTitle"), t("goals.clear.confirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("goals.clear"), style: "destructive", onPress: () => void run("clear", () => goals.clearGoal()) },
    ]);
  };
  const askDelete = (w: WeighIn) => {
    Alert.alert(t("goals.weighIn.deleteTitle"), t("goals.weighIn.deleteBody", { weight: fmt(w.kg), date: formatDay(w.at, lang) }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("goals.weighIn.delete"), style: "destructive", onPress: () => void run("delete", () => goals.deleteWeighIn(w.id)) },
    ]);
  };

  if (readFailed && !editing) return <ErrorState title={t("goals.readFailed")} retryLabel={t("data.retry")} onRetry={() => void refresh()} />;
  if (!pace || (reading && !editing && !busy)) return <LoadingState />;

  if (editing) return (
    <Screen key="edit" footerInline={footerMode(fontScale) === "inline"} footer={
      <View style={{ gap: space.sm }}>
        {problems.map((c, i) => <InlineStatus key={i} kind="error" text={t(`ob.problem.${c}` as StringKey, { min: fmt(30), max: fmt(300) })} />)}
        {failed === "goal" ? <InlineStatus kind="error" text={t("goals.saveFailed")} /> : null}
        <BigButton hero label={t("goals.save")} loading={busy} disabled={reading || readFailed} onPress={() => void save()} />
      </View>
    }>
      <BigButton variant="secondary" label={t("common.cancel")} disabled={busy} onPress={() => { if (!busyRef.current) { setEditing(false); setFailed(null); } }} />
      <SectionTitle>{t("goals.edit")}</SectionTitle>
      {row((["lift", "bodyweight", "muscle"] as const).map(k => <Chip radio key={k} label={t(`ob.goal.${k}` as StringKey)} selected={form.kind === k} disabled={busy} onPress={() => set({ kind: k })} />))}
      {form.kind === "lift" ? (
        <>
          <BigButton label={nameOf(form.exerciseId) || t("goals.chooseExercise")} variant="secondary" disabled={busy} onPress={() => setPicker(true)} />
          <Field label={t("ob.goal.load", { unit: unitText })} value={form.loadText} onChangeText={s => set({ loadText: s })} numeric />
          <Field label={t("ob.goal.reps")} value={form.repsText} onChangeText={s => set({ repsText: s })} numeric />
        </>
      ) : null}
      {form.kind === "bodyweight" ? <Field label={t("ob.goal.weight", { unit: unitText })} value={form.weightText} onChangeText={s => set({ weightText: s })} numeric /> : null}
      {form.kind === "muscle" ? row(MUSCLE_GROUPS.filter(m => m !== "other").map(m => <Chip radio key={m} label={t(`muscle.${m}` as StringKey)} selected={form.muscle === m} disabled={busy} onPress={() => set({ muscle: m })} />)) : null}
      {form.kind === "lift" || form.kind === "bodyweight" ? <DateSelect label={t("ob.goal.date")} value={form.dateText} onChange={s => set({ dateText: s })} years="future" span={10} /> : null}
      <ExercisePicker
        visible={picker}
        exercises={library.filter(e => e.measure === "reps")}
        onClose={() => setPicker(false)}
        onCreate={async input => {
          const id = await programmes.createExercise(input);
          try { setLibrary(await programmes.listExercises()); }
          catch (e) { diagnostics.record("warn", "goal exercise refresh", e); setReadFailed(true); }
          return id;
        }}
        onPick={id => { set({ exerciseId: id }); setPicker(false); }}
      />
      {readFailed ? <><Notice kind="warn">{t("goals.readFailed")}</Notice><BigButton variant="secondary" label={t("data.retry")} disabled={reading} onPress={() => void refresh()} /></> : null}
    </Screen>
  );

  return (
    <Screen key="overview">
      <SectionTitle>{t("goals.current")}</SectionTitle>
      {pace.kind === "lift" ? (
        <GoalHeroIronCard
          exerciseName={nameOf(pace.goal.exerciseId) || t("goals.chooseExercise")}
          currentE1rm={pace.pace.currentE1rm}
          targetE1rm={pace.pace.targetE1rm}
          unit={unit}
          projectedDate={pace.pace.projectedDate}
          paceStatus={pace.pace.status}
          ratePerExposure={pace.pace.ratePerExposure}
          exposuresLeft={pace.pace.exposuresLeft}
        />
      ) : null}
      {text ? (
        <View style={{ gap: space.sm }}>
          <AppText style={{ fontSize: ty.section, fontWeight: "600" }}>{pace.kind === "none" ? t("goals.none") : text.headline}</AppText>
          {text.details.map((d, i) => <AppText key={i} style={{ color: p.muted }}>{d}</AppText>)}
        </View>
      ) : null}
      {pace.kind !== "none" ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("goals.estimate")}</AppText> : null}
      {saved ? <InlineStatus kind="success" text={t("goals.saved")} /> : null}
      <BigButton variant={pace.kind === "none" ? "primary" : "secondary"} icon="edit" label={t("goals.edit")} disabled={busy} onPress={edit} />
      {pace.kind !== "none" ? <BigButton label={t("goals.clear")} variant="danger" disabled={busy} onPress={askClear} /> : null}
      {failed === "goal" ? <InlineStatus kind="error" text={t("goals.saveFailed")} /> : null}

      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.lg, gap: space.md }}>
        <SectionTitle>{t("goals.weighIn")}</SectionTitle>
        <Field label={t("goals.weighIn.field", { unit: unitText })} value={weighText} onChangeText={s => { if (!busyRef.current) { setWeighBad(false); setWeighText(s); } }} numeric />
        {weighBad ? <InlineStatus kind="error" text={t("goals.weighIn.bad", { min: fmt(30), max: fmt(300) })} /> : null}
        <BigButton variant={pace.kind === "none" ? "secondary" : "primary"} label={t("goals.weighIn.save")} disabled={busy} onPress={() => void weigh()} />
        {failed === "weigh" ? <InlineStatus kind="error" text={t("goals.saveFailed")} /> : null}
        <SectionTitle>{t("goals.weighIn.recent")}</SectionTitle>
        {weighIns.length === 0 ? <AppText style={{ color: p.muted }}>{t("goals.weighIn.none")}</AppText> : null}
        {weighIns.map(w => (
          <View key={w.id} style={{ borderTopWidth: 1, borderColor: p.border, paddingVertical: space.sm, flexDirection: width < 360 || fontScale > 1.3 ? "column" : "row", justifyContent: "space-between", alignItems: width < 360 || fontScale > 1.3 ? "stretch" : "center", gap: space.sm }}>
            <View style={{ flex: 1, gap: space.xs }}>
              <AppText style={{ color: p.muted }}>{formatDay(w.at, lang)}</AppText>
              <AppText style={{ fontSize: ty.section, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{fmt(w.kg)}</AppText>
            </View>
            <BigButton variant="danger" label={t("goals.weighIn.delete")} disabled={busy} onPress={() => askDelete(w)} />
          </View>
        ))}
      </View>
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.lg, gap: space.md }}>
        <SectionTitle>{t("weekly.history")}</SectionTitle>
        {decided.length === 0 ? <AppText style={{ color: p.muted }}>{t("weekly.history.none")}</AppText> : null}
        {decided.map(d => (
          <View key={d.id} style={{ gap: space.xs, borderTopWidth: 1, borderColor: p.border, paddingTop: space.sm }}>
            <AppText style={{ fontWeight: "600" }}>
              {t("weekly.week", { date: d.weekStart })} · {t(`weekly.status.${d.status}` as StringKey)}
            </AppText>
            <AppText style={{ color: p.muted }}>{d.applied?.kind === "move_date" ? changeText({ kind: "move_date", newDate: d.applied.newDate }, t) : changeText(d.review.change, t)}</AppText>
          </View>
        ))}
      </View>
      <HealthNote />
    </Screen>
  );
}
