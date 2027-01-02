import { usePrivateEdition } from "../edition/edition";
import { EditionArt } from "../edition/art";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useServices } from "../AppContext";
import { Icon } from "../components/Icon";
import { favoritesRepo, type FavoriteDay } from "../db/favoritesRepo";
import type { LibraryExercise } from "../db/programmeRepo";
import type { SavedOneOff } from "../db/savedOneOffRepo";
import { useI18n } from "../i18n";
import { exerciseLabels, normalizeSearch } from "../i18n/format";
import { buildSearchIndex, searchExercises, PICKER_PAGE } from "../logic/exerciseSearch";
import { EXERCISE_FAVORITE_GROUPS, EXERCISE_FAVORITES, WORKOUT_FAVORITE_GROUPS, WORKOUT_FAVORITES, matchesFavoriteMuscle, type ExerciseFavorite, type Favorites, type WorkoutFavorite, type WorkoutSource } from "../logic/favorites";
import { previewSets } from "../logic/singleWorkout";
import { space, usePalette } from "../theme";
import { AppText, BigButton, Chip, ErrorState, Field, ListRow, LoadingState, Notice, Screen, SectionTitle, Sheet } from "../ui";

type Slot = { kind: "workout"; id: WorkoutFavorite } | { kind: "exercise"; id: ExerciseFavorite };
type Snapshot = { favorites: Favorites; days: FavoriteDay[]; saved: SavedOneOff[]; library: LibraryExercise[]; open: boolean };
type Choice = { slot: Slot; choosing: boolean };

