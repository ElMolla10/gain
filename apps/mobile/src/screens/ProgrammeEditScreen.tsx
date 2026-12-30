import { useFocusEffect, useNavigation, usePreventRemove, useRoute, type NavigationAction } from "@react-navigation/native";
import type { EquipmentType, Measure } from "@gain/engine";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Keyboard, View, useWindowDimensions } from "react-native";
import { useServices } from "../AppContext";
import { ProgrammeEditorView } from "../components/ProgrammeEditorView";
import { MeasureLocked, SessionInProgress, type LibraryExercise } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n/strings";
import { isDraftDirty, resetRangeFor, validateDraft, type ProgrammeDraft } from "../logic/programmeDraft";
import type { MachineLoadKind, PinMachineStep } from "../logic/machineLoadKind";
import { ArDraftNote, BigButton, ErrorState, LoadingState, Notice, Screen } from "../ui";

export function ProgrammeEditScreen() {
  const { programmes, repos, gyms } = useServices();
  const { t } = useI18n();
  const { fontScale } = useWindowDimensions();
  const nav = useNavigation<{ goBack: () => void; navigate: (name: string, params?: object) => void; dispatch: (action: NavigationAction) => void }>();
  const params = (useRoute().params ?? {}) as { saveToLibrary?: boolean; versionId?: string; programmeId?: string; settingsDay?: number; reorderWorkouts?: boolean };
  const [draft, setDraft] = useState<ProgrammeDraft | null>(null);
  /** The draft as it was loaded: leaving with edits beyond it asks first (data-loss follow-up, plan 1.7). */
  const [initial, setInitial] = useState<ProgrammeDraft | null>(null);
  const saved = useRef(false);
  const [baseline, setBaseline] = useState<ProgrammeDraft | null>(null);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [dpw, setDpw] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [gymEquipment, setGymEquipment] = useState<EquipmentType[]>([]);

  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const refreshLibrary = useCallback(() => {
    programmes.listExercises().then(setLibrary).catch(() => setMessage(t("prog.libraryReadFailed")));
  }, [programmes, t]);
  const loaded = draft !== null;
  useFocusEffect(useCallback(() => { if (loaded) refreshLibrary(); }, [loaded, refreshLibrary]));

  async function setMachineLoadKind(exerciseId: string, kind: MachineLoadKind, pinStep?: PinMachineStep) {
    try {
      await programmes.setMachineLoadKind(exerciseId, kind, pinStep);
      refreshLibrary();
      setMessage(null);
    } catch {
      setMessage(t("loads.preset.failed"));
    }
  }

  useEffect(() => {
    let current = true;
    setReadFailed(false);
    setDraft(null);
    setInitial(null);
    setBaseline(null);
    (async () => {
      const exercises = await programmes.listExercises();
      const n = Number(await repos.getSetting("days_per_week"));
      const gymId = await repos.getActiveGymId();
      const g = gymId ? await gyms.getGym(gymId) : null;
      let latest: ProgrammeDraft | null = null;
      let loadedDraft: ProgrammeDraft = { name: "", days: [] };
      if (params.programmeId) {
        const versions = await programmes.listVersions(params.programmeId);
        const cur = versions[0];
        if (!cur) throw new Error("Missing saved split version");
        // Compare edits with this split’s latest version, even when editing an inactive split.
        latest = await programmes.loadDraft(cur.versionId);
        loadedDraft = params.versionId && params.versionId !== cur.versionId ? await programmes.loadDraft(params.versionId) : latest;
      }
      if (!current) return;
      setLibrary(exercises);
      setDpw(Number.isFinite(n) && n > 0 ? n : null);
      setGymEquipment(g?.loads.map(l => l.equipment) ?? []);
      setBaseline(latest);
      setDraft(loadedDraft);
      setInitial(loadedDraft);
    })().catch(() => { if (current) setReadFailed(true); });
    return () => { current = false; };
  }, [programmes, repos, gyms, params.programmeId, params.versionId, attempt]);

  const dirty = isDraftDirty(initial, draft);
  // Header back, iOS edge-swipe and Android back all go through this. Right after a successful save the guard steps aside.
  usePreventRemove(dirty || saving, ({ data }) => {
    if (saved.current) return nav.dispatch(data.action);
    if (saveLock.current) return;
    Alert.alert(t("prog.discard.title"), t("prog.discard.body"), [
      { text: t("prog.discard.keep"), style: "cancel" },
      { text: t("prog.discard.ok"), style: "destructive", onPress: () => nav.dispatch(data.action) },
    ]);
  });

  if (readFailed) return <ErrorState title={t("prog.readFailed")} retryLabel={t("data.retry")} onRetry={() => setAttempt(n => n + 1)} />;
  if (!draft) return <LoadingState />;
  const problems = validateDraft(draft);

  /** Switch how an exercise is counted. Refused once sets are logged for it; the ranges of its slots restart at the usual hold / carry (or reps) range. */
  async function setMeasure(exerciseId: string, measure: Measure) {
    try {
      await programmes.setExerciseMeasure(exerciseId, measure);
      setDraft((d) => (d ? resetRangeFor(d, exerciseId, measure) : d));
      setInitial((d) => (d ? resetRangeFor(d, exerciseId, measure) : d)); // already saved to the library, not a draft edit
      setBaseline((b) => (b ? resetRangeFor(b, exerciseId, measure) : b));
      refreshLibrary();
      setMessage(null);
    } catch (e) {
      if (e instanceof MeasureLocked) setMessage(t("prog.ex.measureLocked"));
      else setMessage(t("prog.exerciseUpdateFailed"));
    }
  }

  async function save() {
    if (saveLock.current || saved.current) return;
    setTouched(true);
    setMessage(null);
    if (!draft || problems.length > 0) return;
    saveLock.current = true;
    setSaving(true);
    Keyboard.dismiss();
    try {
      if (params.programmeId) {
        const r = await programmes.saveNewVersion(params.programmeId, draft, { background: (await programmes.getActive())?.programmeId !== params.programmeId });
        if (!r.changed) return setMessage(t("prog.noChange"));
      } else {
        await programmes.createProgramme(draft, { activate: !params.saveToLibrary || !(await programmes.getActive()) });
      }
      saved.current = true;
      setInitial(draft);
      nav.goBack();
    } catch (e) {
      if (e instanceof SessionInProgress) setMessage(t("prog.openWorkout"));
      else setMessage(t("prog.saveFailed"));
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  return (
    <Screen
      footerInline={fontScale > 1.3}
      footer={
        <>
          {touched && problems[0] ? <Notice kind="error">{t(`prog.problem.${problems[0].code}` as StringKey, { day: (problems[0].day ?? 0) + 1 })}</Notice> : null}
          {message ? <Notice kind="warn">{message}</Notice> : null}
          <BigButton label={params.programmeId ? t("prog.saveChanges") : t(params.saveToLibrary ? "prog.split.save" : "prog.saveNew")} loading={saving} disabled={saving} onPress={() => void save()} />
        </>
      }
    >
      <View pointerEvents={saving ? "none" : "auto"} accessibilityElementsHidden={saving} importantForAccessibility={saving ? "no-hide-descendants" : "auto"}>
        <ProgrammeEditorView initialSettingsDay={params.settingsDay} initialReorderWorkouts={params.reorderWorkouts} draft={draft} onChange={(next) => { if (!saveLock.current) setDraft(next); }} baseline={baseline} library={library} daysPerWeek={dpw} onCreateExercise={programmes.createExercise} onLibraryChanged={refreshLibrary} onSetMeasure={setMeasure} onSetMachineLoadKind={setMachineLoadKind} onOpenLoads={(exerciseId) => nav.navigate("ExerciseLoads", { exerciseId })} gymEquipment={gymEquipment} />
      </View>
      <ArDraftNote />
    </Screen>
  );
}
