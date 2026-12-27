import { File } from "expo-file-system";
import { useNavigation } from "@react-navigation/native";
import { checkImportFile, csvHeaders, IMPORT_MIME_TYPES, ImportParseError, parseImport, parseMappedCsv, toKilograms, type CsvMapping, type EquipmentType, type ImportParse, type SetupType, type WeightUnit } from "@gain/engine";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { diagnostics } from "../diagnostics";
import { runUndo, undoConfirmText } from "../logic/importUndo";
import { useServices } from "../AppContext";
import { ExercisePicker } from "../components/ExercisePicker";
import type { BatchInfo, ImportPreview, ImportRefreshWarning, ImportResult, TitlePreview } from "../db/importRepo";
import type { LibraryExercise } from "../db/programmeRepo";
import type { ProgrammeDraft } from "../logic/programmeDraft";
import { useI18n } from "../i18n";
import { exerciseLabels, isolateLtr } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { PATTERNS } from "../logic/exposure";
import { GYM_EQUIPMENT } from "../logic/gymInput";
import { applyEquipmentToUnresolved, dateRange, heaviestLoad, resolveAll, type Override } from "../logic/importFlow";
import { space, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, Card, Chip, InlineStatus, Notice, Screen, SectionTitle } from "../ui";
import { ImportBatchHero } from "../components/vault/ImportBatchHero";

const SETUPS: SetupType[] = ["free", "assisted", "bodyweight_plus_added"];

