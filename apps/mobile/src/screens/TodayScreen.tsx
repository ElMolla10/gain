import { usePrivateEdition } from "../edition/edition";
import { renderReason, type GymFingerprint, type GymLoadSpec, type SessionSummary } from "@gain/engine";
import { pagerClaims, pagerCommit, runUnrack, stepDay, TODAY_MOTION } from "../logic/todayMotion";
import { leadTarget } from "../logic/nextTarget";
import { plannedScheme, targetRowText } from "../logic/bidiText";
import { formatDay } from "../logic/dateText";
import { localizeReason } from "../logic/units";
import { todayHero } from "../logic/todayHero";
import { todayRows, type TodayRow } from "../logic/todayRows";
import { deltaChip, welcomeBackGap } from "../logic/todayCopy";
import { lighterUntil, showEaseIn, todayMode } from "../logic/todayState";
import { countKey } from "../logic/achievementCopy";
import { clock } from "../logic/todayStub";
import { ResumeFooter } from "../components/today/ResumeFooter";
import { rackA11yLabel, stubLines } from "../logic/todayStub";
import { haptics } from "../haptics";
import { TodayBar } from "../components/today/TodayBar";
import { TodayHeader } from "../components/today/TodayHeader";
import { glyphFor, RackRow } from "../components/today/RackRow";
import type { DayLoadPreview, TargetRow } from "../db/finishRepo";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, LayoutAnimation, PanResponder, Pressable, useWindowDimensions, View } from "react-native";
import { useServices } from "../AppContext";
import { exerciseLabels } from "../i18n/format";
import { estimateDayMinutes } from "../logic/duration";
import { loadRestSettings } from "../logic/restAlert";
import { useI18n } from "../i18n";
import { MIN_TOUCH, radius, space, type as ty, usePalette } from "../theme";
import { Icon } from "../components/Icon";
import { dayLabel, initialSelection, markSuggested, dayNeedingPreview, sessionAction, startDay, type DayChoice } from "../logic/dayChoice";
import { AppText, BigButton, ChoiceSheet, useReducedMotion, EmptyState, ErrorState, InlineStatus, LoadingState, QuietAction, Screen, SectionTitle } from "../ui";
import { diagnostics } from "../diagnostics";
import { LOADING, runLoad, type Load } from "../logic/loadState";
import { RETURN_PLAN_KEY, canProgressReturn, comebackSets, effectiveWorkoutSetCount, parseReturnPlan, returnSessionKey, type ReturnPlan } from "../logic/returnToTraining";

type DayExercises = Awaited<ReturnType<ReturnType<typeof useServices>["repos"]["listDayExercises"]>>;
interface TodayData {
  versionId: string;
  isSample: boolean;
  days: (DayChoice & { list: DayExercises })[];
  suggestedId: string;
  /** The workout that is open right now, if any: it is resumed, another day is not started on top of it. */
  openDayId: string | null;
  /** The open workout is an empty workout (started with "Start empty workout"): it belongs to no program day. */
  openEmpty: boolean;
  /** The open workout is a generated single workout: it belongs to no program day. */
  openSingle: boolean;
  /** Rest between sets in seconds (the time estimate counts it). */
  restSeconds: number;
  /** The targets already written for each day (after a finished workout, or once a day is started); none before that. */
  targets: Record<string, TargetRow[]>;
  /** Computed without creating a planned session, lazily: only for a day once it is on screen (17), cached until the next load. */
  previews: Record<string, DayLoadPreview[]>;
  activeGym: string | null;
  activeGymName: string | null;
  /** Which load these previews belong to: a late preview from an earlier focus is dropped. */
  loadId: number;
  /** The latest finished workout (done-for-today detection, 04:00 rollover). */
  lastFinished: { id: string; dayName: string; finishedAt: number; workingSets: number } | null;
  /** A lighter week in force: until when. */
  lighterUntil: number | null;
  /** The open workout's clock and saved working sets (in progress). */
  openInfo: { startedAt: number | null; pausedMs: number; pausedAt: number | null; saved: number } | null;
}

/** The hero extras for the day on screen, fetched lazily (never in the focus load) and cached per load + day (spec §10). */
interface DoorExtras {
  stackSpecs?: Record<string, GymLoadSpec | null>;
  key: string;
  gym: GymFingerprint | null;
  /** Stored decision per target id: when it was written and the newest comparable session it used. */
  decisions: Record<string, { createdAt: number; last: SessionSummary | null }>;
  sessions: { dayName: string; finishedAt: number }[];
  /** Days since the last trusted training day when ≥ 14 (welcome back), else null. */
  welcomeBackDays: number | null;
}

