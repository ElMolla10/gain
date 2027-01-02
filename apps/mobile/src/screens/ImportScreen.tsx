import { File } from "expo-file-system";
import { useNavigation } from "@react-navigation/native";
import { checkImportFile, csvHeaders, IMPORT_MIME_TYPES, ImportParseError, parseImport, parseMappedCsv, toKilograms, type CsvMapping, type EquipmentType, type ImportParse, type SetupType, type WeightUnit } from "@gain/engine";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { diagnostics } from "../diagnostics";
import { runUndo, undoConfirmText } from "../logic/importUndo";
import { useServices } from "../AppContext";
import { ExercisePicker } from "../components/ExercisePicker";
import type { BatchInfo, ImportPreview, ImportRefreshWarning, ImportResult } from "../db/importRepo";
import type { LibraryExercise } from "../db/programmeRepo";
import type { ProgrammeDraft } from "../logic/programmeDraft";
import { useI18n } from "../i18n";
import { exerciseLabels, isolateLtr } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { PATTERNS } from "../logic/exposure";
import { GYM_EQUIPMENT } from "../logic/gymInput";
import { applyEquipmentToUnresolved, heaviestLoad, resolveAll, type Override } from "../logic/importFlow";
import { space, type as ty, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, Chip, InlineStatus, Notice, QuietAction, Screen, SectionTitle } from "../ui";
import { ImportBatchHero, ImportPreviewSummary } from "../components/vault/ImportBatchHero";

const SETUPS: SetupType[] = ["free", "assisted", "bodyweight_plus_added"];