function TitleCard(props: { row: ReturnType<typeof resolveAll>["rows"][number]; override: Override | undefined; library: LibraryExercise[]; onChange: (o: Override | undefined) => void; onPickExisting: () => void }) {
  const { t } = useI18n();
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const { row, override } = props;
  const nameOf = (id: string) => props.library.find((e) => e.id === id)?.nameEn ?? "?";
  const s = row.title.suggestion;
  const c = row.choice;
  let status: string;
  if (c?.kind === "existing") status = t(`import.ex.${row.origin === "picked" ? "picked" : row.origin === "saved" ? "saved" : "library"}` as StringKey, { name: nameOf(c.exerciseId) });
  else if (c?.kind === "new") status = t("import.ex.new", { equipment: t(`equipment.${c.equipment}` as StringKey) });
  else status = t(row.missing.includes("equipment") ? "import.ex.needEquipment" : "import.ex.needSetup");
  const newDraft = c?.kind === "new" ? c : null;
  const pattern = newDraft?.pattern ?? (s.kind === "new" ? s.pattern : "other");
  const set = (o: Override) => props.onChange({ ...override, ...o });
  return (
    <Card>
      <AppText ltr style={{ fontWeight: "600" }}>{row.title.title}</AppText>
      <AppText style={{ color: p.muted }}>{t("import.ex.counts", { workouts: row.title.workouts, sets: row.title.sets })}</AppText>
      <InlineStatus kind={c ? "success" : "warn"} text={status} />
      {open ? (
        <View style={{ gap: space.sm }}>
          <BigButton label={t("import.ex.useExisting")} variant="secondary" onPress={props.onPickExisting} />
          <BigButton label={t("import.ex.createNew")} selected={!!override?.createNew || (c?.kind === "new")} onPress={() => props.onChange({ ...override, exerciseId: undefined, createNew: true })} />
          {c?.kind === "new" || s.kind === "new" || override?.createNew ? (
            <>
              <AppText style={{ fontWeight: "600" }}>{t("import.ex.equipment")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {GYM_EQUIPMENT.map((e: EquipmentType) => (
                  <Chip key={e} label={t(`equipment.${e}` as StringKey)} selected={newDraft?.equipment === e} onPress={() => set({ exerciseId: undefined, createNew: true, equipment: e, setup: undefined })} />
                ))}
              </View>
              <AppText style={{ fontWeight: "600" }}>{t("import.ex.setup")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {SETUPS.map((x) => (
                  <Chip key={x} label={t(`setup.${x}` as StringKey)} selected={newDraft?.setup === x} onPress={() => set({ exerciseId: undefined, createNew: true, setup: x })} />
                ))}
              </View>
              <AppText style={{ fontWeight: "600" }}>{t("import.ex.pattern")}</AppText>
              <AppText style={{ color: p.muted, fontSize: 13 }}>{t("import.ex.guess", { pattern: t(`pattern.${pattern}` as StringKey) })}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {PATTERNS.map((x) => (
                  <Chip key={x} label={t(`pattern.${x}` as StringKey)} selected={pattern === x} onPress={() => set({ exerciseId: undefined, createNew: true, pattern: x })} />
                ))}
              </View>
            </>
          ) : null}
          <BigButton label={t("import.ex.done")} variant="secondary" onPress={() => setOpen(false)} />
        </View>
      ) : (
        <BigButton label={t("import.ex.change")} variant="secondary" onPress={() => setOpen(true)} />
      )}
    </Card>
  );
}

export function ImportScreen() {
  const { t, lang, fmt } = useI18n();
  const nav = useNavigation<{ navigate: (name: string, params?: object) => void }>();
  const p = usePalette();
  const { imports, repos, programmes } = useServices();
  const [parsed, setParsed] = useState<{ name: string; parse: ImportParse } | null>(null);
  const [unit, setUnit] = useState<WeightUnit | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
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

  const refreshBatches = useCallback(() => void imports.listBatches().then(setBatches), [imports]);
  useEffect(() => {
    refreshBatches();
    // No gym choice in the UI: imported workouts go to the silent default gym (the one in use).
    void repos.getActiveGymId().then((id) => setGymId((cur) => cur ?? id));
    void programmes.listExercises().then(setLibrary);
  }, [imports, repos, programmes, refreshBatches]);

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

  useEffect(() => {
    setPreview(null);
    if (!kgParse) return;
    let live = true;
    void imports.preview(kgParse).then((pv) => live && setPreview(pv)).catch((e: Error) => live && setError(t("import.readFailed", { detail: e.message })));
    return () => {
      live = false;
    };
  }, [kgParse, imports, t]);

  async function choose() {
    setError(null);
    setResult(null);
    setPreviousDraft(null);
    setResult(null);
    setUndone(null);
    try {
      const picked = await File.pickFileAsync({ mimeTypes: [...IMPORT_MIME_TYPES] });
      if (picked.canceled) return;
      setBusy(t("import.reading"));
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
      setParsed(null);
      setError(t("import.readFailed", { detail: e instanceof ImportParseError || e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(null);
    }
  }

  const titles = preview?.titles ?? [];
  const res = useMemo(() => resolveAll(titles, overrides), [titles, overrides]);
  const canImport = !!preview && preview.newWorkouts > 0 && !!gymId && res.ready && !busy;

  async function run() {
    if (!kgParse || !gymId || !canImport) return;
    setBusy(t("import.working"));
    setError(null);
    setPreviousDraft(null);
    try {
      const r = await imports.importHistory({ parse: kgParse, gymId, mappings: res.mappings, fileName: parsed?.name });
      setResult(r);
      setRefreshWarning(r.refreshWarning ?? null);
      setParsed(null);
      setPreview(null);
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
      setBusy(null);
    }
  }
  const activating = useRef(false);
  async function usePreviousProgram() {
    if (!previousDraft || busy || activating.current) return;
    activating.current = true;
    setBusy(t("import.program.working"));
    setError(null);
    try {
      await programmes.createProgramme({ ...previousDraft, name: t("import.program.name") }, { activate: true });
      nav.navigate("Tabs", { screen: "Programme", params: { activated: true } });
    } catch (e) {
      diagnostics.record("error", "activate imported program", e);
      setError(t("import.program.failed"));
    } finally {
      activating.current = false;
      setBusy(null);
    }
  }
  const refreshing = useRef(false);
  async function retryRefresh() {
    if (refreshing.current || busy || !refreshWarning) return;
    refreshing.current = true;
    setBusy(t("import.refresh.working"));
    setError(null);
    try {
      setRefreshWarning(await imports.refreshAfterImport());
    } catch (e) {
      diagnostics.record("error", "import refresh", e);
      setError(t("import.refresh.failed"));
    } finally {
      refreshing.current = false;
      setBusy(null);
    }
  }
  // One undo at a time: the ref blocks a same-frame double tap before `busy` re-renders the buttons disabled.
  const undoing = useRef(false);
  async function undo(batchId: string) {
    if (undoing.current) return;
    undoing.current = true;
    setBusy(t("import.undoing"));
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
        setResult(null);
        setRefreshWarning(r.refreshWarning ?? null);
      }
    } finally {
      undoing.current = false;
      setBusy(null);
      refreshBatches();
    }
  }
  /** Undo never removes data without a confirm. */
  function confirmUndo(batchId: string, counts: { workouts: number; sets: number }) {
    if (busy || undoing.current) return;
    const { title, body } = undoConfirmText(counts, t);
    Alert.alert(title, body, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("import.undo"), style: "destructive", onPress: () => void undo(batchId) },
    ]);
  }

  const unitFromFile = parsed && parsed.parse.unit !== "unknown";
  const mapRoles: (keyof CsvMapping | "ignore")[] = ["exercise", "date", "weight", "reps", "set", "workout", "ignore"];
  const applyMap = () => {
    if (!mapFile) return;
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
      <ArDraftNote />
      <AppText style={{ color: p.muted }}>{t("import.intro")}</AppText>
      <AppText style={{ color: p.muted }}>{t("import.status.note")}</AppText>
      <BigButton label={parsed || mapFile ? t("import.pickAnother") : t("import.pick")} selected={!parsed && !mapFile} disabled={!!busy} onPress={() => void choose()} />
      {mapFile ? (
        <Card>
          <AppText style={{ fontWeight: "600" }}>{t("import.map.title")}</AppText>
          <AppText style={{ color: p.muted }}>{t("import.map.note")}</AppText>
          {mapFile.headers.map((h, i) => (
            <View key={i} style={{ gap: space.sm }}>
              <AppText ltr style={{ fontWeight: "600" }}>{h || `#${i + 1}`}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {mapRoles.map((role) => (
                  <Chip key={role} label={t(`import.map.${role}` as StringKey)} selected={mapCols[String(i)] === role} onPress={() => setMapCols((cur) => ({ ...cur, [String(i)]: role }))} />
                ))}
              </View>
            </View>
          ))}
          <BigButton label={t("import.map.go")} onPress={applyMap} />
        </Card>
      ) : null}
      {busy ? <InlineStatus kind="info" text={busy} /> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {undone !== null ? <InlineStatus kind="success" text={t("import.undone", { workouts: undone })} /> : null}
      {refreshWarning ? (
        <Card>
          <Notice kind="warn">{t(refreshWarning === "targets" ? "import.refresh.targets" : "import.refresh.achievements")}</Notice>
          <BigButton label={t("import.refresh.retry")} variant="secondary" disabled={!!busy} onPress={() => void retryRefresh()} />
        </Card>
      ) : null}

      {result ? (
        <Card>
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
          {result.batchId ? <BigButton label={t("import.undo")} variant="secondary" disabled={!!busy} onPress={() => confirmUndo(result.batchId!, { workouts: result.workouts + result.planned + result.splitDays, sets: result.sets })} /> : null}
        </Card>
      ) : null}

      {parsed ? (
        <Card>
          <AppText style={{ fontWeight: "600" }}>{t("import.fileInfo", { name: parsed.name, source: t(`import.source.${parsed.parse.source}` as StringKey) })}</AppText>
          {unitFromFile ? (
            <AppText style={{ color: p.muted }}>{t("import.unit.fromFile", { unit: parsed.parse.unit })}</AppText>
          ) : (
            <>
              <AppText style={{ fontWeight: "600" }}>{t("import.unit.title")}</AppText>
              <AppText style={{ color: p.muted }}>{t("import.unit.note")}</AppText>
              <BigButton label={t("import.unit.kg")} selected={unit === "kg"} onPress={() => setUnit("kg")} />
              <BigButton label={t("import.unit.lb")} selected={unit === "lb"} onPress={() => setUnit("lb")} />
            </>
          )}
        </Card>
      ) : null}

      {preview ? (
        <>
          <Card>
            <AppText style={{ fontWeight: "600" }}>{t("import.preview.title")}</AppText>
            {preview.newWorkouts > 0 ? (
              <>
                <AppText>{t("import.preview.workouts", { n: preview.newWorkouts, sets: preview.newSets })}</AppText>
                <AppText style={{ color: p.muted }}>{t("import.preview.range", { range: dateRange(preview.firstDate, preview.lastDate) })}</AppText>
                {heaviestKg !== null ? <AppText style={{ color: p.muted }}>{t("import.preview.heaviest", { load: fmt(heaviestKg) })}</AppText> : null}
                {preview.plannedSplitName ? <AppText style={{ color: p.muted }}>{t("import.preview.split", { n: preview.plannedWorkouts, name: preview.plannedSplitName })}</AppText> : preview.plannedWorkouts > 0 ? <AppText style={{ color: p.muted }}>{t("import.preview.planned", { n: preview.plannedWorkouts })}</AppText> : null}
              </>
            ) : (
              <AppText>{t("import.preview.nothing")}</AppText>
            )}
            {preview.duplicateWorkouts > 0 ? <AppText style={{ color: p.muted }}>{t("import.preview.duplicates", { n: preview.duplicateWorkouts })}</AppText> : null}
            {preview.emptyWorkouts > 0 ? <AppText style={{ color: p.muted }}>{t("import.preview.empty", { n: preview.emptyWorkouts })}</AppText> : null}
            {preview.warnings.length > 0 ? (
              <>
                <AppText style={{ color: p.muted }}>{t("import.preview.warnings", { n: preview.warnings.length })}</AppText>
                <AppText style={{ color: p.muted }}>
                  {t("import.preview.firstIssue")}
                </AppText>
                <AppText ltr selectable style={{ color: p.muted }}>{preview.warnings[0]!.slice(0, 180)}</AppText>
              </>
            ) : null}
          </Card>

          {preview.newWorkouts > 0 ? (
            <>
              <SectionTitle>{t("import.ex.title")}</SectionTitle>
              <AppText style={{ color: p.muted }}>{t("import.ex.note", { n: titles.length })}</AppText>
              {titles.some((x) => res.rows.find((r) => r.title === x)?.missing.includes("equipment")) ? (
                <Card>
                  <AppText style={{ fontWeight: "600" }}>{t("import.bulk.title", { n: res.rows.filter((r) => r.missing.includes("equipment")).length })}</AppText>
                  <AppText style={{ color: p.muted }}>{t("import.bulk.note")}</AppText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                    {GYM_EQUIPMENT.map((e) => (
                      <Chip key={e} label={t(`equipment.${e}` as StringKey)} onPress={() => setOverrides(applyEquipmentToUnresolved(titles, overrides, e))} />
                    ))}
                  </View>
                </Card>
              ) : null}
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
              {!res.ready ? <InlineStatus kind="info" text={t("import.go.blocked")} /> : null}
              <BigButton hero label={t("import.go", { n: preview.newWorkouts })} disabled={!canImport} onPress={() => void run()} />
            </>
          ) : null}
        </>
      ) : null}

      <ImportBatchHero
        parsed={parsed}
        preview={preview}
        heaviestKg={heaviestKg}
        batches={batches}
        onPickFile={() => void choose()}
        onUndoBatch={(b) => confirmUndo(b.id, b)}
        busy={!!busy}
      />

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
