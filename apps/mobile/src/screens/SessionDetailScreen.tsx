import type { SessionSummary } from "../db/finishRepo";
import { AchievementCard } from "../components/AchievementCard";
import { SessionPostMortemHero } from "../components/history/SessionPostMortemHero";
import { ExercisePicker } from "../components/ExercisePicker";
import { ExerciseReorderModal } from "../components/ExerciseReorderModal";
import type { LibraryExercise } from "../db/programmeRepo";
import type { EquipmentType, Measure } from "@gain/engine";
import { isTimed, parseQuantityInput, setQuantity } from "../logic/quantity";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Share, View, useWindowDimensions, type TextStyle } from "react-native";
import { useServices } from "../AppContext";
import { HistoryInvalid, type HistoryExercise, type HistorySetRow, type SessionDetail } from "../db/historyRepo";
import { useI18n } from "../i18n";
import { exerciseLabels, isolateLtr } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { parseNumber } from "../logic/gymInput";
import { editedKg, kgToUnit, unitToKg, weightText } from "../logic/units";
import { rankSimilarExercises } from "../logic/substitutions";
import { kindOf, rowLabels, SET_KINDS, type SetKind } from "../logic/workoutRows";
import { MIN_TOUCH, space, type as ty, usePalette } from "../theme";
import { formatWorkoutShareText } from "../logic/workoutRecap";
import { diagnostics } from "../diagnostics";
import { appleHealth } from "../native/appleHealth";
import { AppText, BigButton, Card, Chip, EmptyState, ErrorState, Field, InlineStatus, LoadingState, Screen, Sheet } from "../ui";

interface EditState {
  setId: string;
  origKg: number;
  load: string;
  reps: string;
  rir: string;
  kind: SetKind;
}

/** Adding a set to an exercise of a finished workout (a forgotten set, or a set of an exercise added afterwards). */
interface AddSetState {
  exerciseId: string;
  load: string;
  reps: string;
  warmup: boolean;
}

const loadText = (kg: number, unit: Parameters<typeof kgToUnit>[1]) => String(Math.round(kgToUnit(kg, unit) * 100) / 100);

const errKey = (e: unknown): StringKey => (e instanceof HistoryInvalid ? (`history.err.` + (e.code === "duplicate" ? "missing" : e.code) as StringKey) : "history.err.missing");

/**
 * A finished workout, set by set. In edit mode a set can be corrected or deleted, a set can be added to an exercise, and an
 * exercise can be added (from the library) or removed. Planned targets are re-worked from the fixed history.
 */
