import { day, x } from "./templateTypes";
import type { TemplateDay } from "./templateTypes";

/**
 * "Inspired by" athlete splits: published splits of bodybuilders, rebuilt as GAIN's own data (day names, library exercises,
 * sets and reps). No article text is copied. Each split links to the source page that documents it.
 *
 * exercises:
 *  - "sourced": every exercise is one the source lists for that person (mapped to the closest library exercise).
 *  - "structure": the source documents the days and body parts (or presents its exercise list as a model / sample, not the
 *    person's own list). Days are filled with GAIN's own exercise suggestions for those muscles and are labelled that way.
 *  - "partial": some days use exercises the source attributes to the person, the other days use GAIN's suggestions.
 */
export type InspiredExercises = "sourced" | "structure" | "partial";

export interface InspiredDay extends TemplateDay {
  /** "source": the exercises are the ones the source lists for this person. "gain": GAIN's own suggestions for the day's muscles. */
  exercisesFrom: "source" | "gain";
}

export interface InspiredSplit {
  id: string;
  personEn: string;
  personAr: string;
  exercises: InspiredExercises;
  /** Short English/Arabic note on the schedule (rest days, cycle length). Our own words. */
  noteEn: string;
  noteAr: string;
  schedule: InspiredDay[];
}

const src = (en: string, ar: string, exercises: TemplateDay["exercises"]): InspiredDay => ({ ...day(en, ar, exercises), exercisesFrom: "source" });
const gain = (en: string, ar: string, exercises: TemplateDay["exercises"]): InspiredDay => ({ ...day(en, ar, exercises), exercisesFrom: "gain" });

