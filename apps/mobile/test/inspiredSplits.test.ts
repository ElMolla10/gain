import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/db/libraryDraft";
import { TIMED_LIBRARY } from "../src/db/library/measures";
import { MAX_DAYS, MAX_SETS, newExercise, validateDraft } from "../src/logic/programmeDraft";
import { INSPIRED_SPLITS } from "../src/logic/inspiredSplits";
import { hasGainSuggestions, inspiredName, inspiredToDraft } from "../src/logic/inspiredSplitCopy";
import { TEMPLATES } from "../src/logic/templates";
import { enInspired, arInspired } from "../src/i18n/strings.inspired";
import { en, ar } from "../src/i18n/strings";
import { freshDb } from "./helpers";

const AR = /[\u0600-\u06FF]/;
const REQUIRED = [
  "inspired_dorian_yates", "inspired_arnold", "inspired_frank_zane", "inspired_jay_cutler", "inspired_phil_heath", "inspired_lee_haney",
  "inspired_mike_mentzer", "inspired_chris_bumstead", "inspired_big_ramy", "inspired_mohamed_makkawy", "inspired_nasser_el_sonbaty", "inspired_sam_sulek",
];
const REJECTED = /ronnie|david laid|wahlberg|michael b|the rock|dorra|cena|hemsworth|chris evans|jackman|columbu|oliva|larry scott|reeves|platz/i;

