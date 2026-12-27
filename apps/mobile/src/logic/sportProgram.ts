/**
 * Sport-aware program suggestion. Pure functions, no I/O.
 * Nothing here writes a program: the caller shows a preview and saves only after the lifter accepts.
 * Copy talks about declared sport days and scheduling, never about measured recovery or fatigue.
 */
import type { EquipmentType } from "@gain/engine";
import { CATALOG_BY_KEY } from "../db/libraryDraft";
import { GROUP_OF_MUSCLE, type LibraryGroup } from "../db/library/types";
import { measureOfKey } from "../db/library/measures";
import { translate, type Lang } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { GYM_EQUIPMENT } from "./gymInput";
import { RANKABLE_MUSCLES, rankOf, type MusclePriorities } from "./musclePriority";
import { applyPriorityOrdering, weeklySetsByGroup } from "./programGenerator";
import { MAX_SETS, newExerciseFor, type DraftDay, type DraftExercise, type ProgrammeDraft } from "./programmeDraft";
import { setProgrammeTrainingStyle } from "./trainingStyle";
import type { TrainingStyle } from "./singleWorkout";
import type { LibraryLookup } from "./templates";
import {
  GENERIC_KEYS,
  KEYS_FOR_GROUP,
  SPORTS,
  isSportDays,
  isSportId,
  sportPriorities,
  type RecoveryTier,
  type SportDays,
  type SportFocusMuscle,
  type SportId,
  type SportProfile,
} from "./sportCatalog";

export { SPORT_IDS, SPORTS, isSportDays, isSportId } from "./sportCatalog";
export type { RecoveryTier, SportDays, SportFocusMuscle, SportId, SportProfile } from "./sportCatalog";

export const SPORT_PROGRAM_RULE_VERSION = "sport-program-v2";

export type MuscleFocusMode = "sport" | "custom";
export type SeasonHint = "off" | "in";
export type SplitId = "full_body_1" | "full_body_ab" | "full_body_abc" | "upper_lower_full" | "upper_lower_4";

/**
 * Deterministic lifting-day table. Range cells use one number:
 * moderate 6 → 2, low 7 → 2. Cycling at 4 sport days is 2 (see suggestedLiftingDays).
 */
export const LIFTING_DAY_TABLE: Record<RecoveryTier, Record<SportDays, number>> = {
  high: { 1: 3, 2: 3, 3: 2, 4: 2, 5: 2, 6: 1, 7: 1 },
  moderate: { 1: 4, 2: 3, 3: 3, 4: 2, 5: 2, 6: 2, 7: 1 },
  low: { 1: 4, 2: 4, 3: 3, 4: 3, 5: 2, 6: 2, 7: 2 },
};

export function suggestedLiftingDays(sportId: SportId, sportDays: SportDays): number {
  const sport = SPORTS[sportId];
  if (sportId === "cycling" && sportDays === 4) return 2;
  return LIFTING_DAY_TABLE[sport.recoveryTier][sportDays];
}

export function volumeBudget(tier: RecoveryTier, sportDays: SportDays): number {
  if (sportDays === 1) return 1;
  if (sportDays === 2) return 0.95;
  if (sportDays === 3) return tier === "low" ? 0.85 : 0.7;
  if (sportDays === 4) return 0.65;
  if (sportDays === 5) return 0.55;
  if (sportDays === 6) return 0.5;
  return 0.45;
}

export function inferredSeason(sportDays: SportDays): SeasonHint {
  return sportDays <= 2 ? "off" : "in";
}

/** Sport performance suggestion. Never volume: the 15 sports map to heavy, low-rep strength. */
export const SPORT_STYLE_SUGGESTION: TrainingStyle = "intensity";

export type SportStyleChoice = TrainingStyle | "lifters_choice";
export type SportPowerFit = "none" | "partial" | "strength_base";

