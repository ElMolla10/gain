import type { EquipmentType } from "@gain/engine";
import { useFocusEffect, useNavigation, usePreventRemove, useRoute, type NavigationAction } from "@react-navigation/native";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { useServices } from "../AppContext";
import { ExercisePicker } from "../components/ExercisePicker";
import { ExerciseReorderModal } from "../components/ExerciseReorderModal";
import type { LibraryExercise } from "../db/programmeRepo";
import type { SavedOneOff } from "../db/savedOneOffRepo";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import {
  addOneOffExercise,
  removeOneOffExercise,
  reorderOneOffExercises,
  sameSingleWorkoutStructure,
  setOneOffSets,
  swapOneOffExercise,
  type SingleWorkoutPlan,
} from "../logic/singleWorkout";
import { rankSimilarExercises } from "../logic/substitutions";
import { space, type as ty, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, Card, IconButton, LoadingState, Notice, QuietAction, Screen, Stepper } from "../ui";

/**
 * Edit a saved one-off before it is started. Changes stay on that saved workout.
 * Nothing here starts a session, writes history, or changes the current split.
 */
export function OneOffEditScreen() {
  const { programmes, savedOneOffs, repos } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const nav = useNavigation<{ goBack: () => void; dispatch: (action: NavigationAction) => void }>();
  const params = (useRoute().params ?? {}) as { oneOffId?: string };
  const [row, setRow] = useState<SavedOneOff | null>(null);
  const [plan, setPlan] = useState<SingleWorkoutPlan | null>(null);
  const [initial, setInitial] = useState<SingleWorkoutPlan | null>(null);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [gymEquipment, setGymEquipment] = useState<EquipmentType[]>([]);
  const [pick, setPick] = useState<"add" | { swap: number } | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const saved = useRef(false);

  const load = useCallback(async () => {
    const [lib, got, gymId] = await Promise.all([
      programmes.listExercises(),
      params.oneOffId ? savedOneOffs.get(params.oneOffId) : Promise.resolve(null),
      repos.getActiveGymId(),
    ]);
    setLibrary(lib);
    setGymEquipment(gymId ? (await repos.loadGymFingerprint(gymId)).loads.map((l) => l.equipment) : []);
    setRow((cur) => cur ?? got);
    if (got) {
      setPlan((cur) => cur ?? got.plan);
      setInitial((cur) => cur ?? got.plan);
    }
    setReady(true);
  }, [programmes, savedOneOffs, repos, params.oneOffId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const dirty = !!(plan && initial && !sameSingleWorkoutStructure(plan, initial));
  usePreventRemove(dirty, ({ data }) => {
    if (saved.current) return nav.dispatch(data.action);
    Alert.alert(t("prog.discard.title"), t("single.editDiscard"), [
      { text: t("prog.discard.keep"), style: "cancel" },
      { text: t("prog.discard.ok"), style: "destructive", onPress: () => nav.dispatch(data.action) },
    ]);
  });

  const nameOf = (id: string) => {
    const ex = library.find((e) => e.id === id);
    return ex ? exerciseLabels(ex, lang).primary : id;
  };

  const taken = plan?.exercises.map((e) => e.exerciseId) ?? [];
  const swapping = pick && pick !== "add" && plan ? plan.exercises[pick.swap] : undefined;
  const swappingLib = swapping ? library.find((e) => e.id === swapping.exerciseId) : undefined;
  const ranked = useMemo(() => {
    if (!swappingLib) return undefined;
    return rankSimilarExercises({
      current: swappingLib,
      library,
      gymEquipment,
      exclude: taken,
    });
  }, [swappingLib, library, gymEquipment, plan]);

  async function save() {
    if (!row || !plan || busy) return;
    if (plan.exercises.length === 0) {
      setMessage(t("single.editEmpty"));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await savedOneOffs.updatePlan(row.id, plan);
      saved.current = true;
      setInitial(plan);
      nav.goBack();
    } catch {
      setMessage(t("single.editFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <LoadingState />;
  if (!row || !plan) {
    return (
      <Screen>
        <Notice kind="error">{t("single.editMissing")}</Notice>
      </Screen>
    );
  }

  return (
    <Screen footer={<BigButton label={t("single.editSave")} disabled={busy} onPress={() => void save()} />}>
      <AppText style={{ color: p.muted }}>{t("single.oneOff")}</AppText>
      <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>
        {row.name}
      </AppText>
      {message ? <Notice kind="error">{message}</Notice> : null}
      {plan.exercises.length > 1 ? <BigButton variant="secondary" label={t("prog.reorder.button")} onPress={() => setReorderOpen(true)} /> : null}
      {plan.exercises.map((ex, i) => (
        <Card key={`${ex.exerciseId}:${i}`} style={{ gap: space.sm }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <AppText style={{ flex: 1, fontWeight: "600" }}>{nameOf(ex.exerciseId)}</AppText>
            <IconButton
              icon="trash"
              color={p.danger}
              label={t("prog.ex.removeButton", { exercise: nameOf(ex.exerciseId) })}
              disabled={plan.exercises.length <= 1}
              onPress={() => setPlan(removeOneOffExercise(plan, i))}
            />
          </View>
          <Stepper label={t("prog.ex.sets")} value={ex.sets} min={1} max={12} onChange={(n) => setPlan(setOneOffSets(plan, i, n))} />
          <AppText style={{ color: p.muted, fontSize: ty.label, fontVariant: ["tabular-nums"] }}>
            {ex.repMin}–{ex.repMax}
          </AppText>
          <QuietAction label={t("single.editSwap")} onPress={() => setPick({ swap: i })} />
        </Card>
      ))}
      <QuietAction label={t("prog.ex.add")} onPress={() => setPick("add")} />
      <ArDraftNote />
      <ExercisePicker
        visible={pick !== null}
        exercises={library}
        exclude={taken}
        title={pick === "add" ? t("prog.ex.add") : t("single.editSwap")}
        ranked={ranked}
        onClose={() => setPick(null)}
        onPick={(id) => {
          if (pick === "add") setPlan(addOneOffExercise(plan, id));
          else if (pick) setPlan(swapOneOffExercise(plan, pick.swap, id));
          setPick(null);
        }}
        onCreate={async (input) => programmes.createExercise(input)}
      />
      <ExerciseReorderModal
        visible={reorderOpen}
        items={plan.exercises.map((e) => ({ id: e.exerciseId, name: nameOf(e.exerciseId) }))}
        onCancel={() => setReorderOpen(false)}
        onDone={(ids) => {
          setPlan(reorderOneOffExercises(plan, ids));
          setReorderOpen(false);
        }}
      />
    </Screen>
  );
}
