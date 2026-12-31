import { useLogPalette } from "../theme";
import { useEffect, useState } from "react";
import { useServices } from "../AppContext";
import { favoritesRepo } from "../db/favoritesRepo";
import { Alert, TextInput } from "react-native";
import { parseRirInput } from "../logic/setInput";
import { AppText, Sheet } from "../ui";
import { View } from "react-native";
import { CellInput, MenuSheet } from "../components/LogParts";
import { ExerciseOptionsSheet } from "../components/ExerciseOptionsSheet";
import { formatClock } from "../logic/restTimer";
import { ExercisePicker } from "../components/ExercisePicker";
import { ExerciseReorderModal } from "../components/ExerciseReorderModal";
import { WorkoutHelp } from "../components/WorkoutHelp";
import { exerciseLabels } from "../i18n/format";
import { unitLabel } from "../logic/units";
import { canEditLoadsFor } from "../logic/setRowState";
import { joinSuperset, leaveSuperset } from "../logic/superset";
import { kindOf, kindPatch, SET_KINDS, type SetKind } from "../logic/workoutRows";
import type { WorkoutSession } from "../hooks/useWorkoutSession";

/** Exercise actions, pickers, and exceptional confirmations. */
export function WorkoutSessionSheets({ session }: { session: WorkoutSession }) {
  const {
    reorderOpen, t, busy, reorderSaving, reorderGroups,
    namesBySlot, setReorderOpen, commitReorder, helpOpen, setHelpOpen,
    lang, unit, patch, menuEx, setMenuFor,
    focus, setMachineFor, exState, startReplace, shown,
    setSsFor, ssLabel, applySuperset, askRemove, machineEx,
    machineChoice, chooseMachineStep, kindFor, setKindFor, rows,
    ssFor, replaceWith,
    setPickFor, addOpen, library, loaded, setAddOpen,
    addExerciseToday, programmes, libRef, setLibrary, pickFor,
    replacing, ranked, addRanked, setLoadsOpen, exerciseProps, warmupMenuFor,
  } = session;
  const p = useLogPalette();
  const { db, repos } = useServices();
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  useEffect(() => {
    if (!addOpen && pickFor === null) return;
    let alive = true;
    setFavoriteIds([]);
    void favoritesRepo(db, repos).list().then(data => { if (alive) setFavoriteIds(Object.values(data.exercises)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [db, repos, addOpen, pickFor]);
  const [noteSlot, setNoteSlot] = useState<string | null>(null);
  const kindEx = kindFor ? shown.find(ex => ex.exerciseId === kindFor.exId) : undefined;
  const kindProps = kindEx ? exerciseProps(kindEx, shown.indexOf(kindEx)) : null;
  const kindRow = kindFor ? rows[kindFor.exId]?.find(row => row.key === kindFor.key) : undefined;
  // The ⋮ menu's extra items (logger spec §4): pain / dizziness reporting (moved out of the live card, C10) and the rest switch when
  // rest is off in general. Both call the same handlers as before.
  const menuProps = menuEx ? exerciseProps(menuEx, shown.indexOf(menuEx)) : null;
  const reportPain = menuProps?.card ? () => setTimeout(() => Alert.alert(t("live.report"), undefined, [
    { text: t("live.severePain"), onPress: () => menuProps.onLiveReport("severe_pain") },
    { text: t("live.dizziness"), onPress: () => menuProps.onLiveReport("dizziness") },
    { text: t("common.cancel"), style: "cancel" },
  ]), 150) : null;
  return <>
      <Sheet visible={noteSlot !== null} title={t("workout.menu.notes")} onClose={() => setNoteSlot(null)}>
        <TextInput accessibilityLabel={t("workout.menu.notes")} placeholder={t("workout.notes.placeholder")} multiline
          value={noteSlot ? exState[noteSlot]?.note ?? "" : ""} onChangeText={text => { if (noteSlot) session.saveNote(noteSlot, text); }}
          style={{ minHeight: 120, padding: 16, color: p.text, textAlign: lang === "ar" ? "right" : "left" }} />
      </Sheet>
      <ExerciseReorderModal
        visible={reorderOpen}
        title={t("workout.reorder.title")}
        busy={reorderSaving}
        items={reorderGroups.map(block => ({ id: block.id, name: block.slots.map(slot => namesBySlot.get(slot) ?? slot).join(" + ") }))}
        onCancel={() => setReorderOpen(false)}
        onDone={commitReorder}
      />
      <WorkoutHelp visible={helpOpen} onClose={() => setHelpOpen(false)} />
      <ExerciseOptionsSheet
        visible={menuEx !== undefined}
        title={menuEx ? exerciseLabels(menuEx, lang).primary : ""}
        labels={{ replace: t("workout.menu.replace"), rest: t("workout.opt.rest"), notes: t("workout.menu.notes"), remove: t("workout.menu.remove") }}
        restValue={menuProps ? (menuProps.st.restOff ? t("workout.restOffShort") : formatClock(menuProps.restDurationMs)) : ""}
        noteValue={menuEx && exState[menuEx.slot]?.note ? t("workout.opt.noteAdded") : undefined}
        onClose={() => setMenuFor(null)}
        onReplace={() => menuEx && startReplace(menuEx)}
        onRest={() => menuProps?.onToggleRest()}
        onNotes={() => menuEx && setTimeout(() => setNoteSlot(menuEx.slot), 150)}
        onRemove={() => menuEx && askRemove(menuEx, exerciseLabels(menuEx, lang).primary)}
        loads={menuEx && menuProps && canEditLoadsFor(menuEx) ? (() => { const id = menuEx.exerciseId; return { label: `${t("workout.loads")} · ${unitLabel(menuProps.unitOverride ?? unit, lang)}`, onPress: () => setLoadsOpen(o => ({ ...o, [id]: true })) }; })() : undefined}
        warmups={menuEx ? (() => { const w = warmupMenuFor(menuEx); return w ? { label: t(w.mode === "remove" ? "warm.remove" : "warm.add"), onPress: w.onPress } : undefined; })() : undefined}
        links={menuEx ? [
          ...(shown.length > 1 && !ssLabel[menuEx.slot] ? [{ label: t("workout.menu.superset"), onPress: () => setSsFor(menuEx.slot) }] : []),
          ...(ssLabel[menuEx.slot] ? [{ label: t("workout.menu.supersetLeave"), onPress: () => void applySuperset(leaveSuperset(menuEx.slot)) }] : []),
          ...(reportPain ? [{ label: t("rack.menu.pain"), onPress: reportPain }] : []),
        ] : []}
      />
      <MenuSheet
        visible={machineEx !== undefined}
        title={t("workout.menu.machineSteps")}
        onClose={() => setMachineFor(null)}
        items={machineEx ? ([
          { kind: "pin" as const, step: 2.5 as const, label: t("workout.machine.pin", { step: 2.5 }) },
          { kind: "pin" as const, step: 5 as const, label: t("workout.machine.pin", { step: 5 }) },
          { kind: "plate" as const, step: undefined, label: t("workout.machine.plate") },
        ]).map(choice => ({
          label: choice.label,
          selected: machineChoice?.machineLoadKind === choice.kind && (choice.kind === "plate" || machineChoice?.machinePinStep === choice.step),
          onPress: () => void chooseMachineStep(machineEx, choice.kind, choice.step),
        })) : []}
      />
      <MenuSheet
        visible={kindFor !== null}
        title={t(kindEx?.trackEffort ? "workout.setOptions" : "workout.kind.title")}
        onClose={() => setKindFor(null)}
        items={[...SET_KINDS.map((k: SetKind) => {
          const cur = kindFor ? (rows[kindFor.exId] ?? []).find((r) => r.key === kindFor.key) : undefined;
          const on = cur ? kindOf(cur) === k : false;
          return {
            label: t(`workout.kind.${k}` as never),
            selected: on,
            onPress: () => {
              if (!kindFor || !cur) return;
              patch(kindFor.exId, kindFor.key, kindPatch(k, cur.tags));
            },
          };
        }), ...(kindRow && kindProps ? [
          ...(kindRow.saved ? [{ label: t("workout.untick"), onPress: () => { void kindProps.onUntick(kindRow); } }] : []),
          { label: t("workout.deleteSet"), danger: true, icon: "trash" as const, onPress: () => kindProps.onDelete(kindRow) },
        ] : [])]}
      >
        {kindEx?.trackEffort && kindRow && kindFor ? <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }}>
          <AppText style={{ flex: 1 }}>{t("workout.rir")}</AppText>
          <CellInput a11y={t("workout.rir")} invalid={kindRow.invalidRir} value={kindRow.rir} format={String} parse={parseRirInput}
            onValue={(rir, invalidRir) => patch(kindFor.exId, kindFor.key, { rir, invalidRir })} style={{ flex: 0, width: 80 }} />
        </View> : null}
      </MenuSheet>
      <MenuSheet
        visible={ssFor !== null}
        title={t("workout.superset.pick")}
        onClose={() => setSsFor(null)}
        items={shown
          .filter((e) => e.slot !== ssFor)
          .map((e) => ({
            label: exerciseLabels(e, lang).primary,
            onPress: () => ssFor && void applySuperset(joinSuperset(exState, ssFor, e.slot)),
          }))}
      />
      <ExercisePicker
        visible={addOpen}
        exercises={library}
        ranked={addRanked}
        favoriteIds={favoriteIds}
        similarNote={t("workout.add.similarNote")}
        exclude={[...loaded.slots.map((e) => e.exerciseId), ...Object.values(exState).flatMap((x) => (x.replacedBy ? [x.replacedBy] : []))]}
        onClose={() => setAddOpen(false)}
        onPick={(id) => void addExerciseToday(id)}
        onCreate={async (input) => {
          const id = await programmes.createExercise(input);
          libRef.current = await programmes.listExercises();
          setLibrary(libRef.current);
          return id;
        }}
      />
      <ExercisePicker
        visible={pickFor !== null}
        exercises={library}
        title={replacing ? t("workout.swap.title", { exercise: exerciseLabels(replacing, lang).primary }) : undefined}
        ranked={ranked}
        favoriteIds={favoriteIds}
        favoriteOnlySimilar
        exclude={ranked.length > 0 ? undefined : shown.map((e) => e.exerciseId)}
        onClose={() => setPickFor(null)}
        onPick={(id) => pickFor && void replaceWith(pickFor, id)}
        onCreate={async (input) => {
          const id = await programmes.createExercise(input);
          libRef.current = await programmes.listExercises();
          setLibrary(libRef.current);
          return id;
        }}
      />
  </>;
}