export interface SportStylePlan {
  sportId: SportId;
  recoveryTier: RecoveryTier;
  sportDays: SportDays;
  userStyle: TrainingStyle | null;
  /** Style stamped onto the draft preview. Null leaves the stored prescription as written. */
  appliedStyle: TrainingStyle | null;
  /** Always intensity when a sport style is named. Never volume. */
  sportSuggestion: TrainingStyle;
  /** True when the sport rule does not stamp a style onto the draft. */
  liftersChoice: boolean;
  styleChoice: SportStyleChoice;
  powerFit: SportPowerFit;
  reason: string;
}

const STYLE_REASON_KEY: Record<SportId, StringKey> = {
  football: "sport.style.reason.football",
  cricket: "sport.style.reason.cricket",
  basketball: "sport.style.reason.basketball",
  tennis: "sport.style.reason.tennis",
  volleyball: "sport.style.reason.volleyball",
  table_tennis: "sport.style.reason.table_tennis",
  badminton: "sport.style.reason.badminton",
  running: "sport.style.reason.running",
  swimming: "sport.style.reason.swimming",
  cycling: "sport.style.reason.cycling",
  boxing: "sport.style.reason.boxing",
  mma: "sport.style.reason.mma",
  handball: "sport.style.reason.handball",
  padel: "sport.style.reason.padel",
  squash: "sport.style.reason.squash",
};

/** Running and cycling are good intensity fits. Swimming is partial. Every other sport needs the strength-base / power note. */
export function sportPowerFit(sportId: SportId): SportPowerFit {
  if (sportId === "running" || sportId === "cycling") return "none";
  if (sportId === "swimming") return "partial";
  return "strength_base";
}

/** True when the sport rule stamps intensity. 1 day never does; 2 days only for high-recovery sports. */
export function sportStampsIntensity(sportId: SportId, sportDays: SportDays): boolean {
  if (sportDays >= 3) return true;
  if (sportDays === 2 && SPORTS[sportId].recoveryTier === "high") return true;
  return false;
}

function parseUserStyle(userStyle?: TrainingStyle | null): TrainingStyle | null {
  return userStyle === "volume" || userStyle === "intensity" ? userStyle : null;
}

/**
 * Deterministic gym-style rule for a declared sport.
 * A lifter's explicit intensity or volume always wins. Otherwise 1 sport day, and 2 days for
 * moderate/low recovery, leave the style unset. High-recovery 2-day sports and every 3+ day
 * sport suggest intensity. Volume is never the sport default.
 */
export function suggestedTrainingStyle(sportId: SportId, sportDays: SportDays, userStyle?: TrainingStyle | null): TrainingStyle | null {
  const chosen = parseUserStyle(userStyle);
  if (chosen) return chosen;
  return sportStampsIntensity(sportId, sportDays) ? SPORT_STYLE_SUGGESTION : null;
}

export function sportStylePlan(
  sportId: SportId,
  sportDays: SportDays,
  lang: Lang,
  userStyle?: TrainingStyle | null,
): SportStylePlan {
  const sport = SPORTS[sportId];
  const chosen = parseUserStyle(userStyle);
  const stamps = sportStampsIntensity(sportId, sportDays);
  const appliedStyle = suggestedTrainingStyle(sportId, sportDays, chosen);
  const liftersChoice = chosen == null && !stamps;
  const sportName = translate(lang, `sport.name.${sportId}` as StringKey);
  const sportReason = translate(lang, STYLE_REASON_KEY[sportId], { sport: sportName });
  let reason = sportReason;
  if (chosen) {
    reason = `${translate(lang, "sport.style.infoOnly")} ${sportReason}`;
  } else if (liftersChoice) {
    reason = `${translate(lang, "sport.style.offer", { sport: sportName })} ${sportReason}`;
  }
  return {
    sportId,
    recoveryTier: sport.recoveryTier,
    sportDays,
    userStyle: chosen,
    appliedStyle,
    sportSuggestion: SPORT_STYLE_SUGGESTION,
    liftersChoice,
    styleChoice: chosen ?? (stamps ? SPORT_STYLE_SUGGESTION : "lifters_choice"),
    powerFit: sportPowerFit(sportId),
    reason,
  };
}