function TitleCard(props: { row: ReturnType<typeof resolveAll>["rows"][number]; override: Override | undefined; library: LibraryExercise[]; onChange: (o: Override | undefined) => void; onPickExisting: () => void }) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const { row, override } = props;
  const nameOf = (id: string) => { const ex = props.library.find(e => e.id === id); return ex ? exerciseLabels(ex, lang).primary : "?"; };
  const s = row.title.suggestion;
  const c = row.choice;
  let status: string;
  if (c?.kind === "existing") status = t(`import.ex.${row.origin === "picked" ? "picked" : row.origin === "saved" ? "saved" : "library"}` as StringKey, { name: nameOf(c.exerciseId) });
  else if (c?.kind === "new") status = t("import.ex.new", { equipment: t(`equipment.${c.equipment}` as StringKey) });
  else status = t(row.missing.includes("equipment") ? "import.ex.needEquipment" : "import.ex.needSetup");
  const newDraft = c?.kind === "new" ? c : null;
  const pattern = newDraft?.pattern ?? override?.pattern ?? (s.kind === "new" ? s.pattern : "other");
  const set = (o: Override) => props.onChange({ ...override, ...o });
  return (
    <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
      <AppText style={{ fontWeight: "600" }}>{row.title.title}</AppText>
      <AppText style={{ color: p.muted }}>{t("import.ex.counts", { workouts: row.title.workouts, sets: row.title.sets })}</AppText>
      <InlineStatus kind={c ? "success" : "warn"} text={status} />
      {open ? (
        <View style={{ gap: space.sm }}>
          <BigButton label={t("import.ex.useExisting")} variant="secondary" onPress={props.onPickExisting} />
          <BigButton label={t("import.ex.createNew")} variant="secondary" onPress={() => props.onChange({ ...override, exerciseId: undefined, createNew: true })} />
          {c?.kind === "new" || s.kind === "new" || override?.createNew ? (
            <>
              <AppText style={{ fontWeight: "600" }}>{t("import.ex.equipment")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {GYM_EQUIPMENT.map((e: EquipmentType) => (
                  <Chip radio key={e} label={t(`equipment.${e}` as StringKey)} selected={(newDraft?.equipment ?? override?.equipment ?? (s.kind === "new" ? s.equipment : null)) === e} onPress={() => set({ exerciseId: undefined, createNew: true, equipment: e, setup: undefined })} />
                ))}
              </View>
              <AppText style={{ fontWeight: "600" }}>{t("import.ex.setup")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {SETUPS.map((x) => (
                  <Chip radio key={x} label={t(`setup.${x}` as StringKey)} selected={newDraft?.setup === x} onPress={() => set({ exerciseId: undefined, createNew: true, setup: x })} />
                ))}
              </View>
              <AppText style={{ fontWeight: "600" }}>{t("import.ex.pattern")}</AppText>
              <AppText style={{ color: p.muted, fontSize: 13 }}>{t("import.ex.guess", { pattern: t(`pattern.${pattern}` as StringKey) })}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {PATTERNS.map((x) => (
                  <Chip radio key={x} label={t(`pattern.${x}` as StringKey)} selected={pattern === x} onPress={() => set({ exerciseId: undefined, createNew: true, pattern: x })} />
                ))}
              </View>
            </>
          ) : null}
          <QuietAction label={t("import.ex.done")} onPress={() => setOpen(false)} />
        </View>
      ) : (
        <QuietAction label={t("import.ex.change")} onPress={() => setOpen(true)} />
      )}
    </View>
  );
}

export function ImportScreen() {
  const { t, lang } = useI18n();
  const nav = useNavigation<{ navigate: (name: string, params?: object) => void }>();
  const p = usePalette();
  const { imports, repos, programmes } = useServices();
  const [parsed, setParsed] = useState<{ name: string; parse: ImportParse } | null>(null);
  const [unit, setUnit] = useState<WeightUnit | null>(null);
  const [previewState, setPreviewState] = useState<{ parse: ImportParse; value: ImportPreview } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [gymId, setGymId] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<(ImportResult) | null>(null);
  const [previousDraft, setPreviousDraft] = useState<ProgrammeDraft | null>(null);
  const [refreshWarning, setRefreshWarning] = useState<ImportRefreshWarning | null>(null);
  const [undone, setUndone] = useState<number | null>(null);
  const [batches, setBatches] = useState<BatchInfo[]>([]);
  const [mapFile, setMapFile] = useState<{ name: string; text: string; headers: string[] } | null>(null);
  const [mapCols, setMapCols] = useState<Record<string, keyof CsvMapping | "ignore">>({});

  const operation = useRef(false);
  const begin = (label: string) => {
    if (operation.current) return false;
    operation.current = true;
    setBusy(label);
    return true;
  };
  const finish = () => { operation.current = false; setBusy(null); };
  const [setupReady, setSetupReady] = useState(false);
  const [setupFailed, setSetupFailed] = useState(false);
  const [batchesFailed, setBatchesFailed] = useState(false);
  const refreshBatches = useCallback(() => {
    void imports.listBatches().then(rows => { setBatches(rows); setBatchesFailed(false); }).catch(() => setBatchesFailed(true));
  }, [imports]);
  const loadSetup = useCallback(async () => {
    setSetupReady(false);
    setSetupFailed(false);
    try {
      const [id, lib] = await Promise.all([repos.getActiveGymId(), programmes.listExercises()]);
      setGymId(id);
      setLibrary(lib);
      setSetupReady(true);
    } catch {
      setSetupFailed(true);
    }
  }, [repos, programmes]);
  useEffect(() => { refreshBatches(); void loadSetup(); }, [loadSetup, refreshBatches]);

  /** The weights in kilograms; null until a file that does not state its unit has been given one. */
  const kgParse = useMemo(() => {
    if (!parsed) return null;
    try {
      return toKilograms(parsed.parse, unit ?? undefined);
    } catch {
      return null;
    }
  }, [parsed, unit]);

  /** Heaviest set in the file, in kg (shown in the lifter's unit, so a converted lb file is easy to sanity-check). */
  const heaviestKg = useMemo(() => heaviestLoad(kgParse), [kgParse]);

  const preview = previewState?.parse === kgParse ? previewState.value : null;
  useEffect(() => {
    setPreviewState(null);
    setPreviewError(null);
    if (!kgParse) return;
    let live = true;
    void imports.preview(kgParse).then((pv) => { if (live) setPreviewState({ parse: kgParse, value: pv }); })
      .catch((e: Error) => { if (live) setPreviewError(t("import.readFailed", { detail: e.message })); });
    return () => { live = false; };
  }, [kgParse, imports, t, previewAttempt]);

  async function choose() {
    if (!begin(t("import.reading"))) return;
    try {
      const picked = await File.pickFileAsync({ mimeTypes: [...IMPORT_MIME_TYPES] });
      if (picked.canceled) return;
      setError(null);
      setResult(null);
      setPreviousDraft(null);
      setUndone(null);
      setParsed(null);
      setMapFile(null);
      setPreviewState(null);
      const text = await picked.result.text();
      const check = checkImportFile(picked.result.name, text);
      if (!check.ok) {
        setParsed(null);
        setMapFile(null);
        setError(t("import.unsupported"));
        return;
      }
      try {
        const parse = parseImport(text);
        setMapFile(null);
        setParsed({ name: picked.result.name, parse });
        setUnit(parse.unit === "unknown" ? null : parse.unit);
        setOverrides({});
      } catch (e) {
        const headers = csvHeaders(text);
        if (headers.length >= 2) {
          setMapFile({ name: picked.result.name, text, headers });
          setMapCols({});
          setParsed(null);
          setError(null);
        } else {
          setParsed(null);
          setError(t("import.unsupported"));
        }
      }
    } catch (e) {
      setError(t("import.readFailed", { detail: e instanceof ImportParseError || e instanceof Error ? e.message : String(e) }));
    } finally {
      finish();
    }
  }

  const titles = preview?.titles ?? [];
  const res = useMemo(() => resolveAll(titles, overrides), [titles, overrides]);
  const canImport = setupReady && !!preview && preview.newWorkouts > 0 && !!gymId && res.ready && !busy;

  async function run() {
    if (!kgParse || !gymId || !canImport || !begin(t("import.working"))) return;
    setError(null);
    setPreviousDraft(null);
    try {
      const r = await imports.importHistory({ parse: kgParse, gymId, mappings: res.mappings, fileName: parsed?.name });
      setResult(r);
      setRefreshWarning(r.refreshWarning ?? null);
      setParsed(null);
      setPreviewState(null);
      refreshBatches();
      const [draft, updatedLibrary] = await Promise.all([
        r.batchId ? imports.previousProgrammeDraft(r.batchId).catch(() => null) : Promise.resolve(null),
        programmes.listExercises().catch(() => library),
      ]);
      setPreviousDraft(draft);
      setLibrary(updatedLibrary);
    } catch (e) {
      setError(t("import.failed", { detail: e instanceof Error ? e.message : String(e) }));
    } finally {
      finish();
    }
  }
  async function usePreviousProgram() {
    if (!previousDraft || !begin(t("import.program.working"))) return;
    setError(null);
    try {
      await programmes.createProgramme({ ...previousDraft, name: t("import.program.name") }, { activate: true });
      setPreviousDraft(null);
      nav.navigate("Tabs", { screen: "Programme", params: { activated: true } });
    } catch (e) {
      diagnostics.record("error", "activate imported program", e);
      setError(t("import.program.failed"));
    } finally {
      finish();
    }
  }
  async function retryRefresh() {
    if (!refreshWarning || !begin(t("import.refresh.working"))) return;
    setError(null);
    try {
      setRefreshWarning(await imports.refreshAfterImport());
    } catch (e) {
      diagnostics.record("error", "import refresh", e);
      setError(t("import.refresh.failed"));
    } finally {
      finish();
    }
  }
  // A shared lock blocks conflicting native-sheet, import, activation, refresh and undo actions.
  async function undo(batchId: string) {
    if (!begin(t("import.undoing"))) return;
    setError(null);
    try {
      const r = await runUndo(() => imports.undoBatch(batchId), (e) => {
        diagnostics.record("error", "import undo", e);
        setError(t("import.undo.failed"));
      });
      if (r) {
        if (result?.batchId === batchId) {
          setPreviousDraft(null);
          setResult(null);
        }
        setUndone(r.workouts);
        setPreviewState(null);
        setPreviewAttempt(n => n + 1);
        setRefreshWarning(r.refreshWarning ?? null);
      }
    } finally {
      finish();
      refreshBatches();
    }
  }
  /** Undo never removes data without a confirm. */
  function confirmUndo(batchId: string, counts: { workouts: number; sets: number }) {
    if (busy || operation.current) return;
    const { title, body } = undoConfirmText(counts, t);
    Alert.alert(title, body, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("import.undo"), style: "destructive", onPress: () => void undo(batchId) },
    ]);
  }

  const unitFromFile = parsed && parsed.parse.unit !== "unknown";
  const mapRoles: (keyof CsvMapping | "ignore")[] = ["exercise", "date", "weight", "reps", "set", "workout", "ignore"];
  const applyMap = () => {
    if (!mapFile || operation.current) return;
    const idx = (role: keyof CsvMapping) => mapFile.headers.findIndex((_, i) => mapCols[String(i)] === role);
    const mapping: CsvMapping = { exercise: idx("exercise"), date: idx("date"), weight: idx("weight"), reps: idx("reps") };
    const setI = idx("set");
    const workI = idx("workout");
    if (setI >= 0) mapping.set = setI;
    if (workI >= 0) mapping.workout = workI;
    if (mapping.exercise < 0 || mapping.date < 0 || mapping.weight < 0 || mapping.reps < 0) {
      setError(t("import.go.blocked"));
      return;
    }
    try {
      const parse = parseMappedCsv(mapFile.text, mapping);
      setParsed({ name: mapFile.name, parse });
      setUnit(parse.unit === "unknown" ? null : parse.unit);
      setOverrides({});
      setMapFile(null);
      setError(null);
    } catch (e) {
      setError(t("import.readFailed", { detail: e instanceof Error ? e.message : String(e) }));
    }
  };
  return (
    <Screen>
      {!parsed && !mapFile && !result ? <View style={{ gap: space.sm }}>
        <AppText style={{ color: p.muted }}>{t("import.intro")}</AppText>
        <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("import.status.note")}</AppText>
      </View> : null}
      <BigButton label={parsed || mapFile || result ? t("import.pickAnother") : t("import.pick")} variant={parsed || mapFile || result ? "secondary" : "primary"} disabled={!!busy} onPress={() => void choose()} />
      {setupFailed ? <View style={{ gap: space.sm }}><InlineStatus kind="error" text={t("import.setupFailed")} /><BigButton variant="secondary" label={t("data.retry")} disabled={!!busy} onPress={() => void loadSetup()} /></View> : null}
      {setupReady && !gymId ? <InlineStatus kind="warn" text={t("import.noGym")} /> : null}
      {mapFile ? (
        <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
          <AppText style={{ fontWeight: "600" }}>{t("import.map.title")}</AppText>
          <AppText style={{ color: p.muted }}>{t("import.map.note")}</AppText>
          {mapFile.headers.map((h, i) => (
            <View key={i} style={{ gap: space.sm }}>
              <AppText ltr style={{ fontWeight: "600" }}>{h || `#${i + 1}`}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {mapRoles.map((role) => (
                  <Chip key={role} label={t(`import.map.${role}` as StringKey)} radio selected={mapCols[String(i)] === role} disabled={!!busy} onPress={() => setMapCols(cur => {
                    const next = { ...cur };
                    if (role !== "ignore") for (const key of Object.keys(next)) if (next[key] === role) delete next[key];
                    return { ...next, [String(i)]: role };
                  })} />
                ))}
              </View>
            </View>
          ))}
          <BigButton label={t("import.map.go")} disabled={!!busy} onPress={applyMap} />
        </View>
      ) : null}
      {busy ? <InlineStatus kind="info" text={busy} /> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {undone !== null ? <InlineStatus kind="success" text={t("import.undone", { workouts: undone })} /> : null}
      {refreshWarning ? (
        <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
          <Notice kind="warn">{t(refreshWarning === "targets" ? "import.refresh.targets" : "import.refresh.achievements")}</Notice>
          <BigButton label={t("import.refresh.retry")} variant="secondary" disabled={!!busy} onPress={() => void retryRefresh()} />
        </View>
      ) : null}

      {result ? (
        <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
          <InlineStatus kind="success" text={t("import.done.title")} />
          {result.workouts > 0 || result.sets > 0 || result.newExercises > 0 ? <AppText>{t("import.done.body", { workouts: result.workouts, sets: result.sets, exercises: result.newExercises })}</AppText> : null}
          {result.planned > 0 ? <AppText>{t("import.done.planned", { n: result.planned })}</AppText> : null}
          {result.splits > 0 && result.splitName ? <AppText>{t("import.done.split", { name: result.splitName })}</AppText> : null}
          {result.skippedSets > 0 ? <AppText style={{ color: p.muted }}>{t("import.done.skipped", { n: result.skippedSets })}</AppText> : null}
          {previousDraft ? (
            <View style={{ gap: space.sm }}>
              <AppText style={{ color: p.muted }}>{t("import.program.note")}</AppText>
              {previousDraft.days.map((day, i) => (
                <View key={`${day.name}-${i}`}>
                  <AppText style={{ fontWeight: "700" }}>{day.name}</AppText>
                  {day.exercises.map((ex) => {
                    const item = library.find((candidate) => candidate.id === ex.exerciseId);
                    return <AppText key={ex.exerciseId} style={{ color: p.muted }}>
                      {item ? exerciseLabels(item, lang).primary : ex.exerciseId} · {isolateLtr(`${ex.sets} × ${ex.repMin}–${ex.repMax}`)}
                    </AppText>;
                  })}
                </View>
              ))}
              <BigButton label={t("import.program.use")} disabled={!!busy} onPress={() => void usePreviousProgram()} />
            </View>
          ) : null}
          {result.batchId ? <BigButton label={t("import.undo")} variant="danger" disabled={!!busy} onPress={() => confirmUndo(result.batchId!, { workouts: result.workouts + result.planned + result.splitDays, sets: result.sets })} /> : null}
        </View>
      ) : null}

      {parsed ? (
        <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
          <AppText style={{ fontWeight: "600" }}>{t("import.fileInfo", { name: parsed.name, source: t(`import.source.${parsed.parse.source}` as StringKey) })}</AppText>
          {unitFromFile ? (
            <AppText style={{ color: p.muted }}>{t("import.unit.fromFile", { unit: parsed.parse.unit })}</AppText>
          ) : (
            <>
              <AppText style={{ fontWeight: "600" }}>{t("import.unit.title")}</AppText>
              <AppText style={{ color: p.muted }}>{t("import.unit.note")}</AppText>
              <Chip radio label={t("import.unit.kg")} selected={unit === "kg"} disabled={!!busy} onPress={() => setUnit("kg")} />
              <Chip radio label={t("import.unit.lb")} selected={unit === "lb"} disabled={!!busy} onPress={() => setUnit("lb")} />
            </>
          )}
        </View>
      ) : null}

      {kgParse && !preview ? previewError ? <View style={{ gap: space.sm }}>
        <InlineStatus kind="error" text={previewError} />
        <BigButton variant="secondary" label={t("import.preview.retry")} disabled={!!busy} onPress={() => setPreviewAttempt(n => n + 1)} />
      </View> : <InlineStatus kind="info" text={t("import.preview.loading")} /> : null}
      {preview ? (
        <>
          <ImportPreviewSummary preview={preview} heaviestKg={heaviestKg} />

          {preview.newWorkouts > 0 ? (
            <>
              <SectionTitle>{t("import.ex.title")}</SectionTitle>
              <AppText style={{ color: p.muted }}>{t("import.ex.note", { n: titles.length })}</AppText>
              {titles.some((x) => res.rows.find((r) => r.title === x)?.missing.includes("equipment")) ? (
                <View style={{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: p.border }}>
                  <AppText style={{ fontWeight: "600" }}>{t("import.bulk.title", { n: res.rows.filter((r) => r.missing.includes("equipment")).length })}</AppText>
                  <AppText style={{ color: p.muted }}>{t("import.bulk.note")}</AppText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                    {GYM_EQUIPMENT.map((e) => (
                      <Chip key={e} label={t(`equipment.${e}` as StringKey)} disabled={!!busy} onPress={() => setOverrides(applyEquipmentToUnresolved(titles, overrides, e))} />
                    ))}
                  </View>
                </View>
              ) : null}
              <View pointerEvents={busy ? "none" : "auto"} accessibilityElementsHidden={!!busy} importantForAccessibility={busy ? "no-hide-descendants" : "auto"} style={{ gap: space.md }}>
              {res.rows.map((row) => (
                <TitleCard
                  key={row.title.title}
                  row={row}
                  override={overrides[row.title.title]}
                  library={library}
                  onChange={(o) => setOverrides((cur) => ({ ...cur, [row.title.title]: o ?? {} }))}
                  onPickExisting={() => setPickFor(row.title.title)}
                />
              ))}
              </View>
              {!res.ready ? <InlineStatus kind="info" text={t("import.ex.remaining", { n: res.unresolved })} /> : null}
              <BigButton hero label={t("import.go", { n: preview.newWorkouts })} loading={busy === t("import.working")} disabled={!canImport} onPress={() => void run()} />
            </>
          ) : null}
        </>
      ) : null}

      {batchesFailed ? <View style={{ gap: space.sm }}><InlineStatus kind="error" text={t("import.history.failed")} /><BigButton variant="secondary" label={t("data.retry")} disabled={!!busy} onPress={refreshBatches} /></View> : null}
      <ImportBatchHero batches={batches.filter(b => b.id !== result?.batchId)} onUndoBatch={(b) => confirmUndo(b.id, b)} busy={!!busy} />
      <ArDraftNote />

      <ExercisePicker
        visible={pickFor !== null}
        exercises={library}
        onClose={() => setPickFor(null)}
        onPick={(id) => {
          if (pickFor) setOverrides((cur) => ({ ...cur, [pickFor]: { exerciseId: id } }));
          setPickFor(null);
        }}
        onCreate={async (input) => {
          const id = await programmes.createExercise(input);
          setLibrary(await programmes.listExercises());
          return id;
        }}
      />
    </Screen>
  );
}
