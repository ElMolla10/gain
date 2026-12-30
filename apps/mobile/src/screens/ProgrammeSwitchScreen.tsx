import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useRef, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Icon } from "../components/Icon";
import { useServices } from "../AppContext";
import { DraftInvalid, SessionInProgress, type LibraryExercise, type ProgrammeInfo } from "../db/programmeRepo";
import { CurrentSplitDelete, SplitWorkoutOpen, type SplitLibrary } from "../db/splitLibraryRepo";
import type { SavedOneOff } from "../db/savedOneOffRepo";
import { useI18n } from "../i18n";
import { exerciseLabels, isolateLtr, isolateParam } from "../i18n/format";
import { ceilingForName } from "../logic/ceilings";
import { GYM_EQUIPMENT } from "../logic/gymInput";
import { markGoalLift } from "../logic/onboarding";
import { countKey } from "../logic/achievementCopy";
import { activeTemplates } from "../buildConfig";
import { TemplateBrowser } from "../components/TemplateBrowser";
import { instantiateTemplate, type Template } from "../logic/templates";
import { useSheetAction } from "../hooks/useSheetAction";
import { MIN_TOUCH, radius, space, type as ty, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, Chip, ErrorState, Field, IconButton, QuietAction, LoadingState, Notice, RadioRow, Screen, SectionTitle, Sheet } from "../ui";
import { chosenStyleOfPlan, previewSets, type TrainingStyle } from "../logic/singleWorkout";

type NameSheet = { kind: "newFolder" } | { kind: "renameFolder"; id: string; name: string } | { kind: "renameSplit"; id: string; name: string } | { kind: "renameOneOff"; id: string; name: string };
type MenuRow = { icon: "edit" | "layers" | "trash" | "plus"; label: string; onPress: () => void; danger?: boolean; selected?: boolean };

/** A chevron that points to the end edge when closed (mirrored in RTL) and down when open. */
function Disclosure({ open, size = 20 }: { open: boolean; size?: number }) {
  const p = usePalette();
  const { direction } = useI18n();
  return (
    <View style={{ transform: [{ rotate: open ? (direction === "rtl" ? "-90deg" : "90deg") : "0deg" }] }}>
      <Icon name="chevron" color={p.muted} size={size} mirror />
    </View>
  );
}

/** Split and folder names can mix Arabic and Latin: each name is isolated so it keeps its own direction and stays readable. */
const Name = ({ text, style }: { text: string; style?: object }) => <AppText style={style}>{isolateParam(text)}</AppText>;

/**
 * Saved splits. New split stays the main action at the top. The current split is pinned under it with its days, a Current badge and Edit.
 * Below, "Your splits": compact rows (name, day count and day names) that open to show the days, Use this split, Edit and a menu with
 * Rename, Duplicate, Delete and Move to folder. Folders are one level, made by the lifter, each a collapsible header that remembers
 * whether it is closed. With no folders the list is plain. Templates and building a split sit in one collapsed section at the bottom.
 * Inspired by athletes is a separate collapsed section, apart from the lifter's own splits and folders. Adding one saves a copy and
 * leaves the current split current.
 * Switching, renaming, duplicating or deleting never removes logged workouts: the split you leave or delete keeps its history.
 */