export function sessionMinutesFor(sportDays: SportDays): number {
  if (sportDays >= 6) return 35;
  if (sportDays >= 5) return 40;
  return 45;
}

export function splitFor(sport: SportProfile, liftingDays: number): SplitId {
  if (liftingDays <= 1) return "full_body_1";
  if (liftingDays === 2) return "full_body_ab";
  if (liftingDays === 3) return sport.threeDaySplit === "upper_lower_full" ? "upper_lower_full" : "full_body_abc";
  return "upper_lower_4";
}

export interface SportFocusOffer {
  sportId: SportId;
  sportName: string;
  recoveryTier: RecoveryTier;
  focusMuscles: SportFocusMuscle[];
  focusLabels: string[];
  explanation: string;
  useSportFocusLabel: string;
  customizeLabel: string;
  customNote: string;
}

export interface SportProgramInput {
  sportId: SportId;
  sportDays: number;
  lang: Lang;
  /** Default "sport": researched focus muscles. "custom": follow customPriorities. */
  muscleFocus?: MuscleFocusMode;
  customPriorities?: MusclePriorities;
  /** Optional: keep one aesthetic muscle at priority on the sport-focus path. */
  aestheticMuscle?: LibraryGroup | null;
  /** Optional override, must be within ±1 of the table suggestion and between 1 and 4. */
  liftingDays?: number | null;
  trainingStyle?: TrainingStyle | null;
  equipment?: EquipmentType[];
  ceilingFor?: (key: string) => number;
}

export interface SportDecisionInputs {
  sportId: SportId;
  sportDays: SportDays;
  recoveryTier: RecoveryTier;
  suggestedLiftingDays: number;
  liftingDays: number;
  liftingDaysOverridden: boolean;
  season: SeasonHint;
  split: SplitId;
  volumeBudget: number;
  trainingStyle: TrainingStyle | null;
  userStyle: TrainingStyle | null;
  sportSuggestion: TrainingStyle;
  styleChoice: SportStyleChoice;
  styleReason: string;
  muscleFocus: MuscleFocusMode;
  aestheticMuscle: LibraryGroup | null;
  priorities: MusclePriorities;
}

export interface SportProgramSuggestion {
  draft: ProgrammeDraft;
  sport: SportProfile;
  recoveryTier: RecoveryTier;
  sportDays: SportDays;
  suggestedLiftingDays: number;
  liftingDays: number;
  split: SplitId;
  season: SeasonHint;
  volumeBudget: number;
  trainingStyle: TrainingStyle | null;
  userStyle: TrainingStyle | null;
  sportSuggestion: TrainingStyle;
  styleChoice: SportStyleChoice;
  liftersChoice: boolean;
  sessionMinutes: number;
  muscleFocus: MuscleFocusMode;
  priorities: MusclePriorities;
  focus: SportFocusOffer;
  reason: string;
  styleNote: string | null;
  styleReason: string;
  volumeNote: string | null;
  acceptNote: string;
  decision: {
    ruleVersion: string;
    path: "rule";
    appliedWithoutTap: false;
    inputs: SportDecisionInputs;
  };
}

export type SportProgramError = "sport_bad" | "days_bad" | "override_bad" | "custom_priorities_missing" | "library_empty";

const DAY_KEYS: Record<SplitId, StringKey[]> = {
  full_body_1: ["sport.day.fullA"],
  full_body_ab: ["sport.day.fullA", "sport.day.fullB"],
  full_body_abc: ["sport.day.fullA", "sport.day.fullB", "sport.day.fullC"],
  upper_lower_full: ["sport.day.upper", "sport.day.lower", "sport.day.full"],
  upper_lower_4: ["sport.day.upperA", "sport.day.lowerA", "sport.day.upperB", "sport.day.lowerB"],
};

