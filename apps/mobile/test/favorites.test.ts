import { describe, expect, it } from "vitest";
import { favoritesRepo } from "../src/db/favoritesRepo";
import { EXERCISE_FAVORITES, WORKOUT_FAVORITES, matchesFavoriteMuscle, favoriteExerciseKey, favoriteWorkoutKey } from "../src/logic/favorites";
import { isSyncedSetting } from "@gain/sync";
import { en, ar } from "../src/i18n/strings";
import { freshDb } from "./helpers";
import { newExercise } from "../src/logic/programmeDraft";
import { metaOf } from "../src/logic/exerciseSearch";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Favorites", () => {
  it("ships exactly 24 workout and 19 exercise slots, with localized labels, no extra category", () => {
    expect(new Set(WORKOUT_FAVORITES).size).toBe(24);
    expect(new Set(EXERCISE_FAVORITES).size).toBe(19);
    for (const slot of WORKOUT_FAVORITES) {
      expect(en[`fav.workout.${slot}`]).toBeTruthy();
      expect(ar[`fav.workout.${slot}`]).toBeTruthy();
      expect(isSyncedSetting(favoriteWorkoutKey(slot))).toBe(false);
    }
    for (const slot of EXERCISE_FAVORITES) {
      expect(en[`fav.muscle.${slot}`]).toBeTruthy();
      expect(ar[`fav.muscle.${slot}`]).toBeTruthy();
      expect(isSyncedSetting(favoriteExerciseKey(slot))).toBe(false);
    }
  });

  it("starts empty, replaces only the matching slot, round-trips a full backup, and removes only the reference", async () => {
    const c = await freshDb(); await c.repos.seedIfNeeded(); await c.repos.topUpLibrary();
    const f = favoritesRepo(c.db, c.repos);
    expect(await f.list()).toEqual({ workouts: {}, exercises: {} });
    const lib = await c.programmes.listExercises();
    const chest = lib.find(e => matchesFavoriteMuscle(e, "chest"))!;
    const quads = lib.find(e => matchesFavoriteMuscle(e, "quads"))!;
    const row = await c.savedOneOffs.save({ mode: "guided", style: "volume", tired: false, split: "custom", muscles: ["chest"], exercises: [{ exerciseId: chest.id, sets: 3, repMin: 8, repMax: 10 }] }, "My chest", "One-Offs");
    await f.setWorkout("chest", { kind: "oneOff", id: row.id });
    await f.setWorkout("push", { kind: "oneOff", id: row.id });
    await f.setExercise("chest", chest.id);
    await f.setExercise("quads", quads.id);
    await f.setExercise("chest", "replacement");
    expect(await favoritesRepo(c.db, c.repos).list()).toEqual({ workouts: { chest: { kind: "oneOff", id: row.id }, push: { kind: "oneOff", id: row.id } }, exercises: { chest: "replacement", quads: quads.id } });
    const backup = await c.data.exportJson();
    await f.setWorkout("chest", null); await f.setExercise("chest", null);
    expect(await c.savedOneOffs.get(row.id)).not.toBeNull();
    expect((await f.list()).workouts.push?.id).toBe(row.id);
    await c.data.restoreJson(backup);
    expect((await f.list()).workouts.chest?.id).toBe(row.id);
    expect((await f.list()).exercises.chest).toBe("replacement");
    await c.repos.setSetting("favorite.workout.not_a_category", JSON.stringify({ kind: "day", id: "x" }));
    await c.repos.setSetting(favoriteWorkoutKey("push"), "{broken");
    expect((await f.list()).workouts).toEqual({ chest: { kind: "oneOff", id: row.id } });
  });

  it("lists current user split days, retains the exact selected older version, and excludes deleted programs", async () => {
    const c = await freshDb(); await c.repos.seedIfNeeded();
    const lib = await c.programmes.listExercises();
    const ex = lib[0]!;
    const before = await c.programmes.getActive();
    const p = await c.programmes.createProgramme({ name: "My split", days: [{ name: "My day", exercises: [newExercise(ex.id)] }] }, { activate: false });
    const f = favoritesRepo(c.db, c.repos);
    const old = (await f.days()).find(d => d.name === "My day")!;
    expect(old).toMatchObject({ programmeName: "My split", exercises: 1, latest: 1 });
    await f.setWorkout("push", { kind: "day", id: old.id });
    await c.programmes.saveNewVersion(p.programmeId, { name: "My split", days: [{ name: "New day", exercises: [newExercise(ex.id)] }] });
    expect((await f.days()).some(d => d.id === old.id)).toBe(false);
    expect((await f.days([old.id])).find(d => d.id === old.id)?.latest).toBe(0);
    expect((await c.programmes.getActive())?.programmeId).toBe(before?.programmeId);
    await c.db.run("UPDATE programme SET deleted_at = 1 WHERE id = ?", [p.programmeId]);
    expect((await f.days([old.id])).some(d => d.id === old.id)).toBe(false);
  });

  it("filters to each fine primary muscle, not the whole grouped back or shoulder filter", async () => {
    const c = await freshDb(); await c.repos.seedIfNeeded(); await c.repos.topUpLibrary();
    const lib = await c.programmes.listExercises();
    const lats = lib.find(e => metaOf(e).muscle === "lats")!;
    const upper = lib.find(e => metaOf(e).muscle === "upper_back")!;
    expect(matchesFavoriteMuscle(lats, "lats")).toBe(true);
    expect(matchesFavoriteMuscle(lats, "upper_back")).toBe(false);
    expect(matchesFavoriteMuscle(upper, "upper_back")).toBe(true);
    expect(matchesFavoriteMuscle(upper, "lats")).toBe(false);
  });

  it("keeps the four bottom tabs, and provides the same movable stack route from Plan and Today", () => {
    const src = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
    expect(src("App.tsx").match(/<Tab.Screen /g)).toHaveLength(4);
    expect(src("App.tsx")).toContain('<Stack.Screen name="Favorites"');
    expect(src("src/screens/ProgrammeScreen.tsx")).toContain('nav.navigate("Favorites")');
    expect(src("src/screens/TodayScreen.tsx")).toContain('navigation.navigate("Favorites")');
    expect(src("src/components/WorkoutSessionSheets.tsx")).toContain('favoriteIds={favoriteIds}');
  });
});
