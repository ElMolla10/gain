import { newExercise, type ProgrammeDraft } from "./programmeDraft";
import type { LibraryLookup } from "./templates";
import type { InspiredDay, InspiredSplit } from "./inspiredSplits";

export { INSPIRED_SPLITS } from "./inspiredSplits";
export type { InspiredDay, InspiredExercises, InspiredSplit } from "./inspiredSplits";

/** The name a copied split gets in the lifter's own splits: "Inspired by <name>" / "مستوحى من <name>". Never presented as the person's endorsement. */
export function inspiredName(s: InspiredSplit, lang: "en" | "ar"): string {
  return lang === "ar" ? `مستوحى من ${s.personAr}` : `Inspired by ${s.personEn}`;
}

/** True when at least one day is filled with GAIN's own exercise suggestions rather than the exercises the source lists for the person. */
export const hasGainSuggestions = (s: InspiredSplit): boolean => s.schedule.some((d: InspiredDay) => d.exercisesFrom === "gain");

/**
 * An inspired split turned into a program draft. The caller saves it with createProgramme(draft, { activate: false }),
 * so it is added to the lifter's saved splits and the current split stays current.
 * Exercises missing from the library are left out (never invented); a day left with nothing is left out.
 */
export function inspiredToDraft(
  s: InspiredSplit,
  lib: LibraryLookup,
  opts: { lang: "en" | "ar"; ceilingFor: (key: string) => number },
): ProgrammeDraft {
  const days: ProgrammeDraft["days"] = [];
  for (const d of s.schedule) {
    const seen = new Set<string>();
    const exercises = d.exercises.flatMap((e) => {
      const meta = lib.byKey.get(e.key);
      if (!meta || seen.has(meta.exerciseId)) return [];
      seen.add(meta.exerciseId);
      const top = e.ceiling ?? opts.ceilingFor(e.key);
      const repMin = Math.max(1, Math.min(e.repMin, top));
      return [newExercise(meta.exerciseId, { sets: e.sets, repMin, repMax: Math.max(repMin, top), repCeiling: e.ceiling ?? null })];
    });
    if (exercises.length === 0) continue;
    days.push({ name: opts.lang === "ar" ? d.ar : d.en, exercises });
  }
  return { name: inspiredName(s, opts.lang), days };
}