function muscleLabel(muscle: SportFocusMuscle, lang: Lang): string {
  if (muscle === "core" || muscle === "adductors") return translate(lang, `sport.muscle.${muscle}` as StringKey);
  const ranked = `muscle.${muscle}` as StringKey;
  try {
    const label = translate(lang, ranked);
    if (label !== ranked) return label;
  } catch {
    /* fall through */
  }
  return muscle;
}

export function sportFocusOffer(sportId: SportId, lang: Lang, sportDays: SportDays = 3): SportFocusOffer {
  const sport = SPORTS[sportId];
  const sportName = translate(lang, `sport.name.${sportId}` as StringKey);
  const focusLabels = sport.focusMuscles.map((m) => muscleLabel(m, lang));
  const muscles = focusLabels.join(lang === "ar" ? "، " : ", ");
  return {
    sportId,
    sportName,
    recoveryTier: sport.recoveryTier,
    focusMuscles: [...sport.focusMuscles],
    focusLabels,
    explanation: translate(lang, "sport.focus.body", { muscles, sport: sportName }),
    useSportFocusLabel: translate(lang, "sport.focus.use"),
    customizeLabel: translate(lang, "sport.focus.custom"),
    customNote: translate(lang, "sport.focus.customNote", { sport: sportName, n: sportDays }),
  };
}

function reverseKeys(byKey: LibraryLookup["byKey"]): Map<string, string> {
  const m = new Map<string, string>();
  for (const [key, v] of byKey) m.set(v.exerciseId, key);
  return m;
}

function pickKey(
  candidates: readonly string[],
  lib: LibraryLookup,
  used: Set<string>,
  equipment: ReadonlySet<EquipmentType> | null,
): string | null {
  for (const key of candidates) {
    if (used.has(key)) continue;
    const meta = lib.byKey.get(key);
    if (!meta) continue;
    if (equipment && !equipment.has(meta.equipment)) continue;
    return key;
  }
  for (const key of candidates) {
    const meta = lib.byKey.get(key);
    if (!meta) continue;
    if (equipment && !equipment.has(meta.equipment)) continue;
    return key;
  }
  return null;
}

function slot(
  key: string | null,
  lib: LibraryLookup,
  ceilingFor: (key: string) => number,
  over: Partial<DraftExercise> = {},
): DraftExercise | null {
  if (!key) return null;
  const meta = lib.byKey.get(key);
  if (!meta) return null;
  const measure = measureOfKey(key);
  const ceiling = ceilingFor(key);
  if (measure !== "reps") return newExerciseFor(meta.exerciseId, measure, over);
  return newExerciseFor(meta.exerciseId, "reps", { sets: 3, repMin: 6, repMax: Math.max(6, ceiling), ...over });
}

function addSlot(day: DraftExercise[], ex: DraftExercise | null): void {
  if (!ex) return;
  if (day.some((e) => e.exerciseId === ex.exerciseId)) return;
  day.push(ex);
}

function fillDay(
  roles: { keys: readonly string[]; over?: Partial<DraftExercise> }[],
  lib: LibraryLookup,
  equipment: ReadonlySet<EquipmentType> | null,
  ceilingFor: (key: string) => number,
): DraftExercise[] {
  const used = new Set<string>();
  const exercises: DraftExercise[] = [];
  for (const role of roles) {
    const key = pickKey(role.keys, lib, used, equipment);
    if (!key) continue;
    used.add(key);
    addSlot(exercises, slot(key, lib, ceilingFor, role.over));
  }
  return exercises;
}

