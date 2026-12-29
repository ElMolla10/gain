import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { GymLoadSpec, SetupType } from "@gain/engine";
import React, { useCallback, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import { buildLoads, emptyLoadsForm, formFromSpec, loadsSummaryText, specValues, type LoadsForm, type LoadsMode, type LoadsProblem } from "../logic/exerciseLoads";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, EmptyState, ErrorState, Field, InlineStatus, LoadingState, QuietAction, Screen } from "../ui";
import { SelectRow } from "../components/SettingsRows";
import { previewTokens } from "../logic/loadsPreview";
import { RackEquipmentPresets } from "../components/loads/RackEquipmentPresets";
import { IronRackVisualizer } from "../components/loads/IronRackVisualizer";

interface Loaded {
  nameEn: string;
  nameAr: string;
  equipment: GymLoadSpec["equipment"];
  spec: GymLoadSpec | null;
}

/**
 * Per-exercise loadable weights: a step grid (machine stack, barbell plates) or a list (dumbbells). Numbers are typed in the lifter's unit
 * (kg or lb) and stored in kilograms. "Standard steps" = nothing set: the gym's grid for the equipment applies, as before.
 */
export function ExerciseLoadsScreen() {
  const { repos, programmes, db } = useServices();
  const { t, lang, unit, unitText } = useI18n();
  const p = usePalette();
  const params = useRoute().params as { exerciseId: string; gymId?: string; setup?: SetupType };
  const exerciseId = params.exerciseId;
  const gymId = params.gymId;
  const setup = params.setup;
  const [data, setData] = useState<Loaded | null | "none">(null);
  const [form, setForm] = useState<LoadsForm>(emptyLoadsForm());
  const [problems, setProblems] = useState<LoadsProblem[]>([]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const writing = useRef(false);
  const readVersion = useRef(0);
  const { fontScale } = useWindowDimensions();
  const [selectedRung, setSelectedRung] = useState<number | null>(null);

  const load = useCallback(async () => {
    const version = ++readVersion.current;
    try {
      const cur = await repos.getExerciseLoads(exerciseId);
      const row = await db.get<{ name_en: string; name_ar: string }>("SELECT name_en, name_ar FROM exercise WHERE id = ? AND deleted_at IS NULL", [exerciseId]);
      if (version !== readVersion.current) return;
      if (!cur || !row) { setData("none"); setReadFailed(false); return; }
      const spec = gymId && setup ? await repos.getLineLoads(exerciseId, gymId, setup) : cur.spec;
      if (version !== readVersion.current) return;
      setData({ nameEn: row.name_en, nameAr: row.name_ar, equipment: cur.equipment, spec });
      setForm(formFromSpec(spec, unit));
      setSelectedRung(null);
      setReadFailed(false);
    } catch {
      if (version === readVersion.current) setReadFailed(true);
    }
  }, [repos, db, exerciseId, gymId, setup, unit]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { readVersion.current++; };
  }, [load]));

  if (readFailed) return <ErrorState title={t("loads.readFailed")} retryLabel={t("loads.retry")} onRetry={() => void load()} />;
  if (data === null) return <LoadingState />;
  if (data === "none") return <EmptyState icon="progress" title={t("empty.noSets")} body={t("trend.noPoints")} />;

  const set = (patch: Partial<LoadsForm>) => {
    if (writing.current) return;
    setSaveFailed(false);
    setSelectedRung(null);
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
    setProblems([]);
  };
  const problemText = (code: LoadsProblem["code"]): string | undefined => {
    const pr = problems.find((x) => x.code === code);
    return pr ? t(`loads.problem.${code}` as never, { bad: (pr.detail ?? []).join(" ") }) : undefined;
  };
  const save = async (clear: boolean) => {
    if (writing.current) return;
    const f = clear ? emptyLoadsForm() : form;
    const built = buildLoads(f, data.equipment, unit, specValues(data.spec));
    if (built.problems.length > 0) return setProblems(built.problems);
    writing.current = true;
    setBusy(true);
    setSaved(false);
    setSaveFailed(false);
    try {
      if (gymId && setup) await programmes.setLineLoads(exerciseId, gymId, setup, built.spec);
      else await programmes.setExerciseLoads(exerciseId, built.spec);
      setSaved(true);
      await load();
    } catch {
      setSaveFailed(true);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  const modes: LoadsMode[] = ["default", "step", "list"];
  const preview = previewTokens(form);
  const names = exerciseLabels({ nameEn: data.nameEn, nameAr: data.nameAr }, lang);
  const equipment = t(`equipment.${data.equipment}` as never);
  const state = data.spec ? t("loads.state.own", { what: loadsSummaryText(data.spec, unit, unitText, t as never) }) : t("loads.state.default", { equipment });

  const footer = <View style={{ gap: space.sm }}>
    {saved ? <InlineStatus kind="success" text={t("loads.saved")} /> : null}
    {saveFailed ? <InlineStatus kind="error" text={t("loads.saveFailed")} /> : null}
    <BigButton hero label={t("loads.save")} onPress={() => void save(false)} loading={busy} />
    {data.spec ? <View style={{ alignItems: "center" }}><QuietAction label={t("loads.reset")} onPress={() => { if (!busy) void save(true); }} /></View> : null}
  </View>;

  return (
    <Screen footer={footer} footerInline={fontScale > 1.3}>
      {/* Short native title ("Available weights"); the exercise is a 20/26 heading here (N-2). */}
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{names.primary}</AppText>
      <View style={{ gap: space.xs, borderBottomWidth: 1, borderColor: p.border, paddingBottom: space.md }}>
        <AppText style={{ fontWeight: "600" }}>{state}</AppText>
        <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("loads.intro")}</AppText>
        <AppText style={{ color: p.muted, fontSize: ty.label }}>{t(gymId ? "loads.scope.line" : "loads.scope")}</AppText>
      </View>
      <View style={{ gap: space.md }}>
        <RackEquipmentPresets
          equipment={data.equipment}
          unit={unit}
          onApplyPreset={(preset) => {
            if (writing.current) return;
            set(preset);
            if (preset.mode === "step" && preset.minText) {
              const n = parseFloat(preset.minText);
              if (!isNaN(n)) setSelectedRung(n);
            }
          }}
        />

        {/* One choice of three: a segmented control, not chips (P-5 / S-9). */}
        <SelectRow label={t("loads.mode")} value={form.mode} options={modes.map((m) => ({ value: m, label: t(`loads.mode.${m}` as never) }))} onChange={(m) => set({ mode: m })} />
        {form.mode === "step" ? (
          <View style={{ gap: space.md }}>
            <Field label={t("loads.step", { unit: unitText })} hint={t("loads.step.hint")} value={form.stepText} onChangeText={(s) => set({ stepText: s })} numeric error={problemText("step_missing") ?? problemText("step_bad")} />
            <Field label={t("loads.min", { unit: unitText })} hint={t("loads.min.hint")} value={form.minText} onChangeText={(s) => set({ minText: s })} numeric error={problemText("min_bad")} />
            <Field label={t("loads.max", { unit: unitText })} value={form.maxText} onChangeText={(s) => set({ maxText: s })} numeric error={problemText("max_bad") ?? problemText("range_bad") ?? problemText("too_many_rungs")} />
          </View>
        ) : null}
        {form.mode === "list" ? (
          <Field label={t("loads.list", { unit: unitText })} hint={t("loads.list.hint")} value={form.listText} onChangeText={(s) => set({ listText: s })} keyboardType="numbers-and-punctuation" error={problemText("list_empty") ?? problemText("list_invalid") ?? problemText("list_zero") ?? problemText("too_many_rungs")} />
        ) : null}

        {/* 10x The Iron Rack Visualizer */}
        <View style={{ direction: "ltr" }}>
          <IronRackVisualizer
            values={preview.values}
            invalid={preview.invalid}
            more={preview.more}
            unit={unit}
            equipment={data.equipment}
            selectedLoad={selectedRung !== null && preview.values.includes(selectedRung) ? selectedRung : null}
            onSelectLoad={setSelectedRung}
          />
        </View>

      </View>
    </Screen>
  );
}
