/** Offline, explicitly experimental career scores. Not percentiles or fitness/physique diagnoses.
 * See docs/ideas/CAREER-CARD-PILOT.md for evidence, limitations and validation gates.
 */
import { femaleReferenceAnchor } from "./careerFemale";

export const CAREER_VERSION = 1;
export const CAREER_SETTING = "career_card_pilot_v1";
export type Reference = "male" | "female";
export type CareerProfile = { heightCm: number; weightKg: number; reference: Reference };
export const BODY_GROUPS = ["chest", "back", "delts", "arms", "legs", "core"] as const;
export type BodyGroup = typeof BODY_GROUPS[number];
export const TEST_IDS = ["strength", "calisthenics", "power", "speed", "endurance", "mobility"] as const;
export type TestId = typeof TEST_IDS[number];
export type AssessmentValue = { value: number; at: number };
export type Assessment = Partial<Record<TestId, AssessmentValue>>;
export type CareerState = { version: 1; profile: CareerProfile; assessment: Assessment; assessmentProfile: CareerProfile };
export type TestDef = { min: number; max: number; integer?: boolean; unit: "kg" | "reps" | "cm" | "s" };
export const TESTS: Record<TestId, TestDef> = {
  strength: { min: 0, max: 500, unit: "kg" }, // comfortable 5-rep barbell bench set, not 5RM
  calisthenics: { min: 0, max: 100, integer: true, unit: "reps" }, // strict pull-ups
  power: { min: 0, max: 400, unit: "cm" }, // standing long jump
  speed: { min: 2, max: 60, unit: "s" }, // 30 m, standing start
  endurance: { min: 120, max: 1800, unit: "s" }, // 1 km
  mobility: { min: -60, max: 60, unit: "cm" }, // seated reach relative to toes
};
export function validProfile(p: unknown): p is CareerProfile {
  if (!p || typeof p !== "object") return false;
  const v = p as Partial<CareerProfile>;
  return typeof v.heightCm === "number" && v.heightCm >= 100 && v.heightCm <= 250 &&
    typeof v.weightKg === "number" && v.weightKg >= 30 && v.weightKg <= 300 &&
    (v.reference === "male" || v.reference === "female");
}
export function validResult(id: TestId, value: number): boolean {
  const d = TESTS[id];
  return Number.isFinite(value) && value >= d.min && value <= d.max && (!d.integer || Number.isInteger(value));
}
export function sameProfile(a: CareerProfile, b: CareerProfile): boolean {
  return a.heightCm === b.heightCm && a.weightKg === b.weightKg && a.reference === b.reference;
}
export function parseCareer(raw: string | null): CareerState | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<CareerState> | null;
    if (!v || v.version !== CAREER_VERSION || !validProfile(v.profile) || !validProfile(v.assessmentProfile)) return null;
    const assessment: Assessment = {};
    for (const id of TEST_IDS) {
      const x = v.assessment?.[id];
      if (x && validResult(id, x.value) && Number.isFinite(x.at) && x.at > 0) assessment[id] = { value: x.value, at: x.at };
    }
    return { version: CAREER_VERSION, profile: v.profile, assessment, assessmentProfile: v.assessmentProfile };
  } catch { return null; }
}
export function changeProfile(state: CareerState | null, profile: CareerProfile): CareerState {
  if (!validProfile(profile)) throw new Error("invalid career profile");
  return { version: CAREER_VERSION, profile, assessment: state?.assessment ?? {}, assessmentProfile: state?.assessmentProfile ?? profile };
}
/** Assessment snapshot is frozen until explicitly reset. */
export function recordTest(state: CareerState, id: TestId, value: number, at: number): CareerState {
  if (!validResult(id, value) || !Number.isFinite(at) || at <= 0) throw new Error("invalid career test");
  const assessmentProfile = Object.keys(state.assessment).length === 0 ? state.profile : state.assessmentProfile;
  return { ...state, assessmentProfile, assessment: { ...state.assessment, [id]: { value, at } } };
}
export function clearAssessment(state: CareerState): CareerState { return { ...state, assessment: {}, assessmentProfile: state.profile }; }
const score = (ratio: number) => Math.round(Math.max(0, Math.min(99, 60 * ratio)));
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
/** Pilot geometric size factor (not fitted to population data). Modest height term and bounded body-mass term. */
export function sizeFactor(p: CareerProfile): number {
  return Math.pow(p.weightKg / 70, 2 / 3) * Math.pow(p.heightCm / 170, 0.25);
}
const ref = (p: CareerProfile, male: number, female: number) => p.reference === "female" ? female : male;
export function athleteRatings(s: CareerState): { ratings: Record<TestId, number>; overall: number } | null {
  if (!validProfile(s.assessmentProfile) || !TEST_IDS.every(id => s.assessment[id] && validResult(id, s.assessment[id]!.value))) return null;
  const p = s.assessmentProfile;
  const v = (id: TestId) => s.assessment[id]!.value;
  const h = p.heightCm / 170, w = p.weightKg / 70;
  // Only a pilot index, avoiding a universal sex multiplier. For field tests the body-size factors
  // are bounded sensitivity experiments; no claim that they establish valid athlete norms.
  const fieldMass = clamp(Math.pow(w, 0.1), 0.85, 1.15);
  const ratings: Record<TestId, number> = {
    strength: score(v("strength") / (sizeFactor(p) * ref(p, 70, 37))),
    calisthenics: score(v("calisthenics") * clamp(Math.pow(w, 1/3) * Math.pow(h, 0.25), 0.75, 1.3) / ref(p, 10, 5)),
    power: score(v("power") / (h * ref(p, 190, 150)) * fieldMass),
    speed: score(ref(p, 5.0, 5.7) / v("speed") * clamp(Math.pow(h, -0.15) * fieldMass, 0.85, 1.15)),
    endurance: score(ref(p, 330, 390) / v("endurance") * clamp(Math.pow(h, -0.1) * fieldMass, 0.85, 1.15)),
    mobility: Math.round(clamp(60 + (v("mobility") / h - ref(p, 0, 3)) * 2, 0, 99)),
  };
  return { ratings, overall: Math.round(TEST_IDS.reduce((n, id) => n + ratings[id], 0) / TEST_IDS.length) };
}

