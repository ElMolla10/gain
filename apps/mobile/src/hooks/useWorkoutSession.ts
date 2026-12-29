import { useWorkoutSuggestions } from "./useWorkoutSuggestions";
import type { LoadedWorkout as Loaded } from "../logic/workoutTypes";
import { useWorkoutRest } from "./useWorkoutRest";
import { createHandlerMap } from "../logic/stableHandlers";
import type { WorkoutSetRowProps } from "../components/WorkoutSetRow";
import { perfMark, perfNow } from "../perfMarks";
import { useWorkoutLiveActivity } from "./useWorkoutLiveActivity";
import { workoutLiveActivity } from "../native/workoutLiveActivity";
import { workoutActivityProps } from "../logic/workoutActivityModel";
import { shownExercises } from "../logic/workoutShown";
import { StackActions, useNavigation, useRoute } from "@react-navigation/native";
import { allowsZero, estimateStartingLoad, findSpec, parseReadiness, sessionOrderFatigue, type GymFingerprint, type GymLoadSpec, type OutlierResult, type ReadinessFlag } from "@gain/engine";
import * as Crypto from "expo-crypto";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, TextInput } from "react-native";
import { draftKey, restoreSessionDrafts, serializeSessionDrafts } from "../logic/draftPersist";
import { useServices } from "../AppContext";
import { diagnostics } from "../diagnostics";
import { haptics } from "../haptics";
import { setKeepAwake } from "../keepAwake";
import { APPLE_HEALTH_KEY, exportFinishedSession } from "../logic/appleHealth";
import { appleHealth } from "../native/appleHealth";
import { WorkoutExerciseSection } from "../components/WorkoutExerciseSection";
import { PREVIOUS_SOURCE_KEY, parsePreviousSource, type PreviousSource } from "../components/PreviousSourceToggle";
import type { LibraryExercise } from "../db/programmeRepo";
import { DEFAULT_EXERCISE_REST_OFF, type ExerciseState, type SetRow } from "../db/workoutRepo";
import { exerciseLabels } from "../i18n/format";
import { weightText, parseUnit, type Unit } from "../logic/units";
import { mergeExerciseUnits, shownExerciseIdsKey, unitIdsToRead } from "../logic/exerciseUnits";
import type { MachineLoadKind, PinMachineStep } from "../logic/machineLoadKind";
import { useI18n } from "../i18n";
import { reorderBlocks, restAfterSet, supersetLabels } from "../logic/superset";
import { initialDraft } from "../logic/draft";
import { upgradeLegacyKgDumbbells } from "../logic/defaultGym";
import { finishChoice } from "../logic/finishChoice";
import { attemptFinish } from "../logic/loadState";
import { topTrustedSet } from "../logic/lastTop";
import { isTimed, quantityFields, setQuantity } from "../logic/quantity";
import { replacementDisplay } from "../logic/replacement";
import { rankForAdding, rankSimilarExercises } from "../logic/substitutions";
import { focusedExercise, focusedRowKey, supersetGroups, livePromptVisible } from "../logic/workoutFocus";
import { resolveCurrentSet } from "../logic/currentSet";
import { dockModel } from "../logic/dockModel";
import { dockExpandInfo } from "../logic/dockExpand";
import { liveSummary } from "../logic/liveSummary";
import { acceptGhost, addRow, backoffPrefill, editRow, effectiveOf, initialRows, insertRowAt, isDropRow, kindOf, markSaved, loggableUnlogged, mergeRows, pendingCount, removeRow, rowCanLog, rowLabels, unloggedFilled, unlogRow, type SetRowDraft } from "../logic/workoutRows";
import { takeLiveTarget, clearLiveTarget, liveCardCurrent, livePerformanceKey, reportedSymptomDecision, trustedWorkingSet } from "../logic/liveAdaptation";
import { specWithJump, buildLoads, specValues, emptyLoadsForm } from "../logic/exerciseLoads";
import { muscleGroupOf } from "../logic/muscleVolume";
import { RESUMED_NOTE_MS, saveStatusKind } from "../logic/saveStatus";
import { LIVE_MODEL_VERSION, resumeEvaluationTarget } from "../logic/mlEvaluation";
import { staleOffGridTarget } from "../logic/targetRefresh";
import { startTimer } from "../logic/restTimer";
import { REST_KEYS, REST_NOTIFY_ASKED_KEY, restOffFor, shouldOfferRestNotify, toggleRestChoice } from "../logic/restAlert";
import { pauseClock, resumeClock } from "../logic/workoutClock";
import { attachLoads, resolveLoads } from "../db/exerciseGrid";
import type { DayEx, Disp, ExInfo } from "../logic/workoutTypes";
import { RETURN_PLAN_KEY, comebackPrefill, comebackSets, parseReturnPlan, returnSessionKey, returnStage, storedSetCapForVisible, easeStageOf, reeaseRows, baseCountOf, type ReturnStage } from "../logic/returnToTraining";
import { autoWarmupsFirst, isAutoWarmupKey, isAutoWarmupPlaceholder, refreshAutoWarmups, restoreAutoWarmups, warmupOffer, isIsolationPattern } from "../logic/warmups";
import { applyVolumeStyleSuggestion, plannedImportLoggerSets, prescribeAdHoc } from "../logic/singleWorkout";
import { overlayStyleOnSlots, type TrainingStyle } from "../logic/trainingStyle";

/** Settings key holding one exercise's own kg / lb choice. */
const exerciseUnitKey = (exerciseId: string) => `exercise_unit:${exerciseId}`;

const clock = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// For a timed exercise the row's "reps" box holds seconds or metres (the database stores reps = 1 plus duration_s / distance_m).
const toSaved = (s: SetRow) => ({ id: s.id, load: s.load, reps: s.durationS ?? s.distanceM ?? s.reps, rir: s.rir, warmup: s.warmup, tags: s.tags });
const NO_STATE = (slot: string): ExerciseState => ({ slot, removed: false, replacedBy: null, note: "", restOff: DEFAULT_EXERCISE_REST_OFF, added: false, position: null, superset: null, setCap: null, warmupsAdded: false });

/** Owns the active session, persistence, and exercise actions. */
export const SET_DELETE_UNDO_MS = 5000;