function sportDayRoles(sport: SportProfile, split: SplitId, dayIndex: number, includeAnchors: boolean): { keys: readonly string[]; over?: Partial<DraftExercise> }[] {
  const a = includeAnchors ? sport.anchors : [];
  const acc = sport.accessories;
  if (split === "full_body_1") {
    return [
      { keys: sport.squat },
      { keys: sport.hinge },
      { keys: sport.push },
      { keys: sport.pull },
      { keys: a.length ? a : sport.accessories },
    ];
  }
  if (split === "full_body_ab") {
    return dayIndex === 0
      ? [{ keys: sport.hinge }, { keys: sport.push }, { keys: sport.pull }, { keys: a }, { keys: acc }]
      : [{ keys: sport.squat }, { keys: sport.hinge }, { keys: sport.push }, { keys: sport.pull }, { keys: a.slice(1).concat(a) }, { keys: acc }];
  }
  if (split === "full_body_abc") {
    if (dayIndex === 0) return [{ keys: sport.squat }, { keys: sport.push }, { keys: sport.pull }, { keys: a }, { keys: acc }];
    if (dayIndex === 1) return [{ keys: sport.hinge }, { keys: sport.push }, { keys: sport.pull }, { keys: a }, { keys: acc }];
    return [{ keys: sport.squat }, { keys: sport.hinge }, { keys: sport.push }, { keys: sport.pull }, { keys: acc }];
  }
  if (split === "upper_lower_full") {
    if (dayIndex === 0) return [{ keys: sport.pull }, { keys: sport.push }, { keys: sport.pull }, { keys: a }, { keys: acc }];
    if (dayIndex === 1) return [{ keys: sport.squat }, { keys: sport.hinge }, { keys: sport.squat }, { keys: acc }, { keys: GENERIC_KEYS.core }];
    return [{ keys: sport.pull }, { keys: sport.push }, { keys: sport.squat }, { keys: sport.hinge }, { keys: a }];
  }
  if (dayIndex === 0 || dayIndex === 2) {
    return [{ keys: sport.pull }, { keys: sport.push }, { keys: sport.pull }, { keys: sport.push }, { keys: a }, { keys: acc }];
  }
  return [{ keys: sport.squat }, { keys: sport.hinge }, { keys: sport.squat }, { keys: sport.hinge }, { keys: acc }, { keys: GENERIC_KEYS.core }];
}

function customDayRoles(priorities: MusclePriorities, split: SplitId, dayIndex: number): { keys: readonly string[] }[] {
  const priority = RANKABLE_MUSCLES.filter((g) => rankOf(priorities, g) === "priority");
  const extra = priority.flatMap((g) => KEYS_FOR_GROUP[g] ?? []);
  const squat = [...(priority.includes("quads") || priority.includes("glutes") ? KEYS_FOR_GROUP.quads : []), ...GENERIC_KEYS.squat];
  const hinge = [...(priority.includes("hamstrings") || priority.includes("glutes") ? KEYS_FOR_GROUP.hamstrings : []), ...GENERIC_KEYS.hinge];
  const push = [...(priority.includes("chest") || priority.includes("shoulders") || priority.includes("triceps") ? [...KEYS_FOR_GROUP.chest, ...KEYS_FOR_GROUP.shoulders] : []), ...GENERIC_KEYS.push];
  const pull = [...(priority.includes("back") || priority.includes("biceps") ? [...KEYS_FOR_GROUP.back, ...KEYS_FOR_GROUP.biceps] : []), ...GENERIC_KEYS.pull];
  const extraOrCore = extra.length ? extra : GENERIC_KEYS.core;
  if (split === "full_body_1") return [{ keys: squat }, { keys: hinge }, { keys: push }, { keys: pull }, { keys: extraOrCore }];
  if (split === "full_body_ab" || split === "full_body_abc") {
    if (dayIndex === 0) return [{ keys: squat }, { keys: push }, { keys: pull }, { keys: extraOrCore }, { keys: GENERIC_KEYS.accessories }];
    if (dayIndex === 1) return [{ keys: hinge }, { keys: push }, { keys: pull }, { keys: extraOrCore }, { keys: GENERIC_KEYS.accessories }];
    return [{ keys: squat }, { keys: hinge }, { keys: push }, { keys: pull }, { keys: extraOrCore }];
  }
  if (split === "upper_lower_full") {
    if (dayIndex === 0) return [{ keys: pull }, { keys: push }, { keys: extraOrCore }, { keys: KEYS_FOR_GROUP.shoulders }];
    if (dayIndex === 1) return [{ keys: squat }, { keys: hinge }, { keys: KEYS_FOR_GROUP.calves }, { keys: GENERIC_KEYS.core }];
    return [{ keys: pull }, { keys: push }, { keys: squat }, { keys: extraOrCore }];
  }
  if (dayIndex === 0 || dayIndex === 2) return [{ keys: pull }, { keys: push }, { keys: extraOrCore }, { keys: KEYS_FOR_GROUP.shoulders }, { keys: KEYS_FOR_GROUP.biceps }];
  return [{ keys: squat }, { keys: hinge }, { keys: KEYS_FOR_GROUP.glutes }, { keys: KEYS_FOR_GROUP.calves }, { keys: GENERIC_KEYS.core }];
}