const GROUP_OF: Record<string, BodyGroup> = {
  chest: "chest", lats: "back", upper_back: "back", lower_back: "back", traps: "back",
  front_delts: "delts", side_delts: "delts", rear_delts: "delts",
  biceps: "arms", triceps: "arms", forearms: "arms",
  quads: "legs", hamstrings: "legs", glutes: "legs", calves: "legs", adductors: "legs", abductors: "legs", hip_flexors: "legs",
  abs: "core", obliques: "core",
};
export const CAREER_MUSCLES = Object.keys(GROUP_OF);
/** Original male pilot anchors; unchanged while that calibration is being tested. */
const FREE_ANCHORS: Record<string, number> = {
  bench_press: 96, back_squat: 131, shoulder_press_db: 30, db_row: 41, db_curl: 21,
  overhead_press_barbell: 62,
};
export type CareerSet = { lineId: string; sessionId: string; name: string; seedKey: string; muscle: string; gear: string; setup: string; load: number; reps: number; at: number; weightKg: number | null; durationS: number | null };
export type RatingEvidence = { name: string; muscle: string; score: number; basis: "reference" | "personal"; lineId: string; sessions: number };
export type GroupRating = { score: number | null; evidence: RatingEvidence[]; muscles: { muscle: string; score: number }[] };
export type BodybuilderResult = { groups: Record<BodyGroup, GroupRating>; overall: number | null; coverage: number; provisional: boolean };
function mean(xs: number[]): number { return Math.round(xs.reduce((a,b)=>a+b,0) / xs.length); }
function bodyweight(s: CareerSet, p: CareerProfile): number {
  return s.weightKg && s.weightKg >= 30 && s.weightKg <= 300 ? s.weightKg : p.weightKg;
}
function metric(s: CareerSet, p: CareerProfile): number | null {
  if (!Number.isFinite(s.load) || s.load < 0 || !Number.isFinite(s.reps) || s.gear === "band" || s.gear === "suspension") return null;
  const body = bodyweight(s, p);
  const q = { ...p, weightKg: body };
  if (s.durationS !== null && s.durationS > 0 && s.setup === "bodyweight_plus_added" && s.load === 0) {
    return s.durationS * Math.pow(body / 70, 1/3) * Math.pow(p.heightCm / 170, .25);
  }
  if (!Number.isInteger(s.reps) || s.reps < 1 || s.reps > 40) return null;
  if (s.setup === "bodyweight_plus_added" || s.setup === "assisted") {
    const effective = s.setup === "assisted" ? body - s.load : body + s.load;
    return effective > 0 ? effective * (1 + s.reps / 30) / sizeFactor(q) : null;
  }
  if (s.setup !== "free" || s.load <= 0 || s.reps > 15) return null;
  return s.load * (1 + s.reps / 30) / sizeFactor(q);
}
export function bodybuilderRatings(sets: readonly CareerSet[], p: CareerProfile, now: number): BodybuilderResult {
  const groups = Object.fromEntries(BODY_GROUPS.map(g => [g, {score: null, evidence: [], muscles: []}])) as unknown as Record<BodyGroup, GroupRating>;
  if (!validProfile(p)) return { groups, overall: null, coverage: 0, provisional: false };
  const lines = new Map<string, CareerSet[]>();
  for (const s of sets) {
    if (!GROUP_OF[s.muscle] || s.at > now || !Number.isFinite(s.at)) continue;
    const list = lines.get(s.lineId) ?? [];
    list.push(s); lines.set(s.lineId, list);
  }
  const bestByExercise = new Map<string, RatingEvidence>();
  const cutoff = now - 90 * 86400000;
  const addEvidence = (s: CareerSet, ev: RatingEvidence) => {
    const old = bestByExercise.get(s.seedKey);
    if (!old || (old.basis === "personal" && ev.basis === "reference") || (old.basis === ev.basis && ev.score > old.score)) bestByExercise.set(s.seedKey, ev);
  };
  for (const [lineId, line] of lines) {
    // Compare each female reference set at its own recorded bodyweight, not the best raw load.
    // Outside the supported range and for uncalibrated movements, use personal history only.
    if (p.reference === "female") {
      const candidates: { s: CareerSet; ratio: number }[] = [];
      for (const s of line) {
        if (s.at < cutoff || s.setup !== "free" || (s.gear !== "barbell" && s.gear !== "dumbbell") || metric(s, p) === null) continue;
        const anchor = femaleReferenceAnchor(s.seedKey, bodyweight(s, p));
        if (anchor === null) continue;
        const ratio = s.load * (1 + s.reps / 30) / (anchor * Math.pow(p.heightCm / 170, .25));
        if (Number.isFinite(ratio) && ratio > 0) candidates.push({ s, ratio });
      }
      const best = candidates.sort((a,b)=>b.ratio-a.ratio)[0];
      if (best) {
        const { s, ratio } = best;
        addEvidence(s, { name:s.name, muscle:s.muscle, score:score(ratio), basis:"reference", lineId, sessions:new Set(candidates.map(c=>c.s.sessionId)).size });
        continue;
      }
    }
    const bySession = new Map<string, { value: number; s: CareerSet }>();
    for (const s of line) {
      const value = metric(s, p);
      if (value === null || !Number.isFinite(value) || value <= 0) continue;
      const previous = bySession.get(s.sessionId);
      if (!previous || value > previous.value) bySession.set(s.sessionId, { value, s });
    }
    const days = [...bySession.values()].sort((a,b)=>a.s.at-b.s.at);
    const recent = days.filter(d=>d.s.at>=cutoff);
    const first = days[0], best = recent.sort((a,b)=>b.value-a.value)[0];
    if (!first || !best) continue;
    const s = best.s;
    const anchors = p.reference === "male" && s.setup === "free" && (s.gear === "barbell" || s.gear === "dumbbell") ? FREE_ANCHORS[s.seedKey] : undefined;
    // A personal 50 baseline is not a population ranking. Never use machine stack numbers as absolute strength.
    if (!anchors && days.length < 2) continue;
    const basis = anchors ? "reference" : "personal";
    const value = anchors ? score(best.value / anchors) : Math.round(clamp(50 + 24 * Math.log2(best.value / first.value), 0, 99));
    const ev: RatingEvidence = { name:s.name, muscle:s.muscle, score:value, basis, lineId, sessions:days.length };
    addEvidence(s, ev);
  }
  for (const e of bestByExercise.values()) groups[GROUP_OF[e.muscle]!].evidence.push(e);
  for (const g of BODY_GROUPS) {
    const buckets = new Map<string, number[]>();
    for (const e of groups[g].evidence) {
      const list = buckets.get(e.muscle) ?? []; list.push(e.score); buckets.set(e.muscle,list);
    }
    groups[g].muscles = [...buckets].map(([muscle, scores])=>({muscle,score:mean(scores)}));
    if (groups[g].muscles.length) groups[g].score = mean(groups[g].muscles.map(x=>x.score));
  }
  const scored = BODY_GROUPS.flatMap(g=>groups[g].score === null ? [] : [groups[g].score!]);
  return { groups, coverage: scored.length, overall: scored.length>=4 ? mean(scored) : null, provisional: scored.length>=4 && scored.length<6 };
}