export function useWorkoutSession() {
  const { repos, gyms, workout, finish, programmes, restAlerts, mlEvaluation, achievements, db } = useServices();
  const { t, lang, unit, unitText, fmt } = useI18n();
  const route = useRoute();
  const navigation = useNavigation();
  const dayId = (route.params as { dayId: string }).dayId;

  const [loaded, setLoaded] = useState<Loaded | null | "nogym">(null);
  /** Per-exercise kg / lb choice (loads stay stored in kg). Absent = the app-wide unit. Remembered per exercise between workouts. */
  const [exerciseUnits, setExerciseUnits] = useState<Record<string, Unit>>({});
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [finishFailed, setFinishFailed] = useState(false);
  const [rows, setRows] = useState<Record<string, SetRowDraft[]>>({});
  const [focusRow, setFocusRow] = useState<{ exId: string; key: string; nonce: number } | null>(null);
  const [cardListText, setCardListText] = useState<Record<string, string>>({});
  const [sets, setSets] = useState<SetRow[]>([]);
  const [previousSource, setPreviousSource] = useState<PreviousSource>("any");
  const [strengthPr, setStrengthPr] = useState<{ setId: string; version: number } | null>(null);
  const prPreviewVersion = useRef(0);
  const [exState, setExState] = useState<Record<string, ExerciseState>>({});
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [outliers, setOutliers] = useState<Record<string, OutlierResult>>({});
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /** The last save failed (shown in the header until a save succeeds); the alert alone would be easy to miss. */
  const [saveError, setSaveError] = useState(false);
  /** "Resumed your open workout": a confirmation that goes away by itself. */
  const [resumeNote, setResumeNote] = useState(false);
  const [preferredExercise, setPreferredExercise] = useState<string | null>(null);
  const saveLock = useRef(false);
  const lastActivePress = useRef(-Infinity);
  const [selectedRow, setSelectedRow] = useState<{ exId: string; key: string } | null>(null);
  const [deletedToast, setDeletedToast] = useState<{ exId: string; row: SetRowDraft; index: number; label: string; /** Set count saved for this slot before the delete (undo puts it back). */ cap?: { slot: string; prev: number | null } } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  // Keyboard visibility is presentation state; parsed edits always remain in the row draft.
  const [keyboardUp, setKeyboardUp] = useState(false);
  const [liveDetails, setLiveDetails] = useState<string | null>(null);
  /** The Next-set card and the load settings stay closed until the lifter opens them (per exercise). */
  const [suggestionOpen, setSuggestionOpen] = useState<Record<string, boolean>>({});
  const [loadsOpen, setLoadsOpen] = useState<Record<string, boolean>>({});
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [whyOpen, setWhyOpen] = useState<Record<string, boolean>>({});
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [machineFor, setMachineFor] = useState<string | null>(null);
  const [pickFor, setPickFor] = useState<string | null>(null);
  /** Replace-with sheet: program slot plus optional "feels off" filter. Null until the lifter asks. */
  /** The row whose type (normal / warm-up / drop / failure) is being chosen. */
  const [addOpen, setAddOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  /** The exercise for which "Superset with ..." is being chosen. */
  const [ssFor, setSsFor] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<ReadinessFlag | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderSaving, setReorderSaving] = useState(false);
  const [kindFor, setKindFor] = useState<{ exId: string; key: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const { timer, setTimer, timerOpen, setTimerOpen, restFor, setRestFor, rest, setRest, restOver, setRestOver, endRest, restored: restRestored } = useWorkoutRest(loaded && loaded !== "nogym" ? loaded.sessionId : null);
  /** The one-time "notifications are blocked" hint after the logger asked for the rest alert; cleared on the next tick. */
  const [restPermDenied, setRestPermDenied] = useState(false);
  const startedRef = useRef(false);
  const libRef = useRef<LibraryExercise[]>([]);
  const noteInputs = useRef<Record<string, TextInput | null>>({});
  const noteTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const notesPending = useRef<Record<string, string>>({});
  const sessionRef = useRef<string | null>(null);
  const rowHandlers = useRef(createHandlerMap<Pick<WorkoutSetRowProps, "onSelect" | "onPatch" | "onKind" | "onAskDelete" | "onDelete" | "onLog" | "onUntick"> & { onPreviousWhy: () => void }>());

  /** The exercise shown for a program slot today. */
  const makeDisp = useCallback((slotEx: DayEx, st?: ExerciseState): Disp => {
    const lib = st?.replacedBy ? libRef.current.find((l) => l.id === st.replacedBy) : undefined;
    const base: Disp = lib ? replacementDisplay(slotEx, lib) : { ...slotEx, slot: slotEx.exerciseId };
    // A swap part-way through the exercise: this slot shows only the sets that were logged on it (or, for the replacement, the sets left).
    return st?.setCap != null ? { ...base, sets: st.setCap } : base;
  }, []);

  const { liveCards, reportedSymptoms, setReportedSymptoms, liveDismissed, setLiveDismissed, liveManual, setLiveManual } = useWorkoutSuggestions({ loaded, rows, setRows, sets, exState, makeDisp, readiness });

  /** Target, reason, last performance and prefill for one shown exercise. A swapped-in exercise has no stored target (it is not in the program). */
  const buildInfo = useCallback(
    async (ex: Disp, sessionId: string, gym: GymFingerprint): Promise<ExInfo> => {
      const { proposal, lineId, line } = await workout.liveProposal(
        { exerciseId: ex.exerciseId, name: ex.nameEn, measure: ex.measure, equipment: ex.equipment, setup: ex.setup, repMin: ex.repMin, repMax: ex.repMax, programmeRepMin: ex.programmeRepMin, programmeRepMax: ex.programmeRepMax, repCeiling: ex.repCeiling, repCeilingIsCustom: ex.repCeilingIsCustom, isGoalLift: ex.isGoalLift, trackEffort: ex.trackEffort, sets: ex.sets, topSets: ex.topSets },
        gym,
      );
      const personalHistory = await workout.getHistory(line, lineId);
      const progressionHistory = await workout.getHistory(line, lineId, true);
      const sessionForEase = await workout.getSession(sessionId);
      const returnMode = returnStage(await repos.getSetting(returnSessionKey(sessionId))) ?? (sessionForEase?.tired === 1 || parseReadiness(sessionForEase?.readiness) === "fatigued" ? 1 : null);
      const adjust = (prefill: ExInfo["prefill"]) => returnMode ? comebackPrefill(prefill, ex.loadSpec ?? findSpec(gym, ex.equipment), ex.setup, ex.measure, returnMode) : prefill;
      const previous = await workout.previousPerformances(ex.exerciseId, dayId, { setup: ex.setup, gymId: gym.gymId });
      const latest = progressionHistory.at(-1);
      const last = latest ? { performedAt: latest.performedAt, sets: latest.sets.filter(s => !s.warmup && !s.tags?.includes("drop")) } : null;
      const savedTarget = ex.exerciseId === ex.slot ? await finish.getTargetForExercise(sessionId, ex.exerciseId) : null;
      const lastTop = topTrustedSet(last?.sets); // a flagged typo never becomes the prefill fallback
      const singlePlan = await workout.getSingleWorkoutPlan(sessionId);
      const importedSets = plannedImportLoggerSets(singlePlan, ex.exerciseId, ex.loadSpec ?? findSpec(gym, ex.equipment), ex.setup);
      const sessionStyle = await workout.effectiveTrainingStyle(sessionId, dayId);
      const previousStyle = sessionStyle ? await workout.previousStyleAppearance(ex.exerciseId) : null;
      const suggested = importedSets
        ? { ...proposal, status: "proposed" as const, load: importedSets[0]!.load, reps: importedSets[0]!.reps }
        : applyVolumeStyleSuggestion(
        singlePlan,
        proposal,
        lastTop ? { load: lastTop.load, reps: lastTop.reps } : previousStyle ? { load: previousStyle.load, reps: previousStyle.reps } : null,
        ex.loadSpec ?? findSpec(gym, ex.equipment),
        ex.setup,
        ex.repMin,
        sessionStyle,
        previousStyle,
      );
      const storedFresh = staleOffGridTarget(savedTarget, suggested) ? null : savedTarget;
      // Never invented: today's target, else last time's top set, else empty.
      const m = ex.measure;
      const storedQ = storedFresh ? (m === "time" ? storedFresh.durationS : m === "distance" ? storedFresh.distanceM : storedFresh.reps) : null;
      const proposedQ = m === "time" ? suggested.durationS ?? null : m === "distance" ? suggested.distanceM ?? null : suggested.reps;
      const d = initialDraft({
        today: [],
        target: storedFresh ? (storedFresh.effectiveLoad !== null && storedQ !== null && storedFresh.status !== "rejected" ? { load: storedFresh.effectiveLoad, reps: storedQ } : null) : suggested.status === "proposed" && proposedQ !== null ? { load: suggested.load, reps: proposedQ } : null,
        last: lastTop ? { load: lastTop.load, reps: setQuantity(lastTop, m) } : null,
      });
      const history = personalHistory.map((h) => ({ performedAt: h.performedAt, sets: h.sets }));
      if (importedSets) {
        const first = importedSets[0]!;
        return { proposal: suggested, line, lineId, last, previous, stored: storedFresh, personalHistory: history, basePrefill: first, prefill: first, prescribedSets: importedSets };
      }
      if (d.load !== null || isTimed(m)) return { proposal: suggested, line, lineId, last, previous, stored: storedFresh, personalHistory: history, basePrefill: { load: d.load, reps: d.reps }, prefill: adjust({ load: d.load, reps: d.reps }) };
      const bwRaw = await repos.getSetting("bodyweight_kg");
      const bw = bwRaw ? Number(bwRaw) : NaN;
      const est = estimateStartingLoad({
        pattern: ex.pattern,
        equipment: ex.equipment,
        setup: ex.setup,
        bodyweightKg: Number.isFinite(bw) ? bw : null,
        spec: ex.loadSpec ?? findSpec(gym, ex.equipment),
      });
      return { proposal: suggested, line, lineId, last, previous, stored: storedFresh, personalHistory: history, basePrefill: est ? { load: est.load, reps: ex.repMin, estimated: true } : { load: d.load, reps: d.reps }, prefill: adjust(est ? { load: est.load, reps: ex.repMin, estimated: true } : { load: d.load, reps: d.reps }) };
    },
    [workout, finish, repos, dayId],
  );

  // Open (or resume) the session exactly once; leaving and coming back never creates a second one. A failed open is an error with a
  // retry (`attempt`), not "no gym".
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      const gymId = await repos.getActiveGymId();
      if (!gymId) return setLoaded("nogym");
      let gym = await repos.loadGymFingerprint(gymId);
      if (unit === "kg") {
        const upgraded = upgradeLegacyKgDumbbells(gym.loads);
        if (upgraded) {
          const detail = await gyms.getGym(gymId);
          if (detail && !detail.isSample) {
            await gyms.updateGym(gymId, { name: detail.name, loads: upgraded });
            gym = await repos.loadGymFingerprint(gymId);
          }
        }
      }
      const { id, resumed } = await workout.startOrResumeSession(dayId, gymId);
      sessionRef.current = id;
      const sessionRow = await workout.getSession(id);
      const tired = sessionRow?.tired === 1;
      let stage = returnStage(await repos.getSetting(returnSessionKey(id)));
      if (!resumed && !stage) {
        const active = parseReturnPlan(await repos.getSetting(RETURN_PLAN_KEY));
        const next = await repos.getNextDay();
        if (active?.active && next?.versionId === active.versionId) {
          stage = active.stage;
          await repos.setSetting(returnSessionKey(id), String(stage));
          await workout.setSessionReadiness(id, "returning");
        }
      }
      const easeStage: ReturnStage | null = stage ?? (tired || parseReadiness(sessionRow?.readiness) === "fatigued" ? 1 : null);
      const programmeSlots = await repos.listDayExercises(dayId);
      libRef.current = await programmes.listExercises();
      setLibrary(libRef.current);
      const states: Record<string, ExerciseState> = {};
      const stateList = await workout.listExerciseState(id);
      for (const st of stateList) states[st.slot] = st;
      const singlePlan = await workout.getSingleWorkoutPlan(id);
      // Exercises added to this workout earlier (the workout was resumed) come back after the program's own.
      const addedSlots: DayEx[] = [];
      for (const st of stateList.filter((x) => x.added)) {
        const ad = await repos.adHocDayExercise(st.slot);
        if (ad) addedSlots.push(prescribeAdHoc(ad, singlePlan));
      }
      const sessionStyle = await workout.effectiveTrainingStyle(id, dayId);
      const loggedSets = await workout.listSessionSets(id);
      const styled = overlayStyleOnSlots([...programmeSlots, ...addedSlots], sessionStyle, (exerciseId) => loggedSets.filter((s) => s.exerciseId === exerciseId && !s.warmup && !s.tags.includes("drop")).length);
      const slots = await attachLoads(db, gym, styled);
      const info: Record<string, ExInfo> = {};
      const all = loggedSets;
      const initial: Record<string, SetRowDraft[]> = {};
      for (const slotEx of slots) {
        const st = states[slotEx.exerciseId];
        if (st?.removed) continue;
        const ex = makeDisp(slotEx, st);
        info[ex.exerciseId] = await buildInfo(ex, id, gym);
        const prefill = info[ex.exerciseId]!.prefill;
        const count = easeStage ? comebackSets(ex.sets, easeStage) : ex.sets;
        const backoff = isTimed(ex.measure) ? null : backoffPrefill(ex.topSets, info[ex.exerciseId]!.last?.sets);
        const adjustedBackoff = easeStage && backoff ? { ...backoff, last: backoff.last.map(p => comebackPrefill(p, ex.loadSpec ?? findSpec(gym, ex.equipment), ex.setup, ex.measure, easeStage)) } : backoff;
        initial[ex.exerciseId] = initialRows(all.filter((s) => s.exerciseId === ex.exerciseId).map(toSaved), count, prefill, () => Crypto.randomUUID(), adjustedBackoff, info[ex.exerciseId]!.prescribedSets);
        const pendingId = await mlEvaluation.pendingTarget(id, ex.exerciseId, LIVE_MODEL_VERSION)
          .catch(e => { diagnostics.record("warn", "ML evaluation resume", e); return null; });
        initial[ex.exerciseId] = resumeEvaluationTarget(initial[ex.exerciseId]!, pendingId);
      }
      const session = sessionRow;
      setPreviousSource(parsePreviousSource(await repos.getSetting(PREVIOUS_SOURCE_KEY)));
      const flag = parseReadiness(session?.readiness);
      // "Unusually fatigued" is "Feeling tired": show it selected when either is stored.
      setReadiness(flag === "returning" && stage ? flag : flag === "fatigued" || tired ? "fatigued" : null);
      setExState(states);
      setSets(all);
      // Typed-but-unticked numbers kept when the app went to the background (iOS may have terminated it since).
      const restored = restoreSessionDrafts(initial, await repos.getSetting(draftKey(id)).catch(() => null));
      setRows(restored.rows);
      if (restored.cursor) {
        setPreferredExercise(restored.cursor.exId);
        if (restored.cursor.key) setSelectedRow({ exId: restored.cursor.exId, key: restored.cursor.key });
      }
      const dayRow = await db.get<{ name: string }>("SELECT name FROM programme_day WHERE id = ?", [dayId]).catch(() => null);
      // An empty workout ("Start empty workout") hangs on a hidden day: its stored name is never shown, the localized one is.
      const empty = await workout.isEmptyWorkoutDay(dayId).catch(() => false);
      const single = await workout.isSingleWorkoutDay(dayId).catch(() => false);
      setLoaded({ sessionId: id, resumed, startedAt: session?.started_at ?? Date.now(), pausedMs: session?.paused_ms ?? 0, pausedAt: session?.paused_at ?? null, gym, slots, info, comebackStage: stage, tired: tired || parseReadiness(sessionRow?.readiness) === "fatigued", dayName: empty ? t("today.emptyWorkout.name") : single ? t("single.name") : dayRow?.name ?? undefined, empty, trainingStyle: sessionStyle });
      if (resumed) setResumeNote(true);
    })().catch((e) => {
      diagnostics.record("error", "open workout", e);
      startedRef.current = false;
      setLoadError(true);
    });
  }, [repos, gyms, workout, programmes, mlEvaluation, db, dayId, unit, makeDisp, buildInfo, attempt]);

  // Read each exercise's remembered unit: when the workout opens, and again for any exercise added or swapped in later.
  const openSessionId = loaded && loaded !== "nogym" ? loaded.sessionId : null;
  const shownIdsKey = loaded && loaded !== "nogym" ? shownExerciseIdsKey(loaded.slots, exState) : "";
  const unitsRead = useRef<{ session: string | null; ids: Set<string> }>({ session: null, ids: new Set() });
  useEffect(() => {
    if (!openSessionId) return;
    if (unitsRead.current.session !== openSessionId) unitsRead.current = { session: openSessionId, ids: new Set() };
    const ids = unitIdsToRead(shownIdsKey, unitsRead.current.ids);
    if (!ids.length) return;
    for (const id of ids) unitsRead.current.ids.add(id);
    let alive = true;
    void Promise.all(ids.map(async (id) => [id, await repos.getSetting(exerciseUnitKey(id)).catch(() => null)] as const)).then((pairs) => {
      if (!alive) return;
      const saved: Record<string, Unit> = {};
      for (const [id, v] of pairs) if (v === "kg" || v === "lb") saved[id] = parseUnit(v);
      setExerciseUnits((prev) => mergeExerciseUnits(prev, saved));
    });
    return () => {
      alive = false;
      // Not applied: let the next run read these again.
      for (const id of ids) unitsRead.current.ids.delete(id);
    };
  }, [openSessionId, shownIdsKey, repos]);

  /** The unit one exercise is shown and typed in. */
  const unitFor = (exerciseId: string): Unit => exerciseUnits[exerciseId] ?? unit;
  const toggleExerciseUnit = (exerciseId: string) => {
    const next: Unit = unitFor(exerciseId) === "kg" ? "lb" : "kg";
    setExerciseUnits((prev) => ({ ...prev, [exerciseId]: next }));
    void repos.setSetting(exerciseUnitKey(exerciseId), next).catch((e) => diagnostics.record("warn", "save exercise unit", e));
  };

  useEffect(() => {
    if (!resumeNote) return;
    const h = setTimeout(() => setResumeNote(false), RESUMED_NOTE_MS);
    return () => clearTimeout(h);
  }, [resumeNote]);

  // Static feedback also respects reduced motion. No celebration is consumed here.
  useEffect(() => {
    if (!strengthPr) return;
    const handle = setTimeout(() => setStrengthPr(null), 4000);
    return () => clearTimeout(handle);
  }, [strengthPr]);
  useEffect(() => () => { prPreviewVersion.current++; }, []);

  function clearStrengthPr() {
    prPreviewVersion.current++;
    setStrengthPr(null);
  }

  async function choosePreviousSource(source: PreviousSource) {
    try {
      await repos.setSetting(PREVIOUS_SOURCE_KEY, source);
      setPreviousSource(source);
    } catch (e) {
      diagnostics.record("warn", "save Previous source", e);
      Alert.alert(t("workout.saveFailed.title"), t("workout.saveFailed.body"));
    }
  }

  const flushNotes = useCallback(() => {
    const sid = sessionRef.current;
    if (!sid) return;
    for (const [slot, text] of Object.entries(notesPending.current)) {
      clearTimeout(noteTimers.current[slot]);
      delete notesPending.current[slot];
      void workout.patchExerciseState(sid, slot, { note: text }).catch(() => undefined);
    }
  }, [workout]);
  // Leaving the logger saves pending notes.
  useEffect(() => () => flushNotes(), [flushNotes]);

  // Draft writes are ordered snapshots, not independent field writes. Background/close flush the latest snapshot.
  const rowsRef = useRef(rows); rowsRef.current = rows;
  const stateRef = useRef(exState); stateRef.current = exState;
  const loadedRef = useRef(loaded); loadedRef.current = loaded;
  const selectedRef = useRef(selectedRow); selectedRef.current = selectedRow;
  const preferredRef = useRef(preferredExercise); preferredRef.current = preferredExercise;
  const ended = useRef(false);
  const draftWrites = useRef(Promise.resolve());
  const saveDrafts = useCallback(() => {
    const lo = loadedRef.current;
    if (!lo || lo === "nogym" || ended.current) return;
    flushNotes();
    const { shown: list } = shownExercises(lo.slots, stateRef.current, makeDisp);
    const cursor = resolveCurrentSet(list.map(ex => ex.exerciseId), rowsRef.current, selectedRef.current, preferredRef.current, supersetGroups(list, stateRef.current));
    const snapshot = serializeSessionDrafts(rowsRef.current, cursor);
    draftWrites.current = draftWrites.current.then(() => repos.setSetting(draftKey(lo.sessionId), snapshot)).catch(e => diagnostics.record("warn", "save drafts", e));
  }, [repos, flushNotes, makeDisp]);
  useEffect(() => {
    if (!openSessionId) return;
    const timeout = setTimeout(saveDrafts, 200);
    return () => clearTimeout(timeout);
  }, [openSessionId, rows, selectedRow, preferredExercise, exState, saveDrafts]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => { if (state === "background" || state === "inactive") saveDrafts(); });
    return () => { sub.remove(); saveDrafts(); };
  }, [saveDrafts]);
  const clearDrafts = (sid: string) => {
    ended.current = true;
    draftWrites.current = draftWrites.current.then(() => repos.setSetting(draftKey(sid), "")).catch(() => undefined);
  };

  const setsByEx = useMemo(() => {
    const m = new Map<string, SetRow[]>();
    for (const s of sets) m.set(s.exerciseId, [...(m.get(s.exerciseId) ?? []), s]);
    return m;
  }, [sets]);

  const summary = useMemo(() => liveSummary(sets, null, 0), [sets]);

  /** Re-read the saved sets and fold them into the rows (unlogged rows and typed-over edits stay). */
  const reload = useCallback(
    async (sessionId: string) => {
      const all = await workout.listSessionSets(sessionId);
      setSets(all);
      setRows((prev) => {
        const next: Record<string, SetRowDraft[]> = {};
        for (const [exId, list] of Object.entries(prev)) next[exId] = autoWarmupsFirst(mergeRows(list, all.filter((s) => s.exerciseId === exId).map(toSaved)));
        return next;
      });
    },
    [workout],
  );

  const selectRow = (exId: string, key: string) => {
    if (preferredExercise !== exId) setPreferredExercise(exId);
    if (selectedRow?.exId !== exId || selectedRow.key !== key) setSelectedRow({ exId, key });
  };
  const patch = (exId: string, key: string, change: Parameters<typeof editRow>[2]) => {
    // Typing calls this on every keystroke: only touch state that actually changes (the preview counter still cancels a pending PR).
    if (strengthPr) clearStrengthPr();
    else prPreviewVersion.current++;
    lastActivePress.current = -Infinity;
    selectRow(exId, key);
    setRows((r) => ({ ...r, [exId]: editRow(r[exId] ?? [], key, change) }));
  };

  /**
   * Only the database write for one row: log a new set, or update a ticked row typed over since. Empty boxes take the ghost target first
   * (what the lifter saw is what is saved), an unconfirmed outlier is kept, and the row is marked saved. No rest timer, PR preview,
   * haptics or reload: the callers (a tick, or Finish's "Log N and finish") add what they need. Throws when the write fails.
   */
  async function persistRow(lo: Loaded, ex: Disp, row: SetRowDraft): Promise<"logged" | "updated" | "none"> {
    setRows((r) => ({ ...r, [ex.exerciseId]: acceptGhost(r[ex.exerciseId] ?? [], row.key) }));
    const eff = effectiveOf(row);
    const load = eff.load as number;
    const q = eff.reps as number; // reps, or seconds / metres for a timed exercise
    const qf = quantityFields(q, ex.measure);
    const ctx = { gym: lo.gym, equipment: ex.equipment, setup: ex.setup };
    let kind: "logged" | "updated" | "none" = "none";
    if (!row.saved) {
      const r = await workout.logSet({ id: row.key, sessionId: lo.sessionId, exerciseId: ex.exerciseId, load, ...qf, rir: isTimed(ex.measure) ? null : row.rir, warmup: row.warmup, tags: row.tags }, ctx);
      if (r.outlier?.verdict === "unconfirmed") setOutliers((o) => ({ ...o, [r.id]: r.outlier! }));
      kind = "logged";
    } else if (row.dirty) {
      const r = await workout.updateLiveSet(row.key, { load, ...qf, rir: isTimed(ex.measure) ? null : row.rir, warmup: row.warmup, tags: row.tags }, ctx);
      if (r.outlier?.verdict === "unconfirmed") setOutliers((o) => ({ ...o, [row.key]: r.outlier! }));
      kind = "updated";
    }
    setRows((r) => ({ ...r, [ex.exerciseId]: markSaved(r[ex.exerciseId] ?? [], row.key) }));
    return kind;
  }

  async function logRow(ex: Disp, row: SetRowDraft) {
    setRestPermDenied(false);
    row = rowsRef.current[ex.exerciseId]?.find(item => item.key === row.key) ?? row;
    if (!loaded || loaded === "nogym" || busy || saveLock.current || !rowCanLog(row)) return;
    saveLock.current = true;
    const tickT0 = perfNow();
    // Ticking logs the boxes as they are (target or typed): no big-jump confirmation.
    setLiveManual(m => { const { [ex.exerciseId]: _own, ...rest } = m; return rest; });
    setBusy(row.key);
    clearStrengthPr();
    const previewVersion = prPreviewVersion.current;
    try {
      const kind = await persistRow(loaded, ex, row);
      // Both the row checkmark and Log set confirm the durable write, not the press.
      // A no-op, rejected write or duplicate press produces no completion feedback.
      if (kind !== "none") haptics.tick();
      // No rest timer after a warm-up or a drop set (the next set follows straight away).
      // In a superset the rest comes after the last exercise of the round only.
      if (kind === "logged" && !row.warmup && !isDropRow(row) && !restOffFor(rest.auto, exState[ex.slot]) && restAfterSet(order, exState, ex.slot)) {
        setRestOver(false);
        setRestFor(exerciseLabels(ex, lang).primary);
        setTimer((tm) => startTimer(tm, Date.now()));
      }
      perfMark("tickSaved", perfNow() - tickT0);
      await reload(loaded.sessionId);
      setSelectedRow(null);
      setPreferredExercise(ex.exerciseId);
      setSavedAt(Date.now());
      setSaveError(false);
      // The save and next-set flow never wait for achievement evaluation.
      void achievements.previewStrengthPr(loaded.sessionId, row.key).then(qualified => {
        if (qualified && prPreviewVersion.current === previewVersion) setStrengthPr({ setId: row.key, version: previewVersion });
      }).catch(e => diagnostics.record("warn", "preview strength PR", e));
    } catch (e) {
      // Storage full or the database failed: the row stays un-ticked (nothing half-saved) and the lifter is told, never left guessing.
      diagnostics.record("error", "save set", e);
      setSaveError(true);
      Alert.alert(t("workout.saveFailed.title"), t("workout.saveFailed.body"));
    } finally {
      saveLock.current = false;
      setBusy(null);
    }
  }

  /** Un-tick: the set is deleted, the row keeps its numbers and goes back to "not done". */
  async function untick(ex: Disp, row: SetRowDraft) {
    if (!loaded || loaded === "nogym" || busy) return;
    setBusy(row.key);
    clearStrengthPr();
    try {
      await workout.deleteSet(row.key);
      haptics.untick();
      setOutliers((o) => {
        const { [row.key]: _gone, ...rest2 } = o;
        return rest2;
      });
      setRows((r) => ({ ...r, [ex.exerciseId]: unlogRow(r[ex.exerciseId] ?? [], row.key, Crypto.randomUUID()) }));
      await reload(loaded.sessionId);
      setSavedAt(Date.now());
      setSaveError(false);
    } catch (e) {
      // Rows only change after the delete succeeds, so they always match the database.
      diagnostics.record("error", "untick set", e);
      setSaveError(true);
      Alert.alert(t("workout.saveFailed.title"), t("workout.saveFailed.body"));
    } finally {
      setBusy(null);
    }
  }

  function armDeletedToast(next: { exId: string; row: SetRowDraft; index: number; label: string; cap?: { slot: string; prev: number | null } }) {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setDeletedToast(next);
    undoTimer.current = setTimeout(() => {
      setDeletedToast((cur) => (cur && cur.row.key === next.row.key ? null : cur));
      undoTimer.current = null;
    }, SET_DELETE_UNDO_MS);
  }

  async function dropRow(ex: Disp, row: SetRowDraft) {
    if (!loaded || loaded === "nogym" || busy) return;
    // A placeholder warm-up deleted on its own stays deleted for this logger visit; the last one also clears "warm-ups added".
    if (isAutoWarmupPlaceholder(row)) {
      const left = (rows[ex.exerciseId] ?? []).filter((r) => isAutoWarmupPlaceholder(r) && r.key !== row.key).length;
      if (left === 0) { removedWarmups.current[ex.exerciseId] = true; void setWarmupsAdded(ex, false).catch(() => undefined); }
    }
    const list = rows[ex.exerciseId] ?? [];
    const index = list.findIndex((r) => r.key === row.key);
    if (index < 0) return;
    const label = rowLabels(list)[index] ?? String(index + 1);
    const snapshot: SetRowDraft = { ...row, tags: [...row.tags] };
    setBusy(row.key);
    clearStrengthPr();
    try {
      if (row.saved) {
        await workout.deleteSet(row.key);
        const nextList = removeRow(list, row.key);
        const nextKey = nextList[index]?.key ?? nextList[index - 1]?.key ?? nextList[0]?.key ?? null;
        setRows((r) => ({ ...r, [ex.exerciseId]: removeRow(r[ex.exerciseId] ?? [], row.key) }));
        setPreferredExercise(ex.exerciseId);
        setSelectedRow(nextKey ? { exId: ex.exerciseId, key: nextKey } : null);
        await reload(loaded.sessionId);
      } else {
        // Telemetry only: a failed skip never keeps the row on screen.
        await mlEvaluation.skip(row.key).catch(e => diagnostics.record("warn", "skip evaluation", e));
        const nextList = removeRow(list, row.key);
        const nextKey = nextList[index]?.key ?? nextList[index - 1]?.key ?? nextList[0]?.key ?? null;
        setRows((r) => ({ ...r, [ex.exerciseId]: removeRow(r[ex.exerciseId] ?? [], row.key) }));
        setPreferredExercise(ex.exerciseId);
        setSelectedRow(nextKey ? { exId: ex.exerciseId, key: nextKey } : null);
      }
      const cap = await persistVisibleSetCount(ex, removeRow(list, row.key));
      flushDraftRows(ex.exerciseId, removeRow(list, row.key));
      armDeletedToast({ exId: ex.exerciseId, row: snapshot, index, label, cap });
    } catch (e) {
      diagnostics.record("error", "delete set", e);
      setSaveError(true);
      Alert.alert(t("workout.saveFailed.title"), t("workout.saveFailed.body"));
    } finally {
      setBusy(null);
    }
  }

  /** Write the draft snapshot now with this exercise's new rows, so a deleted unlogged row is not brought back by an older snapshot. */
  function flushDraftRows(exId: string, nextList: SetRowDraft[]) {
    rowsRef.current = { ...rowsRef.current, [exId]: nextList };
    saveDrafts();
  }

  const isWorkRow = (r: SetRowDraft) => { const k = kindOf(r); return k !== "warmup" && k !== "drop"; };

  /**
   * Keep today's visible working-set count in `session_exercise.set_cap` so a deleted (or added) set stays that way after the logger is
   * reopened or the app restarts, and on another phone after sync. While Ease In is on, the stored count is the "normal" count whose eased
   * value is the visible one (see storedSetCapForVisible). Returns the previous stored count for undo; undefined when nothing changed.
   */
  async function persistVisibleSetCount(ex: Disp, nextList: SetRowDraft[]): Promise<{ slot: string; prev: number | null } | undefined> {
    if (!loaded || loaded === "nogym") return undefined;
    const visible = nextList.filter(isWorkRow).length;
    const stage = easeStageOf(loaded);
    const planSets = loaded.slots.find((sl) => sl.exerciseId === ex.slot)?.sets ?? ex.sets;
    const shownNow = stage ? comebackSets(ex.sets, stage) : ex.sets;
    const prev = exState[ex.slot]?.setCap ?? null;
    // Only a changed count is written: an untouched Ease In or swap count keeps its own meaning.
    if (visible === shownNow) return undefined;
    const cap = storedSetCapForVisible(visible, stage, planSets);
    if (cap === prev) return undefined;
    await workout.patchExerciseState(loaded.sessionId, ex.slot, { setCap: cap });
    setState(ex.slot, { setCap: cap });
    return { slot: ex.slot, prev };
  }

  /** "Delete Set" under the set table: removes this exercise's last row. A logged last set asks first; an unlogged one goes right away. */
  function deleteLastSet(ex: Disp) {
    if (!loaded || loaded === "nogym" || busy) return;
    const list = rows[ex.exerciseId] ?? [];
    const work = list.filter(isWorkRow);
    if (work.length <= 1) return;
    // "Delete Set" removes the last working set, never a warm-up row above or below it.
    const last = work[work.length - 1]!;
    if (!last.saved) return void dropRow(ex, last);
    Alert.alert(t("workout.deleteSet.title"), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.delete"), style: "destructive", onPress: () => void dropRow(ex, last) },
    ]);
  }

  async function undoDeletedSet() {
    const toast = deletedToast;
    if (!toast || !loaded || loaded === "nogym" || busy) return;
    if (undoTimer.current) {
      clearTimeout(undoTimer.current);
      undoTimer.current = null;
    }
    setDeletedToast(null);
    setBusy(toast.row.key);
    try {
      if (toast.row.saved) {
        const ok = await workout.restoreSet(toast.row.key);
        if (!ok) throw new Error("restore set");
      }
      setRows((r) => {
        const list = r[toast.exId] ?? [];
        if (list.some((x) => x.key === toast.row.key)) return r;
        return { ...r, [toast.exId]: insertRowAt(list, toast.index, toast.row) };
      });
      setPreferredExercise(toast.exId);
      setSelectedRow({ exId: toast.exId, key: toast.row.key });
      if (toast.cap) {
        await workout.patchExerciseState(loaded.sessionId, toast.cap.slot, { setCap: toast.cap.prev });
        setState(toast.cap.slot, { setCap: toast.cap.prev });
      }
      if (toast.row.saved) await reload(loaded.sessionId);
      // Undo of the last placeholder warm-up brings the exercise's warm-ups back (the delete had cleared "warm-ups added").
      const undoEx = shown.find((x) => x.exerciseId === toast.exId);
      if (undoEx && isAutoWarmupPlaceholder(toast.row)) {
        delete removedWarmups.current[undoEx.exerciseId];
        await setWarmupsAdded(undoEx, true).catch((e) => diagnostics.record("warn", "undo warm-up", e));
      }
      {
        const cur = rowsRef.current[toast.exId] ?? [];
        flushDraftRows(toast.exId, cur.some((x) => x.key === toast.row.key) ? cur : insertRowAt(cur, toast.index, toast.row));
      }
      setSavedAt(Date.now());
      setSaveError(false);
    } catch (e) {
      diagnostics.record("error", "restore set", e);
      setSaveError(true);
      setDeletedToast(toast);
      Alert.alert(t("workout.saveFailed.title"), t("workout.saveFailed.body"));
    } finally {
      setBusy(null);
    }
  }

  const askDrop = (ex: Disp, row: SetRowDraft) => void dropRow(ex, row);

  function saveNote(slot: string, text: string, now2 = false) {
    setState(slot, { note: text });
    const sid = sessionRef.current;
    if (!sid) return;
    notesPending.current[slot] = text;
    clearTimeout(noteTimers.current[slot]);
    const run = () => {
      delete notesPending.current[slot];
      void workout.patchExerciseState(sid, slot, { note: text }).catch(() => undefined);
    };
    if (now2) run();
    else noteTimers.current[slot] = setTimeout(run, 500);
  }

  const setState = (slot: string, change: Partial<ExerciseState>) => setExState((s) => ({ ...s, [slot]: { ...(s[slot] ?? NO_STATE(slot)), ...change } }));

  async function toggleRest(slot: string) {
    if (!loaded || loaded === "nogym") return;
    const curOff = exState[slot]?.restOff ?? DEFAULT_EXERCISE_REST_OFF;
    const turningOn = restOffFor(rest.auto, { restOff: curOff });
    const next = toggleRestChoice(rest.auto, curOff);
    if (next.auto !== rest.auto) {
      setRest((r) => ({ ...r, auto: next.auto }));
      await repos.setSetting(REST_KEYS.auto, next.auto ? "1" : "0").catch((e) => diagnostics.record("warn", "save rest preference", e));
    }
    setState(slot, { restOff: next.restOff });
    await workout.patchExerciseState(loaded.sessionId, slot, { restOff: next.restOff });
    if (turningOn && !rest.notify) void offerRestNotify();
  }

  /** Turning rest on in the logger also offers the lock-screen alert, once per install. Never blocks the toggle and never throws. */
  async function offerRestNotify() {
    try {
      const asked = (await repos.getSetting(REST_NOTIFY_ASKED_KEY)) === "1";
      if (!shouldOfferRestNotify(true, rest.notify, asked)) return;
      await repos.setSetting(REST_NOTIFY_ASKED_KEY, "1");
      const r = await restAlerts.ensurePermission();
      if (r === "granted") {
        await repos.setSetting(REST_KEYS.notify, "1");
        setRest((s) => ({ ...s, notify: true }));
      } else if (r === "denied") setRestPermDenied(true);
    } catch (e) {
      diagnostics.record("warn", "offer rest alert", e);
    }
  }

  const durationBusy = useRef(false);
  async function toggleDurationPause() {
    if (!loaded || loaded === "nogym" || durationBusy.current) return;
    durationBusy.current = true;
    const nowMs = Date.now();
    const next = loaded.pausedAt != null ? resumeClock(loaded.pausedMs, loaded.pausedAt, nowMs) : pauseClock(loaded.pausedMs, loaded.pausedAt, nowMs);
    setLoaded({ ...loaded, ...next });
    try {
      if (loaded.pausedAt != null) await workout.resumeDuration(loaded.sessionId);
      else await workout.pauseDuration(loaded.sessionId);
    } catch (e) {
      diagnostics.record("warn", "pause duration", e);
      const s = await workout.getSession(loaded.sessionId).catch(() => null);
      if (s) setLoaded((cur) => (cur && cur !== "nogym" ? { ...cur, pausedMs: s.paused_ms ?? 0, pausedAt: s.paused_at ?? null } : cur));
    } finally {
      durationBusy.current = false;
    }
  }

  function askRemove(ex: Disp, title: string) {
    if (!loaded || loaded === "nogym") return;
    const lo = loaded;
    Alert.alert(t("workout.remove.title"), `${title}\n${t("workout.remove.body")}`, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("workout.remove.confirm"),
        style: "destructive",
        onPress: async () => {
          await workout.removeExercise(lo.sessionId, ex.slot, ex.exerciseId);
          setState(ex.slot, { removed: true });
          setRows((r) => {
            const { [ex.exerciseId]: _gone, ...others } = r;
            return others;
          });
          await reload(lo.sessionId);
        },
      },
    ]);
  }

  function startReplace(ex: Disp) {
    setPickFor(ex.slot);
  }

  /** Put an exercise (back) into a slot: rebuild its target info and rows. */
  async function showSlot(lo: Loaded, slot: string, st: ExerciseState) {
    const slotEx = lo.slots.find((s) => s.exerciseId === slot);
    if (!slotEx) return;
    const ex = makeDisp(slotEx, st);
    const info = await buildInfo(ex, lo.sessionId, lo.gym);
    const saved = (await workout.listSessionSets(lo.sessionId, ex.exerciseId)).map(toSaved);
    setLoaded((cur) => (cur && cur !== "nogym" ? { ...cur, info: { ...cur.info, [ex.exerciseId]: info } } : cur));
    const backoff = isTimed(ex.measure) ? null : backoffPrefill(ex.topSets, info.last?.sets);
    const ease = easeStageOf(lo);
    const adjustedBackoff = ease && backoff ? { ...backoff, last: backoff.last.map(p => comebackPrefill(p, ex.loadSpec ?? findSpec(lo.gym, ex.equipment), ex.setup, ex.measure, ease)) } : backoff;
    setRows((r) => ({ ...r, [ex.exerciseId]: initialRows(saved, ease ? comebackSets(ex.sets, ease) : ex.sets, info.prefill, () => Crypto.randomUUID(), adjustedBackoff, info.prescribedSets) }));
  }

  async function applyReplace(lo: Loaded, slot: string, cur: Disp, withId: string | null, permanent: boolean) {
    try {
      await workout.replaceExercise(lo.sessionId, slot, cur.exerciseId, withId, permanent);
    } catch {
      return void Alert.alert(t("workout.replace.blocked"));
    }
    setRows((r) => {
      const { [cur.exerciseId]: _gone, ...others } = r;
      return others;
    });
    if (permanent && withId) {
      const programmeSlots = await repos.listDayExercises(dayId);
      const stateList = await workout.listExerciseState(lo.sessionId);
      const states: Record<string, ExerciseState> = {};
      for (const st of stateList) states[st.slot] = st;
      const addedSlots: DayEx[] = [];
      const singlePlan = await workout.getSingleWorkoutPlan(lo.sessionId);
      for (const st of stateList.filter((x) => x.added)) {
        const ad = await repos.adHocDayExercise(st.slot);
        if (ad) addedSlots.push(prescribeAdHoc(ad, singlePlan));
      }
      const sessionStyle = await workout.effectiveTrainingStyle(lo.sessionId, dayId);
      const logged = await workout.listSessionSets(lo.sessionId);
      const next: Loaded = { ...lo, trainingStyle: sessionStyle, slots: await attachLoads(db, lo.gym, overlayStyleOnSlots([...programmeSlots, ...addedSlots], sessionStyle, (exerciseId) => logged.filter((s) => s.exerciseId === exerciseId && !s.warmup && !s.tags.includes("drop")).length)) };
      const st = states[withId] ?? NO_STATE(withId);
      setExState(states);
      setLoaded(next);
      await showSlot(next, withId, st);
      return;
    }
    const st: ExerciseState = { ...(exState[slot] ?? NO_STATE(slot)), replacedBy: withId, removed: false };
    setState(slot, st);
    await showSlot(lo, slot, st);
  }

  /** Today only: logged sets stay on the original, the sets still to do move to the replacement (see swapRemainingSets). */
  async function applySwapRemaining(lo: Loaded, slot: string, cur: Disp, withId: string) {
    try {
      await workout.swapRemainingSets(lo.sessionId, slot, cur.exerciseId, withId, cur.sets);
    } catch {
      return void Alert.alert(t("workout.add.blocked"));
    }
    const programmeSlots = await repos.listDayExercises(dayId);
    const stateList = await workout.listExerciseState(lo.sessionId);
    const states: Record<string, ExerciseState> = {};
    for (const st of stateList) states[st.slot] = st;
    const addedSlots: DayEx[] = [];
    const singlePlan = await workout.getSingleWorkoutPlan(lo.sessionId);
    for (const st of stateList.filter((x) => x.added)) {
      const ad = await repos.adHocDayExercise(st.slot);
      if (ad) addedSlots.push(prescribeAdHoc(ad, singlePlan));
    }
    const sessionStyle = await workout.effectiveTrainingStyle(lo.sessionId, dayId);
    const logged = await workout.listSessionSets(lo.sessionId);
    const next: Loaded = { ...lo, trainingStyle: sessionStyle, slots: await attachLoads(db, lo.gym, overlayStyleOnSlots([...programmeSlots, ...addedSlots], sessionStyle, (exerciseId) => logged.filter((s) => s.exerciseId === exerciseId && !s.warmup && !s.tags.includes("drop")).length)) };
    setExState(states);
    setLoaded(next);
    // The original keeps only the sets that were logged; typed-but-unlogged rows go with the swap.
    setRows((r) => {
      const keep = (r[cur.exerciseId] ?? []).filter((row) => row.saved);
      const { [cur.exerciseId]: _old, ...others } = r;
      return keep.length > 0 ? { ...others, [cur.exerciseId]: keep } : others;
    });
    await showSlot(next, withId, states[withId] ?? NO_STATE(withId));
    setSelectedRow(null);
    setPreferredExercise(withId);
  }

  async function replaceWith(slot: string, exerciseId: string) {
    if (!loaded || loaded === "nogym") return;
    const lo = loaded;
    const slotEx = lo.slots.find((s) => s.exerciseId === slot);
    if (!slotEx) return;
    const cur = makeDisp(slotEx, exState[slot]);
    setPickFor(null);
    if (exerciseId === slot && (setsByEx.get(cur.exerciseId) ?? []).length === 0 && exState[slot]?.replacedBy) {
      await applyReplace(lo, slot, cur, null, false);
      return;
    }
    // Part-way through (sets logged) or an exercise added today: the rest of the sets move to the replacement, the logged ones stay.
    const logged = (setsByEx.get(cur.exerciseId) ?? []).length;
    if (logged > 0 || exState[slot]?.added) {
      const go = () => void applySwapRemaining(lo, slot, cur, exerciseId);
      if (logged === 0) return go();
      const kept = (setsByEx.get(cur.exerciseId) ?? []).filter((x) => !x.warmup && !x.tags.includes("drop")).length;
      const name = exerciseLabels(cur, lang).primary;
      return void Alert.alert(t("workout.swap.confirm.title"), t("workout.swap.confirm.body", { kept, exercise: name, left: Math.max(1, cur.sets - kept) }), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("workout.swap.confirm.go"), onPress: go },
      ]);
    }
    Alert.alert(t("workout.replace.scope.title"), t("workout.replace.scope.body"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("workout.replace.scope.today"), onPress: () => void applyReplace(lo, slot, cur, exerciseId, false) },
      { text: t("workout.replace.scope.program"), onPress: () => void applyReplace(lo, slot, cur, exerciseId, true) },
    ]);
  }

  async function restore(slot: string) {
    if (!loaded || loaded === "nogym") return;
    await workout.patchExerciseState(loaded.sessionId, slot, { removed: false });
    const st = { ...(exState[slot] ?? NO_STATE(slot)), removed: false };
    setState(slot, st);
    await showSlot(loaded, slot, st);
  }

  async function addExerciseToday(exerciseId: string) {
    if (!loaded || loaded === "nogym") return;
    setAddOpen(false);
    try {
      const r = await workout.addExercise(loaded.sessionId, exerciseId);
      const ad = await repos.adHocDayExercise(exerciseId);
      if (!ad) return;
      const states = await workout.listExerciseState(loaded.sessionId);
      const mine = states.find((x) => x.slot === exerciseId) ?? NO_STATE(exerciseId);
      const sessionStyle = await workout.effectiveTrainingStyle(loaded.sessionId, dayId);
      const styledAd = overlayStyleOnSlots([ad], sessionStyle)[0]!;
      const attached = (await attachLoads(db, loaded.gym, [styledAd]))[0]!;
      const lo: Loaded = { ...loaded, trainingStyle: sessionStyle, slots: loaded.slots.some((x) => x.exerciseId === exerciseId) ? loaded.slots : [...loaded.slots, attached] };
      setLoaded(lo);
      setState(exerciseId, mine);
      await showSlot(lo, exerciseId, mine);
      if (r.restored) await reload(loaded.sessionId);
      setSelectedRow(null);
      setPreferredExercise(exerciseId);
    } catch {
      Alert.alert(t("workout.add.blocked"));
    }
  }

  /** Superset: the chosen exercises are saved with the same group, shown next to each other, and rest after the last one. */
  async function applySuperset(change: Record<string, string | null>) {
    if (!loaded || loaded === "nogym") return;
    await workout.setSuperset(loaded.sessionId, change);
    setExState((cur) => {
      const next = { ...cur };
      for (const [slot, g] of Object.entries(change)) next[slot] = { ...(next[slot] ?? NO_STATE(slot)), superset: g };
      return next;
    });
  }

  // The Lock Screen / Dynamic Island workout card. Computed before the early returns (hooks); null until the session and its rest are restored.
  const activityProps = useMemo(() => {
    if (!loaded || loaded === "nogym" || !restRestored) return null;
    const { shown: list } = shownExercises(loaded.slots, exState, makeDisp);
    const focusId = resolveCurrentSet(list.map(ex => ex.exerciseId), rows, selectedRow, preferredExercise, supersetGroups(list, exState))?.exId ?? null;
    return workoutActivityProps({ startedAt: loaded.startedAt, pausedMs: loaded.pausedMs, pausedAt: loaded.pausedAt, shown: list, rows, focus: focusId, timer, now: Date.now(), lang, unit, t });
  }, [loaded, restRestored, exState, makeDisp, rows, selectedRow, preferredExercise, timer, lang, unit, t]);
  useWorkoutLiveActivity(activityProps, () => workout.getOpenSession().then(Boolean));

  // Placeholder warm-up rows: never shown on their own. They appear above the working sets only for an exercise whose menu item
  // "Add warm-ups" was tapped (session_exercise.warmups_added), and are never saved until logged.
  /** Warm-up placeholders the lifter deleted one by one in this logger visit: not put back until the logger is reopened. */
  const removedWarmups = useRef<Record<string, boolean>>({});
  /** The warm-ups `warmupOffer` gives this exercise now, from its first working row's load (typed, ghost or target). */
  const warmupSetsFor = (ex: Disp, list: SetRowDraft[]): { load: number; reps: number }[] | null => {
    if (!loaded || loaded === "nogym" || isTimed(ex.measure)) return null;
    const info = loaded.info[ex.exerciseId];
    if (!info) return null;
    const firstWork = list.find((r) => !isAutoWarmupPlaceholder(r) && kindOf(r) !== "warmup" && kindOf(r) !== "drop");
    const workingLoad = firstWork ? (firstWork.load ?? firstWork.ghostLoad) : info.prefill.load;
    const offer = warmupOffer({ workingLoad, spec: ex.loadSpec ?? findSpec(loaded.gym, ex.equipment), setup: ex.setup, loggedToday: 0, isolation: isIsolationPattern(ex.pattern) });
    return offer.kind === "offer" ? offer.sets : null;
  };
  /** Logged working sets of this exercise today (warm-ups and drop sets don't count): once one is logged, warm-ups are no longer offered. */
  const loggedWorkingSets = (ex: Disp, list: SetRowDraft[]) => {
    const isWork = (warmup: boolean, tags: readonly string[] | undefined) => !warmup && !(tags ?? []).includes("drop");
    const fromRows = list.filter((r) => r.saved && isWork(r.warmup, r.tags)).length;
    return fromRows || sets.filter((x) => x.exerciseId === ex.exerciseId && isWork(x.warmup, x.tags)).length;
  };
  const warmupsAddedFor = (ex: Disp) => !!stateRef.current[ex.slot]?.warmupsAdded;
  useEffect(() => {
    if (!loaded || loaded === "nogym") return;
    const sessionId = loaded.sessionId;
    const shown = shownExercises(loaded.slots, stateRef.current, makeDisp).shown;
    const plan = new Map<string, { load: number; reps: number }[] | null>();
    for (const ex of shown) {
      const list = rows[ex.exerciseId];
      if (!list) continue;
      if (!warmupsAddedFor(ex) || removedWarmups.current[ex.exerciseId]) { plan.set(ex.exerciseId, null); continue; }
      plan.set(ex.exerciseId, warmupSetsFor(ex, list));
    }
    if (plan.size === 0) return;
    setRows((prev) => {
      let changed = false;
      const out = { ...prev };
      for (const [id, wanted] of plan) {
        const list = prev[id];
        if (!list) continue;
        // Placeholders already on screen are only refreshed (a deleted one is not put back); none on screen means the logger was
        // just opened, or "Add warm-ups" was just tapped: put the whole ladder there.
        const onScreen = list.some(isAutoWarmupPlaceholder);
        const loggedAny = list.some((r) => r.saved) || sets.some((x) => x.exerciseId === id);
        // Something logged (a working set or a warm-up): placeholder warm-ups on screen stay exactly as they are.
        const next = wanted === null || onScreen ? (onScreen && loggedAny && wanted !== null ? list : refreshAutoWarmups(list, wanted, sessionId, id))
          : restoreAutoWarmups(list, wanted, sessionId, id);
        if (next !== list) { out[id] = next; changed = true; }
      }
      return changed ? out : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sets, loaded, exState, makeDisp]);

  const setWarmupsAdded = async (ex: Disp, on: boolean) => {
    if (!loaded || loaded === "nogym") return;
    await workout.patchExerciseState(loaded.sessionId, ex.slot, { warmupsAdded: on });
    stateRef.current = { ...stateRef.current, [ex.slot]: { ...(stateRef.current[ex.slot] ?? NO_STATE(ex.slot)), warmupsAdded: on } };
    setState(ex.slot, { warmupsAdded: on });
  };

  /**
   * The exercise menu's warm-up item. "remove" while the gray warm-up rows show; "add" when they don't and `warmupOffer` gives at
   * least one warm-up for this exercise; null otherwise (nothing to offer).
   */
  const warmupMenuFor = (ex: Disp): { mode: "add" | "remove"; onPress: () => void } | null => {
    if (!loaded || loaded === "nogym") return null;
    const list = rows[ex.exerciseId] ?? [];
    if (list.some(isAutoWarmupPlaceholder)) {
      return { mode: "remove", onPress: () => {
        removedWarmups.current[ex.exerciseId] = true;
        const next = list.filter((r) => !isAutoWarmupPlaceholder(r));
        setRows((r) => ({ ...r, [ex.exerciseId]: next }));
        rowsRef.current = { ...rowsRef.current, [ex.exerciseId]: next };
        saveDrafts();
        if (selectedRow?.exId === ex.exerciseId && selectedRow.key && !next.some((r) => r.key === selectedRow.key)) setSelectedRow(null);
        void setWarmupsAdded(ex, false).catch((e) => diagnostics.record("warn", "remove warm-ups", e));
      } };
    }
    if (loggedWorkingSets(ex, list) > 0) return null;
    const sets = warmupSetsFor(ex, list);
    if (!sets || sets.length === 0) return null;
    return { mode: "add", onPress: () => {
      delete removedWarmups.current[ex.exerciseId];
      void setWarmupsAdded(ex, true).catch((e) => diagnostics.record("warn", "add warm-ups", e));
    } };
  };

  if (loaded === null && loadError) return { phase: "error", retry: () => { setLoadError(false); setAttempt(n => n + 1); }, navigation } as const;
  if (loaded === null) return { phase: "loading", navigation } as const;
  if (loaded === "nogym") return { phase: "nogym", navigation } as const;

  const timerRunning = timer.endsAt !== null;
  const unlogged = Object.values(rows).reduce((n, list) => n + unloggedFilled(list), 0);
  const unsavedRows = Object.values(rows).reduce((n, list) => n + pendingCount(list), 0);
  const statusKind = saveStatusKind({ failed: saveError, saving: busy !== null, pending: unsavedRows, resumedNote: resumeNote, savedSets: sets.length });
  const status =
    statusKind === "failed" ? ({ kind: "error", icon: "alert", text: t("workout.status.failed") } as const)
    : statusKind === "saving" ? ({ kind: "info", icon: "phone", text: t("workout.status.saving") } as const)
    : statusKind === "unsaved" ? ({ kind: "info", icon: "edit", text: t("workout.status.unsaved", { n: unsavedRows }) } as const)
    : statusKind === "resumed" ? ({ kind: "success", icon: "check", text: t("workout.resumed") } as const)
    : statusKind === "saved" ? ({ kind: "info", icon: "phone", text: savedAt ? t("workout.saved", { time: clock(savedAt) }) : t("status.savedLocal") } as const)
    : ({ kind: "info", icon: "why", text: t("workout.notSaved") } as const);
  // The session line's short form (logger spec §5): "Saved 06:31"; every other state keeps its words.
  const statusShort = statusKind === "saved" && savedAt ? t("rack.savedShort", { time: clock(savedAt) }) : status.text;
  const { order, shown } = shownExercises(loaded.slots, exState, makeDisp);
  const ssLabel = supersetLabels(order, exState);

  const fatigueSlots = shown.map((ex) => ({
    exerciseId: ex.exerciseId,
    name: exerciseLabels(ex, lang).primary,
    muscle: muscleGroupOf({ seedKey: ex.seedKey ?? null, pattern: ex.pattern, equipment: ex.equipment }),
    done: sets.some((s) => s.exerciseId === ex.exerciseId && trustedWorkingSet(s, allowsZero(ex.setup))),
  }));
  const removedSlots = loaded.slots.filter((s) => exState[s.exerciseId]?.removed);
  const reorderGroups = reorderBlocks(order, exState);
  const namesBySlot = new Map(shown.map(ex => [ex.slot, exerciseLabels(ex, lang).primary]));

  async function commitReorder(ids: string[]) {
    if (reorderSaving || !loaded || loaded === "nogym") return;
    const byId = new Map(reorderGroups.map(block => [block.id, block.slots]));
    if (ids.length !== reorderGroups.length || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) return;
    const reordered = ids.flatMap(id => byId.get(id)!);
    setReorderSaving(true);
    try {
      await workout.reorderWorkoutExercises(loaded.sessionId, reordered);
      setExState(current => {
        const updated = { ...current };
        reordered.forEach((slot, i) => { updated[slot] = { ...(updated[slot] ?? NO_STATE(slot)), position: i + 1 }; });
        return updated;
      });
      setReorderOpen(false);
    } catch (e) {
      diagnostics.record("error", "reorder workout", e);
      Alert.alert(t("workout.reorder.failed"));
    } finally {
      setReorderSaving(false);
    }
  }

  /** Finishing never throws out of the handler: on failure the workout stays open (sets are already saved) and a retry is offered. */
  async function doFinish(lo: Loaded) {
    setFinishing(true);
    setFinishFailed(false);
    const r = await attemptFinish(
      () => workout.finishSession(lo.sessionId).then(() => { void endRest(); void workoutLiveActivity.stop(); clearDrafts(lo.sessionId); setKeepAwake(false); }).then(() => void achievements.sync().catch((e) => diagnostics.record("warn", "achievements after finish", e))).then(() => { saveToAppleHealth(lo.sessionId); }),
      () => navigation.dispatch(StackActions.replace("Finish", { sessionId: lo.sessionId })),
      (e) => diagnostics.record("error", "finish workout", e),
    );
    if (r === "failed") {
      setFinishing(false);
      setFinishFailed(true);
    }
  }

  /** Opt-in Apple Health export after Finish: fire and forget, never awaited by the UI, failures to diagnostics only. */
  function saveToAppleHealth(sessionId: string) {
    void exportFinishedSession(sessionId, {
      setting: () => repos.getSetting(APPLE_HEALTH_KEY),
      load: (id) => workout.getHealthExport(id),
      store: (id, uuid) => workout.setHealthUuid(id, uuid),
      health: appleHealth,
      onError: (e) => diagnostics.record("warn", "apple health", e),
    });
  }

  async function doDiscard(lo: Loaded) {
    setFinishing(true);
    try {
      if (!(await workout.discardEmptySession(lo.sessionId))) throw new Error("not empty");
      void endRest();
      void workoutLiveActivity.stop();
      clearDrafts(lo.sessionId);
      setKeepAwake(false);
      navigation.goBack();
    } catch (e) {
      diagnostics.record("error", "discard empty workout", e);
      setFinishing(false);
      Alert.alert(t("workout.discard.failed"));
    }
  }

  // Android shows the last button as the primary one: "Discard empty workout" is primary, "Finish anyway" is the quiet alternative.
  function showDiscardEmpty(lo: Loaded) {
    Alert.alert(t("workout.discard.title"), t("workout.discard.body"), [
      { text: t("workout.finish.anyway"), onPress: () => void doFinish(lo) },
      { text: t("common.cancel"), style: "cancel" },
      { text: t("workout.discard.go"), onPress: () => void doDiscard(lo) },
    ]);
  }

  /** "Log N and finish": save every loggable row as it appears, in screen order, then finish. Any failure keeps the workout open. */
  async function logPendingThenFinish(lo: Loaded) {
    setFinishing(true);
    const todo = shown.flatMap((ex) => loggableUnlogged(rowsRef.current[ex.exerciseId] ?? []).map((row) => [ex, row] as const));
    try {
      for (const [ex, row] of todo) await persistRow(lo, ex, row);
      await reload(lo.sessionId);
    } catch (e) {
      // Rows already saved stay saved (and ticked); the rest stay typed. Nothing is finished.
      diagnostics.record("error", "log pending at finish", e);
      setSaveError(true);
      setFinishing(false);
      await reload(lo.sessionId).catch(() => undefined);
      Alert.alert(t("workout.saveFailed.title"), t("workout.saveFailed.body"));
      return;
    }
    await doFinish(lo);
  }

  function askFinish(lo: Loaded) {
    if (finishing) return;
    // Typed numbers are checked before "nothing logged": a workout typed but never ticked is never pushed toward "Discard".
    const loggable = shown.reduce((n, ex) => n + loggableUnlogged(rows[ex.exerciseId] ?? []).length, 0);
    const leftOut = shown.reduce((n, ex) => n + pendingCount(rows[ex.exerciseId] ?? []), 0) - loggable;
    const choice = finishChoice(sets.length, loggable, leftOut);
    if (choice === "finish") return void doFinish(lo);
    if (choice === "discard-empty") return showDiscardEmpty(lo);
    const skipped = leftOut > 0 ? t("workout.finish.unloggedSkipped", { m: leftOut }) : "";
    const body = loggable > 0 ? t("workout.finish.unloggedBody", { n: loggable }) + (skipped ? "\n\n" + skipped : "") : skipped;
    Alert.alert(t("workout.finish.title"), body, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("workout.finish.dontLog"), style: "destructive", onPress: () => (sets.length === 0 ? showDiscardEmpty(lo) : void doFinish(lo)) },
      ...(loggable > 0 ? [{ text: t("workout.finish.logAll", { n: loggable }), onPress: () => void logPendingThenFinish(lo) }] : []),
    ]);
  }

  const current = resolveCurrentSet(shown.map(ex => ex.exerciseId), rows, selectedRow, preferredExercise, supersetGroups(shown, exState));
  const focus = current?.exId ?? null;
  const activeRow = current?.key ? rows[current.exId]?.find(row => row.key === current.key) : null;
  const activeCanLog = !!activeRow && rowCanLog(activeRow) && (!activeRow.saved || activeRow.dirty) && busy === null;
  const jumpExercise = (exId: string) => {
    if (!shown.some(ex => ex.exerciseId === exId)) return;
    const list = rowsRef.current[exId] ?? [];
    // Unlogged placeholder warm-ups are never where a jump lands once the exercise's working sets are done.
    const key = focusedRowKey(list) ?? list.find(r => !isAutoWarmupPlaceholder(r))?.key ?? list[0]?.key;
    setPreferredExercise(exId);
    setSelectedRow(key ? { exId, key } : null);
  };
  const activeLog = () => {
    if (!current?.key || !activeCanLog || saveLock.current || Date.now() - lastActivePress.current < 450) return;
    const ex = shown.find(ex => ex.exerciseId === current.exId);
    const row = rowsRef.current[current.exId]?.find(row => row.key === current.key);
    if (!ex || !row || !rowCanLog(row) || (row.saved && !row.dirty)) return;
    lastActivePress.current = Date.now();
    void logRow(ex, row);
  };

  // The Rack Dock (logger spec §2): primitives only; Log set goes through the same logRow as the row tick.
  const dockEx = focus ? shown.find(ex => ex.exerciseId === focus) ?? null : null;
  const dock = dockModel(shown, rows, preferredExercise, { on: timerOpen || timerRunning || restOver, open: timerOpen, endsAt: timer.endsAt, over: restOver, now: Date.now() }, { groups: supersetGroups(shown, exState), editing: selectedRow?.exId === focus ? selectedRow.key : null });
  const dockName = dockEx ? exerciseLabels(dockEx, lang).primary : "";
  const dockLog = () => {
    const ex = shown.find(e => e.exerciseId === dock.exId);
    const row = ex ? (rows[ex.exerciseId] ?? []).find(r => r.key === dock.rowKey) : undefined;
    if (!ex || !row) return;
    setPreferredExercise(ex.exerciseId);
    void logRow(ex, row);
  };
  const dockExpand = () => (dockEx ? dockExpandInfo(dock, dockEx, rows[dockEx.exerciseId] ?? [], shown.indexOf(dockEx), dockName, unitFor(dockEx.exerciseId)) : null);

  // The Replace picker: the whole library, most similar first (rankSimilarExercises). Anything already in today's workout is left out.
  const replacing = shown.find(ex => ex.slot === pickFor);
  const replacingLib = replacing ? library.find(ex => ex.id === replacing.exerciseId) : undefined;
  const ranked = replacing ? rankSimilarExercises({
    current: { id: replacing.exerciseId, pattern: replacing.pattern, equipment: replacing.equipment, seedKey: replacingLib?.seedKey ?? replacing.seedKey ?? null, measure: replacing.measure, setup: replacing.setup, nameEn: replacingLib?.nameEn ?? replacing.nameEn },
    library,
    gymEquipment: loaded.gym.loads.map((spec) => spec.equipment),
    exclude: [...shown.map((row) => row.exerciseId), ...loaded.slots.filter((row) => row.exerciseId !== replacing.slot).map((row) => row.exerciseId), ...Object.values(exState).flatMap((x) => (x.replacedBy ? [x.replacedBy] : []))],
  }) : [];
  // The Add exercise picker: more of what today already trains first, on equipment the gym has.
  const addRanked = addOpen ? rankForAdding({
    today: shown.map((row) => ({ seedKey: row.seedKey ?? null, pattern: row.pattern, equipment: row.equipment })),
    library,
    gymEquipment: loaded.gym.loads.map((spec) => spec.equipment),
    exclude: [...loaded.slots.map((row) => row.exerciseId), ...Object.values(exState).flatMap((x) => (x.replacedBy ? [x.replacedBy] : []))],
  }) : [];

  const exerciseProps = (ex: Disp, position: number): React.ComponentProps<typeof WorkoutExerciseSection> | null => {
    const info = loaded.info[ex.exerciseId];
    if (!info) return null;
    const list = rows[ex.exerciseId] ?? [];
    const candidate = liveCards[ex.exerciseId];
    const zero = allowsZero(ex.setup);
    const currentCandidate = liveCardCurrent(candidate, list, livePerformanceKey(sets, ex.exerciseId, zero)) ? candidate : undefined;
    const fatigue = sessionOrderFatigue(fatigueSlots, ex.exerciseId);
    const protectFirst = !currentCandidate && info.proposal.currency === "load";
    const afterExercise = fatigue && !protectFirst ? fatigue.earlierName : null;
    const whyReadiness = !protectFirst && (readiness === "fatigued" || readiness === "returning") ? readiness : null;
    const card = currentCandidate && liveDismissed[ex.exerciseId] !== currentCandidate.performance
      && livePromptVisible(currentCandidate.decision.action, ex.exerciseId === focus) ? currentCandidate : undefined;
    const detailKey = card ? `${ex.exerciseId}:${card.performance}:${card.key}` : null;
    return {
      active: ex.exerciseId === focus,
      selectedRowKey: selectedRow?.exId === ex.exerciseId && list.some(r => r.key === selectedRow.key) ? selectedRow.key : null,
      unitOverride: exerciseUnits[ex.exerciseId] ?? null,
      onToggleUnit: () => toggleExerciseUnit(ex.exerciseId),
      onMachineSteps: ex.equipment === "machine" ? () => setMachineFor(ex.slot) : undefined,
      previousSource: previousSource,
      strengthPrSetId: strengthPr?.setId,
      liveDetailsOpen: detailKey !== null && liveDetails === detailKey,
      onLiveDetails: () => setLiveDetails(current => current === detailKey ? null : detailKey),
      suggestionOpen: !!suggestionOpen[ex.exerciseId],
      onToggleSuggestion: () => setSuggestionOpen(o => ({ ...o, [ex.exerciseId]: !o[ex.exerciseId] })),
      loadsOpen: !!loadsOpen[ex.exerciseId],
      onToggleLoads: () => setLoadsOpen(o => ({ ...o, [ex.exerciseId]: !o[ex.exerciseId] })),
      ex: ex,
      position: position,
      info: info,
      list: list,
      st: { ...(exState[ex.slot] ?? NO_STATE(ex.slot)), restOff: restOffFor(rest.auto, exState[ex.slot]) },
      gym: loaded.gym,
      exSets: setsByEx.get(ex.exerciseId) ?? [],
      outliers: outliers,
      candidate: currentCandidate,
      card: card,
      expanded: !!whyOpen[ex.exerciseId],
      supersetLabel: ssLabel[ex.slot],
      afterExercise: afterExercise,
      readiness: whyReadiness,
      restDurationMs: timer.durationMs,
      restGlobal: rest.auto,
      busy: busy !== null,
      onOpenProgress: () => navigation.dispatch(StackActions.push("LiftTrend", { lineId: info.lineId })),
      onToggleRest: () => void toggleRest(ex.slot),
      onMenu: () => setMenuFor(ex.slot),
      onOpenTrend: () => (navigation as { navigate: (name: string, params?: object) => void }).navigate("LiftTrend", { lineId: info.lineId }),
      onWhy: () => info.stored ? navigation.dispatch(StackActions.push("Why", { targetId: info.stored.id })) : setWhyOpen(w => ({ ...w, [ex.exerciseId]: !whyOpen[ex.exerciseId] })),
      onWhyLong: () => setWhyOpen(w => ({ ...w, [ex.exerciseId]: !whyOpen[ex.exerciseId] })),
      // Set-row handlers are stable per exercise (they call the latest closures), so memoised rows skip unrelated keystrokes.
      ...rowHandlers.current(ex.exerciseId, {
        onSelect: (key: string) => selectRow(ex.exerciseId, key),
        onPatch: (key: string, change: Parameters<typeof editRow>[2]) => patch(ex.exerciseId, key, change),
        onKind: (row: SetRowDraft) => setKindFor({ exId: ex.exerciseId, key: row.key }),
        onAskDelete: (row: SetRowDraft) => askDrop(ex, row),
        onDelete: (row: SetRowDraft) => void dropRow(ex, row),
        onLog: (row: SetRowDraft) => { setPreferredExercise(ex.exerciseId); void logRow(ex, row); },
        onUntick: (row: SetRowDraft) => void untick(ex, row),
        // The Previous value of any set opens the reason for today's target.
        onPreviousWhy: () => setWhyOpen(w => ({ ...w, [ex.exerciseId]: true })),
      }),
      onLiveApply: () => {
          if (!card || card.decision.action === "stop") return;
          setLiveManual(m => { const { [ex.exerciseId]: _own, ...rest } = m; return rest; });
          setRows(r => ({ ...r, [ex.exerciseId]: takeLiveTarget(r[ex.exerciseId] ?? [], card.key, card.decision.suggestedWeightKg, card.decision.suggestedReps, zero) }));
          setPreferredExercise(ex.exerciseId);
          setSelectedRow({ exId: ex.exerciseId, key: card.key });
          setFocusRow({ exId: ex.exerciseId, key: card.key, nonce: Date.now() });
        },
      onLiveOwn: () => {
          if (!card) return;
          setLiveManual(m => ({ ...m, [ex.exerciseId]: true }));
          setRows(r => ({ ...r, [ex.exerciseId]: clearLiveTarget(r[ex.exerciseId] ?? [], card.key) }));
          setPreferredExercise(ex.exerciseId);
          setSelectedRow({ exId: ex.exerciseId, key: card.key });
          setFocusRow({ exId: ex.exerciseId, key: card.key, nonce: Date.now() });
        },
      onPickJump: kg => void persistCardLoads(ex, specWithJump(ex.equipment, kg, ex.loadSpec, findSpec(loaded.gym, ex.equipment))),
      listText: cardListText[ex.exerciseId] ?? (ex.loadSpec?.loads?.length ? ex.loadSpec.loads.map(x => weightText(x, unitFor(ex.exerciseId))).join(", ") : ""),
      onListChange: text => setCardListText(cur => ({ ...cur, [ex.exerciseId]: text })),
      onSaveList: () => {
          const listText = cardListText[ex.exerciseId] ?? "";
          const built = buildLoads({ ...emptyLoadsForm(), mode: "list", listText }, ex.equipment, unitFor(ex.exerciseId), specValues(ex.loadSpec));
          if (built.problems.length > 0) {
            const pr = built.problems[0]!;
            Alert.alert(t(`loads.problem.${pr.code}` as never, { bad: (pr.detail ?? []).join(" ") }));
            return;
          }
          if (built.spec) void persistCardLoads(ex, built.spec);
        },
      focusRow: focusRow?.exId === ex.exerciseId ? { key: focusRow.key, nonce: focusRow.nonce } : null,
      onLiveReport: symptom => {
          if (!card) return;
          setReportedSymptoms(s => ({ ...s, [ex.exerciseId]: reportedSymptomDecision(card.decision, symptom) }));
          setLiveDismissed(d => { const { [ex.exerciseId]: _dismissed, ...rest } = d; return rest; });
        },
      onLiveKeep: () => { if (card) setLiveDismissed(d => ({ ...d, [ex.exerciseId]: card.performance })); },
      onOutlierConfirm: async set => {
          await workout.setOutlierStatus(set.id, "confirmed");
          await reload(loaded.sessionId);
        },
      onOutlierReject: async set => {
          await workout.setOutlierStatus(set.id, "rejected");
          setRows(r => ({ ...r, [ex.exerciseId]: removeRow(r[ex.exerciseId] ?? [], set.id) }));
          await reload(loaded.sessionId);
        },
      onAddSet: () => {
        const next = addRow(rowsRef.current[ex.exerciseId] ?? [], info.prefill, () => Crypto.randomUUID());
        setRows(r => ({ ...r, [ex.exerciseId]: next }));
        // An added set stays after a reopen too (it also lifts a count lowered by Delete Set).
        void persistVisibleSetCount(ex, next).catch(e => diagnostics.record("warn", "save set count", e));
      },
      onDeleteLastSet: () => deleteLastSet(ex),
    };
  };

  const menuEx = menuFor ? shown.find((e) => e.slot === menuFor) : undefined;
  const machineEx = machineFor ? shown.find((e) => e.slot === machineFor) : undefined;
  const machineChoice = machineEx ? library.find(e => e.id === machineEx.exerciseId) : undefined;
  async function persistCardLoads(ex: Disp, spec: GymLoadSpec) {
    if (busy || !loaded || loaded === "nogym") return;
    setBusy("machine-weights");
    try {
      await programmes.setLineLoads(ex.exerciseId, loaded.gym.gymId, ex.setup, spec);
      const resolved = await resolveLoads(db, loaded.gym, ex.exerciseId, ex.equipment, ex.setup);
      const slots = loaded.slots.map(slot => slot.exerciseId === ex.exerciseId ? { ...slot, loadSpec: resolved.spec, loadSource: resolved.source } : slot);
      const currentSlot = slots.find(slot => slot.exerciseId === ex.slot);
      if (!currentSlot) return;
      const updatedEx = makeDisp(currentSlot, exState[ex.slot]);
      const info = await buildInfo(updatedEx, loaded.sessionId, loaded.gym);
      setLoaded(prev => prev && prev !== "nogym" ? { ...prev, slots, info: { ...prev.info, [ex.exerciseId]: info } } : prev);
      setLiveManual(m => { const { [ex.exerciseId]: _own, ...rest } = m; return rest; });
    } catch (e) {
      diagnostics.record("error", "card load steps", e);
      Alert.alert(t("loads.preset.failed"));
    } finally { setBusy(null); }
  }
  async function chooseMachineStep(ex: Disp, kind: MachineLoadKind, step?: PinMachineStep) {
    if (busy || !loaded || loaded === "nogym") return;
    setBusy("machine-weights");
    try {
      await programmes.setMachineLoadKind(ex.exerciseId, kind, step);
      const updatedLibrary = await programmes.listExercises();
      libRef.current = updatedLibrary;
      setLibrary(updatedLibrary);
      const resolved = await resolveLoads(db, loaded.gym, ex.exerciseId, ex.equipment, ex.setup);
      const slots = loaded.slots.map(slot => slot.exerciseId === ex.exerciseId ? { ...slot, loadSpec: resolved.spec, loadSource: resolved.source } : slot);
      const currentSlot = slots.find(slot => slot.exerciseId === ex.slot);
      if (!currentSlot) return;
      const updatedEx = makeDisp(currentSlot, exState[ex.slot]);
      const info = await buildInfo(updatedEx, loaded.sessionId, loaded.gym);
      setLoaded(prev => prev && prev !== "nogym" ? { ...prev, slots, info: { ...prev.info, [ex.exerciseId]: info } } : prev);
      setRows(prev => ({ ...prev, [ex.exerciseId]: (prev[ex.exerciseId] ?? []).map(row => row.saved || row.load !== null ? row : { ...row, ghostLoad: info.prefill.load, ghostReps: row.reps === null ? info.prefill.reps : row.ghostReps }) }));
      setLiveDismissed(prev => { const { [ex.exerciseId]: _old, ...rest } = prev; return rest; });
    } catch (e) {
      diagnostics.record("error", "machine weight steps", e);
      Alert.alert(t("loads.preset.failed"));
    } finally { setBusy(null); }
  }
  async function changeReadiness(next: ReadinessFlag | null) {
    if (!loaded || loaded === "nogym") return;
    // "Unusually fatigued" is the same thing as "Feeling tired": one flag (session.tired), stage 1 easing, left out of progression.
    if (next === "fatigued") return void setTired(true);
    if (loaded.tired) await setTired(false);
    const sessionId = loaded.sessionId;
    // Keep the returning provenance on the finished session for normal progression,
    // even when the lifter switches back to normal targets mid-workout.
    if (!(loaded.comebackStage && next === null)) await workout.setSessionReadiness(sessionId, next);
    setReadiness(next);
    if (next !== null || !loaded.comebackStage) return;
    // Restoring normal mode never removes a logged, typed, or manually added row.
    await repos.setSetting(returnSessionKey(sessionId), "0");
    const info = { ...loaded.info };
    const updates: Record<string, { count: number; prefill: ExInfo["prefill"] }> = {};
    for (const slot of loaded.slots) {
      const ex = makeDisp(slot, exState[slot.exerciseId]);
      info[ex.exerciseId] = await buildInfo(ex, sessionId, loaded.gym);
      updates[ex.exerciseId] = { count: ex.sets, prefill: info[ex.exerciseId]!.prefill };
    }
    setRows(prev => {
      const out = { ...prev };
      for (const [id, { count, prefill }] of Object.entries(updates)) {
        const existing = out[id] ?? [];
        const working = existing.filter(r => !r.warmup && !isDropRow(r)).length;
        const extra = initialRows([], Math.max(0, count - working), prefill, () => Crypto.randomUUID());
        out[id] = [...existing.map(r => r.saved || r.load !== null || r.reps !== null ? r : { ...r, ghostLoad: prefill.load, ghostReps: prefill.reps }), ...extra];
      }
      return out;
    });
    setLoaded(prev => prev && prev !== "nogym" && prev.sessionId === sessionId ? { ...prev, info, comebackStage: null } : prev);
  }
  /** "Feeling tired" (and the details panel's "Unusually fatigued", the same thing): this workout only, eased like Ease In stage 1. */
  async function setTired(next: boolean) {
    if (!loaded || loaded === "nogym") return;
    const sessionId = loaded.sessionId;
    if (!!loaded.tired === next) return;
    const from = easeStageOf(loaded);
    await workout.setSessionTired(sessionId, next);
    if (readiness !== "returning" && !loaded.comebackStage) {
      await workout.setSessionReadiness(sessionId, next ? "fatigued" : null);
      setReadiness(next ? "fatigued" : null);
    }
    const lo = { ...loaded, tired: next };
    const to = easeStageOf(lo);
    const info = { ...loaded.info };
    const updates: Record<string, SetRowDraft[]> = {};
    for (const slot of loaded.slots) {
      const st = exState[slot.exerciseId];
      if (st?.removed) continue;
      const ex = makeDisp(slot, st);
      info[ex.exerciseId] = await buildInfo(ex, sessionId, loaded.gym);
      const base = info[ex.exerciseId]!;
      const spec = ex.loadSpec ?? findSpec(loaded.gym, ex.equipment);
      const ease = (prefill: ExInfo["prefill"], stage: ReturnStage | null) => (stage ? comebackPrefill(prefill, spec, ex.setup, ex.measure, stage) : prefill);
      const rawPrefill: ExInfo["prefill"] = base.basePrefill ?? base.prefill;
      const backoff = isTimed(ex.measure) ? null : backoffPrefill(ex.topSets, base.last?.sets);
      const list = rowsRef.current[ex.exerciseId];
      if (!list) continue;
      const visibleNow = list.filter(isWorkRow).length;
      const baseCount = baseCountOf(visibleNow, st?.setCap ?? null, from, slot.sets);
      if (from === to) continue;
      updates[ex.exerciseId] = reeaseRows(list, { from, to, baseCount, ease, basePrefill: rawPrefill, backoff, newKey: () => Crypto.randomUUID() });
    }
    setRows((prev) => ({ ...prev, ...updates }));
    rowsRef.current = { ...rowsRef.current, ...updates };
    saveDrafts();
    setLoaded((prev) => (prev && prev !== "nogym" && prev.sessionId === sessionId ? { ...prev, info, tired: next } : prev));
  }

  /** Change high volume / high intensity for the rest of this session. Logged sets stay; unlogged sets follow the new scheme. */
  async function setTrainingStyle(next: TrainingStyle) {
    if (!loaded || loaded === "nogym") return;
    const sessionId = loaded.sessionId;
    if (loaded.trainingStyle === next) return;
    await workout.setSessionTrainingStyle(sessionId, next);
    const programmeSlots = await repos.listDayExercises(dayId);
    const stateList = await workout.listExerciseState(sessionId);
    const states: Record<string, ExerciseState> = {};
    for (const st of stateList) states[st.slot] = st;
    const singlePlan = await workout.getSingleWorkoutPlan(sessionId);
    const addedSlots: DayEx[] = [];
    for (const st of stateList.filter((x) => x.added)) {
      const ad = await repos.adHocDayExercise(st.slot);
      if (ad) addedSlots.push(prescribeAdHoc(ad, singlePlan));
    }
    const all = await workout.listSessionSets(sessionId);
    const loggedWorking = (exerciseId: string) => all.filter((s) => s.exerciseId === exerciseId && !s.warmup && !s.tags.includes("drop")).length;
    const slots = await attachLoads(db, loaded.gym, overlayStyleOnSlots([...programmeSlots, ...addedSlots], next, loggedWorking));
    for (const slot of slots) {
      const st = states[slot.exerciseId];
      if (st?.removed) continue;
      await workout.patchExerciseState(sessionId, slot.exerciseId, { setCap: slot.sets });
    }
    const lo: Loaded = { ...loaded, slots, trainingStyle: next };
    const info = { ...loaded.info };
    const updates: Record<string, SetRowDraft[]> = {};
    const ease = easeStageOf(lo);
    for (const slotEx of slots) {
      const st = states[slotEx.exerciseId];
      if (st?.removed) continue;
      const ex = makeDisp(slotEx, st);
      info[ex.exerciseId] = await buildInfo(ex, sessionId, loaded.gym);
      const prefill = info[ex.exerciseId]!.prefill;
      const count = ease ? comebackSets(ex.sets, ease) : ex.sets;
      const backoff = isTimed(ex.measure) ? null : backoffPrefill(ex.topSets, info[ex.exerciseId]!.last?.sets);
      const adjustedBackoff = ease && backoff ? { ...backoff, last: backoff.last.map((p) => comebackPrefill(p, ex.loadSpec ?? findSpec(loaded.gym, ex.equipment), ex.setup, ex.measure, ease)) } : backoff;
      const saved = all.filter((s) => s.exerciseId === ex.exerciseId).map(toSaved);
      updates[ex.exerciseId] = initialRows(saved, count, prefill, () => Crypto.randomUUID(), adjustedBackoff, info[ex.exerciseId]!.prescribedSets);
    }
    setExState(states);
    setRows((prev) => ({ ...prev, ...updates }));
    rowsRef.current = { ...rowsRef.current, ...updates };
    saveDrafts();
    setLoaded(lo.sessionId === sessionId ? { ...lo, info } : lo);
  }

  return { phase: "ready", current, activeRow, activeCanLog, activeLog, jumpExercise, saveNote,
    timerOpen, timerRunning, restOver, restPermDenied, navigation, setHelpOpen,
    setRestOver, setTimerOpen, timer, finishing, askFinish,
    loaded, status, toggleDurationPause, setTired, setTrainingStyle, summary, sets,
    summaryOpen, setSummaryOpen, readiness, setReadiness, changeReadiness, workout,
    previousSource, choosePreviousSource, finishFailed, doFinish,
    shown, setReorderOpen, exerciseProps, setAddOpen, removedSlots,
    restore, unlogged, restFor, setTimer, reorderOpen,
    t, busy, reorderSaving, reorderGroups, namesBySlot,
    commitReorder, helpOpen, lang, unit, dockUnit: dockEx ? unitFor(dockEx.exerciseId) : unit,
    logRow, patch, menuEx, warmupMenuFor,
    setMenuFor, noteInputs, focus, setMachineFor, exState,
    startReplace, setSsFor, ssLabel, applySuperset, askRemove,
    machineEx, machineChoice, chooseMachineStep, kindFor, setKindFor,
    rows, ssFor,
    replaceWith, setPickFor, addOpen, library, addExerciseToday,
    programmes, libRef, setLibrary, pickFor, replacing, ranked, addRanked,
    reload, setLoadsOpen,
    dock, dockName, dockLog, dockExpand, setKeyboardUp, statusKind, statusShort,
    deletedToast, undoDeletedSet, deleteLastSet,
  } as const;
}

export type WorkoutSession = Extract<ReturnType<typeof useWorkoutSession>, { phase: "ready" }>;
