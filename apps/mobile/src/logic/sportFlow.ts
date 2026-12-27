/**
 * UI-facing helpers for the sport-program flow. Pure functions, no I/O.
 * Lifting days, muscles, and programs still come from sportProgram.ts.
 */
import type { LibraryGroup } from "../db/library/types";
import { RANKABLE_MUSCLES, type MusclePriorities } from "./musclePriority";
import { SPORTS, suggestedLiftingDays, type SportDays, type SportFocusMuscle, type SportId, type SportProfile } from "./sportProgram";

export const SPORT_DAY_CHOICES: readonly SportDays[] = [1, 2, 3, 4, 5, 6, 7];

export type WeekSlotKind = "sport" | "lift" | "rest" | "both";

export interface WeekSlot {
  kind: WeekSlotKind;
}

/** Rankable muscles the customize screen can toggle, grouped like the design. */
export const CUSTOM_MUSCLE_GROUPS: { id: "lower" | "upper" | "core"; muscles: readonly LibraryGroup[] }[] = [
  { id: "lower", muscles: ["hamstrings", "quads", "glutes", "calves"] },
  { id: "upper", muscles: ["back", "chest", "shoulders", "triceps", "biceps", "forearms"] },
  { id: "core", muscles: [] },
];

export function isSportPick(sport: SportProfile, muscle: SportFocusMuscle | LibraryGroup): boolean {
  return (sport.focusMuscles as readonly string[]).includes(muscle) || (sport.primary as readonly string[]).includes(muscle);
}

export function sportDefaultSelection(sport: SportProfile): LibraryGroup[] {
  return RANKABLE_MUSCLES.filter((g) => sport.primary.includes(g) || (sport.focusMuscles as readonly string[]).includes(g));
}

export function customPrioritiesFromSelection(selected: readonly LibraryGroup[]): MusclePriorities {
  const set = new Set(selected);
  const out: MusclePriorities = {};
  for (const g of RANKABLE_MUSCLES) out[g] = set.has(g) ? "priority" : "maintenance";
  return out;
}

export function canBuildCustom(selected: readonly LibraryGroup[]): boolean {
  return selected.some((g) => RANKABLE_MUSCLES.includes(g));
}

function spreadIndexes(count: number, total: number): number[] {
  if (count <= 0) return [];
  if (count >= total) return Array.from({ length: total }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(Math.floor((i * total) / count));
  return out;
}

/**
 * Seven-day Sport / Lift / Rest strip. Sport days are placed first; lifting fills rest days,
 * then shares a sport day when 6–7 sport days leave too few rest days.
 */
export function weeklyRhythm(sportDays: SportDays, liftDays: number): WeekSlot[] {
  const slots: WeekSlotKind[] = Array.from({ length: 7 }, () => "rest");
  for (const i of spreadIndexes(sportDays, 7)) slots[i] = "sport";
  let remaining = Math.max(0, Math.min(7, Math.round(liftDays)));
  for (let i = 0; i < 7 && remaining > 0; i++) {
    if (slots[i] === "rest") {
      slots[i] = "lift";
      remaining--;
    }
  }
  for (let i = 0; i < 7 && remaining > 0; i++) {
    if (slots[i] === "sport") {
      slots[i] = "both";
      remaining--;
    }
  }
  return slots.map((kind) => ({ kind }));
}

export function previewLiftDays(sportId: SportId, sportDays: SportDays = 3): number {
  return suggestedLiftingDays(sportId, sportDays);
}

export function supportingMuscles(sport: SportProfile): SportFocusMuscle[] {
  const primary = new Set<string>(sport.primary);
  const extra = sport.focusMuscles.filter((m) => !primary.has(m));
  const secondary = sport.secondary.filter((m) => !primary.has(m) && !extra.includes(m));
  return [...extra, ...secondary];
}

export function primaryMuscles(sport: SportProfile): SportFocusMuscle[] {
  const extra = sport.focusMuscles.filter((m) => !(sport.primary as readonly string[]).includes(m) && (m === "core" || m === "adductors"));
  return [...sport.primary, ...extra.filter((m) => sport.primary.length < 4)];
}

export function designSportId(id: SportId): string {
  return id === "table_tennis" ? "table-tennis" : id;
}

export function catalogSportId(designId: string): SportId | null {
  const id = designId === "table-tennis" ? "table_tennis" : designId;
  return id in SPORTS ? (id as SportId) : null;
}