export function TodayScreen() {
  const { repos, programmes, shortWeek, deload, weeklyPlan, finish, workout, history, gyms, db } = useServices();
  const { t, lang, unit, direction } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  const navigation = useNavigation<{ navigate: (name: "Workout" | "Setup" | "Why" | "SessionDetail" | "Gyms" | "Settings" | "Favorites", params?: { dayId: string } | { targetId: string } | { sessionId: string }) => void }>();
  const [state, setState] = useState<Load<TodayData>>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [extras, setExtras] = useState<DoorExtras | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [xrayRow, setXrayRow] = useState<string | null>(null);
  const [easeIn, setEaseIn] = useState(false);
  const [returnPlan, setReturnPlan] = useState<ReturnPlan | null>(null);
  const [canAdvanceReturn, setCanAdvanceReturn] = useState(false);
  const [savingReturn, setSavingReturn] = useState(false);
  /** No program yet: the open workout, if any (an empty workout can be open without a program, and must be resumable). */
  const [noProgramOpen, setNoProgramOpen] = useState<{ dayId: string; empty: boolean } | null>(null);
  const { fontScale, width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const lift = useRef(new Animated.Value(0)).current;
  const dragX = useRef(new Animated.Value(0)).current;
  // The pager reads the latest day list through a ref (PanResponder is created once).
  const pagerRef = useRef<{ ids: string[]; index: number; rtl: boolean; width: number; reduced: boolean }>({ ids: [], index: 0, rtl: false, width: 0, reduced: false });
  const [scrollLocked, setScrollLocked] = useState(false);
  const stepTo = useCallback((step: -1 | 0 | 1) => {
    const pg = pagerRef.current;
    const next = stepDay(pg.index, step, pg.ids.length);
    if (next !== pg.index) {
      haptics.untick();
      setPicked(pg.ids[next]!);
    }
  }, []);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (e, g) => pagerRef.current.ids.length > 1 && pagerClaims({ dx: g.dx, dy: g.dy, x0: g.x0, width: pagerRef.current.width }),
      onPanResponderGrant: () => setScrollLocked(true),
      onPanResponderMove: (_e, g) => {
        if (!pagerRef.current.reduced) dragX.setValue(g.dx);
      },
      onPanResponderRelease: (_e, g) => {
        setScrollLocked(false);
        const pg = pagerRef.current;
        const step = pagerCommit({ dx: g.dx, vx: g.vx, width: pg.width, rtl: pg.rtl });
        Animated.timing(dragX, { toValue: 0, duration: step === 0 ? TODAY_MOTION.pagerSpringBack : TODAY_MOTION.pagerSettle, useNativeDriver: true }).start();
        stepTo(step);
      },
      onPanResponderTerminate: () => {
        setScrollLocked(false);
        Animated.timing(dragX, { toValue: 0, duration: TODAY_MOTION.pagerSpringBack, useNativeDriver: true }).start();
      },
    }),
  ).current;
  const loadSeq = useRef(0);
  const inflight = useRef(new Set<string>());

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const loadId = ++loadSeq.current;
      void runLoad<TodayData>(async () => {
        // A new training week has begun: the normal program returns (if the lifter has not already edited it).
        await shortWeek.endIfExpired(Date.now(), -new Date().getTimezoneOffset() * 60_000).catch(() => undefined);
        await deload.endIfExpired(Date.now(), -new Date().getTimezoneOffset() * 60_000).catch(() => undefined);
        await weeklyPlan.endIfExpired(Date.now()).catch(() => undefined);
        const next = await repos.getNextDay();
        if (!next) {
          // no program at all: the genuinely empty state, unless an empty workout is open (then it is resumed from here)
          const openNoProgram = await workout.getOpenSession().catch(() => null);
          if (alive) setNoProgramOpen(openNoProgram ? { dayId: openNoProgram.dayId, empty: openNoProgram.empty } : null);
          return null;
        }
        const activeReturn = parseReturnPlan(await repos.getSetting(RETURN_PLAN_KEY));
        const currentReturn = activeReturn?.active && activeReturn.versionId === next.versionId ? activeReturn : null;
        if (alive) {
          setReturnPlan(currentReturn);
          setEaseIn(!!currentReturn);
          const finished = currentReturn ? await db.all<{ feel: string | null }>(
            "SELECT feel FROM session WHERE status = 'finished' AND deleted_at IS NULL AND readiness = 'returning' AND finished_at >= ? ORDER BY finished_at",
            [currentReturn.startedAt],
          ) : [];
          setCanAdvanceReturn(!!currentReturn && canProgressReturn(currentReturn, Date.now(), finished));
        }
        const dayList = await repos.listDays(next.versionId);
        const lists = await Promise.all(dayList.map((d) => repos.listDayExercises(d.id)));
        const marked = markSuggested(dayList.map((d, i) => ({ id: d.id, name: d.name, exercises: lists[i]!.length, sets: lists[i]!.reduce((n, e) => n + e.sets, 0) })), next.day.id);
        const open = await workout.getOpenSession();
        // Cheap single-row reads for the states, run together (no extra sequential awaits).
        const [lastList, deloadState, openRow, openSets] = await Promise.all([
          history.listSessions(1).catch(() => []),
          deload.getState(Date.now(), -new Date().getTimezoneOffset() * 60_000).catch(() => null),
          open ? workout.getSession(open.id).catch(() => null) : Promise.resolve(null),
          open ? workout.listSessionSets(open.id).catch(() => []) : Promise.resolve([]),
        ]);
        const last = lastList[0];
        const lastFinished = last ? { id: last.id, dayName: last.dayName, finishedAt: last.finishedAt, workingSets: last.workingSets } : null;
        const openInfo = openRow ? { startedAt: openRow.started_at, pausedMs: openRow.paused_ms, pausedAt: openRow.paused_at, saved: openSets.filter((x) => !x.warmup).length } : null;
        const targets: Record<string, TargetRow[]> = {};
        // Independent reads: run together. Existing edited/accepted targets win over previews.
        const planned = await Promise.all(dayList.map(async (d) => {
          const ps = await finish.getPlannedSession(d.id);
          return ps ? ([d.id, await finish.getTargets(ps.id)] as const) : null;
        }));
        for (const e of planned) if (e) targets[e[0]] = e[1];
        // Previews (one engine run per exercise) are computed only for the day on screen, below.
        const previews: Record<string, DayLoadPreview[]> = {};
        const activeGym = await repos.getActiveGymId();
        const activeGymDetail = activeGym ? await gyms.getGym(activeGym).catch(() => null) : null;
        const activeGymName = activeGymDetail?.name ?? null;
        const active = await repos.getLatestProgrammeVersion();
        if (alive) setPicked((cur) => initialSelection(marked, next.day.id, open?.dayId ?? null, cur));
        const openSingle = open ? await workout.isSingleWorkoutDay(open.dayId).catch(() => false) : false;
        return { versionId: next.versionId, isSample: active?.isSample ?? false, days: marked.map((d, i) => ({ ...d, list: lists[i]! })), suggestedId: next.day.id, openDayId: open?.dayId ?? null, openEmpty: !!open?.empty, openSingle, restSeconds: (await loadRestSettings(repos)).seconds, targets, previews, activeGym, activeGymName, loadId, lastFinished, lighterUntil: lighterUntil(deloadState as { status: string; endsAt?: number } | null, Date.now()), openInfo };
      }, (e) => diagnostics.record("error", "today load", e)).then((r) => alive && setState(r));
      return () => {
        alive = false;
      };
    }, [repos, programmes, shortWeek, deload, weeklyPlan, workout, finish, history, gyms, attempt]),
  );

  // The day on screen gets its preview on demand; a late result is cached under its own day id (never shown for another day) and
  // dropped when a newer load replaced the data.
  const ready = state.kind === "ready" ? state.data : null;
  const viewId = ready ? (ready.days.find((d) => d.id === picked) ?? ready.days[0])?.id ?? null : null;
  const previewDay = ready ? dayNeedingPreview(viewId, !!ready.activeGym, ready.targets, ready.previews) : null;
  const previewGym = ready?.activeGym ?? null;
  const previewLoad = ready?.loadId ?? 0;
  useEffect(() => {
    if (!previewDay || !previewGym) return;
    const key = `${previewLoad}:${previewDay}`;
    if (inflight.current.has(key)) return;
    inflight.current.add(key);
    void finish.previewDayLoads(previewDay, previewGym)
      .catch((e) => {
        diagnostics.record("warn", "today preview", e);
        return [] as DayLoadPreview[];
      })
      .then((rows) => {
        inflight.current.delete(key);
        setState((s) => (s.kind === "ready" && s.data.loadId === previewLoad ? { ...s, data: { ...s.data, previews: { ...s.data.previews, [previewDay]: rows } } } : s));
      });
  }, [finish, previewDay, previewGym, previewLoad]);

  // The door extras (gym plates, decision records, the session the targets were written after) for the day on screen only.
  const viewTargets = ready && viewId ? ready.targets[viewId] ?? [] : [];
  const extrasKey = ready && viewId ? `${ready.loadId}:${viewId}:${viewTargets.map((x) => x.id).join(",")}` : null;
  useEffect(() => {
    if (!extrasKey || !ready) return;
    if (inflight.current.has(extrasKey)) return;
    inflight.current.add(extrasKey);
    const ids = viewTargets.map((x) => x.id);
    const gymId = ready.activeGym;
    void (async () => {
      const dayExercises = ready.days.find(d => d.id === viewId)?.list ?? [];
      const [gym, decs, sessions, days, lineSpecs] = await Promise.all([
        gymId ? repos.loadGymFingerprint(gymId).catch(() => null) : Promise.resolve(null),
        Promise.all(ids.map((id) => finish.getDecision(id).catch(() => null))),
        ids.length > 0 ? history.listSessions(10).catch(() => []) : Promise.resolve([]),
        history.getAchievementDays().catch(() => [] as number[]),
        Promise.all(dayExercises.map(e => gymId && repos.getLineLoads ? repos.getLineLoads(e.exerciseId,gymId,e.setup).catch(() => null) : Promise.resolve(null))),
      ]);
      const decisions: DoorExtras["decisions"] = {};
      ids.forEach((id, i) => {
        const d = decs[i];
        if (d) decisions[id] = { createdAt: d.createdAt, last: d.payload.inputs?.sessions?.[0] ?? null };
      });
      return { key: extrasKey, gym, stackSpecs: Object.fromEntries(dayExercises.map((e,i) => [e.exerciseId,lineSpecs[i] ?? null])), decisions, sessions: sessions.map((x) => ({ dayName: x.dayName, finishedAt: x.finishedAt })), welcomeBackDays: welcomeBackGap(days, Date.now()) };
    })()
      .catch((e) => {
        diagnostics.record("warn", "today extras", e);
        return { key: extrasKey, gym: null, decisions: {}, sessions: [], welcomeBackDays: null } as DoorExtras;
      })
      .then((x) => {
        inflight.current.delete(extrasKey);
        setExtras(x);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extrasKey, repos, finish, history]);

  if (state.kind === "loading") return <LoadingState />;
  if (state.kind === "error") {
    return (
      <Screen tab>
        <ErrorState
          title={t("today.error.title")}
          body={t("today.error.body")}
          retryLabel={t("today.error.retry")}
          onRetry={() => {
            setState(LOADING);
            setAttempt((n) => n + 1);
          }}
        />
      </Screen>
    );
  }
  if (state.kind === "empty") {
    // No program: an empty workout can still be started (or the open one resumed). One workout open at a time.
    return (
      <Screen tab>
        {edition ? <TodayHeader date={formatDay(Date.now(), lang)} dayName={t("today.title")} label={t("today.setupPlan")} dayIndex={0} dayCount={1} onChange={() => undefined} onSettings={() => navigation.navigate("Settings")} /> : null}
        <BigButton variant="secondary" icon="star" label={t("fav.title")} onPress={() => navigation.navigate("Favorites")} />
        <EmptyState icon="plan" title={t("today.empty")} actionLabel={t("today.setupPlan")} onAction={() => navigation.navigate("Setup")} />
        <View style={{ alignItems: "center", gap: space.xs }}>
          {noProgramOpen ? (
            <BigButton variant="secondary" label={noProgramOpen.empty ? t("today.emptyWorkout.resume") : t("today.resume")} disabled={starting} onPress={() => void startEmpty()} />
          ) : (
            <>
              <BigButton variant="secondary" icon="plus" label={t("today.emptyWorkout.start")} disabled={starting} onPress={() => void startEmpty()} />
              <AppText style={{ fontSize: ty.label, color: p.muted, textAlign: "center" }}>{t("today.emptyWorkout.note")}</AppText>
            </>
          )}
        </View>
      </Screen>
    );
  }
  const data = state.data;

  const chosen = data.days.find((d) => d.id === picked) ?? data.days[0]!;
  const exercises = chosen.list;
  const goalIds = new Set(exercises.filter((e) => e.isGoalLift).map((e) => e.exerciseId));
  const rows = todayRows(exercises, data.targets[chosen.id] ?? [], data.previews[chosen.id] ?? []);
  const byRow = new Map(rows.map((r) => [r.exerciseId, r]));
  const anyWeight = rows.some((r) => r.status !== "rejected" && r.currency !== "none" && r.effectiveLoad !== null);
  const isPreview = rows.length > 0 && rows.every((r) => r.preview);
  const lead = leadTarget(rows, goalIds);
  const leadEx = lead ? exercises.find((e) => e.exerciseId === lead.exerciseId) ?? null : exercises[0] ?? null;
  const letters = { s: t("qty.s"), m: t("qty.m") };
  const action = sessionAction(chosen.id, data.openDayId);
  const openDay = data.openDayId ? data.days.find((d) => d.id === data.openDayId) : undefined;
  // The open workout's name: its program day, or the localized "Empty workout".
  const openName = data.openEmpty ? t("today.emptyWorkout.name") : data.openSingle ? t("single.name") : openDay?.name;
  const returnDay = openDay ?? chosen;
  const returnStage = returnPlan?.active ? returnPlan.stage : 1;
  const regularSets = returnDay.list.reduce((n, e) => n + e.sets, 0);
  const easierSets = effectiveWorkoutSetCount(returnDay.sets, returnDay.list.map((e) => e.sets), true, returnStage);
  const label = dayLabel(chosen, data.openDayId);
  const labelText = label === "inProgress" ? t("today.inProgress") : label === "suggested" ? t("today.suggestedToday") : t("today.yourChoice");
  const estimatedSets = effectiveWorkoutSetCount(chosen.sets, chosen.list.map((e) => e.sets), easeIn, returnStage);
  const minutes = estimateDayMinutes({ exercises: chosen.exercises, sets: estimatedSets }, data.restSeconds);
  const buttonText = action.kind === "start" ? `${t("today.startDay", { day: chosen.name })} · ${t("today.footerMin", { min: minutes })}` : action.elsewhere && openName ? t("today.resumeDay", { day: openName }) : t("today.resume");
  const ex = extras && extras.key.startsWith(`${data.loadId}:${chosen.id}:`) ? extras : null;
  const now = Date.now();
  const mode = todayMode({ openDayId: data.openDayId, chosenId: chosen.id, lastFinishedAt: data.lastFinished?.finishedAt ?? null, now });
  const welcomeBack = ex?.welcomeBackDays ?? null;
  const dayIndex = Math.max(0, data.days.findIndex((d) => d.id === chosen.id));
  pagerRef.current = { ids: data.days.map((d) => d.id), index: dayIndex, rtl: direction === "rtl", width, reduced };
  const lastOf = (r: TodayRow): SessionSummary | null => r.last ?? (r.targetId ? ex?.decisions[r.targetId]?.last ?? null : null);
  const reasonOf = (r: TodayRow): string | null => (r.reason ? renderReason(localizeReason(r.reason, unit, lang), lang) : null);
  const chipOf = (r: TodayRow) => deltaChip({ load: r.effectiveLoad, reps: r.reps, status: r.status }, lastOf(r), { lang, unit, t, lighterWeek: r.normalLoad !== null });
  const targetOf = (r: TodayRow | undefined) => (r && r.status !== "rejected" && r.currency !== "none" && r.effectiveLoad !== null ? targetRowText(r, lang, unit, letters) : null);

  // The hero: the lead lift drawn as the loaded object. Its plates need the gym (lazy): until then the number shows alone.
  const hero = leadEx
    ? todayHero({
      target: lead ? { exerciseId: lead.exerciseId, load: lead.effectiveLoad, reps: lead.reps, measure: lead.measure, durationS: lead.durationS, distanceM: lead.distanceM } : null,
      exercise: { exerciseId: leadEx.exerciseId, nameEn: leadEx.nameEn, nameAr: leadEx.nameAr, equipment: leadEx.equipment, setup: leadEx.setup, measure: leadEx.measure, pattern: leadEx.pattern, loadSpec: leadEx.loadSpec, isGoalLift: leadEx.isGoalLift, machineLoadKind: leadEx.machineLoadKind, stackSpec: ex?.stackSpecs?.[leadEx.exerciseId] },
      gym: ex?.gym ?? null,
      normalLoad: lead?.normalLoad,
      position: exercises.findIndex((e) => e.exerciseId === leadEx.exerciseId),
      isSample: data.isSample && !anyWeight,
    })
    : data.isSample && !anyWeight ? todayHero({ target: null, exercise: null, gym: null, isSample: true }) : null;
  const leadName = leadEx ? exerciseLabels(leadEx, lang).primary : "";

  async function start() {
    if (starting || savingReturn) return;
    setStarting(true);
    // Unrack: the bar lifts 8 dp over 120 ms, then the Medium haptic and the start (navigation never waits on the animation).
    await new Promise<void>((resolve) =>
      runUnrack({
        reduced,
        lift: (ms) => Animated.timing(lift, { toValue: -TODAY_MOTION.unrackLiftDp, duration: ms, useNativeDriver: true }).start(),
        haptic: () => haptics.unrack(),
        navigate: resolve,
        later: (fn, ms) => setTimeout(fn, ms),
      }),
    );
    try {
      // Only a NEW workout gets its planned session and targets (planned sessions of other days are voided: missed days never stack).
      // An open workout is resumed as it is, whichever day is shown.
      // Planning never blocks training: a failure is recorded and the workout still opens.
      await startDay(action, {
        plan: async (dayId) => {
          const gymId = await repos.getActiveGymId();
          if (easeIn) {
            const plan: ReturnPlan = returnPlan?.active && returnPlan.versionId === data.versionId ? returnPlan
              : { active: true, versionId: data.versionId, stage: 1, startedAt: Date.now() };
            await repos.setSetting(RETURN_PLAN_KEY, JSON.stringify(plan));
          }
          if (gymId) await finish.planDay(dayId, gymId);
          if (easeIn) {
            const plan = parseReturnPlan(await repos.getSetting(RETURN_PLAN_KEY));
            const ps = await finish.getPlannedSession(dayId);
            if (ps && plan?.active && plan.versionId === data.versionId) {
              await repos.setSetting(returnSessionKey(ps.id), String(plan.stage));
              await workout.setSessionReadiness(ps.id, "returning");
            }
          }
        },
        navigate: (dayId) => navigation.navigate("Workout", { dayId }),
        record: (e) => diagnostics.record("error", "today start", e),
      });
    } finally {
      setStarting(false);
      lift.setValue(0);
    }
  }

  /** Start an empty workout, or resume the workout that is already open (never two at once). */
  async function startEmpty() {
    if (starting) return;
    setStarting(true);
    try {
      const r = await workout.startEmptyWorkout();
      navigation.navigate("Workout", { dayId: r.dayId });
    } catch (e) {
      diagnostics.record("error", "today start empty workout", e);
    } finally {
      setStarting(false);
    }
  }

  const stack = fontScale > 1.3;
  const workoutAction =
    mode === "done" && data.lastFinished ? (
      <BigButton variant="quiet" label={t("today.done.see")} onPress={() => navigation.navigate("SessionDetail", { sessionId: data.lastFinished!.id })} />
    ) : mode === "open" && data.openInfo ? (
      <ResumeFooter {...data.openInfo} total={chosen.sets} disabled={starting} onPress={() => void start()} />
    ) : (
      <BigButton hero icon={action.kind === "start" ? "play" : undefined} label={buttonText} disabled={starting} loading={starting} onPress={() => void start()} />
    );
  const footer = edition ? undefined : workoutAction;
  return (
    <Screen tab footer={footer} footerInline={stack} scrollEnabled={!scrollLocked}>
      {/* The day name is the one title; the date, the label and Change sit around it (spec §0 row 0). */}
      <TodayHeader date={formatDay(now, lang, now)} dayName={mode === "done" ? t("today.done.title") : chosen.name} label={mode === "done" ? t("today.done.next", { day: chosen.name }) : labelText} dayIndex={dayIndex} dayCount={data.days.length} onChange={() => setChangeOpen(true)} onStep={stepTo} pagerName={chosen.name} onFavorites={() => navigation.navigate("Favorites")} onSettings={() => navigation.navigate("Settings")} onGyms={() => navigation.navigate("Gyms")} activeGymName={data.activeGymName} editionAction={edition ? workoutAction : undefined} editionMeta={edition && mode !== "done" ? t("prog.dayMeta", { n: chosen.exercises, sets: estimatedSets }) : undefined} />
      {mode === "openElsewhere" ? <InlineStatus kind="warn" text={t("today.finishOpenFirst")} /> : null}
      {mode === "open" && data.openInfo?.startedAt != null ? (
        <AppText style={{ fontSize: ty.label, color: p.muted }}>{t("today.open.started", { time: clock(data.openInfo.startedAt), n: data.openInfo.saved, total: chosen.sets })}</AppText>
      ) : null}
      {mode === "done" && data.lastFinished ? (
        <View style={{ gap: 2 }}>
          <AppText style={{ fontSize: ty.label }}>{t(countKey(data.lastFinished.workingSets, lang, "today.done.summary.one", "today.done.summary.few"), { day: data.lastFinished.dayName, n: data.lastFinished.workingSets })}</AppText>
          <View style={{ alignItems: "flex-start" }}>
            <QuietAction label={t("today.done.anyway", { day: chosen.name })} onPress={() => void start()} />
          </View>
        </View>
      ) : null}
      {welcomeBack !== null || returnPlan?.active ? (
        <View style={{ gap: space.xs }}>
          {showEaseIn(welcomeBack, true) || returnPlan?.active ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: space.xs }}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: easeIn }}
                accessibilityHint={`${t("today.easeIn.sets", { normal: regularSets, sets: easierSets })}. ${t("today.easeIn.note")}`}
                disabled={savingReturn}
                onPress={() => { if (savingReturn) return; void (async () => {
                  const wasEnabled = easeIn;
                  const previousPlan = returnPlan;
                  const nextPlan: ReturnPlan | null = wasEnabled
                    ? null
                    : { active: true, versionId: data.versionId, stage: 1, startedAt: Date.now() };
                  if (!reduced) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  setEaseIn(!wasEnabled);
                  setReturnPlan(nextPlan);
                  setSavingReturn(true);
                  try {
                    if (wasEnabled) {
                      if (previousPlan?.active) await repos.setSetting(RETURN_PLAN_KEY, JSON.stringify({ ...previousPlan, active: false }));
                    } else {
                      await repos.setSetting(RETURN_PLAN_KEY, JSON.stringify(nextPlan));
                      if (data.openDayId) {
                        const open = await workout.getOpenSession();
                        if (open) {
                          await repos.setSetting(returnSessionKey(open.id), "1");
                          await workout.setSessionReadiness(open.id, "returning");
                        }
                      }
                    }
                  } catch (e) {
                    if (!reduced) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                    setEaseIn(wasEnabled);
                    setReturnPlan(previousPlan);
                    diagnostics.record("error", "ease in toggle", e);
                  }
                  finally { setSavingReturn(false); }
                })(); }}
                style={{ minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", gap: space.sm, alignSelf: "flex-start", paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: easeIn ? p.text : p.edge, backgroundColor: easeIn ? p.raised : "transparent" }}
              >
                <Icon name={easeIn ? "check" : "plus"} color={p.text} size={18} />
                <AppText style={{ fontSize: ty.label, fontWeight: "600" }}>{t("today.easeIn")}</AppText>
              </Pressable>
              {easeIn ? <AppText style={{ fontSize: ty.caption, fontWeight: "700", color: p.accent, fontVariant: ["tabular-nums"], writingDirection: direction }}>
                {t("today.easeIn.sets", { normal: regularSets, sets: easierSets })}
              </AppText> : null}
            </View>
          ) : null}
          {returnPlan?.active && canAdvanceReturn ? <QuietAction label={t("today.easeIn.advance")} onPress={() => {
            const advanced: ReturnPlan = { ...returnPlan, stage: 2 };
            void repos.setSetting(RETURN_PLAN_KEY, JSON.stringify(advanced)).then(() => { setReturnPlan(advanced); setCanAdvanceReturn(false); }).catch(e => diagnostics.record("error", "ease in stage 2", e));
          }} /> : null}
        </View>
      ) : null}
      {data.lighterUntil !== null && mode === "normal" ? (
        <View style={{ gap: 2 }}>
          <AppText style={{ fontSize: ty.label, color: p.muted }}>{t("today.lighter", { date: formatDay(data.lighterUntil, lang, now) })}</AppText>
          <View style={{ alignItems: "flex-start" }}>
            <QuietAction label={t("today.lighter.undo")} onPress={() => void deload.undo().catch((e) => diagnostics.record("warn", "today undo lighter", e)).then(() => setAttempt((n) => n + 1))} />
          </View>
        </View>
      ) : null}

      {/* Today's Bar: the lead lift as the real loaded object, on bg with no card. */}
      {hero && hero.kind !== "firstRun" ? (
        <View style={{ gap: space.sm, ...(edition ? { backgroundColor: p.tint, borderRadius: 18, padding: space.md, borderWidth: 1, borderColor: p.border } : {}) }}>
          {mode === "openElsewhere" && openName ? (
            <View style={{ alignSelf: "flex-end", paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: p.raised, borderWidth: 1, borderColor: p.edge }}>
              <AppText style={{ fontSize: ty.caption, fontWeight: "600" }}>{t("today.open.chip", { day: openName })}</AppText>
            </View>
          ) : null}
          {/* Keep the lead lift's load art without the warm-up runway or strategy copy. */}
          <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: dragX }, { translateY: lift }] }}>
            <TodayBar compact hero={hero} name={leadName} dim={mode === "openElsewhere"} />
          </Animated.View>
          {lead?.targetId && mode !== "open" && mode !== "openElsewhere" ? <QuietAction icon="why" label={t("workout.whyShort")} accessibilityLabel={`${t("workout.whyShort")}: ${leadName}`} onPress={() => navigation.navigate("Why", { targetId: lead.targetId! })} /> : null}
        </View>
      ) : null}

      {!data.activeGym && mode === "normal" ? (
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Gyms")} style={({ pressed }) => ({ minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", gap: space.sm, borderRadius: radius.button, backgroundColor: pressed ? p.raised : "transparent" })}>
          <AppText style={{ flex: 1, fontSize: ty.label, color: p.muted }}>{t("today.noGym")}</AppText>
          <Icon name="chevron" color={p.muted} size={18} mirror />
        </Pressable>
      ) : null}

      {/* The rack: every other exercise, 64 dp rows. Planned vs preview is said once, in the header. */}
      {mode !== "openElsewhere" ? (
      <View style={{ gap: space.sm }}>
        <SectionTitle action={anyWeight ? <QuietAction icon="why" label={t("workout.whyShort")} accessibilityLabel={t("today.previewNoteToggle")} expanded={noteOpen} onPress={() => setNoteOpen((o) => !o)} /> : undefined}>{!anyWeight ? t("today.rack.exercises") : isPreview ? t("today.rack.preview") : t("today.rack.planned")}</SectionTitle>
        {anyWeight && noteOpen ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("today.previewNote")}</AppText> : null}
        {previewDay ? <AppText style={{ color: p.muted }}>{t("common.loading")}</AppText> : !anyWeight ? <AppText style={{ color: p.muted }}>{t("today.noTargetsYet")}</AppText> : null}
        <View style={{ borderTopWidth: 1, borderColor: p.border }}>
          {exercises.filter((e) => !(lead && hero && e.exerciseId === lead.exerciseId)).map((e) => {
            const l = exerciseLabels(e, lang);
            const r = byRow.get(e.exerciseId);
            // Only the scheme is isolated; the tag and the other-language name follow the app's direction (T-2).
            const planned = plannedScheme(e.sets, e.repMin, e.repMax, e.measure, letters);
            const scheme = `${planned}${e.isGoalLift ? ` · ${t("today.goalTag")}` : ""}${l.secondary ? ` · ${l.secondary}` : ""}`;
            const target = targetOf(r);
            const chip = r && target ? chipOf(r).text : null;
            const last = r ? lastOf(r) : null;
            const reason = r ? reasonOf(r) : null;
            const plates = e.equipment === "barbell" && r && target && ex?.gym
              ? (() => { const h = todayHero({ target: { exerciseId: e.exerciseId, load: r.effectiveLoad, reps: r.reps, measure: r.measure }, exercise: { ...e, isGoalLift: e.isGoalLift }, gym: ex.gym }); return h && h.kind === "barbell" && h.calc.perSide.length > 0 ? h.calc.perSide : null; })()
              : null;
            return (
              <RackRow
                key={e.id}
                name={l.primary}
                scheme={scheme}
                target={target}
                chip={chip}
                glyph={glyphFor(e.equipment, e.setup)}
                a11yLabel={rackA11yLabel({ name: l.primary, scheme: planned, target, chip }, t, lang)}
                expanded={openRow === e.id}
                onToggle={() => setOpenRow((o) => (o === e.id ? null : e.id))}
                xray={plates ? { perSide: plates, open: xrayRow === e.id, onOpen: () => { haptics.pickup(); setXrayRow((o) => (o === e.id ? null : e.id)); } } : null}
              >
                {last ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{stubLines({ preview: true, createdAt: null, afterDay: null, edited: null, last, chip: null, reason: null }, { lang, unit, t, now }).lastTime}</AppText> : null}
                {reason ? <AppText style={{ fontSize: ty.label }}>{reason}</AppText> : null}
                {r?.targetId ? <QuietAction label={t("workout.whyShort")} icon="why" accessibilityLabel={`${t("workout.whyShort")}: ${l.primary}`} onPress={() => navigation.navigate("Why", { targetId: r.targetId! })} /> : null}
              </RackRow>
            );
          })}
        </View>
      </View>
      ) : null}

      {/* Start empty workout: a quiet secondary action under the day's exercises. Hidden while any workout is open (one at a time). */}
      {!data.openDayId ? (
        <View style={{ alignItems: "flex-start" }}>
          <QuietAction icon="plus" label={t("today.emptyWorkout.start")} onPress={() => void startEmpty()} />
        </View>
      ) : null}

      <ChoiceSheet
        visible={changeOpen}
        title={t("today.choose")}
        note={t("today.chooseNoteShort")}
        onClose={() => setChangeOpen(false)}
        onSelect={setPicked}
        options={data.days.map((d) => ({
          id: d.id,
          label: d.name,
          badge: d.id === data.openDayId ? t("today.inProgress") : d.suggested ? t("today.suggestedToday") : undefined,
          detail: t("today.meta", { sets: d.sets, min: estimateDayMinutes({ exercises: d.exercises, sets: d.sets }, data.restSeconds) }),
          selected: d.id === chosen.id,
        }))}
      />
    </Screen>
  );
}