export function SessionDetailScreen() {
  const { history, finish, workout, programmes, repos } = useServices();
  const navigation = useNavigation<{ goBack: () => void; navigate: (name: string, params?: object) => void; setOptions: (o: { title: string }) => void }>();
  const { t, lang, unit, unitText, fmt } = useI18n();
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.3;
  const sessionId = (useRoute().params as { sessionId: string }).sessionId;
  const [readFailed, setReadFailed] = useState(false);
  const readVersion = useRef(0);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null | "none">(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  // Read mode by default (H-6): a compact table. Per-set edit and delete only show in edit mode.
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<StringKey | null>(null);
  const [sharingText, setSharingText] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [deletingWorkout, setDeletingWorkout] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [adding, setAdding] = useState<AddSetState | null>(null);
  const [removingExercise, setRemovingExercise] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [gymEquipment, setGymEquipment] = useState<EquipmentType[]>([]);
  const [undo, setUndo] = useState<{ name: string; setIds: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [swapFor, setSwapFor] = useState<HistoryExercise | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [noteFor, setNoteFor] = useState<{ exerciseId: string; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const version = ++readVersion.current;
    try {
      const fresh = await history.getSession(sessionId);
      if (version !== readVersion.current) return;
      setDetail(fresh ?? "none");
      setReadFailed(false);
      setSummary(null);
      if (fresh) {
        try {
          const next = await finish.summarizeSession(sessionId);
          if (version === readVersion.current) setSummary(next);
        } catch (e) { diagnostics.record("warn", "history achievement", e); }
      }
    } catch (e) {
      diagnostics.record("warn", "load finished workout", e);
      if (version === readVersion.current) setReadFailed(true);
    }
  }, [history, finish, sessionId]);
  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { readVersion.current++; };
  }, [refresh]));

  // One title (N-2): the day name goes in the native header, not as a second title in the body.
  const headerTitle = detail && detail !== "none" ? (detail.imported ? t("history.imported") : detail.empty ? t("today.emptyWorkout.name") : detail.single ? t("single.name") : detail.dayName) : null;
  useLayoutEffect(() => { if (headerTitle) navigation.setOptions({ title: headerTitle }); }, [navigation, headerTitle]);

  const resetForms = () => { setEdit(null); setAsking(null); setAdding(null); setRemovingExercise(null); setNoteFor(null); setErr(null); };

  const swapRanked = useMemo(() => {
    if (!swapFor || !detail || detail === "none") return undefined;
    const current = library.find((e) => e.id === swapFor.exerciseId);
    if (!current) return undefined;
    return rankSimilarExercises({
      current,
      library,
      gymEquipment,
      exclude: detail.exercises.map((e) => e.exerciseId),
    });
  }, [swapFor, detail, library, gymEquipment]);

  const undoBar = undo ? (
    <Card>
      <AppText>{t("history.removedExercise", { exercise: undo.name })}</AppText>
      {undo.setIds.length > 0 ? (
        <BigButton
          variant="secondary"
          label={t("history.undo")}
          onPress={async () => {
            try { await history.restoreSets(undo.setIds); } catch (e) { diagnostics.record("warn", "undo remove exercise", e); }
            setUndo(null);
            await refresh();
          }}
        />
      ) : null}
    </Card>
  ) : null;

  if (readFailed) return <ErrorState title={t("history.error.title")} body={t("history.error.body")} retryLabel={t("history.error.retry")} onRetry={() => void refresh()} />;
  if (detail === null) return <LoadingState />;
  if (detail === "none") {
    // Every set of the workout was removed: it is no longer a workout in History, but the last removal can still be undone.
    return (
      <Screen>
        {undoBar}
        <EmptyState icon="progress" title={t("empty.workoutMissing")} />
      </Screen>
    );
  }

  const startEdit = (s: HistorySetRow) => {
    resetForms();
    setEdit({ setId: s.id, origKg: s.load, load: loadText(s.load, unit), reps: String(s.durationS ?? s.distanceM ?? s.reps), rir: s.rir === null ? "" : String(s.rir), kind: kindOf(s) });
  };
  const save = async (measure: Measure) => {
    if (!edit) return;
    const load = parseNumber(edit.load);
    const timedQ = isTimed(measure) ? parseQuantityInput(edit.reps, measure) : null;
    const reps = isTimed(measure) ? timedQ : parseNumber(edit.reps);
    const rir = edit.rir.trim() === "" ? null : parseNumber(edit.rir);
    if (load === null) return setErr("history.err.load");
    if (reps === null) return setErr(measure === "time" ? "history.err.duration" : measure === "distance" ? "history.err.distance" : "history.err.reps");
    if (edit.rir.trim() !== "" && rir === null) return setErr("history.err.rir");
    try {
      // An unchanged load must not drift by a few grams through the lb display.
      const kg = editedKg(load, edit.origKg, unit);
      await history.updateSet(edit.setId, isTimed(measure) ? { load: kg, reps: 1, rir: null, ...(measure === "time" ? { durationS: reps } : { distanceM: reps }) } : { load: kg, reps, rir });
      // Set type (working / warm-up / drop / failure). RIR is written back unchanged above, even though it is not shown.
      await history.setFinishedSetKind(edit.setId, edit.kind);
      setEdit(null);
      setErr(null);
      await refresh();
    } catch (e) {
      setErr(e instanceof HistoryInvalid ? (`history.err.` + e.code as StringKey) : "history.err.missing");
    }
  };

  /** Prefill from the exercise's last set (the one most likely repeated); an exercise with no sets starts empty. */
  const startAddSet = (ex: HistoryExercise) => {
    resetForms();
    const last = ex.sets[ex.sets.length - 1];
    setAdding({
      exerciseId: ex.exerciseId,
      load: last ? loadText(last.load, unit) : "",
      reps: last ? String(isTimed(ex.measure) ? setQuantity(last, ex.measure) : last.reps) : "",
      warmup: false,
    });
  };
  const saveAddedSet = async (ex: HistoryExercise) => {
    if (!adding || busy) return;
    const load = adding.load.trim() === "" ? 0 : parseNumber(adding.load);
    const timed = isTimed(ex.measure);
    const reps = timed ? parseQuantityInput(adding.reps, ex.measure) : parseNumber(adding.reps);
    if (load === null) return setErr("history.err.load");
    if (reps === null) return setErr(ex.measure === "time" ? "history.err.duration" : ex.measure === "distance" ? "history.err.distance" : "history.err.reps");
    setBusy(true);
    try {
      const kg = unitToKg(load, unit);
      await history.addSetToFinished(sessionId, ex.exerciseId, timed
        ? { load: kg, reps: 1, warmup: adding.warmup, ...(ex.measure === "time" ? { durationS: reps } : { distanceM: reps }) }
        : { load: kg, reps, warmup: adding.warmup });
      setAdding(null);
      setErr(null);
      setUndo(null);
      await refresh();
    } catch (e) {
      setErr(errKey(e));
    } finally {
      setBusy(false);
    }
  };

  const removeExercise = async (ex: HistoryExercise) => {
    if (busy) return;
    setBusy(true);
    try {
      const setIds = await history.removeExerciseFromFinished(sessionId, ex.exerciseId);
      setUndo({ name: exerciseLabels(ex, lang).primary, setIds });
    } catch (e) {
      diagnostics.record("warn", "remove exercise from finished workout", e);
      setErr("history.err.missing");
    }
    setRemovingExercise(null);
    setBusy(false);
    await refresh();
  };

  const openPicker = async () => {
    resetForms();
    try {
      setLibrary(await programmes.listExercises());
      setPickerOpen(true);
    } catch (e) {
      diagnostics.record("warn", "history exercise library", e);
    }
  };
  const addExercise = async (exerciseId: string) => {
    setPickerOpen(false);
    try {
      await history.addExerciseToFinished(sessionId, exerciseId);
      setUndo(null);
    } catch (e) {
      diagnostics.record("warn", "add exercise to finished workout", e);
    }
    await refresh();
  };

  const swapExercise = async (withExerciseId: string) => {
    const from = swapFor;
    setSwapFor(null);
    if (!from) return;
    try {
      await history.swapExerciseInFinished(sessionId, from.exerciseId, withExerciseId);
      setUndo(null);
    } catch (e) {
      setErr(e instanceof HistoryInvalid && e.code === "duplicate" ? "history.err.duplicate" : "history.err.exercise");
    }
    await refresh();
  };
  const openSwap = async (ex: HistoryExercise) => {
    resetForms();
    try {
      const [lib, gymId] = await Promise.all([programmes.listExercises(), repos.getActiveGymId()]);
      setLibrary(lib);
      setGymEquipment(gymId ? (await repos.loadGymFingerprint(gymId)).loads.map((l) => l.equipment) : []);
      setSwapFor(ex);
    } catch (e) {
      diagnostics.record("warn", "history exercise library", e);
    }
  };
  const saveReorder = async (ids: string[]) => {
    try {
      await history.reorderFinishedExercises(sessionId, ids);
    } catch (e) {
      diagnostics.record("warn", "reorder finished workout", e);
      throw e; // The reorder sheet keeps the user's proposed order for retry.
    }
    await refresh();
    setReorderOpen(false);
  };
  const saveNote = async () => {
    if (!noteFor) return;
    try { await history.setFinishedExerciseNote(sessionId, noteFor.exerciseId, noteFor.text); } catch (e) { diagnostics.record("warn", "note on finished workout", e); }
    setNoteFor(null);
    await refresh();
  };

  const shareWorkout = async () => {
    if (sharingText) return;
    setSharingText(true);
    setShareFailed(false);
    try {
      // Re-fetch after edits: never share stale or deleted sets.
      const fresh = await history.getSession(sessionId);
      if (!fresh) throw new Error("Workout no longer exists");
      const summary = await finish.summarizeSession(sessionId);
      await Share.share({ message: formatWorkoutShareText(fresh, summary, lang, unit) });
    } catch (e) {
      diagnostics.record("warn", "history text share", e);
      setShareFailed(true);
    } finally {
      setSharingText(false);
    }
  };

  // A separate destructive action for the WHOLE workout, never confused with deleting one set.
  const deleteWholeWorkout = async () => {
    if (deletingWorkout || sharingText) return;
    setDeletingWorkout(true);
    setDeleteFailed(false);
    try {
      const health = await workout.getHealthExport(sessionId).catch(() => null);
      await history.deleteWorkout(sessionId);
      // Best effort: also remove the Apple Health workout GAIN wrote for it (opt-in export).
      if (health?.healthUuid) void appleHealth.deleteWorkout(health.healthUuid).catch((e) => diagnostics.record("warn", "apple health", e));
      navigation.goBack(); // Progress reloads its session list on focus.
    } catch (e) {
      diagnostics.record("error", "delete finished workout", e);
      setDeleteFailed(true);
    } finally {
      setDeletingWorkout(false);
    }
  };

  const confirmDeleteWorkout = () => {
    if (deletingWorkout || sharingText) return;
    Alert.alert(t("history.deleteWorkoutTitle"), t("history.deleteWorkoutBody"), [
      { text: t("history.cancel"), style: "cancel" },
      { text: t("history.deleteWorkoutConfirm"), style: "destructive", onPress: () => void deleteWholeWorkout() },
    ]);
  };

  return (
    <Screen footerInline={stacked} footer={!editing && !detail.imported ? <BigButton variant="secondary" label={t("history.saveAsDay")} onPress={() => navigation.navigate("SaveWorkoutDay", { sessionId: detail.id })} /> : undefined}>
      <SessionPostMortemHero detail={detail} summary={summary} unit={unit} />
      {summary ? <AchievementCard detail={detail} summary={summary} /> : null}
      <BigButton variant="secondary" icon="export" label={t("recap.shareText")} loading={sharingText} disabled={sharingText} onPress={() => void shareWorkout()} />
      {shareFailed ? <InlineStatus kind="error" text={t("recap.shareFailed")} /> : null}
      {editing ? (
        <View style={{ gap: space.xs }}>
          <AppText style={{ color: p.muted }}>{t("finish.rpe.title")}</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            {(["smooth", "target", "heavy"] as const).map((f) => (
              <Chip
                key={f}
                radio
                label={t(`finish.rpe.${f}`)}
                selected={detail.feel === f}
                onPress={async () => {
                  try { await history.setFinishedSessionFeel(sessionId, detail.feel === f ? null : f); } catch (e) { diagnostics.record("warn", "session feel edit", e); }
                  await refresh();
                }}
              />
            ))}
          </View>
        </View>
      ) : detail.feel ? <AppText style={{ color: p.muted }}>{`${t("finish.rpe.title")}: ${t(`finish.rpe.${detail.feel}`)}`}</AppText> : null}
      <BigButton variant="secondary" icon={editing ? "check" : "edit"} label={editing ? t("common.done") : t("history.editWorkout")} onPress={() => { setEditing((v) => !v); resetForms(); setUndo(null); }} />
      {editing ? <AppText style={{ color: p.muted, fontSize: ty.caption }}>{t("history.editNote")}</AppText> : null}
      {undoBar}
      {detail.exercises.map((ex) => {
        const labels = rowLabels(ex.sets);
        const timed = isTimed(ex.measure);
        const head: TextStyle = { fontSize: ty.caption, fontWeight: "600", color: p.muted };
        const cell: TextStyle = { fontSize: ty.body, fontWeight: "600", fontVariant: ["tabular-nums"] };
        return (
        <View key={ex.exerciseId} style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
          <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{exerciseLabels(ex, lang).primary}</AppText>
          {ex.note && !(editing && noteFor?.exerciseId === ex.exerciseId) ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{ex.note}</AppText> : null}
          {editing && noteFor?.exerciseId === ex.exerciseId ? (
            <View style={{ gap: space.sm, paddingVertical: space.sm }}>
              <Field label={t("history.note")} placeholder={t("workout.notes.placeholder")} multiline value={noteFor.text} onChangeText={(v) => setNoteFor({ ...noteFor, text: v })} />
              <BigButton label={t("history.noteSave")} onPress={() => void saveNote()} />
              <BigButton variant="secondary" label={t("history.cancel")} onPress={() => setNoteFor(null)} />
            </View>
          ) : null}
          {/* Columns: set | kg/lb | reps (sec / metres). RIR is still stored, but not shown on this screen. */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <View style={{ width: stacked ? 64 : 40 }}><AppText style={head}>{t("workout.col.set").toUpperCase()}</AppText></View>
            <View style={{ flex: 1 }}><AppText style={head}>{unitText.toUpperCase()}</AppText></View>
            <View style={{ flex: 1 }}><AppText style={head}>{(timed ? (ex.measure === "time" ? t("workout.col.sec") : t("workout.col.metres")) : t("workout.col.reps")).toUpperCase()}</AppText></View>
          </View>
          {ex.sets.length === 0 ? <AppText style={{ color: p.muted, fontSize: ty.label, paddingVertical: space.sm }}>{t("history.noSetsYet")}</AppText> : null}
          {ex.sets.map((s, i) => {
            const label = labels[i]!;
            return (
            <View key={s.id} style={{ borderTopWidth: 1, borderColor: p.border }}>
              <View style={{ minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", gap: space.sm }}>
                {/* Warm-up / drop / failure markers as in the logger's done rows (W, D, F). */}
                <View style={{ width: stacked ? 64 : 40 }}><AppText ltr style={{ ...cell, color: s.warmup ? p.warn : label === "D" || label === "F" ? p.accent : p.text }}>{label}</AppText></View>
                <View style={{ flex: 1 }}><AppText style={cell}>{isolateLtr(weightText(s.load, unit))}</AppText></View>
                <View style={{ flex: 1 }}><AppText style={cell}>{isolateLtr(String(timed ? setQuantity(s, ex.measure) : s.reps))}</AppText></View>
              </View>
              {s.warmup ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("history.warmup")}</AppText> : null}
              {!s.warmup && s.tags.includes("drop") ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("history.drop")}</AppText> : null}
              {!s.warmup && s.tags.includes("failure") ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("history.failure")}</AppText> : null}
              {s.outlierStatus === "unconfirmed" ? <InlineStatus kind="warn" text={t("history.unconfirmed")} /> : null}
              {s.outlierStatus === "confirmed" ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("history.confirmed")}</AppText> : null}
              {editing && edit?.setId === s.id ? (
                <View style={{ gap: space.sm, paddingBottom: space.sm }}>
                  <Field label={t("history.field.load", { unit: unitText })} value={edit.load} onChangeText={(v) => setEdit({ ...edit, load: v })} numeric keyboardType="decimal-pad" />
                  <Field label={ex.measure === "time" ? t("history.field.seconds") : ex.measure === "distance" ? t("history.field.metres") : t("history.field.reps")} value={edit.reps} onChangeText={(v) => setEdit({ ...edit, reps: v })} numeric keyboardType="number-pad" />
                  <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("history.setType")}</AppText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                    {SET_KINDS.filter((k) => !timed || k === "normal" || k === "warmup").map((k) => (
                      <Chip key={k} radio label={t(`workout.kind.${k}` as StringKey)} selected={edit.kind === k} onPress={() => setEdit({ ...edit, kind: k })} />
                    ))}
                  </View>
                  {err ? <InlineStatus kind="error" text={t(err)} /> : null}
                  <BigButton label={t("history.save")} onPress={() => void save(ex.measure)} />
                  <BigButton variant="secondary" label={t("history.cancel")} onPress={() => { setEdit(null); setErr(null); }} />
                </View>
              ) : editing && asking === s.id ? (
                <View style={{ gap: space.lg, paddingBottom: space.sm }}>
                  <AppText>{t("history.deleteAsk")}</AppText>
                  <BigButton
                    variant="dangerSolid"
                    label={t("history.deleteYes")}
                    onPress={async () => {
                      try {
                        await history.removeSet(s.id);
                      } catch {
                        setErr("history.err.missing");
                      }
                      setAsking(null);
                      await refresh();
                    }}
                  />
                  <BigButton variant="secondary" label={t("history.cancel")} onPress={() => setAsking(null)} />
                </View>
              ) : editing ? (
                // Edit mode only: the existing per-set actions (destructive style unchanged, plan 1.6).
                <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm, paddingBottom: space.sm }}>
                  <View style={{ flex: stacked ? undefined : 1 }}><BigButton variant="secondary" icon="edit" label={t("history.edit")} onPress={() => startEdit(s)} /></View>
                  <View style={{ flex: stacked ? undefined : 1 }}><BigButton variant="danger" icon="trash" label={t("history.delete")} onPress={() => { resetForms(); setAsking(s.id); }} /></View>
                </View>
              ) : null}
            </View>
            );
          })}
          {editing && adding?.exerciseId === ex.exerciseId ? (
            <View style={{ gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderColor: p.border }}>
              <Field label={t("history.field.load", { unit: unitText })} value={adding.load} onChangeText={(v) => setAdding({ ...adding, load: v })} numeric keyboardType="decimal-pad" />
              <Field label={ex.measure === "time" ? t("history.field.seconds") : ex.measure === "distance" ? t("history.field.metres") : t("history.field.reps")} value={adding.reps} onChangeText={(v) => setAdding({ ...adding, reps: v })} numeric keyboardType={ex.measure === "time" ? "numbers-and-punctuation" : "number-pad"} />
              <View style={{ flexDirection: "row" }}>
                <Chip label={t("history.warmupToggle")} selected={adding.warmup} onPress={() => setAdding({ ...adding, warmup: !adding.warmup })} />
              </View>
              {err ? <InlineStatus kind="error" text={t(err)} /> : null}
              <BigButton label={t("history.addSetSave")} loading={busy} disabled={busy} onPress={() => void saveAddedSet(ex)} />
              <BigButton variant="secondary" label={t("history.cancel")} onPress={() => { setAdding(null); setErr(null); }} />
            </View>
          ) : editing && removingExercise === ex.exerciseId ? (
            <View style={{ gap: space.lg, paddingTop: space.sm }}>
              <AppText>{t("history.removeExerciseAsk", { exercise: exerciseLabels(ex, lang).primary })}</AppText>
              <BigButton variant="dangerSolid" label={t("history.removeExerciseYes")} loading={busy} disabled={busy} onPress={() => void removeExercise(ex)} />
              <BigButton variant="secondary" label={t("history.cancel")} onPress={() => setRemovingExercise(null)} />
            </View>
          ) : editing ? (
            <View style={{ gap: space.sm, paddingTop: space.sm }}>
              <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm }}>
                <View style={{ flex: stacked ? undefined : 1 }}><BigButton variant="secondary" label={t("history.addSet")} onPress={() => startAddSet(ex)} /></View>
                <View style={{ flex: stacked ? undefined : 1 }}><BigButton variant="danger" icon="trash" label={t("history.removeExercise")} onPress={() => { resetForms(); setRemovingExercise(ex.exerciseId); }} /></View>
              </View>
              <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm }}>
                <View style={{ flex: stacked ? undefined : 1 }}><BigButton variant="secondary" label={t("history.swapExercise")} onPress={() => void openSwap(ex)} /></View>
                <View style={{ flex: stacked ? undefined : 1 }}><BigButton variant="secondary" label={t("history.note")} onPress={() => { resetForms(); setNoteFor({ exerciseId: ex.exerciseId, text: ex.note ?? "" }); }} /></View>
              </View>
            </View>
          ) : null}
        </View>
        );
      })}
      {editing ? <BigButton variant="secondary" label={t("history.addExercise")} onPress={() => void openPicker()} /> : null}
      {editing && detail.exercises.length > 1 ? <BigButton variant="secondary" label={t("history.reorder")} onPress={() => { resetForms(); setReorderOpen(true); }} /> : null}
      {err && !edit && !adding ? <InlineStatus kind="error" text={t(err)} /> : null}
      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <BigButton variant="danger" label={t("history.deleteWorkout")} loading={deletingWorkout} disabled={deletingWorkout || sharingText} onPress={confirmDeleteWorkout} />
        {deleteFailed ? <InlineStatus kind="error" text={t("history.deleteWorkoutFailed")} /> : null}
      </View>
      <ExercisePicker
        visible={swapFor !== null}
        exercises={library}
        title={swapFor ? t("history.swapTitle", { exercise: exerciseLabels(swapFor, lang).primary }) : undefined}
        exclude={detail.exercises.map((e) => e.exerciseId)}
        ranked={swapRanked}
        onClose={() => setSwapFor(null)}
        onPick={(id) => void swapExercise(id)}
        onCreate={async (input) => {
          const id = await programmes.createExercise(input);
          setLibrary(await programmes.listExercises());
          return id;
        }}
      />
      <ExerciseReorderModal
        visible={reorderOpen}
        title={t("history.reorder")}
        items={detail.exercises.map((e) => ({ id: e.exerciseId, name: exerciseLabels(e, lang).primary }))}
        onCancel={() => setReorderOpen(false)}
        onDone={saveReorder}
      />
      <ExercisePicker
        visible={pickerOpen}
        exercises={library}
        title={t("history.addExercise")}
        exclude={detail.exercises.map((e) => e.exerciseId)}
        onClose={() => setPickerOpen(false)}
        onPick={(id) => void addExercise(id)}
        onCreate={async (input) => {
          const id = await programmes.createExercise(input);
          setLibrary(await programmes.listExercises());
          return id;
        }}
      />
    </Screen>
  );
}
