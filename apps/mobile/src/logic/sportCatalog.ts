/**
 * The 15 sports GAIN can plan around in v1, with recovery tier and researched muscle focus.
 * Recovery tier is a scheduling label from declared sport demand, not a measurement of biological recovery.
 */
import type { LibraryGroup } from "../db/library/types";
import type { MusclePriorities } from "./musclePriority";
import { RANKABLE_MUSCLES } from "./musclePriority";

export const SPORT_IDS = [
  "football",
  "cricket",
  "basketball",
  "tennis",
  "volleyball",
  "table_tennis",
  "badminton",
  "running",
  "swimming",
  "cycling",
  "boxing",
  "mma",
  "handball",
  "padel",
  "squash",
] as const;

export type SportId = (typeof SPORT_IDS)[number];
export type RecoveryTier = "high" | "moderate" | "low";
export type SportDays = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type SplitFamily = "full_body" | "upper_lower_full" | "upper_lower";

/** Muscles shown after a sport is chosen. Includes core and adductors, which MusclePriorities does not rank. */
export type SportFocusMuscle = LibraryGroup | "core" | "adductors";

export interface SportProfile {
  id: SportId;
  recoveryTier: RecoveryTier;
  /** Research primary muscles, including ones MusclePriorities cannot rank. */
  focusMuscles: readonly SportFocusMuscle[];
  /** Rankable groups set to priority on the sport-focus path. */
  primary: readonly LibraryGroup[];
  secondary: readonly LibraryGroup[];
  /** 3-day split: upper-dominant / racquet / swim vs whole-body / lower-body. */
  threeDaySplit: "full_body_abc" | "upper_lower_full";
  squat: readonly string[];
  hinge: readonly string[];
  push: readonly string[];
  pull: readonly string[];
  /** Injury-prevention slots. Used only on the sport-focus path. */
  anchors: readonly string[];
  accessories: readonly string[];
}

const GYM_SQUAT = ["back_squat", "squat_barbell", "leg_press", "goblet_squat"] as const;
const GYM_HINGE = ["deadlift_trap_bar", "romanian_deadlift", "deadlift", "db_rdl"] as const;
const GYM_PUSH = ["bench_press", "incline_db_press", "chest_press_machine"] as const;
const GYM_PULL = ["lat_pulldown", "seated_cable_row", "db_row", "barbell_row"] as const;

