import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { allowsZero, expectationPenaltyReps, findSpec, orderAdjustedReps, readinessPenaltyReps, sessionOrderFatigue, type Decision, type ReadinessFlag } from "@gain/engine";
import { easeStageOf } from "../logic/returnToTraining";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import { diagnostics } from "../diagnostics";
import type { ExerciseState, SetRow } from "../db/workoutRepo";
import type { LoadedWorkout, DayEx, Disp } from "../logic/workoutTypes";
import { isDropRow, type SetRowDraft } from "../logic/workoutRows";
import { applyExpectedReps, applyLiveTarget, conservativeLiveDecision, liveContext, livePerformanceKey, tryLiveRecommendation, nextAdaptiveRow, trustedWorkingSet } from "../logic/liveAdaptation";
import { muscleGroupOf } from "../logic/muscleVolume";
import { evaluationPrediction } from "../logic/mlEvaluation";
import { orderSlots } from "../logic/superset";
import { liveCardsEqual, rowsSignature } from "../logic/liveSignature";

/** Suggestions follow saved facts; cancellation prevents stale cards overwriting edits. */
export function useWorkoutSuggestions({ loaded, rows, setRows, sets, exState, makeDisp, readiness }: {
  loaded: LoadedWorkout | null | "nogym";
  rows: Record<string, SetRowDraft[]>;
  setRows: Dispatch<SetStateAction<Record<string, SetRowDraft[]>>>;
  sets: SetRow[]; exState: Record<string, ExerciseState>;
  makeDisp: (slot: DayEx, state?: ExerciseState) => Disp;
  readiness: ReadinessFlag | null;
}) {
  const { mlEvaluation } = useServices();
  const { lang } = useI18n();
  const [liveCards, setLiveCards] = useState<Record<string, { decision: Decision; key: string; performance: string; snapshot: string; fatigueKey: string; specKey: string; starting?: boolean }>>({});
  const [reportedSymptoms, setReportedSymptoms] = useState<Record<string, Decision>>({});
  const [liveDismissed, setLiveDismissed] = useState<Record<string, string>>({});
  const [liveManual, setLiveManual] = useState<Record<string, boolean>>({});

  // Typing only changes draft values of unsaved rows, which never change a card (#219). The effect therefore follows a signature of
  // what can (logged rows, the next row's key, ghosts and empty reps), reads the latest rows through a ref, and skips identical cards.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const rowsSig = useMemo(() => rowsSignature(rows), [rows]);
  const cardsRef = useRef(liveCards);
  cardsRef.current = liveCards;

  // Run after persistence has refreshed `sets`. Cancelling the scheduled work prevents stale cards after edits or leaving.
  useEffect(() => {
    if (!loaded || loaded === "nogym") return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      const rows = rowsRef.current;
      const liveCards = cardsRef.current;
      const cards: typeof liveCards = {};
      const rowUpdates: Record<string, { before: string; after: SetRowDraft[] }> = {};
      const supportedExerciseIds = loaded.slots
        .map(slot => makeDisp(slot, exState[slot.exerciseId]))
        .filter(ex => ex.measure === "reps" && ex.setup === "free" && ex.equipment !== "assisted")
        .map(ex => ex.exerciseId);
      const programmeIds = loaded.slots.filter((s) => !exState[s.exerciseId]?.added).map((s) => s.exerciseId);
      const order = orderSlots(programmeIds, exState);
      const fatigueSlots = order.flatMap((id) => {
        const slot = loaded.slots.find((x) => x.exerciseId === id);
        if (!slot || exState[id]?.removed) return [];
        const ex = makeDisp(slot, exState[id]);
        return [{
          exerciseId: ex.exerciseId,
          name: exerciseLabels(ex, lang).primary,
          muscle: muscleGroupOf({ seedKey: ex.seedKey ?? null, pattern: ex.pattern, equipment: ex.equipment }),
          done: sets.some((s) => s.exerciseId === ex.exerciseId && trustedWorkingSet(s, allowsZero(ex.setup))),
        }];
      });
      for (const slot of loaded.slots) {
        if (exState[slot.exerciseId]?.removed) continue;
        const ex = makeDisp(slot, exState[slot.exerciseId]);
        const list = rows[ex.exerciseId] ?? [];
        const zero = allowsZero(ex.setup);
        const performance = livePerformanceKey(sets, ex.exerciseId, zero);
        if (liveDismissed[ex.exerciseId] === performance) continue;
        const fatigue = sessionOrderFatigue(fatigueSlots, ex.exerciseId);
        // Comeback prefills already account for the initial rep adjustment.
        const readyPen = easeStageOf(loaded) ? 0 : readinessPenaltyReps(readiness);
        const combinedPen = expectationPenaltyReps(fatigue?.penaltyReps ?? 0, readyPen);
        const fatigueKey = `${fatigue ? `${fatigue.earlierName}:${fatigue.penaltyReps}` : ""}:${readiness ?? ""}`;
        const reported = reportedSymptoms[ex.exerciseId];
        if (reported) {
          const specKey = JSON.stringify((ex.loadSpec ?? findSpec(loaded.gym, ex.equipment)) ?? null);
          cards[ex.exerciseId] = { decision: reported, key: nextAdaptiveRow(list)?.key ?? "", performance, snapshot: JSON.stringify(list), fatigueKey, specKey };
          continue;
        }
        const next = nextAdaptiveRow(list);
        if (!next) continue;
        const spec = ex.loadSpec ?? findSpec(loaded.gym, ex.equipment);
        const specKey = JSON.stringify(spec ?? null);
        const existing = liveCards[ex.exerciseId];
        const manual = !!liveManual[ex.exerciseId];
        // A target filled by this exact saved performance is still the same
        // recommendation. Do not feed it back into the model as new user input,
        // and keep it while the lifter types into the row (drafts are not logged sets).
        if (existing?.performance === performance && existing.key === next.key && existing.fatigueKey === fatigueKey && existing.specKey === specKey
            && (manual || (next.ghostLoad === existing.decision.suggestedWeightKg
            && next.ghostReps === existing.decision.suggestedReps))) {
          cards[ex.exerciseId] = { ...existing, snapshot: JSON.stringify(list) };
          continue;
        }

        const info = loaded.info[ex.exerciseId];
        // Top set + back-offs: without prior history, back-off weight cannot be invented. Leave for the lifter to choose.
        const workingSetsBefore = list.filter(r => r.saved && !r.warmup && !isDropRow(r)).length;
        const isBackoff = !!ex.topSets && (workingSetsBefore + 1) > ex.topSets;
        const hasBackoffHistory = (info?.last?.sets?.length ?? 0) > (ex.topSets ?? 0);
        // Back-off slots have their own position-specific comeback ghosts; a top-set
        // live card must never replace them with the heavier top-set load.
        if (!!easeStageOf(loaded) && isBackoff) continue;
        if (isBackoff && !hasBackoffHistory) {
          continue;
        }

        // Timed or distance exercises: leave intra-session weight/duration for lifter to choose.
        if (ex.measure !== "reps") continue;

        // The suggestion follows logged sets only: the next row's half-typed draft never becomes the model's input.
        const logged = list.map(r => r.key === next.key ? { ...r, load: null, reps: null } : r);
        const context = liveContext({ exerciseId: ex.exerciseId, equipment: ex.equipment, setup: ex.setup, measure: ex.measure, sets, supportedExerciseIds, rows: logged, last: info?.last, targetReps: info?.prefill.reps ?? ex.repMax, sessionFatigueReps: combinedPen });

        let decision: Decision | null = null;
        if (context && !easeStageOf(loaded)) {
          decision = tryLiveRecommendation(context, ex.repMin, ex.repMax, spec, undefined, e => diagnostics.record("warn", "live adaptation", e));
        }

        if (!decision) {
          const exSets = sets.filter(s => s.exerciseId === ex.exerciseId && trustedWorkingSet(s, zero));
          const previous = exSets.at(-1);
          if (previous) {
            const proposed = next.load !== null ? next.load : (previous.load ?? null);
            decision = conservativeLiveDecision({
              previousSet: { load: previous.load, reps: previous.reps, rir: previous.rir },
              targetMin: ex.repMin,
              targetMax: ex.repMax,
              setup: ex.setup,
              equipment: ex.equipment,
              spec,
              proposedWeightKg: proposed,
            });
          }
        }

        if (decision && !!easeStageOf(loaded) && decision.action !== "stop") {
          const limit = info?.prefill.load;
          // Never let a normal progression recommendation undo the easier starting load.
          const weight = limit === null || limit === undefined ? decision.suggestedWeightKg
            : ex.setup === "assisted" ? Math.max(decision.suggestedWeightKg, limit) : Math.min(decision.suggestedWeightKg, limit);
          decision = { ...decision, action: weight === decision.suggestedWeightKg ? decision.action : "maintain",
            suggestedWeightKg: weight, suggestedReps: Math.min(decision.suggestedReps, info?.prefill.reps ?? decision.suggestedReps),
            predictionAvailable: false };
        }

        if (!decision) {
          let filled = list;
          const protect = info?.proposal.currency === "load";
          const expected = info?.prefill.reps != null ? orderAdjustedReps(info.prefill.reps, combinedPen, protect) : null;
          if (!manual && next.reps === null && expected != null) {
            filled = applyExpectedReps(list, next.key, expected);
            if (filled !== list) rowUpdates[ex.exerciseId] = { before: JSON.stringify(list), after: filled };
          }
          if (info?.prefill.load != null && (zero ? info.prefill.load >= 0 : info.prefill.load > 0) && ex.measure === "reps") {
            cards[ex.exerciseId] = {
              decision: { action: "maintain", suggestedWeightKg: info.prefill.load, suggestedReps: expected ?? info.prefill.reps ?? ex.repMin, predictedReps: expected ?? info.prefill.reps ?? 0, reason: "within_range", predictionAvailable: false },
              key: next.key, performance, snapshot: JSON.stringify(filled), fatigueKey, specKey, starting: true,
            };
          }
          continue;
        }

        const key = next.key;
        const filled = decision.action === "stop" || manual ? list : applyLiveTarget(list, key, decision.suggestedWeightKg, decision.suggestedReps, zero);
        cards[ex.exerciseId] = { decision, key, performance, snapshot: JSON.stringify(filled), fatigueKey, specKey };
        if (filled !== list) rowUpdates[ex.exerciseId] = { before: JSON.stringify(list), after: filled };
        if (context) {
          const prediction = evaluationPrediction(loaded.sessionId, ex.exerciseId, list, sets, context, decision);
          if (prediction && !cancelled) {
            try { await mlEvaluation.record(prediction); }
            catch (e) { diagnostics.record("warn", "ML evaluation capture", e); }
          }
        }
      }
      if (!cancelled) {
        if (Object.keys(rowUpdates).length) setRows(current => {
          let changed = false;
          const nextRows = { ...current };
          for (const [exerciseId, update] of Object.entries(rowUpdates)) {
            if (JSON.stringify(current[exerciseId] ?? []) !== update.before) continue;
            nextRows[exerciseId] = update.after;
            changed = true;
          }
          return changed ? nextRows : current;
        });
        if (!liveCardsEqual(liveCards, cards)) setLiveCards(cards);
      }
    }, 0);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [loaded, rowsSig, sets, exState, liveDismissed, liveManual, reportedSymptoms, makeDisp, mlEvaluation, lang, readiness]);


  return { liveCards, reportedSymptoms, setReportedSymptoms, liveDismissed, setLiveDismissed, liveManual, setLiveManual };
}