function applyBudget(draft: ProgrammeDraft, budget: number): ProgrammeDraft {
  if (budget >= 0.99) return draft;
  return {
    ...draft,
    days: draft.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((e) => {
        const sets = Math.max(1, Math.min(MAX_SETS, Math.round(e.sets * budget) || 1));
        return { ...e, sets: Math.max(e.sets >= 3 ? 2 : 1, sets) };
      }),
    })),
  };
}

function capPrioritySets(draft: ProgrammeDraft, priorities: MusclePriorities, sportDays: SportDays, idToKey: Map<string, string>): ProgrammeDraft {
  const cap = sportDays >= 5 ? 6 : sportDays >= 3 ? 9 : 99;
  if (cap >= 99) return draft;
  const next: ProgrammeDraft = { ...draft, days: draft.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e })) })) };
  const groupOf = (id: string): LibraryGroup | null => {
    const key = idToKey.get(id);
    const cat = key ? CATALOG_BY_KEY.get(key) : undefined;
    return cat ? GROUP_OF_MUSCLE[cat.muscle] : null;
  };
  for (const g of RANKABLE_MUSCLES) {
    if (rankOf(priorities, g) !== "priority") continue;
    let total = weeklySetsByGroup(next, idToKey).get(g) ?? 0;
    if (total <= cap) continue;
    for (let di = next.days.length - 1; di >= 0 && total > cap; di--) {
      const day = next.days[di]!;
      for (let ei = day.exercises.length - 1; ei >= 0 && total > cap; ei--) {
        const e = day.exercises[ei]!;
        if (groupOf(e.exerciseId) !== g || e.sets <= 1) continue;
        e.sets -= 1;
        total -= 1;
      }
    }
  }
  return next;
}

function scaleByRank(draft: ProgrammeDraft, priorities: MusclePriorities, idToKey: Map<string, string>): ProgrammeDraft {
  return {
    ...draft,
    days: draft.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((e) => {
        const key = idToKey.get(e.exerciseId);
        const cat = key ? CATALOG_BY_KEY.get(key) : undefined;
        const g = cat ? GROUP_OF_MUSCLE[cat.muscle] : null;
        if (!g) return e;
        const rank = rankOf(priorities, g);
        if (rank === "priority") return { ...e, sets: Math.min(MAX_SETS, Math.max(e.sets, 3)) };
        if (rank === "maintenance") return { ...e, sets: Math.max(1, Math.min(e.sets, 2)) };
        if (rank === "reduced") return { ...e, sets: 1 };
        return e;
      }),
    })),
  };
}

function trimToMinutes(draft: ProgrammeDraft, minutes: number, protect: Set<string>): ProgrammeDraft {
  return {
    ...draft,
    days: draft.days.map((day) => {
      let list = day.exercises;
      while (list.length > 4 && list.reduce((n, e) => n + e.sets, 0) * 3 > minutes) {
        let idx = -1;
        for (let i = list.length - 1; i >= 0; i--) {
          if (!protect.has(list[i]!.exerciseId)) {
            idx = i;
            break;
          }
        }
        if (idx < 0) break;
        list = list.filter((_, i) => i !== idx);
      }
      return { ...day, exercises: list };
    }),
  };
}