export function FavoritesScreen() {
  const { db, repos, programmes, savedOneOffs, workout } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  const nav = useNavigation<{ navigate: (name: "Workout", params: { dayId: string }) => void }>();
  const repo = useMemo(() => favoritesRepo(db, repos), [db, repos]);
  const [section, setSection] = useState<"workout" | "exercise">("workout");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PICKER_PAGE);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const focused = useRef(false);
  const readId = useRef(0);

  const load = useCallback(async () => {
    const request = ++readId.current;
    try {
      const favorites = await repo.list();
      const pinned = Object.values(favorites.workouts).filter(v => v.kind === "day").map(v => v.id);
      const [days, saved, library, open] = await Promise.all([repo.days(pinned), savedOneOffs.list(), programmes.listExercises(), workout.getOpenSession()]);
      if (focused.current && request === readId.current) {
        setSnapshot({ favorites, days, saved, library, open: !!open });
        setFailed(false);
      }
    } catch { if (focused.current && request === readId.current) setFailed(true); }
  }, [repo, savedOneOffs, programmes, workout]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    setFailed(false);
    setSnapshot(null);
    void load();
    return () => { focused.current = false; ++readId.current; };
  }, [load, attempt]));

  const live = snapshot;
  const byExercise = useMemo(() => new Map(live?.library.map(e => [e.id, e]) ?? []), [live]);
  const index = useMemo(() => buildSearchIndex(live?.library ?? []), [live]);
  const slotTitle = (slot: Slot) => slot.kind === "workout" ? t(`fav.workout.${slot.id}`) : t(`fav.muscle.${slot.id}`);
  const source = (slot: Slot) => slot.kind === "workout" ? live?.favorites.workouts[slot.id] : live?.favorites.exercises[slot.id];
  function workoutInfo(value: WorkoutSource | undefined): { name: string; note: string } | null {
    if (!value || !live) return null;
    if (value.kind === "oneOff") {
      const saved = live.saved.find(s => s.id === value.id);
      if (!saved) return null;
      return { name: saved.name, note: `${t("today.exercises", { n: saved.plan.exercises.length })} · ${t("today.sets", { n: saved.plan.exercises.reduce((n, e) => n + previewSets(e.sets, saved.plan.tired), 0) })}` };
    }
    const day = live.days.find(d => d.id === value.id);
    return day ? { name: day.name, note: [day.programmeName, t("today.exercises", { n: day.exercises }), t("today.sets", { n: day.sets }), day.latest ? "" : t("fav.oldVersion")].filter(Boolean).join(" · ") } : null;
  }
  function details(slot: Slot) {
    if (slot.kind === "workout") return workoutInfo(live?.favorites.workouts[slot.id]);
    const id = live?.favorites.exercises[slot.id];
    const ex = id ? byExercise.get(id) : undefined;
    return ex ? { name: exerciseLabels(ex, lang).primary, note: exerciseLabels(ex, lang).secondary ?? "" } : null;
  }
  function openChoice(slot: Slot) {
    if (operation.current) return;
    setMessage(null); setQuery(""); setLimit(PICKER_PAGE);
    setChoice({ slot, choosing: !source(slot) });
  }
  function closeChoice() {
    if (!operation.current) { setChoice(null); setMessage(null); }
  }
  async function act(fn: () => Promise<void>, error: string) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setMessage(null);
    try { await fn(); }
    catch { if (focused.current) setMessage(error); }
    finally { operation.current = false; setBusy(false); }
  }
  function setFavorite(slot: Slot, value: WorkoutSource | string | null) {
    void act(async () => {
      if (slot.kind === "workout") {
        if (typeof value === "string") throw new Error("Invalid workout");
        if (value?.kind === "oneOff" && !await savedOneOffs.get(value.id)) throw new Error("Missing workout");
        if (value?.kind === "day" && !(await repo.days()).some(d => d.id === value.id && d.latest)) throw new Error("Missing day");
        await repo.setWorkout(slot.id, value);
      } else {
        if (value !== null && typeof value !== "string") throw new Error("Invalid exercise");
        if (value && !(await programmes.listExercises()).some(ex => ex.id === value && matchesFavoriteMuscle(ex, slot.id))) throw new Error("Missing exercise");
        await repo.setExercise(slot.id, value);
      }
      // Do not invite a duplicate mutation after the write succeeded but the reread failed.
      if (focused.current) setChoice(null);
      await load();
    }, t("fav.writeFailed"));
  }
  function start(slot: WorkoutFavorite) {
    void act(async () => {
      const open = await workout.getOpenSession();
      if (open) { if (focused.current) { setChoice(null); nav.navigate("Workout", { dayId: open.dayId }); } return; }
      const current = (await repo.list()).workouts[slot];
      const selected = live?.favorites.workouts[slot];
      if (!current || !selected || current.kind !== selected.kind || current.id !== selected.id) throw new Error("Favorite changed");
      const gymId = await repos.getActiveGymId();
      if (!gymId) { setMessage(t("single.noGym")); return; }
      let dayId: string;
      if (current.kind === "oneOff") {
        const saved = await savedOneOffs.get(current.id);
        if (!saved) throw new Error("Missing workout");
        const ids = new Set((await programmes.listExercises()).map(e => e.id));
        if (saved.plan.exercises.some(ex => !ids.has(ex.exerciseId))) throw new Error("Missing exercise");
        dayId = (await workout.startSingleWorkout(gymId, saved.plan, saved.id)).dayId;
      } else {
        if (!(await repo.days([current.id])).some(d => d.id === current.id)) throw new Error("Missing day");
        // Use the exact immutable day (all existing prescriptions and style), never activate its split.
        dayId = current.id;
      }
      if (focused.current) { setChoice(null); nav.navigate("Workout", { dayId }); }
    }, t("fav.startFailed"));
  }

  if (failed) return <ErrorState title={t("common.error")} retryLabel={t("history.error.retry")} onRetry={() => setAttempt(v => v + 1)} />;
  if (!live) return <LoadingState />;

  const selectedSlots: Slot[] = section === "workout"
    ? WORKOUT_FAVORITES.filter(id => !!live.favorites.workouts[id]).map(id => ({ kind: "workout", id }))
    : EXERCISE_FAVORITES.filter(id => !!live.favorites.exercises[id]).map(id => ({ kind: "exercise", id }));
  const row = (slot: Slot) => {
    const info = details(slot);
    return <ListRow key={slot.id} title={slotTitle(slot)} note={info ? [info.name, info.note].filter(Boolean).join("\n") : source(slot) ? t("fav.unavailable") : t("fav.empty")} trailingIcon={<Icon name={info ? "star" : "plus"} color={info ? p.accent : p.muted} size={20} />} onPress={() => openChoice(slot)} />;
  };
  const matching = (name: string) => normalizeSearch(name).includes(normalizeSearch(query.trim()));
  const matches = choice?.slot.kind === "exercise" ? searchExercises(index, { query }).filter(ex => matchesFavoriteMuscle(ex, choice.slot.id as ExerciseFavorite)) : [];
  const chosen = choice ? details(choice.slot) : null;
  const currentDays = live.days.filter(d => d.latest && matching(`${d.programmeName} ${d.name}`));
  const currentSaved = live.saved.filter(s => matching(s.name));
  return <Screen>
    {edition ? <View style={{ alignItems: "center", backgroundColor: p.tint, borderRadius: 28, padding: space.md }}><EditionArt kind="flower" size={120} /></View> : null}
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      <Chip radio selected={section === "workout"} label={t("fav.workouts")} onPress={() => setSection("workout")} />
      <Chip radio selected={section === "exercise"} label={t("fav.exercises")} onPress={() => setSection("exercise")} />
    </View>
    {selectedSlots.length ? <View><SectionTitle>{t("fav.selected")}</SectionTitle>{selectedSlots.map(row)}</View> : null}
    {section === "workout" ? Object.entries(WORKOUT_FAVORITE_GROUPS).map(([group, ids]) => {
      const slots = ids.filter(id => !live.favorites.workouts[id]);
      return slots.length ? <View key={group}><SectionTitle>{t(`fav.${group as keyof typeof WORKOUT_FAVORITE_GROUPS}`)}</SectionTitle>{slots.map(id => row({ kind: "workout", id }))}</View> : null;
    }) : Object.entries(EXERCISE_FAVORITE_GROUPS).map(([group, ids]) => {
      const slots = ids.filter(id => !live.favorites.exercises[id]);
      return slots.length ? <View key={group}><SectionTitle>{t(`fav.${group as keyof typeof EXERCISE_FAVORITE_GROUPS}`)}</SectionTitle>{slots.map(id => row({ kind: "exercise", id }))}</View> : null;
    })}
    <AppText style={{ color: p.muted }}>{t("fav.localNote")}</AppText>
    <Sheet visible={!!choice} title={choice ? slotTitle(choice.slot) : ""} onClose={closeChoice}>
      {choice && (choice.choosing ? <>
        <Field label={t("pick.search")} search={{ clearLabel: t("pick.clearSearch") }} value={query} onChangeText={v => { setQuery(v); setLimit(PICKER_PAGE); }} />
        {choice.slot.kind === "workout" ? <>
          <SectionTitle>{t("fav.saved")}</SectionTitle>
          {currentSaved.map(s => <ListRow key={s.id} title={s.name} note={t("today.exercises", { n: s.plan.exercises.length })} onPress={() => setFavorite(choice.slot, { kind: "oneOff", id: s.id })} />)}
          <SectionTitle>{t("fav.days")}</SectionTitle>
          {currentDays.length ? <AppText style={{ color: p.muted }}>{t("fav.dayNote")}</AppText> : null}
          {currentDays.map(d => <ListRow key={d.id} title={d.name} note={d.programmeName} onPress={() => setFavorite(choice.slot, { kind: "day", id: d.id })} />)}
          {!currentSaved.length && !currentDays.length ? <AppText>{t(query ? "fav.noMatches" : "fav.noWorkouts")}</AppText> : null}
        </> : <>
          <AppText style={{ color: p.muted }}>{t("fav.customNote")}</AppText>
          {matches.slice(0, limit).map(e => <ListRow key={e.id} title={exerciseLabels(e, lang).primary} note={exerciseLabels(e, lang).secondary ?? undefined} onPress={() => setFavorite(choice.slot, e.id)} />)}
          {!matches.length ? <AppText>{t("fav.noMatches")}</AppText> : null}
          {matches.length > limit ? <BigButton variant="secondary" label={t("pick.more", { n: matches.length - limit })} onPress={() => setLimit(v => v + PICKER_PAGE)} /> : null}
        </>}
      </> : <>
        <AppText style={{ fontWeight: "600" }}>{chosen?.name ?? t("fav.unavailable")}</AppText>
        {chosen?.note ? <AppText style={{ color: p.muted }}>{chosen.note}</AppText> : null}
        {choice.slot.kind === "workout" && chosen ? <BigButton label={live.open ? t("today.resume") : t("fav.start")} disabled={busy} onPress={() => start(choice.slot.id as WorkoutFavorite)} /> : null}
        <BigButton variant="secondary" disabled={busy} label={t("fav.change")} onPress={() => { setQuery(""); setChoice({ ...choice, choosing: true }); setMessage(null); }} />
        <BigButton variant="secondary" disabled={busy} label={t("fav.remove")} onPress={() => setFavorite(choice.slot, null)} />
      </>)}
      {message ? <Notice kind="error">{message}</Notice> : null}
      {busy ? <LoadingState /> : null}
    </Sheet>
  </Screen>;
}