export const SPORTS: Record<SportId, SportProfile> = {
  football: {
    id: "football",
    recoveryTier: "high",
    focusMuscles: ["hamstrings", "quads", "glutes", "adductors"],
    primary: ["hamstrings", "quads", "glutes"],
    secondary: ["calves", "back"],
    threeDaySplit: "full_body_abc",
    squat: ["back_squat", "bulgarian_split_squat_barbell", "squat_barbell", "leg_press"],
    hinge: ["deadlift_trap_bar", "romanian_deadlift", "deadlift"],
    push: GYM_PUSH,
    pull: GYM_PULL,
    anchors: ["nordic_hamstring_curl", "copenhagen_plank"],
    accessories: ["hip_thrust", "calf_raise", "pallof_press_cable", "face_pull"],
  },
  cricket: {
    id: "cricket",
    recoveryTier: "moderate",
    focusMuscles: ["core", "shoulders", "glutes", "hamstrings"],
    primary: ["shoulders", "glutes", "hamstrings"],
    secondary: ["back", "forearms", "quads"],
    threeDaySplit: "upper_lower_full",
    squat: GYM_SQUAT,
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "bench_press", "incline_db_press"],
    pull: GYM_PULL,
    anchors: ["pallof_press_cable", "external_rotation_cable", "face_pull"],
    accessories: ["hip_thrust", "woodchopper_cable", "wrist_curl_dumbbell", "dead_bug"],
  },
  basketball: {
    id: "basketball",
    recoveryTier: "high",
    focusMuscles: ["quads", "glutes", "calves", "core"],
    primary: ["quads", "glutes", "calves"],
    secondary: ["hamstrings", "shoulders", "back"],
    threeDaySplit: "full_body_abc",
    squat: ["back_squat", "squat_barbell", "bulgarian_split_squat_barbell", "leg_press"],
    hinge: GYM_HINGE,
    push: GYM_PUSH,
    pull: GYM_PULL,
    anchors: ["standing_calf_raise", "calf_raise", "side_plank"],
    accessories: ["hip_thrust", "face_pull", "pallof_press_cable"],
  },
  tennis: {
    id: "tennis",
    recoveryTier: "moderate",
    focusMuscles: ["shoulders", "core", "quads", "glutes"],
    primary: ["shoulders", "quads", "glutes"],
    secondary: ["forearms", "back", "calves"],
    threeDaySplit: "upper_lower_full",
    squat: ["bulgarian_split_squat_barbell", "back_squat", "step_up_dumbbell", "leg_press"],
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "incline_db_press", "bench_press"],
    pull: GYM_PULL,
    anchors: ["external_rotation_cable", "face_pull", "pallof_press_cable"],
    accessories: ["hip_thrust", "wrist_curl_dumbbell", "calf_raise", "woodchopper_cable"],
  },
  volleyball: {
    id: "volleyball",
    recoveryTier: "moderate",
    focusMuscles: ["quads", "glutes", "calves", "shoulders"],
    primary: ["quads", "glutes", "calves", "shoulders"],
    secondary: ["hamstrings", "back"],
    threeDaySplit: "upper_lower_full",
    squat: ["back_squat", "squat_barbell", "leg_press", "step_up_dumbbell"],
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "incline_db_press", "bench_press"],
    pull: GYM_PULL,
    anchors: ["calf_raise", "external_rotation_cable", "face_pull"],
    accessories: ["hip_thrust", "pallof_press_cable", "side_plank"],
  },
  table_tennis: {
    id: "table_tennis",
    recoveryTier: "low",
    focusMuscles: ["forearms", "core", "shoulders", "quads"],
    primary: ["forearms", "shoulders", "quads"],
    secondary: ["glutes", "back", "calves"],
    threeDaySplit: "upper_lower_full",
    squat: GYM_SQUAT,
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "incline_db_press", "bench_press"],
    pull: GYM_PULL,
    anchors: ["wrist_curl_dumbbell", "reverse_wrist_curl_dumbbell", "pallof_press_cable"],
    accessories: ["hip_thrust", "face_pull", "dead_bug", "calf_raise", "hammer_curl"],
  },
  badminton: {
    id: "badminton",
    recoveryTier: "moderate",
    focusMuscles: ["quads", "glutes", "calves", "shoulders"],
    primary: ["quads", "glutes", "calves", "shoulders"],
    secondary: ["forearms", "hamstrings"],
    threeDaySplit: "upper_lower_full",
    squat: ["bulgarian_split_squat_barbell", "step_up_dumbbell", "back_squat", "goblet_squat"],
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "incline_db_press", "bench_press"],
    pull: GYM_PULL,
    anchors: ["calf_raise", "external_rotation_cable", "tibialis_raise"],
    accessories: ["hip_thrust", "wrist_curl_dumbbell", "face_pull", "pallof_press_cable"],
  },
  running: {
    id: "running",
    recoveryTier: "moderate",
    focusMuscles: ["calves", "glutes", "hamstrings", "quads"],
    primary: ["calves", "glutes", "hamstrings", "quads"],
    secondary: [],
    threeDaySplit: "full_body_abc",
    squat: ["back_squat", "squat_barbell", "step_up_dumbbell", "goblet_squat"],
    hinge: ["single_leg_romanian_deadlift_dumbbell", "deadlift_trap_bar", "romanian_deadlift"],
    push: ["incline_db_press", "bench_press"],
    pull: ["seated_cable_row", "lat_pulldown", "db_row"],
    anchors: ["hip_abductor_machine", "tibialis_raise", "seated_calf_raise_plate_loaded"],
    accessories: ["hip_thrust", "standing_calf_raise_smith_machine", "calf_raise", "side_plank", "dead_bug"],
  },
  swimming: {
    id: "swimming",
    recoveryTier: "low",
    focusMuscles: ["back", "core", "shoulders", "glutes"],
    primary: ["back", "shoulders", "glutes", "quads"],
    secondary: ["chest", "hamstrings", "calves", "biceps", "triceps"],
    threeDaySplit: "upper_lower_full",
    squat: ["back_squat", "leg_press", "single_leg_press_machine"],
    hinge: ["romanian_deadlift", "deadlift_trap_bar", "leg_curl"],
    push: ["bench_press", "incline_db_press", "shoulder_press_db"],
    pull: ["lat_pulldown", "seated_cable_row_v_grip_cable", "seated_cable_row", "neutral_grip_pull_up", "db_row"],
    anchors: ["external_rotation_cable", "external_rotation_band", "face_pull"],
    accessories: ["hip_thrust", "ab_wheel", "dead_bug"],
  },
  cycling: {
    id: "cycling",
    recoveryTier: "low",
    focusMuscles: ["quads", "glutes", "hamstrings", "core"],
    primary: ["quads", "glutes", "hamstrings"],
    secondary: ["calves", "back"],
    threeDaySplit: "full_body_abc",
    squat: ["back_squat", "squat_barbell", "leg_press", "bulgarian_split_squat_barbell"],
    hinge: GYM_HINGE,
    push: GYM_PUSH,
    pull: GYM_PULL,
    anchors: ["pallof_press_cable", "dead_bug"],
    accessories: ["hip_thrust", "calf_raise", "face_pull", "seated_cable_row"],
  },
  boxing: {
    id: "boxing",
    recoveryTier: "high",
    focusMuscles: ["core", "shoulders", "back", "glutes"],
    primary: ["shoulders", "back", "glutes"],
    secondary: ["chest", "triceps", "forearms", "quads"],
    threeDaySplit: "upper_lower_full",
    squat: GYM_SQUAT,
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "bench_press", "incline_db_press"],
    pull: GYM_PULL,
    anchors: ["pallof_press_cable", "face_pull", "landmine_rotation_barbell"],
    accessories: ["hip_thrust", "woodchopper_cable", "wrist_curl_dumbbell", "neck_flexion_machine"],
  },
  mma: {
    id: "mma",
    recoveryTier: "high",
    focusMuscles: ["back", "forearms", "glutes", "hamstrings", "core"],
    primary: ["back", "forearms", "glutes", "hamstrings"],
    secondary: ["quads", "chest", "shoulders"],
    threeDaySplit: "full_body_abc",
    squat: GYM_SQUAT,
    hinge: ["deadlift_trap_bar", "romanian_deadlift", "deadlift"],
    push: GYM_PUSH,
    pull: ["lat_pulldown", "seated_cable_row", "db_row", "neutral_grip_pull_up", "barbell_row"],
    anchors: ["farmers_carry_dumbbell", "farmers_walk", "pallof_press_cable"],
    accessories: ["hip_thrust", "wrist_curl_dumbbell", "neck_flexion_machine", "face_pull"],
  },
  handball: {
    id: "handball",
    recoveryTier: "high",
    focusMuscles: ["shoulders", "core", "quads", "glutes"],
    primary: ["shoulders", "quads", "glutes"],
    secondary: ["hamstrings", "back", "calves"],
    threeDaySplit: "upper_lower_full",
    squat: ["back_squat", "bulgarian_split_squat_barbell", "leg_press"],
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "incline_db_press", "bench_press"],
    pull: GYM_PULL,
    anchors: ["external_rotation_cable", "copenhagen_plank", "face_pull"],
    accessories: ["hip_thrust", "pallof_press_cable", "calf_raise", "nordic_hamstring_curl"],
  },
  padel: {
    id: "padel",
    recoveryTier: "moderate",
    focusMuscles: ["glutes", "quads", "shoulders", "core"],
    primary: ["glutes", "quads", "shoulders"],
    secondary: ["forearms", "calves", "back"],
    threeDaySplit: "upper_lower_full",
    squat: ["bulgarian_split_squat_barbell", "back_squat", "step_up_dumbbell", "leg_press"],
    hinge: GYM_HINGE,
    push: ["shoulder_press_db", "incline_db_press", "bench_press"],
    pull: GYM_PULL,
    anchors: ["external_rotation_cable", "face_pull", "wrist_curl_dumbbell"],
    accessories: ["hip_thrust", "pallof_press_cable", "calf_raise", "woodchopper_cable"],
  },
  squash: {
    id: "squash",
    recoveryTier: "moderate",
    focusMuscles: ["quads", "glutes", "hamstrings", "core"],
    primary: ["quads", "glutes", "hamstrings"],
    secondary: ["calves", "forearms", "shoulders", "back"],
    threeDaySplit: "full_body_abc",
    squat: ["bulgarian_split_squat_barbell", "back_squat", "step_up_dumbbell", "goblet_squat"],
    hinge: GYM_HINGE,
    push: GYM_PUSH,
    pull: GYM_PULL,
    anchors: ["pallof_press_cable", "side_plank", "calf_raise"],
    accessories: ["hip_thrust", "wrist_curl_dumbbell", "face_pull"],
  },
};