function buildDraft(
  sport: SportProfile,
  split: SplitId,
  lang: Lang,
  lib: LibraryLookup,
  equipment: ReadonlySet<EquipmentType> | null,
  ceilingFor: (key: string) => number,
  muscleFocus: MuscleFocusMode,
  priorities: MusclePriorities,
): ProgrammeDraft | null {
  const names = DAY_KEYS[split];
  const days: DraftDay[] = [];
  for (let i = 0; i < names.length; i++) {
    const roles = muscleFocus === "sport" ? sportDayRoles(sport, split, i, true) : customDayRoles(priorities, split, i);
    const exercises = fillDay(roles, lib, equipment, ceilingFor);
    if (exercises.length < 2) return null;
    days.push({ name: translate(lang, names[i]!), exercises });
  }
  if (muscleFocus === "sport") {
    const present = new Set<LibraryGroup>();
    const idToKey = reverseKeys(lib.byKey);
    for (const day of days) {
      for (const e of day.exercises) {
        const key = idToKey.get(e.exerciseId);
        const cat = key ? CATALOG_BY_KEY.get(key) : undefined;
        if (cat) present.add(GROUP_OF_MUSCLE[cat.muscle]);
      }
    }
    for (const g of sport.primary) {
      if (present.has(g)) continue;
      const used = new Set(days.flatMap((d) => d.exercises.map((e) => idToKey.get(e.exerciseId) ?? "")));
      const key = pickKey(KEYS_FOR_GROUP[g] ?? [], lib, used, equipment);
      const ex = slot(key, lib, ceilingFor);
      if (!ex) continue;
      const target = days[0];
      if (!target) continue;
      addSlot(target.exercises, ex);
      present.add(g);
    }
  }
  const sportName = translate(lang, `sport.name.${sport.id}` as StringKey);
  return { name: lang === "ar" ? `${sportName} · حديد` : `${sportName} lifting`, days };
}

function parseCustomPriorities(raw: MusclePriorities | undefined): MusclePriorities | null {
  if (!raw || typeof raw !== "object") return null;
  const out: MusclePriorities = {};
  for (const g of RANKABLE_MUSCLES) {
    const r = raw[g];
    if (r === "priority" || r === "normal" || r === "maintenance" || r === "reduced") out[g] = r;
  }
  return out;
}

/**
 * Build a preview program from one sport and sport days per week.
 * Does not save or activate anything.
 */