describe("inspired splits: catalogue", () => {
  it("includes all 12 approved splits, with unique ids", () => {
    const ids = INSPIRED_SPLITS.map((s) => s.id);
    for (const id of REQUIRED) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("includes none of the rejected or reconstructed people", () => {
    for (const s of INSPIRED_SPLITS) expect(REJECTED.test(s.personEn), s.id).toBe(false);
  });
  it("every split has a source link, English and Arabic person names, and 1 to 7 sessions (8-day cycles store their training sessions)", () => {
    for (const s of INSPIRED_SPLITS) {
      expect(en[`insp.src.${s.id}` as keyof typeof en], s.id).toMatch(/^https:\/\//);
      expect(ar[`insp.src.${s.id}` as keyof typeof ar], s.id).toBe(en[`insp.src.${s.id}` as keyof typeof en]);
      expect(s.personAr, s.id).toMatch(AR);
      expect(s.personEn, s.id).not.toMatch(AR);
      expect(s.schedule.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.schedule.length, s.id).toBeLessThanOrEqual(MAX_DAYS);
      expect(s.noteAr, s.id).toMatch(AR);
    }
    expect(INSPIRED_SPLITS.find((s) => s.id === "inspired_lee_haney")!.schedule.length).toBe(6);
    expect(INSPIRED_SPLITS.find((s) => s.id === "inspired_chris_bumstead")!.schedule.length).toBe(6);
  });
  it("every exercise is a library seed_key, not timed, sets within limits, no repeats inside a day, day names in both languages", () => {
    const catalog = new Set(CATALOG.map((c) => c.key));
    for (const s of INSPIRED_SPLITS) {
      for (const d of s.schedule) {
        expect(d.exercises.length, `${s.id}/${d.en}`).toBeGreaterThan(0);
        expect(d.ar, `${s.id}/${d.en}`).toMatch(AR);
        const keys = d.exercises.map((e) => e.key);
        expect(new Set(keys).size, `${s.id}/${d.en} repeats`).toBe(keys.length);
        for (const e of d.exercises) {
          expect(catalog.has(e.key), `${s.id}: unknown ${e.key}`).toBe(true);
          expect(TIMED_LIBRARY[e.key], `${s.id}: timed ${e.key}`).toBeUndefined();
          expect(e.sets >= 1 && e.sets <= MAX_SETS, `${s.id}/${e.key} sets`).toBe(true);
          if (e.ceiling !== undefined) expect(e.ceiling >= e.repMin, `${s.id}/${e.key} ceiling`).toBe(true);
        }
      }
    }
  });
  it("structure-only splits (Arnold, Sam Sulek) never mark their exercises as the person's; Big Ramy only credits his back day", () => {
    for (const id of ["inspired_arnold", "inspired_sam_sulek"]) {
      const s = INSPIRED_SPLITS.find((x) => x.id === id)!;
      expect(s.exercises).toBe("structure");
      expect(s.schedule.every((d) => d.exercisesFrom === "gain")).toBe(true);
    }
    const ramy = INSPIRED_SPLITS.find((x) => x.id === "inspired_big_ramy")!;
    expect(ramy.exercises).toBe("partial");
    expect(ramy.schedule.filter((d) => d.exercisesFrom === "source").map((d) => d.en)).toEqual(["Back"]);
    for (const s of INSPIRED_SPLITS.filter((x) => x.exercises === "sourced")) expect(hasGainSuggestions(s), s.id).toBe(false);
  });
  it("is kept apart from GAIN's own templates", () => {
    const templateIds = new Set(TEMPLATES.map((t) => t.id));
    for (const s of INSPIRED_SPLITS) expect(templateIds.has(s.id)).toBe(false);
  });
});

describe("inspired splits: names and strings", () => {
  it("labels every split 'Inspired by <name>' / 'مستوحى من <name>'", () => {
    for (const s of INSPIRED_SPLITS) {
      expect(inspiredName(s, "en")).toBe(`Inspired by ${s.personEn}`);
      expect(inspiredName(s, "ar")).toBe(`مستوحى من ${s.personAr}`);
    }
  });
  it("English and Arabic strings exist for every key, Arabic is Arabic, and English says program never programme", () => {
    expect(Object.keys(arInspired).sort()).toEqual(Object.keys(enInspired).sort());
    for (const [k, v] of Object.entries(arInspired)) if (!k.startsWith("insp.src.")) expect(v, k).toMatch(AR);
    for (const v of Object.values(enInspired)) expect(/programme/i.test(v)).toBe(false);
  });
});

describe("inspired splits: copying into the lifter's splits", () => {
  it("builds a valid draft in English and Arabic for every split", async () => {
    const ctx = await freshDb();
    await ctx.repos.seedIfNeeded();
    await ctx.repos.topUpLibrary();
    const { programmes } = ctx;
    const byKey = await programmes.seedKeyMap();
    const library = await programmes.listExercises();
    for (const s of INSPIRED_SPLITS) {
      for (const lang of ["en", "ar"] as const) {
        const d = inspiredToDraft(s, { byKey }, { lang, ceilingFor: () => 10 });
        expect(validateDraft(d), `${s.id} ${lang}`).toEqual([]);
        expect(d.days.length, s.id).toBe(s.schedule.length);
        expect(d.name).toBe(inspiredName(s, lang));
      }
    }
  });
  it("saving a copy adds a saved split and leaves the current split current", async () => {
    const ctx = await freshDb();
    await ctx.repos.seedIfNeeded();
    await ctx.repos.topUpLibrary();
    const { programmes } = ctx;
    const byKey = await programmes.seedKeyMap();
    const squat = (await programmes.listExercises()).find((e) => e.seedKey === "back_squat")!;
    const mine = await programmes.createProgramme({ name: "Mine", days: [{ name: "Day 1", exercises: [newExercise(squat.id)] }] }, { activate: true });
    const before = (await programmes.listProgrammes()).length;
    for (const s of INSPIRED_SPLITS) {
      await programmes.createProgramme(inspiredToDraft(s, { byKey }, { lang: "en", ceilingFor: () => 10 }), { activate: false });
    }
    const list = await programmes.listProgrammes();
    expect(list.length).toBe(before + INSPIRED_SPLITS.length);
    const active = list.filter((p) => p.isActive);
    expect(active.map((p) => p.programmeId)).toEqual([mine.programmeId]);
    expect(active[0]!.name).toBe("Mine");
    expect(list.filter((p) => p.name.startsWith("Inspired by ")).length).toBe(INSPIRED_SPLITS.length);
  });
});

describe("inspired splits: extras added after the 12", () => {
  it("adds Lee Labrada, Hunter Labrada, Shaun Clarida and Samson Dauda", () => {
    const ids = INSPIRED_SPLITS.map((s) => s.id);
    for (const id of ["inspired_lee_labrada", "inspired_hunter_labrada", "inspired_shaun_clarida", "inspired_samson_dauda"]) expect(ids).toContain(id);
    expect(ids.length).toBe(16);
  });
  it("credits only Lee Labrada's own exercises, and not his full-body circuit day", () => {
    const lee = INSPIRED_SPLITS.find((s) => s.id === "inspired_lee_labrada")!;
    expect(lee.exercises).toBe("partial");
    expect(lee.schedule.filter((d) => d.exercisesFrom === "gain").map((d) => d.en)).toEqual(["Full body"]);
    for (const id of ["inspired_hunter_labrada", "inspired_shaun_clarida", "inspired_samson_dauda"]) {
      const s = INSPIRED_SPLITS.find((x) => x.id === id)!;
      expect(s.exercises, id).toBe("structure");
      expect(s.schedule.every((d) => d.exercisesFrom === "gain"), id).toBe(true);
    }
  });
});

describe("inspired splits: opening a split shows its exercises", () => {
  it("lists each session's exercises with sets and reps", () => {
    const src = readFileSync(join(__dirname, "../src/components/InspiredSplitsList.tsx"), "utf8");
    expect(src).toMatch(/d\.exercises\.map\(/);
    expect(src).toMatch(/insp\.setsReps/);
    expect(src).toMatch(/CATALOG_BY_KEY/);
  });
});