export function ProgrammeSwitchScreen() {
  const { programmes, splitLibrary, savedOneOffs, repos, onboarding, workout } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const nav = useNavigation<{ goBack: () => void; navigate: (n: "ProgrammeEdit" | "ProgramGenerate" | "Workout" | "OneOffEdit", params?: { programmeId?: string; saveToLibrary?: boolean; dayId?: string; oneOffId?: string }) => void }>();
  const [exerciseLibrary, setExerciseLibrary] = useState<LibraryExercise[]>([]);
  const [openDayId, setOpenDayId] = useState<string | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [reading, setReading] = useState(true);
  const readVersion = useRef(0);
  const operation = useRef(false);
  const focused = useRef(false);
  const [list, setList] = useState<ProgrammeInfo[] | null>(null);
  const [library, setLibrary] = useState<SplitLibrary>({ folders: [], folderOf: {} });
  const [oneOffs, setOneOffs] = useState<SavedOneOff[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [folderMenuFor, setFolderMenuFor] = useState<string | null>(null);
  const [oneOffMenuFor, setOneOffMenuFor] = useState<string | null>(null);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [nameSheet, setNameSheet] = useState<NameSheet | null>(null);
  const [nameText, setNameText] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const request = ++readVersion.current;
    setReadFailed(false);
    setReading(true);
    try {
      const [rows, lib, saved, exercises, open] = await Promise.all([
        programmes.listProgrammes(), splitLibrary.listLibrary(), savedOneOffs.list(),
        programmes.listExercises(), workout.getOpenSession(),
      ]);
      if (request !== readVersion.current) return;
      setList([...rows].sort((a, b) => Number(b.isActive) - Number(a.isActive)));
      setLibrary(lib);
      setOneOffs(saved);
      setExerciseLibrary(exercises);
      setOpenDayId(open?.dayId ?? null);
    } catch {
      if (request === readVersion.current) setReadFailed(true);
    } finally {
      if (request === readVersion.current) setReading(false);
    }
  }, [programmes, splitLibrary, savedOneOffs, workout]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void reload();
    return () => { focused.current = false; readVersion.current++; };
  }, [reload]));

  function begin() {
    if (operation.current || reading || readFailed) return false;
    operation.current = true;
    setBusy(true);
    setMessage(null);
    return true;
  }

  function end() {
    operation.current = false;
    setBusy(false);
  }

  /** Keep the write and its post-write refresh separate so a read failure never asks the user to repeat a completed write. */
  async function act(fn: () => Promise<void>, afterWrite?: () => void) {
    if (!begin()) return;
    try {
      await fn();
      afterWrite?.();
      await reload();
    } catch (e) {
      if (e instanceof CurrentSplitDelete) setMessage(t("split.lib.deleteCurrent"));
      else if (e instanceof SplitWorkoutOpen) setMessage(t("split.lib.deleteOpen"));
      else if (e instanceof SessionInProgress) setMessage(t("split.lib.openWorkout"));
      else setMessage(t("split.lib.error"));
      if (nameSheet) setNameError(t("split.lib.error"));
    } finally {
      end();
    }
  }

  async function run(fn: () => Promise<void>) {
    if (!begin()) return;
    try {
      await fn();
      if (focused.current) nav.goBack();
    } catch (e) {
      if (e instanceof SessionInProgress) setMessage(t("split.lib.openWorkout"));
      else if (e instanceof DraftInvalid) setMessage(t("ob.error"));
      else setMessage(t("split.lib.error"));
    } finally {
      end();
    }
  }

  async function startTemplate(tpl: Template) {
    const [seedKeys, ceilings, lib, goal] = await Promise.all([programmes.seedKeyMap(), repos.getRepCeilingDefaults(), programmes.listExercises(), onboarding.getGoal()]);
    const goalExerciseId = goal?.kind === "lift" ? goal.exerciseId : null;
    const goalKey = goalExerciseId ? (lib.find((e) => e.id === goalExerciseId)?.seedKey ?? null) : null;
    const { draft } = instantiateTemplate(tpl, { byKey: seedKeys }, {
      lang,
      equipment: [...GYM_EQUIPMENT],
      goalLiftKey: goalKey,
      ceilingFor: (key) => ceilingForName(lib.find((e) => e.seedKey === key)?.nameEn ?? key, ceilings),
    });
    await programmes.createProgramme(goalExerciseId ? markGoalLift(draft, goalExerciseId) : draft, { activate: true });
  }

  function openName(sheet: NameSheet) {
    setNameText(sheet.kind === "newFolder" ? "" : sheet.name);
    setNameError(null);
    setNameSheet(sheet);
  }

  async function saveName() {
    if (!nameSheet || operation.current) return;
    const value = nameText.trim();
    if (!value) { setNameError(t("split.lib.nameEmpty")); return; }
    const sheet = nameSheet;
    await act(async () => {
      if (sheet.kind === "newFolder") await splitLibrary.createFolder(value);
      else if (sheet.kind === "renameFolder") await splitLibrary.renameFolder(sheet.id, value);
      else if (sheet.kind === "renameOneOff") await savedOneOffs.rename(sheet.id, value);
      else await splitLibrary.renameSplit(sheet.id, value);
    }, () => setNameSheet(null));
  }

  function confirmDeleteSplit(g: ProgrammeInfo) {
    if (g.isActive) { setMessage(t("split.lib.deleteCurrent")); return; }
    Alert.alert(t("split.lib.deleteTitle", { name: g.name }), t("split.lib.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("split.lib.delete"), style: "destructive", onPress: () => void act(() => splitLibrary.deleteSplit(g.programmeId)) },
    ]);
  }

  function confirmDeleteFolder(id: string, name: string) {
    Alert.alert(t("split.lib.deleteFolderTitle", { name }), t("split.lib.deleteFolderBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("split.lib.deleteFolder"), style: "destructive", onPress: () => void act(() => splitLibrary.deleteFolder(id)) },
    ]);
  }

  const daysLabel = (n: number) => t(countKey(n, lang, "split.lib.days.one", "split.lib.days.few"), { n });
  const splitsLabel = (n: number) => t(countKey(n, lang, "split.lib.splits.one", "split.lib.splits.few"), { n });
  const oneOffsLabel = (n: number) => t(countKey(n, lang, "single.oneOffs.one", "single.oneOffs.few"), { n });
  const dayLine = (g: ProgrammeInfo) => [daysLabel(g.days), g.dayNames.map(isolateParam).join(" · ")].filter(Boolean).join(" · ");
  const folderCountLabel = (splits: number, workouts: number) => {
    if (workouts && splits) return `${splitsLabel(splits)} · ${oneOffsLabel(workouts)}`;
    if (workouts) return oneOffsLabel(workouts);
    return splitsLabel(splits);
  };

  async function setSavedStyle(row: SavedOneOff, style: TrainingStyle) {
    // Re-selecting the current style must not reset manually edited sets or reps.
    if (chosenStyleOfPlan(row.plan) === style) return;
    await act(async () => { await savedOneOffs.setTrainingStyle(row.id, style); });
  }

  async function startSavedOneOff(row: SavedOneOff) {
    if (!begin()) return;
    try {
      const open = await workout.getOpenSession();
      if (open) {
        setOpenDayId(open.dayId);
        if (focused.current) nav.navigate("Workout", { dayId: open.dayId });
        return;
      }
      const gymId = await repos.getActiveGymId();
      if (!gymId) {
        setMessage(t("single.noGym"));
        return;
      }
      const started = await workout.startSingleWorkout(gymId, row.plan, row.id);
      if (focused.current) nav.navigate("Workout", { dayId: started.dayId });
    } catch {
      setMessage(t("single.startFailed"));
    } finally {
      end();
    }
  }

  function confirmDeleteOneOff(row: SavedOneOff) {
    Alert.alert(t("single.deleteOneOffTitle", { name: row.name }), t("single.deleteOneOffBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("split.lib.delete"), style: "destructive", onPress: () => void act(() => savedOneOffs.remove(row.id)) },
    ]);
  }

  if (readFailed) return <ErrorState title={t("split.lib.readFailed")} retryLabel={t("data.retry")} onRetry={() => void reload()} />;
  if (list === null || (reading && !busy)) return <LoadingState />;
  const current = list.find((g) => g.isActive) ?? null;
  const others = list.filter((g) => !g.isActive);
  const unfiled = others.filter((g) => !library.folderOf[g.programmeId]);

  const splitRow = (g: ProgrammeInfo, inFolder: boolean) => {
    const open = expanded === g.programmeId;
    return (
      <View key={g.programmeId} style={{ borderTopWidth: 1, borderColor: p.border, gap: space.sm, paddingVertical: space.md, ...(inFolder ? { marginStart: space.md } : {}) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open, disabled: busy }}
            disabled={busy}
            accessibilityLabel={isolateParam(g.name) + ", " + dayLine(g)}
            onPress={() => setExpanded(open ? null : g.programmeId)}
            style={{ flex: 1, minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", gap: space.sm }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Name text={g.name} style={{ fontSize: ty.section, fontWeight: "600" }} />
              <AppText style={{ color: p.muted, fontSize: ty.label }}>{dayLine(g)}</AppText>
            </View>
            <Disclosure open={open} size={22} />
          </Pressable>
          <IconButton icon="more" label={t("split.lib.more", { name: g.name })} disabled={busy} onPress={() => setMenuFor(g.programmeId)} />
        </View>
        {open ? (
          <View style={{ gap: space.sm }}>
            <BigButton variant="secondary" label={t("prog.switch.use")} disabled={busy} onPress={() => void run(() => programmes.setActiveProgramme(g.programmeId))} />
            <BigButton variant="secondary" icon="edit" label={t("split.lib.edit")} disabled={busy} onPress={() => nav.navigate("ProgrammeEdit", { programmeId: g.programmeId })} />
          </View>
        ) : null}
      </View>
    );
  };

  const menuSplit = list.find((g) => g.programmeId === menuFor) ?? null;
  const folderSplit = list.find((g) => g.programmeId === moveFor) ?? null;
  const menuFolder = library.folders.find((f) => f.id === folderMenuFor) ?? null;
  const menuOneOff = oneOffs.find((row) => row.id === oneOffMenuFor) ?? null;
  const unfiledOneOffs = oneOffs.filter((row) => !row.folderId);

  const oneOffRow = (row: SavedOneOff, inFolder: boolean) => {
    const open = expanded === row.id;
    const line = [t("single.oneOff"), t("today.exercises", { n: row.plan.exercises.length })].join(" · ");
    return (
      <View key={row.id} style={{ borderTopWidth: 1, borderColor: p.border, gap: space.sm, paddingVertical: space.md, ...(inFolder ? { marginStart: space.md } : {}) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open, disabled: busy }}
            disabled={busy}
            accessibilityLabel={isolateParam(row.name) + ", " + t("single.oneOff")}
            onPress={() => setExpanded(open ? null : row.id)}
            style={{ flex: 1, minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", gap: space.sm }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Name text={row.name} style={{ fontSize: ty.section, fontWeight: "600" }} />
              <AppText style={{ color: p.muted, fontSize: ty.label }}>{line}</AppText>
            </View>
            <Disclosure open={open} size={22} />
          </Pressable>
          <IconButton icon="more" label={t("split.lib.more", { name: row.name })} disabled={busy} onPress={() => setOneOffMenuFor(row.id)} />
        </View>
        {open ? (
          <View style={{ gap: space.sm }}>
            {row.plan.tired ? <AppText style={{ color: p.muted }}>{t("single.preview.tired")}</AppText> : null}
            {row.plan.exercises.map(ex => {
              const exercise = exerciseLibrary.find(e => e.id === ex.exerciseId);
              return (
                <View key={ex.exerciseId} style={{ gap: space.xs, borderTopWidth: 1, borderColor: p.border, paddingTop: space.sm }}>
                  <AppText style={{ fontWeight: "600" }}>{exercise ? exerciseLabels(exercise, lang).primary : t("split.lib.exerciseUnavailable")}</AppText>
                  <AppText style={{ color: p.muted, fontSize: ty.label, fontVariant: ["tabular-nums"] }}>
                    {isolateLtr(`${previewSets(ex.sets, row.plan.tired)} × ${ex.repMin}–${ex.repMax}`)}
                  </AppText>
                </View>
              );
            })}
            <AppText style={{ fontWeight: "600" }}>{t("single.workoutSettings")}</AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
              <Chip radio label={t("single.style.volume")} selected={chosenStyleOfPlan(row.plan) === "volume"} disabled={busy} onPress={() => void setSavedStyle(row, "volume")} />
              <Chip radio label={t("single.style.intensity")} selected={chosenStyleOfPlan(row.plan) === "intensity"} disabled={busy} onPress={() => void setSavedStyle(row, "intensity")} />
            </View>
            <BigButton variant="secondary" label={openDayId ? t("today.resume") : t("single.startSaved")} disabled={busy} onPress={() => void startSavedOneOff(row)} />
            <BigButton variant="secondary" icon="edit" label={t("single.editSaved")} disabled={busy} onPress={() => nav.navigate("OneOffEdit", { oneOffId: row.id })} />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Screen>
      <BigButton icon="plus" label={t("prog.split.new")} disabled={busy} onPress={() => nav.navigate("ProgrammeEdit", { saveToLibrary: true })} />
      {message ? <Notice kind="warn">{message}</Notice> : null}

      {current ? (
        <View style={{ gap: space.sm, paddingVertical: space.md, borderBottomWidth: 1, borderColor: p.border }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.sm }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Name text={current.name} style={{ fontSize: ty.section, fontWeight: "600" }} />
              <AppText style={{ color: p.muted, fontSize: ty.label }}>{daysLabel(current.days)}</AppText>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 24, flexShrink: 1, flexWrap: "wrap" }}>
              <Icon name="check" color={p.accent} size={16} />
              <AppText style={{ color: p.accent, fontWeight: "600" }}>{t("prog.current")}</AppText>
            </View>
            <IconButton icon="more" label={t("split.lib.more", { name: current.name })} disabled={busy} onPress={() => setMenuFor(current.programmeId)} />
          </View>
          {current.dayNames.map((day, i) => <Name key={i} text={day} />)}
          <BigButton variant="secondary" icon="edit" label={t("split.lib.edit")} disabled={busy} onPress={() => nav.navigate("ProgrammeEdit", { programmeId: current.programmeId })} />
        </View>
      ) : null}

      <SectionTitle
        action={!busy ? <QuietAction icon="plus" label={t("split.lib.newFolder")} onPress={() => openName({ kind: "newFolder" })} /> : undefined}
      >{t("prog.switch.mine")}</SectionTitle>
      {!list.length && !oneOffs.length && !library.folders.length && !message ? <AppText>{t("prog.split.empty")}</AppText> : null}

      {unfiled.map((g) => splitRow(g, false))}
      {unfiledOneOffs.map((row) => oneOffRow(row, false))}

      {library.folders.map((f) => {
        const inside = others.filter((g) => library.folderOf[g.programmeId] === f.id);
        const insideOneOffs = oneOffs.filter((row) => row.folderId === f.id);
        const open = !f.collapsed;
        return (
          <View key={f.id} style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderColor: p.border }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open, disabled: busy }}
                disabled={busy}
                accessibilityLabel={isolateParam(f.name) + ", " + folderCountLabel(inside.length, insideOneOffs.length)}
                onPress={() => void act(() => splitLibrary.setFolderCollapsed(f.id, open))}
                style={({ pressed }) => ({ flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm, backgroundColor: pressed ? p.raised : "transparent" })}
              >
                <Icon name="layers" color={p.accent} size={22} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Name text={f.name} style={{ fontWeight: "600" }} />
                  <AppText style={{ color: p.muted, fontSize: ty.label }}>{folderCountLabel(inside.length, insideOneOffs.length)}</AppText>
                </View>
                <Disclosure open={open} />
              </Pressable>
              <IconButton icon="more" label={t("split.lib.folderActions", { name: f.name })} disabled={busy} onPress={() => setFolderMenuFor(f.id)} />
            </View>
            {open ? (
              inside.length || insideOneOffs.length ? (
                <>
                  {inside.map((g) => splitRow(g, true))}
                  {insideOneOffs.map((row) => oneOffRow(row, true))}
                </>
              ) : (
                <AppText style={{ color: p.muted, marginStart: space.md }}>{t("split.lib.folderEmpty")}</AppText>
              )
            ) : null}
          </View>
        );
      })}

      <QuietAction label={t("split.lib.templatesBuild")} expanded={moreOpen} onPress={() => setMoreOpen(!moreOpen)} />
      {moreOpen ? (
        <View style={{ gap: space.sm }}>
          <BigButton variant="secondary" label={t("split.lib.build")} disabled={busy} onPress={() => nav.navigate("ProgramGenerate")} />
          <SectionTitle>{t("prog.switch.templates")}</SectionTitle>
          <AppText style={{ color: p.muted }}>{t("ob.programme.unreviewed")}</AppText>
          <TemplateBrowser templates={activeTemplates()} showDaysFilter actionLabel={() => t("prog.switch.startTemplate")} disabled={busy} onPick={(tpl) => void run(() => startTemplate(tpl))} />
        </View>
      ) : null}

      <ArDraftNote />

      {/* Split menu: Rename, Duplicate, Delete, Move to folder. */}
      <MenuSheet
        visible={!!menuSplit}
        title={menuSplit ? isolateParam(menuSplit.name) : ""}
        onClose={() => setMenuFor(null)}
        rows={menuSplit ? [
          { icon: "edit", label: t("split.lib.rename"), onPress: () => openName({ kind: "renameSplit", id: menuSplit.programmeId, name: menuSplit.name }) },
          { icon: "plus", label: t("split.lib.duplicate"), onPress: () => void act(async () => { await splitLibrary.duplicateSplit(menuSplit.programmeId, (name, n) => (n === 1 ? t("split.lib.copy") : t("split.lib.copyN", { n })).replace("{name}", name)); }) },
          { icon: "layers", label: t("split.lib.move"), onPress: () => setMoveFor(menuSplit.programmeId) },
          { icon: "trash", label: t("split.lib.delete"), danger: true, onPress: () => confirmDeleteSplit(menuSplit) },
        ] : []}
      />

      <MenuSheet
        visible={!!menuOneOff}
        title={menuOneOff ? isolateParam(menuOneOff.name) : ""}
        onClose={() => setOneOffMenuFor(null)}
        rows={menuOneOff ? [
          { icon: "edit", label: t("single.editSaved"), onPress: () => nav.navigate("OneOffEdit", { oneOffId: menuOneOff.id }) },
          { icon: "edit", label: t("split.lib.rename"), onPress: () => openName({ kind: "renameOneOff", id: menuOneOff.id, name: menuOneOff.name }) },
          { icon: "trash", label: t("split.lib.delete"), danger: true, onPress: () => confirmDeleteOneOff(menuOneOff) },
        ] : []}
      />

      {/* Folder menu: rename or delete the folder (its splits stay). */}
      <MenuSheet
        visible={!!menuFolder}
        title={menuFolder ? isolateParam(menuFolder.name) : ""}
        onClose={() => setFolderMenuFor(null)}
        rows={menuFolder ? [
          { icon: "edit", label: t("split.lib.renameFolder"), onPress: () => openName({ kind: "renameFolder", id: menuFolder.id, name: menuFolder.name }) },
          { icon: "trash", label: t("split.lib.deleteFolder"), danger: true, onPress: () => confirmDeleteFolder(menuFolder.id, menuFolder.name) },
        ] : []}
      />

      {/* Move to folder: pick a folder or take the split out of every folder. */}
      <Sheet visible={!!folderSplit} title={t("split.lib.move")} onClose={() => setMoveFor(null)}>
        {folderSplit ? (
          <View style={{ gap: space.sm }}>
            <RadioRow label={t("split.lib.noFolder")} selected={!library.folderOf[folderSplit.programmeId]} onPress={() => { const id = folderSplit.programmeId; setMoveFor(null); void act(() => splitLibrary.moveSplitToFolder(id, null)); }} />
            {library.folders.map((f) => (
              <RadioRow key={f.id} label={isolateParam(f.name)} selected={library.folderOf[folderSplit.programmeId] === f.id} onPress={() => { const id = folderSplit.programmeId; setMoveFor(null); void act(() => splitLibrary.moveSplitToFolder(id, f.id)); }} />
            ))}
            <QuietAction icon="plus" label={t("split.lib.newFolder")} onPress={() => { setMoveFor(null); openName({ kind: "newFolder" }); }} />
          </View>
        ) : null}
      </Sheet>

      {/* Name sheet: new folder, rename folder, rename split. */}
      <Sheet visible={!!nameSheet} title={t(nameSheet?.kind === "renameFolder" ? "split.lib.renameFolder" : nameSheet?.kind === "renameSplit" ? "split.lib.renameSplit" : nameSheet?.kind === "renameOneOff" ? "single.renameOneOff" : "split.lib.newFolder")} onClose={() => { if (!operation.current) setNameSheet(null); }}>
        <Field
          wrap
          label={t(nameSheet?.kind === "renameSplit" ? "split.lib.splitName" : nameSheet?.kind === "renameOneOff" ? "single.oneOffName" : "split.lib.folderName")}
          value={nameText}
          onChangeText={(v) => { if (!operation.current) { setNameText(v); setNameError(null); } }}
          placeholder={nameSheet?.kind === "renameSplit" ? undefined : t("split.lib.folderPlaceholder")}
          error={nameError ?? undefined}
        />
        <BigButton label={t(nameSheet?.kind === "newFolder" ? "split.lib.create" : "common.save")} loading={busy} onPress={() => void saveName()} />
      </Sheet>
    </Screen>
  );
}

/** A small bottom sheet of actions. Each row runs only after the sheet has left the screen, so alerts and other sheets can follow. */
function MenuSheet({ visible, title, onClose, rows }: { visible: boolean; title: string; onClose: () => void; rows: MenuRow[] }) {
  const p = usePalette();
  const action = useSheetAction(visible, onClose);
  return (
    <Sheet visible={visible} title={title} onClose={onClose} onDismiss={action.onDismiss}>
      <View style={{ gap: 2 }}>
        {rows.map((r) => (
          <Pressable
            key={r.label}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={() => action.dismissThen(r.onPress)}
            style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, borderRadius: radius.card, backgroundColor: pressed ? p.raised : "transparent" })}
          >
            <Icon name={r.icon} color={r.danger ? p.danger : p.accent} size={22} />
            <AppText style={{ flex: 1, fontSize: 17, fontWeight: "600", color: r.danger ? p.danger : p.text }}>{r.label}</AppText>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}