export function suggestSportProgram(input: SportProgramInput, lib: LibraryLookup): SportProgramSuggestion | SportProgramError {
  if (!isSportId(input.sportId)) return "sport_bad";
  if (!isSportDays(input.sportDays)) return "days_bad";
  const sport = SPORTS[input.sportId];
  const sportDays = input.sportDays;
  const suggested = suggestedLiftingDays(sport.id, sportDays);
  let liftingDays = suggested;
  let overridden = false;
  if (input.liftingDays != null) {
    if (!Number.isInteger(input.liftingDays) || input.liftingDays < 1 || input.liftingDays > 4) return "override_bad";
    if (Math.abs(input.liftingDays - suggested) > 1) return "override_bad";
    liftingDays = input.liftingDays;
    overridden = liftingDays !== suggested;
  }
  const muscleFocus: MuscleFocusMode = input.muscleFocus === "custom" ? "custom" : "sport";
  let priorities: MusclePriorities;
  if (muscleFocus === "custom") {
    const custom = parseCustomPriorities(input.customPriorities);
    if (!custom) return "custom_priorities_missing";
    priorities = custom;
  } else {
    priorities = sportPriorities(sport, input.aestheticMuscle ?? null);
  }
  const split = splitFor(sport, liftingDays);
  const budget = volumeBudget(sport.recoveryTier, sportDays);
  const season = inferredSeason(sportDays);
  const stylePlan = sportStylePlan(sport.id, sportDays, input.lang, input.trainingStyle ?? null);
  const style = stylePlan.appliedStyle;
  const minutes = sessionMinutesFor(sportDays);
  const equipmentList = input.equipment && input.equipment.length > 0 ? input.equipment : [...GYM_EQUIPMENT];
  const equipment = new Set(equipmentList);
  const ceilingFor = input.ceilingFor ?? (() => 10);
  let draft = buildDraft(sport, split, input.lang, lib, equipment, ceilingFor, muscleFocus, priorities);
  if (!draft) return "library_empty";
  const idToKey = reverseKeys(lib.byKey);
  const protect = new Set<string>();
  if (muscleFocus === "sport") {
    for (const key of sport.anchors) {
      const meta = lib.byKey.get(key);
      if (meta) protect.add(meta.exerciseId);
    }
  }
  const measureOf = (exerciseId: string) => measureOfKey(idToKey.get(exerciseId));
  draft = setProgrammeTrainingStyle(draft, style, measureOf);
  draft = scaleByRank(draft, priorities, idToKey);
  draft = applyBudget(draft, budget);
  draft = capPrioritySets(draft, priorities, sportDays, idToKey);
  draft = applyPriorityOrdering(draft, priorities, idToKey);
  const priorityIds = new Set<string>();
  for (const day of draft.days) {
    for (const e of day.exercises) {
      const key = idToKey.get(e.exerciseId);
      const cat = key ? CATALOG_BY_KEY.get(key) : undefined;
      const g = cat ? GROUP_OF_MUSCLE[cat.muscle] : null;
      if (g && rankOf(priorities, g) === "priority") priorityIds.add(e.exerciseId);
    }
  }
  draft = trimToMinutes(draft, minutes, new Set([...protect, ...priorityIds]));
  const focus = sportFocusOffer(sport.id, input.lang, sportDays);
  const sportName = focus.sportName;
  const reason = translate(input.lang, "sport.suggest.days", { sport: sportName, n: sportDays, lift: liftingDays });
  const inputs: SportDecisionInputs = {
    sportId: sport.id,
    sportDays,
    recoveryTier: sport.recoveryTier,
    suggestedLiftingDays: suggested,
    liftingDays,
    liftingDaysOverridden: overridden,
    season,
    split,
    volumeBudget: budget,
    trainingStyle: style,
    userStyle: stylePlan.userStyle,
    sportSuggestion: stylePlan.sportSuggestion,
    styleChoice: stylePlan.styleChoice,
    styleReason: stylePlan.reason,
    muscleFocus,
    aestheticMuscle: muscleFocus === "sport" ? (input.aestheticMuscle ?? null) : null,
    priorities,
  };
  return {
    draft,
    sport,
    recoveryTier: sport.recoveryTier,
    sportDays,
    suggestedLiftingDays: suggested,
    liftingDays,
    split,
    season,
    volumeBudget: budget,
    trainingStyle: style,
    userStyle: stylePlan.userStyle,
    sportSuggestion: stylePlan.sportSuggestion,
    styleChoice: stylePlan.styleChoice,
    liftersChoice: stylePlan.liftersChoice,
    sessionMinutes: minutes,
    muscleFocus,
    priorities,
    focus,
    reason,
    styleNote: stylePlan.reason,
    styleReason: stylePlan.reason,
    volumeNote: stylePlan.userStyle === "volume" && sportDays >= 3 ? translate(input.lang, "sport.suggest.volumeNote") : null,
    acceptNote: translate(input.lang, "sport.suggest.accept"),
    decision: {
      ruleVersion: SPORT_PROGRAM_RULE_VERSION,
      path: "rule",
      appliedWithoutTap: false,
      inputs,
    },
  };
}

export function isSportProgramSuggestion(value: SportProgramSuggestion | SportProgramError): value is SportProgramSuggestion {
  return typeof value !== "string";
}
