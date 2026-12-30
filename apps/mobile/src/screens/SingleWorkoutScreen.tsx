import { estimateStartingLoad, findSpec } from "@gain/engine";
import { topTrustedSet } from "../logic/lastTop";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useServices } from "../AppContext";
import { ExercisePicker } from "../components/ExercisePicker";
import type { LibraryExercise } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import { exerciseLabels, formatLoad, isolateLtr, NBSP } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { EN_DASH } from "../logic/bidiText";
import { footerMode } from "../logic/onboardingLayout";
import { comebackLoad } from "../logic/returnToTraining";
import {
  applyStyleToPlan,
  applyVolumeStyleSuggestion,
  chosenStyleOfPlan,
  defaultSavedOneOffName,
  generateSingleWorkout,
  previewSets,
  recentGroupsFromSessions,
  SINGLE_MUSCLES,
  type SingleWorkoutMode,
  type SingleWorkoutPlan,
  type TrainingStyle,
} from "../logic/singleWorkout";
import type { LibraryGroup } from "../db/library/types";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, Chip, ErrorState, LoadingState, Notice, QuietAction, Screen, SectionTitle } from "../ui";

type Nav = {
  navigate: (name: "Workout" | "Tabs", params?: { dayId?: string; screen?: string }) => void;
  goBack: () => void;
  setOptions: (opts: { headerRight?: () => React.ReactNode; title?: string }) => void;
};

interface PreviewRow {
  exerciseId: string;
  name: string;
  sets: number;
  repMin: number;
  repMax: number;
  load: number | null;
}

