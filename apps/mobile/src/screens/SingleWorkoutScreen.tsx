import { estimateStartingLoad, findSpec } from "@gain/engine";
import { topTrustedSet } from "../logic/lastTop";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useLayoutEffect, useState } from "react";
import { View } from "react-native";
import { useServices } from "../AppContext";
import { ExercisePicker } from "../components/ExercisePicker";
import type { LibraryExercise } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import { exerciseLabels, formatLoad, isolateLtr, NBSP } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { EN_DASH } from "../logic/bidiText";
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
import { AppText, BigButton, Card, Chip, Notice, QuietAction, Screen, SectionTitle } from "../ui";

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

  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [muscles, setMuscles] = useState<LibraryGroup[]>([]);
  const [style, setStyle] = useState<TrainingStyle | null>(null);
  const [tired, setTired] = useState<boolean | null>(null);
  const [include, setInclude] = useState<string[]>([]);
  const [exclude, setExclude] = useState<string[]>([]);
  const [pick, setPick] = useState<"include" | "exclude" | null>(null);
  const [plan, setPlan] = useState<SingleWorkoutPlan | null>(null);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [variant, setVariant] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openDayId, setOpenDayId] = useState<string | null>(null);
  const [gymReady, setGymReady] = useState(true);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [lib, gymId, open] = await Promise.all([programmes.listExercises(), repos.getActiveGymId(), workout.getOpenSession()]);
    setLibrary(lib);
    setGymReady(!!gymId);
    setOpenDayId(open?.dayId ?? null);
  }, [programmes, repos, workout]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const buildPreview = useCallback(
    async (next: SingleWorkoutPlan) => {
      const gymId = await repos.getActiveGymId();
      if (!gymId) {
        setPreview(next.exercises.map((rx) => ({ exerciseId: rx.exerciseId, name: rx.exerciseId, sets: previewSets(rx.sets, next.tired), repMin: rx.repMin, repMax: rx.repMax, load: null })));
        return;
      }
      const gym = await repos.loadGymFingerprint(gymId);
      const bwRaw = await repos.getSetting("bodyweight_kg");
      const bw = bwRaw ? Number(bwRaw) : NaN;
      const rows: PreviewRow[] = [];
      for (const rx of next.exercises) {
        const ad = await repos.adHocDayExercise(rx.exerciseId);
        const lib = library.find((e) => e.id === rx.exerciseId);
        const name = lib ? exerciseLabels(lib, lang).primary : rx.exerciseId;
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
      setPreview(rows);
    },
    [library, lang, repos, workout],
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
      setMessage(null);
      if (mode === "guided" && (muscles.length === 0 || style === null || tired === null)) {
        setMessage(t("single.needAnswers"));
        return;
      }
      const gymId = await repos.getActiveGymId();
      const gym = gymId ? await repos.loadGymFingerprint(gymId) : null;
      const lib = library.length ? library : await programmes.listExercises();
      if (!library.length) setLibrary(lib);
      const recent = mode === "random" ? await recentGroups() : [];
      const got = generateSingleWorkout({
        mode,
        muscles,
        style: style ?? "volume",
        tired: mode === "guided" ? !!tired : false,
        include,
        exclude,
        library: lib,
        gymEquipment: gym?.loads.map((l) => l.equipment) ?? [],
        recentGroups: recent,
        variant: nextVariant,
      });
      if (!got) {
        setPlan(null);
        setPreview([]);
        setMessage(t("single.none"));
        return;
      }
      setPlan(got);
      setVariant(nextVariant);
      setSavedNote(null);
      await buildPreview(got);
    },
    [muscles, style, tired, include, exclude, library, programmes, repos, recentGroups, buildPreview, t],
  );

  useLayoutEffect(() => {
    nav.setOptions({
      title: t("single.title"),
      headerRight: () => <QuietAction label={t("single.random")} onPress={() => void runGenerate("random", 0)} />,
    });
  }, [nav, t, runGenerate]);

  function toggleMuscle(g: LibraryGroup) {
    setMuscles((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]));
    setPlan(null);
    setSavedNote(null);
  }

  async function applyPreviewStyle(next: "intensity" | "volume") {
    if (!plan) return;
    const updated = applyStyleToPlan(plan, next);
    setPlan(updated);
    setStyle(next);
    setSavedNote(null);
    await buildPreview(updated);
  }

  async function start() {
    if (!plan || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const gymId = await repos.getActiveGymId();
      if (!gymId) {
        setMessage(t("single.noGym"));
        return;
      }
      const started = await workout.startSingleWorkout(gymId, plan);
      nav.navigate("Workout", { dayId: started.dayId });
    } catch {
      setMessage(t("single.startFailed"));
    } finally {
      setBusy(false);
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
    if (!plan || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await savedOneOffs.save(plan, defaultName(plan), t("single.oneOffs"));
      setSavedNote(t("single.saved", { folder: t("single.oneOffs") }));
    } catch {
      setMessage(t("single.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const namesOf = (ids: string[]) =>
    ids
      .map((id) => {
        const ex = library.find((e) => e.id === id);
        return ex ? exerciseLabels(ex, lang).primary : id;
      })
      .join(" · ");

  return (
    <Screen
      footer={
        plan ? (
          <>
            <BigButton hero label={t("single.start")} disabled={busy || !gymReady} onPress={() => void start()} />
            <BigButton variant="secondary" label={t("single.save")} disabled={busy} onPress={() => void saveForLater()} />
            <BigButton variant="secondary" label={t("single.again")} disabled={busy} onPress={() => void runGenerate(plan.mode, variant + 1)} />
          </>
        ) : undefined
      }
    >
      {/* Random sits at the trailing edge of this row: top right in English, top left in Arabic. */}
      <View testID="single-workout-random-row" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
        <AppText style={{ color: p.muted, flex: 1 }}>{t("single.note")}</AppText>
        <QuietAction label={t("single.random")} onPress={() => void runGenerate("random", 0)} />
      </View>
      {openDayId ? <Notice kind="warn">{t("single.openWorkout")}</Notice> : null}
      {!gymReady ? <Notice kind="warn">{t("single.noGym")}</Notice> : null}
      {message ? <Notice kind="error">{message}</Notice> : null}
      {savedNote ? <Notice kind="info">{savedNote}</Notice> : null}

      <BigButton variant="secondary" label={t("single.crazy")} onPress={() => void runGenerate("crazy", 0)} />
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("single.crazy.note")}</AppText>

      <SectionTitle>{t("single.q.muscles")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {SINGLE_MUSCLES.map((g) => (
          <Chip key={g} label={t(`group.${g}` as StringKey)} selected={muscles.includes(g)} onPress={() => toggleMuscle(g)} />
        ))}
      </View>

      <SectionTitle>{t("single.q.style")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        <Chip radio label={t("single.style.intensity")} selected={style === "intensity"} onPress={() => { setStyle("intensity"); setPlan(null); setSavedNote(null); }} />
        <Chip radio label={t("single.style.volume")} selected={style === "volume"} onPress={() => { setStyle("volume"); setPlan(null); setSavedNote(null); }} />
      </View>

      <SectionTitle>{t("single.q.tired")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        <Chip radio label={t("single.tired.yes")} selected={tired === true} onPress={() => { setTired(true); setPlan(null); setSavedNote(null); }} />
        <Chip radio label={t("single.tired.no")} selected={tired === false} onPress={() => { setTired(false); setPlan(null); setSavedNote(null); }} />
      </View>

      <SectionTitle>{t("single.q.likes")}</SectionTitle>
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("single.q.likes.note")}</AppText>
      <QuietAction label={t("single.include")} onPress={() => setPick("include")} />
      {include.length ? <AppText>{namesOf(include)}</AppText> : null}
      <QuietAction label={t("single.exclude")} onPress={() => setPick("exclude")} />
      {exclude.length ? <AppText>{namesOf(exclude)}</AppText> : null}

      {openDayId ? (
        <BigButton variant="secondary" label={t("today.resume")} onPress={() => nav.navigate("Workout", { dayId: openDayId })} />
      ) : (
        <BigButton label={t("single.build")} onPress={() => void runGenerate("guided", 0)} />
      )}

      {plan ? (
        <Card>
          <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>
            {plan.mode === "crazy" ? t("single.preview.crazy") : plan.mode === "random" ? t("single.preview.random") : t("single.preview")}
          </AppText>
          {plan.tired ? <AppText style={{ color: p.muted }}>{t("single.preview.tired")}</AppText> : null}
          <AppText style={{ fontWeight: "600", paddingTop: space.sm }}>{t("single.workoutSettings")}</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingTop: space.sm }}>
            <Chip radio label={t("single.style.volume")} selected={chosenStyleOfPlan(plan) === "volume"} onPress={() => void applyPreviewStyle("volume")} />
            <Chip radio label={t("single.style.intensity")} selected={chosenStyleOfPlan(plan) === "intensity"} onPress={() => void applyPreviewStyle("intensity")} />
          </View>
          {preview.map((row) => (
            <View key={row.exerciseId} style={{ gap: 2, paddingTop: space.sm, borderTopWidth: 1, borderColor: p.border }}>
              <AppText style={{ fontWeight: "600" }}>{row.name}</AppText>
              <AppText style={{ color: p.muted, fontSize: ty.label, fontVariant: ["tabular-nums"] }}>
                {isolateLtr(`${row.sets}${NBSP}×${NBSP}${row.repMin}${EN_DASH}${row.repMax}`)}
                {row.load !== null ? ` · ${formatLoad(row.load, lang, unit)}` : ""}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}

      <ExercisePicker
        visible={pick !== null}
        exercises={library}
        exclude={pick === "include" ? include : exclude}
        title={pick === "exclude" ? t("single.exclude") : t("single.include")}
        onClose={() => setPick(null)}
        onPick={(id) => {
          if (pick === "include") setInclude((cur) => (cur.includes(id) ? cur : [...cur, id]));
          if (pick === "exclude") setExclude((cur) => (cur.includes(id) ? cur : [...cur, id]));
          setPick(null);
          setPlan(null);
          setSavedNote(null);
        }}
        onCreate={async (input) => programmes.createExercise(input)}
      />
    </Screen>
  );
}