export const INSPIRED_SPLITS: InspiredSplit[] = [
  {
    id: "inspired_dorian_yates", personEn: "Dorian Yates", personAr: "دوريان ييتس", exercises: "sourced",
    noteEn: "4 training days a week with rest days between. One all-out working set per exercise after warm-ups.",
    noteAr: "4 أيام تمرين في الأسبوع وبينهم أيام راحة. مجموعة شغل واحدة لحد الفشل في كل تمرين بعد الإحماء.",
    schedule: [
      src("Delts, traps, triceps and abs", "كتف وترابيس وترايسبس وبطن", [
        x("shoulder_press_smith_machine", 1, 8, false, 10), x("seated_lateral_raise_dumbbell", 1, 8, false, 10), x("single_arm_lateral_raise_cable", 1, 8, false, 10),
        x("db_shrug", 1, 10, false, 12), x("triceps_pushdown", 1, 8, false, 10), x("skullcrusher_ez_bar", 1, 8, false, 10), x("single_arm_triceps_pushdown_cable", 1, 8, false, 10),
        x("crunch", 3, 20, false, 25), x("reverse_crunch", 3, 12, false, 15),
      ]),
      src("Back and rear delts", "ضهر وكتف خلفي", [
        x("iso_lateral_lat_pulldown_machine", 1, 8, false, 10), x("barbell_row", 1, 8, false, 10), x("iso_lateral_row_machine", 1, 8, false, 10), x("seated_cable_row", 1, 8, false, 10),
        x("rear_delt_reverse_fly_machine", 1, 8, false, 10), x("bent_over_rear_delt_raise_dumbbell", 1, 8, false, 10), x("back_extension_hyperextension", 1, 10, false, 12), x("deadlift", 2, 8, false, 8),
      ]),
      src("Chest, biceps and abs", "صدر وبايسبس وبطن", [
        x("incline_bench_barbell", 1, 8, false, 8), x("chest_press_plate_loaded", 1, 6, false, 8), x("incline_chest_fly_dumbbell", 1, 8, false, 8), x("cable_crossover", 1, 10, false, 12),
        x("seated_incline_curl_dumbbell", 1, 6, false, 8), x("ez_bar_biceps_curl", 1, 6, false, 8), x("bicep_curl_machine", 1, 6, false, 8),
        x("crunch", 3, 20, false, 25), x("reverse_crunch", 3, 12, false, 15),
      ]),
      src("Quads, hamstrings and calves", "أماميات وخلفيات الرجل وسمانة", [
        x("leg_extension", 1, 10, false, 12), x("leg_press", 1, 10, false, 12), x("hack_squat", 1, 8, false, 10),
        x("lying_leg_curl", 1, 8, false, 10), x("stiff_leg_deadlift_barbell", 1, 10, false, 10), x("single_leg_curl_machine", 1, 8, false, 10),
        x("standing_calf_raise", 1, 10, false, 12), x("seated_calf_raise_plate_loaded", 1, 10, false, 12),
      ]),
    ],
  },
  {
    id: "inspired_arnold", personEn: "Arnold Schwarzenegger", personAr: "أرنولد شوارزنيجر", exercises: "structure",
    noteEn: "6 days a week: chest and back, shoulders and arms, legs, then the same three again.",
    noteAr: "6 أيام في الأسبوع: صدر وضهر، كتف ودراعات، أرجل، وبعدين نفس التلاتة تاني.",
    schedule: [
      gain("Chest and back A", "صدر وضهر أ", [x("bench_press", 4, 8, true), x("incline_db_press", 3, 10), x("cable_fly", 3, 12), x("pullup", 3, 8), x("barbell_row", 3, 8), x("seated_cable_row", 3, 10)]),
      gain("Shoulders and arms A", "كتف ودراعات أ", [x("overhead_press_barbell", 4, 8), x("lateral_raise_db", 3, 12), x("rear_delt_fly_db", 3, 12), x("barbell_curl", 3, 10), x("skullcrusher", 3, 10)]),
      gain("Legs A", "أرجل أ", [x("back_squat", 4, 8, true), x("leg_press", 3, 10), x("romanian_deadlift", 3, 8), x("leg_curl", 3, 10), x("calf_raise", 4, 10)]),
      gain("Chest and back B", "صدر وضهر ب", [x("chest_press_machine", 3, 10), x("incline_bench_barbell", 3, 8), x("pec_deck", 3, 12), x("lat_pulldown", 3, 10), x("db_row", 3, 10), x("seated_row_machine", 3, 10)]),
      gain("Shoulders and arms B", "كتف ودراعات ب", [x("shoulder_press_db", 3, 10), x("cable_lateral_raise", 3, 12), x("reverse_pec_deck", 3, 12), x("cable_curl", 3, 10), x("overhead_triceps_cable", 3, 10), x("triceps_pushdown", 2, 12)]),
      gain("Legs B", "أرجل ب", [x("hack_squat", 4, 8), x("bulgarian_split_squat", 3, 10), x("lying_leg_curl", 3, 10), x("leg_extension", 3, 12), x("standing_calf_raise", 4, 12)]),
    ],
  },
  {
    id: "inspired_frank_zane", personEn: "Frank Zane", personAr: "فرانك زين", exercises: "sourced",
    noteEn: "Pull, legs, push, then a rest day, and repeat.",
    noteAr: "سحب، أرجل، دفع، وبعدين يوم راحة، وكرر.",
    schedule: [
      src("Pull", "سحب", [
        x("deadlift", 3, 10, true, 15), x("rack_pull_barbell", 3, 8, false, 10), x("t_bar_row", 3, 10), x("lat_pulldown", 3, 10), x("db_row", 3, 10),
        x("concentration_curl", 3, 8, false, 10), x("db_curl", 3, 8, false, 10), x("seated_incline_curl_dumbbell", 3, 8, false, 10),
        x("reverse_curl_barbell", 2, 12), x("wrist_curl_barbell", 2, 20),
      ]),
      src("Legs", "أرجل", [
        x("back_squat", 6, 8, true, 15), x("leg_press", 3, 10, false, 15), x("lying_leg_curl", 3, 10, false, 12), x("leg_extension", 3, 8, false, 12),
        x("standing_calf_raise", 3, 15, false, 20), x("donkey_calf_raise", 4, 20, false, 25), x("seated_calf_raise_plate_loaded", 1, 20),
      ]),
      src("Push", "دفع", [
        x("bench_press", 6, 2, true, 12), x("incline_db_press", 4, 4, false, 10), x("decline_chest_fly_dumbbell", 3, 8, false, 12), x("pullover_dumbbell", 3, 8, false, 12),
        x("close_grip_bench", 3, 8, false, 12), x("single_arm_tricep_extension_dumbbell", 3, 8, false, 12), x("triceps_pushdown_v_bar", 3, 8, false, 12),
        x("bent_over_rear_delt_raise_dumbbell", 3, 10, false, 15), x("single_arm_lateral_raise_cable", 3, 8, false, 12),
      ]),
    ],
  },
  {
    id: "inspired_jay_cutler", personEn: "Jay Cutler", personAr: "جاي كاتلر", exercises: "sourced",
    noteEn: "Chest and calves, arms, back, rest, shoulders and traps, legs, rest.",
    noteAr: "صدر وسمانة، دراعات، ضهر، راحة، كتف وترابيس، أرجل، راحة.",
    schedule: [
      src("Chest and calves", "صدر وسمانة", [
        x("iso_lateral_incline_press_machine", 3, 8, false, 10), x("db_bench", 3, 8, false, 10), x("incline_chest_fly_dumbbell", 3, 10, false, 12), x("chest_dip", 3, 10, false, 12),
        x("decline_bench_press_barbell", 3, 10, false, 12), x("standing_calf_raise", 3, 12, false, 15), x("seated_calf_raise_plate_loaded", 3, 12, false, 15),
      ]),
      src("Arms", "دراعات", [
        x("triceps_rope_pushdown", 3, 12, false, 15), x("triceps_pushdown_straight_bar", 3, 10, false, 12), x("close_grip_bench", 3, 10, false, 12), x("dip_machine", 3, 10, false, 12),
        x("skullcrusher_ez_bar", 3, 10, false, 12), x("reverse_grip_triceps_pushdown_cable", 3, 10, false, 12),
        x("db_curl", 3, 8, false, 10), x("incline_curl_cable", 3, 10, false, 12), x("preacher_curl_barbell", 3, 10, false, 12), x("hammer_curl", 3, 10, false, 12), x("overhead_curl_cable", 3, 10, false, 12),
      ]),
      src("Back", "ضهر", [
        x("reverse_grip_lat_pulldown_cable", 3, 8, false, 10), x("wide_grip_lat_pulldown_cable", 3, 10, false, 12), x("deadlift", 3, 6, true, 8), x("t_bar_row", 3, 8, false, 10),
        x("db_row", 3, 10, false, 12), x("barbell_row", 3, 10, false, 12), x("seated_cable_row", 3, 10, false, 12),
      ]),
      src("Shoulders and traps", "كتف وترابيس", [
        x("seated_lateral_raise_dumbbell", 3, 10, false, 12), x("shoulder_press_db", 3, 8, false, 10), x("machine_shoulder_press", 3, 10, false, 12),
        x("reverse_pec_deck", 3, 10, false, 12), x("db_shrug", 3, 10, false, 12), x("upright_row_barbell", 3, 10, false, 12),
      ]),
      src("Legs", "أرجل", [
        x("back_squat", 3, 8, true, 10), x("leg_press", 3, 10, false, 12), x("db_lunge", 3, 10, false, 12), x("hack_squat", 3, 10, false, 12), x("leg_extension", 3, 12, false, 15),
        x("leg_curl", 3, 10, false, 12), x("lying_leg_curl", 3, 10, false, 12), x("romanian_deadlift", 3, 8, false, 10), x("standing_leg_curl_machine", 3, 10, false, 12),
        x("hip_abductor_machine", 3, 10, false, 12), x("hip_adductor_machine", 3, 10, false, 12),
      ]),
    ],
  },
  {
    id: "inspired_phil_heath", personEn: "Phil Heath", personAr: "فيل هيث", exercises: "sourced",
    noteEn: "Legs; chest and triceps; rest; back and biceps; shoulders and traps.",
    noteAr: "أرجل، صدر وترايسبس، راحة، ضهر وبايسبس، كتف وترابيس.",
    schedule: [
      src("Legs", "أرجل", [
        x("stiff_leg_deadlift_barbell", 4, 8, false, 10), x("leg_curl", 4, 15, false, 20), x("lying_leg_curl", 7, 10, false, 12), x("front_squat", 3, 12), x("hack_squat", 3, 12),
        x("leg_extension", 4, 10, false, 12), x("leg_press", 7, 7), x("seated_calf_raise_plate_loaded", 4, 10, false, 12), x("standing_calf_raise", 7, 10, false, 12), x("calf_press_on_leg_press", 7, 10, false, 12),
      ]),
      src("Chest and triceps", "صدر وترايسبس", [
        x("incline_db_press", 4, 10, false, 12), x("low_cable_fly", 4, 10, false, 12), x("chest_press_plate_loaded", 3, 10, false, 12), x("pec_deck", 7, 10, false, 12), x("chest_dip", 3, 10, false, 12),
        x("close_grip_bench", 3, 10, false, 12), x("triceps_pushdown", 3, 10, false, 12), x("skullcrusher", 7, 10, false, 12),
      ]),
      src("Back and biceps", "ضهر وبايسبس", [
        x("wide_pull_up", 3, 10, false, 12), x("chin_up", 3, 10, false, 12), x("t_bar_row", 4, 10, false, 12), x("barbell_row", 4, 10, false, 12), x("db_row", 3, 10, false, 12), x("straight_arm_pulldown", 7, 10, false, 12),
        x("ez_bar_biceps_curl", 3, 12), x("hammer_curl", 3, 12), x("concentration_curl", 3, 12), x("preacher_curl_machine", 7, 8, false, 10),
      ]),
      src("Shoulders and traps", "كتف وترابيس", [
        x("shoulder_press_smith_machine", 4, 10, false, 12), x("front_raise_dumbbell", 4, 10, false, 12), x("upright_row_barbell", 4, 10, false, 12), x("lateral_raise_db", 7, 10, false, 12),
        x("db_shrug", 4, 12), x("shrug_barbell", 4, 12),
      ]),
    ],
  },
  {
    id: "inspired_lee_haney", personEn: "Lee Haney", personAr: "لي هاني", exercises: "sourced",
    noteEn: "An 8-day cycle: chest and arms, legs, back and shoulders, rest, then second versions of the same three, rest. Calves and abs end each session. The 6 sessions are stored in order.",
    noteAr: "دورة من 8 أيام: صدر ودراعات، أرجل، ضهر وكتف، راحة، وبعدين نسخة تانية من نفس التلاتة، وراحة. السمانة والبطن في آخر كل حصة. الـ 6 حصص متسجلين بالترتيب.",
    schedule: [
      src("Chest and arms (1)", "صدر ودراعات (1)", [
        x("bench_press", 4, 6, true, 8), x("db_bench", 3, 8, false, 10), x("incline_bench_barbell", 4, 6, false, 8), x("incline_db_press", 3, 8, false, 10),
        x("barbell_curl", 4, 8, false, 10), x("preacher_curl_barbell", 4, 8, false, 10), x("overhead_triceps_cable", 4, 10, false, 12), x("skullcrusher", 4, 6, false, 8),
        x("standing_calf_raise", 6, 15, false, 20), x("seated_calf_raise_plate_loaded", 3, 15, false, 20), x("hanging_leg_raise", 4, 15, false, 20),
      ]),
      src("Legs (1)", "أرجل (1)", [
        x("leg_extension", 4, 12, false, 15), x("leg_press", 4, 10, false, 12), x("back_squat", 4, 8, true, 10), x("leg_curl", 4, 8, false, 10), x("stiff_leg_deadlift_barbell", 3, 6, false, 8),
        x("standing_calf_raise", 6, 15, false, 20), x("seated_calf_raise_plate_loaded", 3, 15, false, 20),
      ]),
      src("Back and shoulders (1)", "ضهر وكتف (1)", [
        x("lat_pulldown", 4, 8, false, 10), x("barbell_row", 4, 6, false, 8), x("seated_cable_row", 4, 8, false, 10),
        x("overhead_press_barbell", 4, 6, false, 8), x("lateral_raise_db", 4, 8, false, 10), x("upright_row_barbell", 4, 6, false, 8),
        x("standing_calf_raise", 6, 15, false, 20), x("seated_calf_raise_plate_loaded", 3, 15, false, 20),
      ]),
      src("Chest and arms (2)", "صدر ودراعات (2)", [
        x("bench_press", 4, 6, true, 8), x("incline_bench_barbell", 4, 8, false, 10), x("chest_fly_dumbbell", 4, 10), x("chest_dip", 3, 12, false, 15), x("cable_crossover", 3, 12, false, 15),
        x("barbell_curl", 4, 6, false, 8), x("seated_incline_curl_dumbbell", 4, 8, false, 10), x("concentration_curl", 4, 8, false, 10),
        x("overhead_triceps_cable", 4, 12, false, 15), x("single_arm_tricep_extension_dumbbell", 4, 8, false, 10), x("reverse_grip_triceps_pushdown_cable", 3, 10, false, 12),
        x("standing_calf_raise", 6, 15, false, 20), x("hanging_leg_raise", 4, 15, false, 20),
      ]),
      src("Legs (2)", "أرجل (2)", [
        x("leg_extension", 4, 12, false, 15), x("leg_press", 4, 10, false, 12), x("back_squat", 4, 8, true, 10), x("leg_curl", 4, 8, false, 10), x("stiff_leg_deadlift_barbell", 3, 6, false, 8),
        x("standing_calf_raise", 6, 15, false, 20), x("seated_calf_raise_plate_loaded", 3, 15, false, 20),
      ]),
      src("Back and shoulders (2)", "ضهر وكتف (2)", [
        x("close_grip_lat_pulldown_cable", 4, 10, false, 12), x("barbell_row", 4, 8, false, 10), x("seated_cable_row", 4, 8, false, 10), x("db_row", 4, 8, false, 10),
        x("overhead_press_barbell", 4, 6, false, 8), x("lateral_raise_db", 4, 8, false, 10), x("upright_row_barbell", 4, 6, false, 8),
        x("standing_calf_raise", 6, 15, false, 20), x("hanging_leg_raise", 4, 15, false, 20),
      ]),
    ],
  },
  {
    id: "inspired_mike_mentzer", personEn: "Mike Mentzer", personAr: "مايك مينتزر", exercises: "sourced",
    noteEn: "Heavy Duty, low volume: push, pull, legs and abs, one working set per exercise, with long rest between sessions.",
    noteAr: "هيفي ديوتي بحجم قليل: دفع، سحب، أرجل وبطن، مجموعة شغل واحدة في كل تمرين، وراحة طويلة بين الحصص.",
    schedule: [
      src("Push", "دفع", [
        x("pec_deck", 1, 8, false, 10), x("incline_bench_barbell", 1, 6, false, 10), x("lateral_raise_db", 1, 6, false, 10), x("bent_over_rear_delt_raise_dumbbell", 1, 6, false, 10),
        x("skullcrusher", 1, 6, false, 10), x("dip", 1, 6, false, 10),
      ]),
      src("Pull", "سحب", [
        x("pullover_machine", 1, 8, false, 10), x("reverse_grip_lat_pulldown_cable", 1, 6, false, 10), x("barbell_row", 1, 6, false, 10), x("db_shrug", 1, 6, false, 10),
        x("deadlift", 1, 6, true, 10), x("barbell_curl", 1, 8, false, 10),
      ]),
      src("Legs and abs", "أرجل وبطن", [
        x("leg_extension", 1, 8, false, 12), x("back_squat", 1, 6, true, 10), x("standing_calf_raise", 1, 6, false, 12), x("leg_curl", 1, 6, false, 10), x("crunch", 1, 15, false, 20),
      ]),
    ],
  },
  {
    id: "inspired_chris_bumstead", personEn: "Chris Bumstead", personAr: "كريس بامستيد", exercises: "sourced",
    noteEn: "An 8-day off-season cycle: quads and calves; chest; back thickness; rest; shoulders; hamstrings and back width; arms; rest. The 6 sessions are stored in order.",
    noteAr: "دورة تضخيم من 8 أيام: أماميات الرجل وسمانة، صدر، ضهر (سُمك)، راحة، كتف، خلفيات الرجل وضهر (عرض)، دراعات، راحة. الـ 6 حصص متسجلين بالترتيب.",
    schedule: [
      src("Quads and calves", "أماميات الرجل وسمانة", [
        x("leg_extension", 2, 20), x("squat_smith_machine", 2, 6, true, 10), x("single_leg_press_machine", 3, 8, false, 10), x("sissy_squat", 3, 12, false, 15), x("seated_calf_raise_plate_loaded", 3, 10, false, 12),
      ]),
      src("Chest", "صدر", [
        x("incline_db_press", 2, 8, false, 10), x("incline_chest_fly_dumbbell", 2, 8, false, 10), x("iso_lateral_incline_press_machine", 2, 6, false, 10), x("pec_deck", 3, 15),
        x("skullcrusher_ez_bar", 2, 8, false, 10), x("push_up", 2, 10),
      ]),
      src("Back thickness", "ضهر (سُمك)", [
        x("reverse_grip_lat_pulldown_cable", 3, 10, false, 12), x("chest_supported_row_dumbbell", 2, 8, false, 10), x("t_bar_row", 2, 8, false, 10), x("chest_supported_row_machine", 2, 10, false, 12),
        x("straight_arm_pulldown", 2, 10, false, 12), x("preacher_curl_machine", 2, 10, false, 12),
      ]),
      src("Shoulders", "كتف", [
        x("shoulder_press_db", 2, 6, false, 10), x("machine_shoulder_press", 3, 6, false, 10), x("seated_lateral_raise_dumbbell", 2, 8, false, 10), x("lateral_raise_machine", 2, 10, false, 12),
        x("reverse_pec_deck", 2, 10, false, 12), x("pec_deck", 2, 10, false, 12),
      ]),
      src("Hamstrings and back width", "خلفيات الرجل وضهر (عرض)", [
        x("lying_leg_curl", 2, 8, false, 10), x("deadlift", 2, 4, true, 8), x("leg_curl", 2, 8, false, 10), x("standing_leg_curl_machine", 2, 8, false, 10),
        x("wide_grip_lat_pulldown_cable", 3, 8, false, 10), x("straight_arm_pulldown", 2, 10, false, 12),
      ]),
      src("Arms", "دراعات", [
        x("triceps_rope_pushdown", 2, 8, false, 10), x("incline_skullcrusher_dumbbell", 2, 8, false, 10), x("preacher_curl_ez_bar", 3, 8, false, 10), x("db_curl", 2, 10, false, 12),
        x("cross_body_triceps_extension_cable", 2, 10, false, 15), x("cable_curl", 2, 10, false, 12),
      ]),
    ],
  },
  {
    id: "inspired_big_ramy", personEn: "Big Ramy", personAr: "بيج رامي", exercises: "partial",
    noteEn: "Monday chest, Tuesday legs, Wednesday delts, Thursday back, Friday arms.",
    noteAr: "الاتنين صدر، التلات أرجل، الأربع كتف، الخميس ضهر، الجمعة دراعات.",
    schedule: [
      gain("Chest", "صدر", [x("bench_press", 4, 8, true), x("incline_db_press", 3, 10), x("cable_fly", 3, 12), x("dip", 3, 8)]),
      gain("Legs", "أرجل", [x("back_squat", 4, 8, true), x("leg_press", 3, 10), x("romanian_deadlift", 3, 8), x("leg_extension", 3, 12), x("leg_curl", 3, 10), x("calf_raise", 4, 10)]),
      gain("Delts", "كتف", [x("shoulder_press_db", 4, 8), x("lateral_raise_db", 4, 12), x("rear_delt_fly_db", 3, 12), x("db_shrug", 3, 10)]),
      src("Back", "ضهر", [x("db_row", 3, 6, false, 15), x("lat_pulldown", 3, 6, false, 15), x("seated_cable_row", 3, 6, false, 15), x("machine_row", 3, 6, false, 15), x("iso_lateral_lat_pulldown_machine", 3, 6, false, 15), x("barbell_row", 3, 6, false, 15)]),
      gain("Arms", "دراعات", [x("barbell_curl", 3, 8), x("skullcrusher", 3, 8), x("hammer_curl", 3, 10), x("triceps_pushdown", 3, 10), x("seated_incline_curl_dumbbell", 2, 10), x("overhead_triceps_cable", 2, 10)]),
    ],
  },
  {
    id: "inspired_mohamed_makkawy", personEn: "Mohamed Makkawy", personAr: "محمد مكاوي", exercises: "sourced",
    noteEn: "6 days, one body part a day: chest, back, legs, abs, shoulders, arms.",
    noteAr: "6 أيام، عضلة في كل يوم: صدر، ضهر، أرجل، بطن، كتف، دراعات.",
    schedule: [
      src("Chest", "صدر", [x("bench_press", 5, 8, true), x("incline_bench_barbell", 5, 8), x("incline_db_press", 5, 8), x("pullover_dumbbell", 5, 8), x("chest_dip", 5, 8), x("straight_arm_pulldown", 5, 10)]),
      src("Back", "ضهر", [x("chest_supported_row_machine", 5, 8), x("pullup", 5, 8), x("behind_the_neck_lat_pulldown_cable", 5, 8), x("wide_grip_lat_pulldown_cable", 5, 8)]),
      src("Legs", "أرجل", [x("hack_squat", 5, 8, true), x("leg_curl", 5, 10), x("leg_extension", 5, 8), x("seated_calf_raise_plate_loaded", 5, 15), x("standing_calf_raise", 5, 15)]),
      src("Abs", "بطن", [x("lying_leg_raise", 5, 15, false, 25), x("hanging_leg_raise", 5, 15, false, 25), x("hanging_knee_raise", 5, 15, false, 25), x("sit_up", 5, 15, false, 25), x("oblique_crunch", 5, 15, false, 25)]),
      src("Shoulders", "كتف", [x("upright_row_barbell", 5, 8), x("lateral_raise_db", 5, 8), x("cable_lateral_raise", 5, 8)]),
      src("Arms", "دراعات", [x("seated_incline_curl_dumbbell", 5, 8), x("ez_bar_biceps_curl", 5, 8), x("cable_curl", 5, 10), x("triceps_dip", 5, 8), x("triceps_kickback_dumbbell", 5, 8), x("triceps_pushdown", 5, 8)]),
    ],
  },
  {
    id: "inspired_nasser_el_sonbaty", personEn: "Nasser El Sonbaty", personAr: "ناصر السنباطي", exercises: "sourced",
    noteEn: "6 days, one body part a day: chest, back, legs, shoulders, biceps, triceps.",
    noteAr: "6 أيام، عضلة في كل يوم: صدر، ضهر، أرجل، كتف، بايسبس، ترايسبس.",
    schedule: [
      src("Chest", "صدر", [x("incline_db_press", 4, 6, true, 10), x("chest_fly_dumbbell", 4, 10), x("decline_chest_fly_dumbbell", 4, 6, false, 10), x("cable_crossover", 4, 10)]),
      src("Back", "ضهر", [x("deadlift", 4, 8, true, 10), x("barbell_row", 4, 10, false, 12), x("lat_pulldown", 4, 10, false, 12), x("seated_cable_row", 4, 15, false, 20)]),
      src("Legs", "أرجل", [x("leg_extension", 3, 6, false, 20), x("back_squat", 4, 6, true, 15), x("leg_press", 4, 6, false, 20), x("hack_squat", 3, 6, false, 20), x("lying_leg_curl", 4, 6, false, 20), x("standing_leg_curl_machine", 4, 6, false, 20)]),
      src("Shoulders", "كتف", [x("shoulder_press_db", 3, 6, false, 12), x("bent_over_rear_delt_raise_dumbbell", 3, 6, false, 12), x("single_arm_lateral_raise_cable", 3, 6, false, 12), x("overhead_press_barbell", 3, 6, false, 12)]),
      src("Biceps", "بايسبس", [x("barbell_curl", 4, 10, false, 12), x("preacher_curl_barbell", 4, 10, false, 12), x("db_curl", 4, 10, false, 12), x("hammer_curl", 4, 10, false, 12)]),
      src("Triceps", "ترايسبس", [
        x("single_arm_tricep_extension_dumbbell", 3, 8, false, 12), x("overhead_triceps_extension_ez_bar", 3, 8, false, 12), x("triceps_rope_pushdown", 3, 8, false, 12),
        x("overhead_triceps_extension_rope", 3, 8, false, 12), x("overhead_triceps_extension_dumbbell", 3, 8, false, 12), x("close_grip_bench", 3, 8, false, 12),
      ]),
    ],
  },
  {
    id: "inspired_sam_sulek", personEn: "Sam Sulek", personAr: "سام سوليك", exercises: "structure",
    noteEn: "Four sessions in rotation: chest and side delts, back and rear delts, legs, arms.",
    noteAr: "أربع حصص بالتناوب: صدر وكتف جانبي، ضهر وكتف خلفي، أرجل، دراعات.",
    schedule: [
      gain("Chest and side delts", "صدر وكتف جانبي", [x("incline_db_press", 3, 8), x("chest_press_machine", 3, 10), x("pec_deck", 3, 12), x("lateral_raise_db", 3, 12)]),
      gain("Back and rear delts", "ضهر وكتف خلفي", [x("lat_pulldown", 3, 8, true), x("seated_cable_row", 3, 10), x("db_row", 3, 10), x("reverse_pec_deck", 3, 12)]),
      gain("Legs", "أرجل", [x("back_squat", 3, 8, true), x("leg_press", 3, 10), x("leg_extension", 3, 12), x("leg_curl", 3, 10), x("calf_raise", 3, 12)]),
      gain("Arms", "دراعات", [x("triceps_pushdown", 3, 10), x("db_curl", 3, 10), x("hammer_curl", 3, 10), x("overhead_triceps_cable", 3, 10)]),
    ],
  },
  {
    id: "inspired_lee_labrada", personEn: "Lee Labrada", personAr: "لي لابراد", exercises: "partial",
    noteEn: "His current split at 65, from his own video: chest and triceps, back and biceps, legs, shoulders and abs, full body, then two days of active recovery.",
    noteAr: "تقسيمته الحالية وهو في الـ 65، من فيديو ليه هو: صدر وترايسبس، ضهر وبايسبس، أرجل، كتف وبطن، جسم كامل، وبعدين يومين استشفاء نشط.",
    schedule: [
      src("Chest and triceps", "صدر وترايسبس", [x("incline_db_press", 3, 8), x("cable_crossover", 3, 10), x("dip", 3, 8), x("triceps_pushdown", 3, 10)]),
      src("Back and biceps", "ضهر وبايسبس", [x("lat_pulldown", 3, 8), x("seated_cable_row", 3, 10), x("barbell_curl", 3, 8), x("hammer_curl", 3, 10)]),
      src("Legs", "أرجل", [x("leg_press", 3, 10), x("walking_lunge_dumbbell", 3, 10), x("leg_curl", 3, 10), x("calf_raise", 3, 12)]),
      src("Shoulders and abs", "كتف وبطن", [x("shoulder_press_db", 3, 8), x("lateral_raise_db", 3, 12), x("hanging_leg_raise", 3, 10)]),
      gain("Full body", "جسم كامل", [x("goblet_squat", 3, 10), x("push_up", 3, 10), x("db_row", 3, 10), x("shoulder_press_db", 3, 10)]),
    ],
  },
  {
    id: "inspired_hunter_labrada", personEn: "Hunter Labrada", personAr: "هنتر لابراد", exercises: "structure",
    noteEn: "His 2024 modified push-pull split, in his own words: push, pull, rest, arms, legs, then two rest days.",
    noteAr: "تقسيمة دفع وسحب المعدّلة بتاعته لسنة 2024، بكلامه هو: دفع، سحب، راحة، دراعات، أرجل، وبعدين يومين راحة.",
    schedule: [
      gain("Push", "دفع", [x("bench_press", 4, 6, true), x("shoulder_press_db", 3, 8), x("incline_db_press", 3, 8), x("lateral_raise_db", 3, 12), x("triceps_pushdown", 3, 10)]),
      gain("Pull", "سحب", [x("lat_pulldown", 3, 8, true), x("barbell_row", 3, 8), x("seated_cable_row", 3, 10), x("face_pull", 3, 12), x("db_curl", 3, 10)]),
      gain("Arms", "دراعات", [x("barbell_curl", 3, 8), x("skullcrusher", 3, 8), x("hammer_curl", 3, 10), x("triceps_pushdown", 3, 10), x("overhead_triceps_cable", 2, 10)]),
      gain("Legs", "أرجل", [x("back_squat", 4, 6, true), x("romanian_deadlift", 3, 8), x("leg_press", 3, 10), x("leg_curl", 3, 10), x("calf_raise", 3, 10)]),
    ],
  },
  {
    id: "inspired_shaun_clarida", personEn: "Shaun Clarida", personAr: "شون كلاريدا", exercises: "structure",
    noteEn: "His split for the 2026 Mr. Olympia, from his own video: push, back and biceps, quad-focused legs, off, push, hamstring and glute focused legs, off.",
    noteAr: "تقسيمته لمستر أولمبيا 2026، من فيديو ليه هو: دفع، ضهر وبايسبس، أرجل تركيز أماميات، راحة، دفع، أرجل تركيز خلفيات وجلوتس، راحة.",
    schedule: [
      gain("Push (chest, shoulders, triceps) A", "دفع (صدر وكتف وترايسبس) أ", [x("bench_press", 4, 6, true), x("incline_db_press", 3, 8), x("shoulder_press_db", 3, 8), x("lateral_raise_db", 3, 12), x("triceps_pushdown", 3, 10)]),
      gain("Back and biceps", "ضهر وبايسبس", [x("lat_pulldown", 3, 8, true), x("barbell_row", 3, 8), x("seated_cable_row", 3, 10), x("db_curl", 3, 10), x("hammer_curl", 2, 10)]),
      gain("Legs (quad focused)", "أرجل (تركيز أماميات)", [x("back_squat", 4, 6, true), x("leg_press", 3, 10), x("leg_extension", 3, 12), x("leg_curl", 3, 10), x("calf_raise", 3, 12)]),
      gain("Push (chest, shoulders, triceps) B", "دفع (صدر وكتف وترايسبس) ب", [x("chest_press_machine", 3, 10), x("incline_bench_barbell", 3, 8), x("machine_shoulder_press", 3, 10), x("cable_lateral_raise", 3, 12), x("overhead_triceps_cable", 3, 10)]),
      gain("Legs (hamstrings and glutes)", "أرجل (خلفيات وجلوتس)", [x("romanian_deadlift", 4, 8, true), x("lying_leg_curl", 3, 10), x("hip_thrust", 3, 8), x("leg_extension", 3, 12), x("standing_calf_raise", 3, 12)]),
    ],
  },
  {
    id: "inspired_samson_dauda", personEn: "Samson Dauda", personAr: "سامسون داودا", exercises: "structure",
    noteEn: "His 2026 off-season split, from his own video: back, legs, shoulders, arms, rest, chest and calves, rest.",
    noteAr: "تقسيمة الأوف سيزون بتاعته لسنة 2026، من فيديو ليه هو: ضهر، أرجل، كتف، دراعات، راحة، صدر وسمانة، راحة.",
    schedule: [
      gain("Back", "ضهر", [x("lat_pulldown", 4, 10, true), x("barbell_row", 3, 8), x("seated_cable_row", 3, 10), x("db_row", 3, 10), x("straight_arm_pulldown", 2, 12)]),
      gain("Legs", "أرجل", [x("back_squat", 4, 8, true), x("leg_press", 3, 10), x("romanian_deadlift", 3, 8), x("leg_extension", 3, 12), x("leg_curl", 3, 10), x("calf_raise", 4, 10)]),
      gain("Shoulders", "كتف", [x("shoulder_press_db", 4, 8), x("lateral_raise_db", 4, 12), x("rear_delt_fly_db", 3, 12), x("db_shrug", 3, 10)]),
      gain("Arms", "دراعات", [x("barbell_curl", 3, 8), x("skullcrusher", 3, 8), x("hammer_curl", 3, 10), x("triceps_pushdown", 3, 10), x("seated_incline_curl_dumbbell", 2, 10), x("overhead_triceps_cable", 2, 10)]),
      gain("Chest and calves", "صدر وسمانة", [x("bench_press", 4, 8, true), x("incline_db_press", 3, 10), x("cable_fly", 3, 12), x("standing_calf_raise", 4, 12), x("seated_calf_raise_plate_loaded", 3, 12)]),
    ],
  },
];