export function SingleWorkoutScreen() {
  const { db, repos, workout, programmes, savedOneOffs } = useServices();
  const { t, lang, unit } = useI18n();
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const { fontScale } = useWindowDimensions();

  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [muscles, setMuscles] = useState<LibraryGroup[]>([]);
  const [style, setStyle] = useState<TrainingStyle | null>(null);
  const [tired, setTired] = useState<boolean | null>(null);
  const [include, setInclude] = useState<string[]>([]);
  const [exclude, setExclude] = useState<string[]>([]);
  const [pick, setPick] = useState<"include" | "exclude" | null>(null);
  const [review, setReview] = useState<{ plan: SingleWorkoutPlan; rows: PreviewRow[]; variant: number } | null>(null);
  const plan = review?.plan ?? null;
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<"build" | "style" | "start" | "save" | null>(null);
  const operation = useRef(false);
  const [openDayId, setOpenDayId] = useState<string | null>(null);
  const [gymReady, setGymReady] = useState(false);
  const [ready, setReady] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const readVersion = useRef(0);
  const focused = useRef(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const saved = useRef(false);

  const load = useCallback(async () => {
    const version = ++readVersion.current;
    setReady(false);
    setReadFailed(false);
    try {
      const [lib, gymId, open] = await Promise.all([programmes.listExercises(), repos.getActiveGymId(), workout.getOpenSession()]);
      if (version !== readVersion.current) return;
      setLibrary(lib);
      setGymReady(!!gymId);
      setOpenDayId(open?.dayId ?? null);
      setReady(true);
    } catch {
      if (version === readVersion.current) setReadFailed(true);
    }
  }, [programmes, repos, workout]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    return () => { focused.current = false; readVersion.current++; };
  }, [load]));

  const begin = useCallback((kind: NonNullable<typeof busy>) => {
    if (operation.current) return false;
    operation.current = true;
    setBusy(kind);
    setMessage(null);
    return true;
  }, []);
  const end = useCallback(() => {
    operation.current = false;
    setBusy(null);
  }, []);
  const resetSaved = useCallback(() => {
    saved.current = false;
    setSavedNote(null);
  }, []);

  const buildPreview = useCallback(
    async (next: SingleWorkoutPlan, exercises: LibraryExercise[], gym: Awaited<ReturnType<typeof repos.loadGymFingerprint>> | null): Promise<PreviewRow[]> => {
      const nameOf = (id: string) => {
        const ex = exercises.find(e => e.id === id);
        return ex ? exerciseLabels(ex, lang).primary : id;
      };
      if (!gym) {
        return next.exercises.map((rx) => ({ exerciseId: rx.exerciseId, name: nameOf(rx.exerciseId), sets: previewSets(rx.sets, next.tired), repMin: rx.repMin, repMax: rx.repMax, load: null }));
      }
      const bwRaw = await repos.getSetting("bodyweight_kg");
      const bw = bwRaw ? Number(bwRaw) : NaN;
      const rows: PreviewRow[] = [];
      for (const rx of next.exercises) {
        const ad = await repos.adHocDayExercise(rx.exerciseId);
        const name = nameOf(rx.exerciseId);
        if (!ad) {
          rows.push({ exerciseId: rx.exerciseId, name, sets: previewSets(rx.sets, next.tired), repMin: rx.repMin, repMax: rx.repMax, load: null });
          continue;
        }
        const { proposal, line, lineId } = await workout.liveProposal(
          {
            exerciseId: ad.exerciseId,
            name: ad.nameEn,
            measure: ad.measure,
            equipment: ad.equipment,
            setup: ad.setup,
            repMin: rx.repMin,
            repMax: rx.repMax,
            programmeRepMin: rx.repMin,
            programmeRepMax: rx.repMax,
            repCeiling: rx.repMax,
            repCeilingIsCustom: false,
            isGoalLift: false,
            trackEffort: false,
            sets: rx.sets,
            topSets: null,
          },
          gym,
        );
        const history = await workout.getHistory(line, lineId, true);
        const latest = history.at(-1);
        const lastTop = topTrustedSet(latest?.sets.filter((s) => !s.warmup && !s.tags?.includes("drop")));
        const previousStyle = chosenStyleOfPlan(next) ? await workout.previousStyleAppearance(rx.exerciseId) : null;
        const suggested = applyVolumeStyleSuggestion(
          next,
          proposal,
          lastTop ? { load: lastTop.load, reps: lastTop.reps } : previousStyle ? { load: previousStyle.load, reps: previousStyle.reps } : null,
          ad.loadSpec ?? findSpec(gym, ad.equipment),
          ad.setup,
          rx.repMin,
          chosenStyleOfPlan(next),
          previousStyle,
        );
        let load = suggested.status === "proposed" ? suggested.load : null;
        if (load === null) {
          const est = estimateStartingLoad({
            pattern: ad.pattern,
            equipment: ad.equipment,
            setup: ad.setup,
            bodyweightKg: Number.isFinite(bw) ? bw : null,
            spec: ad.loadSpec ?? findSpec(gym, ad.equipment),
          });
          load = est?.load ?? null;
        }
        if (next.tired) load = comebackLoad(load, ad.loadSpec ?? findSpec(gym, ad.equipment), ad.setup, 1);
        rows.push({ exerciseId: rx.exerciseId, name, sets: previewSets(rx.sets, next.tired), repMin: rx.repMin, repMax: rx.repMax, load });
      }
      return rows;
    },
    [lang, repos, workout],
  );

  const recentGroups = useCallback(async () => {
    const sessions = await db.all<{ id: string }>(
      `SELECT s.id FROM session s WHERE s.status = 'finished' AND s.deleted_at IS NULL AND s.finished_at IS NOT NULL
        ORDER BY s.finished_at DESC LIMIT 4`,
    );
    const packed: { exercises: Pick<LibraryExercise, "seedKey" | "pattern" | "equipment">[] }[] = [];
    for (const s of sessions) {
      const rows = await db.all<{ seed_key: string | null; pattern: string; equipment: LibraryExercise["equipment"] }>(
        `SELECT DISTINCT e.seed_key, e.pattern, e.equipment FROM workout_set ws JOIN exercise e ON e.id = ws.exercise_id
          WHERE ws.session_id = ? AND ws.deleted_at IS NULL`,
        [s.id],
      );
      packed.push({ exercises: rows.map((r) => ({ seedKey: r.seed_key, pattern: r.pattern, equipment: r.equipment })) });
    }
    return recentGroupsFromSessions(packed);
  }, [db]);

  const runGenerate = useCallback(
    async (mode: SingleWorkoutMode, nextVariant: number) => {
      if (!ready || operation.current || pick !== null) return;
      if (mode === "guided" && (muscles.length === 0 || style === null || tired === null)) {
        setMessage(t("single.needAnswers"));
        return;
      }
      if (!begin("build")) return;
      try {
        const [gymId, lib] = await Promise.all([repos.getActiveGymId(), programmes.listExercises()]);
        const gym = gymId ? await repos.loadGymFingerprint(gymId) : null;
        const recent = mode === "random" ? await recentGroups() : [];
        const got = generateSingleWorkout({
          mode, muscles, style: style ?? "volume", tired: mode === "guided" ? !!tired : false,
          include, exclude, library: lib, gymEquipment: gym?.loads.map(l => l.equipment) ?? [],
          recentGroups: recent, variant: nextVariant,
        });
        setGymReady(!!gymId);
        if (!got) {
          setMessage(t("single.none"));
          return;
        }
        const rows = await buildPreview(got, lib, gym);
        setLibrary(lib);
        setReview({ plan: got, rows, variant: nextVariant });
        resetSaved();
      } catch {
        setMessage(t("single.buildFailed"));
      } finally {
        end();
      }
    },
    [ready, pick, muscles, style, tired, include, exclude, programmes, repos, recentGroups, buildPreview, begin, end, resetSaved, t],
  );

  useLayoutEffect(() => {
    nav.setOptions({
      title: t("single.title"),
      headerRight: () => ready && !busy && !review && pick === null
        ? <QuietAction label={t("single.random")} onPress={() => void runGenerate("random", 0)} />
        : null,
    });
  }, [nav, t, runGenerate, ready, busy, review, pick]);

  function editChoices() {
    if (operation.current) return;
    setReview(null);
    resetSaved();
    setMessage(null);
  }

  function toggleMuscle(g: LibraryGroup) {
    if (operation.current) return;
    setMuscles(cur => cur.includes(g) ? cur.filter(x => x !== g) : [...cur, g]);
  }

  async function applyPreviewStyle(next: "intensity" | "volume") {
    if (!review || chosenStyleOfPlan(review.plan) === next || !begin("style")) return;
    try {
      const updated = applyStyleToPlan(review.plan, next);
      const gymId = await repos.getActiveGymId();
      const gym = gymId ? await repos.loadGymFingerprint(gymId) : null;
      const rows = await buildPreview(updated, library, gym);
      setGymReady(!!gymId);
      setReview({ ...review, plan: updated, rows });
      setStyle(next);
      resetSaved();
    } catch {
      setMessage(t("single.buildFailed"));
    } finally {
      end();
    }
  }

  async function start() {
    if (!plan || !ready || !begin("start")) return;
    try {
      const open = await workout.getOpenSession();
      if (open) {
        setOpenDayId(open.dayId);
        if (focused.current) nav.navigate("Workout", { dayId: open.dayId });
        return;
      }
      const gymId = await repos.getActiveGymId();
      if (!gymId) {
        setGymReady(false);
        setMessage(t("single.noGym"));
        return;
      }
      const started = await workout.startSingleWorkout(gymId, plan);
      if (focused.current) nav.navigate("Workout", { dayId: started.dayId });
    } catch {
      setMessage(t("single.startFailed"));
    } finally {
      end();
    }
  }

  function saveDateLabel(): string {
    const d = new Date();
    return `${d.getDate()} ${t(`date.month.${d.getMonth() + 1}` as StringKey)}`;
  }

  function defaultName(next: SingleWorkoutPlan): string {
    return defaultSavedOneOffName(next, {
      date: saveDateLabel(),
      muscles: next.muscles.map((g) => t(`group.${g}` as StringKey)).join(lang === "ar" ? "، " : ", "),
      random: t("single.preview.random"),
      crazy: t("single.preview.crazy"),
      split: t(`single.split.${next.split}` as StringKey),
    });
  }

  async function saveForLater() {
    if (!plan || saved.current || !begin("save")) return;
    try {
      await savedOneOffs.save(plan, defaultName(plan), t("single.oneOffs"));
      saved.current = true;
      setSavedNote(t("single.saved", { folder: t("single.oneOffs") }));
    } catch {
      setMessage(t("single.saveFailed"));
    } finally {
      end();
    }
  }

  if (readFailed) return <ErrorState title={t("single.readFailed")} retryLabel={t("data.retry")} onRetry={() => void load()} />;
  if (!ready) return <LoadingState />;

  const blocked = busy !== null;
  const footer = (label: string, action: () => void, kind: typeof busy, disabled = false) => (
    <View style={{ gap: space.sm }}>
      {message ? <Notice kind="error">{message}</Notice> : null}
      <BigButton hero label={label} loading={busy === kind} disabled={blocked || disabled} onPress={action} />
    </View>
  );

  const nameOf = (id: string) => {
    const ex = library.find(e => e.id === id);
    return ex ? exerciseLabels(ex, lang).primary : id;
  };

  if (review && plan) return (
    <Screen key="review" footerInline={footerMode(fontScale) === "inline"} footer={footer(openDayId ? t("today.resume") : t("single.start"), () => void start(), "start", !gymReady && !openDayId)}>
      {openDayId ? <Notice kind="warn">{t("single.openWorkout")}</Notice> : null}
      {!gymReady ? <Notice kind="warn">{t("single.noGym")}</Notice> : null}
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>
        {plan.mode === "crazy" ? t("single.preview.crazy") : plan.mode === "random" ? t("single.preview.random") : t("single.preview")}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.lg }}>
        <View>
          <AppText style={{ fontSize: ty.section, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{review.rows.length}</AppText>
          <AppText style={{ color: p.muted }}>{t("single.exerciseTotal")}</AppText>
        </View>
        <View>
          <AppText style={{ fontSize: ty.section, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{review.rows.reduce((sum, row) => sum + row.sets, 0)}</AppText>
          <AppText style={{ color: p.muted }}>{t("single.setTotal")}</AppText>
        </View>
      </View>
      {plan.tired ? <AppText style={{ color: p.muted }}>{t("single.preview.tired")}</AppText> : null}
      <SectionTitle>{t("single.workoutSettings")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        <Chip radio label={t("single.style.volume")} selected={chosenStyleOfPlan(plan) === "volume"} disabled={blocked} onPress={() => void applyPreviewStyle("volume")} />
        <Chip radio label={t("single.style.intensity")} selected={chosenStyleOfPlan(plan) === "intensity"} disabled={blocked} onPress={() => void applyPreviewStyle("intensity")} />
      </View>
      {busy === "style" || busy === "build" ? <AppText style={{ color: p.muted }} accessibilityLiveRegion="polite">{t("single.building")}</AppText> : null}
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("single.loadHint")}</AppText>
      <View>
        {review.rows.map(row => (
          <View key={row.exerciseId} style={{ gap: space.xs, paddingVertical: space.md, borderTopWidth: 1, borderColor: p.border }}>
            <AppText style={{ fontWeight: "600" }}>{row.name}</AppText>
            <AppText style={{ color: p.muted, fontSize: ty.label, fontVariant: ["tabular-nums"] }}>
              {isolateLtr(`${row.sets}${NBSP}×${NBSP}${row.repMin}${EN_DASH}${row.repMax}`)}
              {row.load !== null ? ` · ${formatLoad(row.load, lang, unit)}` : ""}
            </AppText>
          </View>
        ))}
      </View>
      {savedNote ? <Notice kind="info">{savedNote}</Notice> : null}
      <BigButton variant="secondary" label={t("single.save")} loading={busy === "save"} disabled={blocked || !!savedNote} onPress={() => void saveForLater()} />
      <BigButton variant="secondary" label={t("single.again")} loading={busy === "build"} disabled={blocked} onPress={() => void runGenerate(plan.mode, review.variant + 1)} />
      <BigButton variant="secondary" label={t("coach.editChoices")} disabled={blocked} onPress={editChoices} />
    </Screen>
  );

  return (
    <Screen key="choices" footerInline={footerMode(fontScale) === "inline"} footer={footer(t("single.build"), () => void runGenerate("guided", 0), "build")}>
      <View testID="single-workout-random-row" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
        <AppText style={{ color: p.muted, flex: 1 }}>{t("single.note")}</AppText>
        {!blocked ? <QuietAction label={t("single.random")} onPress={() => void runGenerate("random", 0)} /> : null}
      </View>
      {openDayId ? <Notice kind="warn">{t("single.openWorkout")}</Notice> : null}
      {!gymReady ? <Notice kind="warn">{t("single.noGym")}</Notice> : null}
      <BigButton variant="secondary" label={t("single.crazy")} disabled={blocked} onPress={() => void runGenerate("crazy", 0)} />
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("single.crazy.note")}</AppText>

      <SectionTitle>{t("single.q.muscles")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {SINGLE_MUSCLES.map(g => (
          <Chip key={g} label={t(`group.${g}` as StringKey)} selected={muscles.includes(g)} disabled={blocked} onPress={() => toggleMuscle(g)} />
        ))}
      </View>
      <SectionTitle>{t("single.q.style")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {(["intensity", "volume"] as const).map(value => <Chip key={value} radio label={t(`single.style.${value}`)} selected={style === value} disabled={blocked} onPress={() => { if (!operation.current) setStyle(value); }} />)}
      </View>
      <SectionTitle>{t("single.q.tired")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        <Chip radio label={t("single.tired.yes")} selected={tired === true} disabled={blocked} onPress={() => { if (!operation.current) setTired(true); }} />
        <Chip radio label={t("single.tired.no")} selected={tired === false} disabled={blocked} onPress={() => { if (!operation.current) setTired(false); }} />
      </View>
      <SectionTitle>{t("single.q.likes")}</SectionTitle>
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("single.q.likes.note")}</AppText>
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("single.removeHint")}</AppText>
      <BigButton variant="secondary" label={t("single.include")} disabled={blocked} onPress={() => { if (!operation.current) setPick("include"); }} />
      {include.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{include.map(id => <Chip key={id} label={nameOf(id)} selected disabled={blocked} onPress={() => { if (!operation.current) setInclude(cur => cur.filter(x => x !== id)); }} />)}</View> : null}
      <BigButton variant="secondary" label={t("single.exclude")} disabled={blocked} onPress={() => { if (!operation.current) setPick("exclude"); }} />
      {exclude.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{exclude.map(id => <Chip key={id} label={nameOf(id)} selected disabled={blocked} onPress={() => { if (!operation.current) setExclude(cur => cur.filter(x => x !== id)); }} />)}</View> : null}
      {openDayId ? <BigButton variant="secondary" label={t("today.resume")} disabled={blocked} onPress={() => { if (!operation.current) nav.navigate("Workout", { dayId: openDayId }); }} /> : null}

      <ExercisePicker
        visible={pick !== null}
        exercises={library}
        exclude={[...include, ...exclude]}
        title={pick === "exclude" ? t("single.exclude") : t("single.include")}
        onClose={() => setPick(null)}
        onPick={(id) => {
          if (pick === "include") setInclude(cur => cur.includes(id) ? cur : [...cur, id]);
          if (pick === "exclude") setExclude(cur => cur.includes(id) ? cur : [...cur, id]);
          setPick(null);
        }}
        onCreate={async input => {
          const id = await programmes.createExercise(input);
          try { setLibrary(await programmes.listExercises()); }
          catch { setMessage(t("single.readFailed")); }
          return id;
        }}
      />
    </Screen>
  );
}