export const GENERIC_KEYS = {
  squat: GYM_SQUAT,
  hinge: GYM_HINGE,
  push: GYM_PUSH,
  pull: GYM_PULL,
  core: ["pallof_press_cable", "dead_bug", "plank", "side_plank"] as const,
  accessories: ["calf_raise", "face_pull", "db_curl", "triceps_pushdown", "hip_thrust"] as const,
};

export const KEYS_FOR_GROUP: Record<LibraryGroup, readonly string[]> = {
  chest: ["bench_press", "incline_db_press", "chest_press_machine", "db_bench"],
  back: ["lat_pulldown", "seated_cable_row", "db_row", "barbell_row", "neutral_grip_pull_up"],
  shoulders: ["shoulder_press_db", "face_pull", "lateral_raise_db", "overhead_press_barbell"],
  biceps: ["db_curl", "hammer_curl", "barbell_curl", "cable_curl"],
  triceps: ["triceps_pushdown", "dip", "skullcrusher"],
  forearms: ["wrist_curl_dumbbell", "farmers_carry_dumbbell", "hammer_curl", "reverse_curl_dumbbell"],
  quads: ["back_squat", "squat_barbell", "leg_press", "bulgarian_split_squat_barbell", "goblet_squat"],
  hamstrings: ["romanian_deadlift", "deadlift_trap_bar", "leg_curl", "nordic_hamstring_curl"],
  glutes: ["hip_thrust", "bulgarian_split_squat_barbell", "back_squat"],
  calves: ["calf_raise", "standing_calf_raise", "tibialis_raise"],
  core: ["pallof_press_cable", "dead_bug", "plank", "ab_wheel"],
  traps: ["db_shrug", "shrug_barbell"],
  neck: ["neck_flexion_machine"],
  hips: ["copenhagen_plank", "hip_abductor_machine", "hip_adductor_machine"],
  full_body: ["farmers_walk"],
};

export function isSportId(value: unknown): value is SportId {
  return typeof value === "string" && (SPORT_IDS as readonly string[]).includes(value);
}

export function isSportDays(value: unknown): value is SportDays {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 7;
}

export function sportPriorities(sport: SportProfile, aesthetic?: LibraryGroup | null): MusclePriorities {
  const out: MusclePriorities = {};
  for (const g of RANKABLE_MUSCLES) out[g] = "maintenance";
  for (const g of sport.secondary) out[g] = "normal";
  for (const g of sport.primary) out[g] = "priority";
  if (aesthetic && RANKABLE_MUSCLES.includes(aesthetic)) out[aesthetic] = "priority";
  return out;
}

export function allCatalogKeys(): string[] {
  const keys = new Set<string>();
  for (const sport of Object.values(SPORTS)) {
    for (const list of [sport.squat, sport.hinge, sport.push, sport.pull, sport.anchors, sport.accessories]) {
      for (const k of list) keys.add(k);
    }
  }
  for (const list of Object.values(GENERIC_KEYS)) for (const k of list) keys.add(k);
  for (const list of Object.values(KEYS_FOR_GROUP)) for (const k of list) keys.add(k);
  return [...keys];
}
