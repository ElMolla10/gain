import { ceilLoad, floorLoad, type GymLoadSpec, type SetupType } from "@gain/engine";
import { initialRows, kindOf, type Prefill, type SetRowDraft } from "./workoutRows";

export const RETURN_PLAN_KEY = "return_plan_v1";
export const returnSessionKey = (id: string) => `return_session_v1:${id}`;
export type ReturnStage = 1 | 2;
export interface ReturnPlan { versionId: string; startedAt: number; stage: ReturnStage; active: boolean }

export function parseReturnPlan(raw: string | null): ReturnPlan | null {
  try {
    const p: unknown = JSON.parse(raw ?? "null");
    if (!p || typeof p !== "object") return null;
    const v = p as Partial<ReturnPlan>;
    return typeof v.versionId === "string" && Number.isFinite(v.startedAt) && (v.stage === 1 || v.stage === 2) && typeof v.active === "boolean"
      ? v as ReturnPlan : null;
  } catch { return null; }
}

export function returnStage(raw: string | null): ReturnStage | null { return raw === "1" ? 1 : raw === "2" ? 2 : null; }

/** Keep every exercise and its order. Round to whole sets; never drop below one. */
export function comebackSets(normalSets: number, stage: ReturnStage): number {
  if (!Number.isFinite(normalSets) || normalSets < 1) return 1;
  return Math.max(1, Math.min(Math.round(normalSets), Math.round(normalSets * (stage === 1 ? 0.67 : 0.85))));
}

/** The displayed plan total: use the per-exercise comeback counts only while Ease In is active. */
export function effectiveWorkoutSetCount(normalSets: number, exerciseSets: readonly number[], active: boolean, stage: ReturnStage): number {
  return active ? exerciseSets.reduce((total, sets) => total + comebackSets(sets, stage), 0) : normalSets;
}

/** Never fabricate an equipment increment. An unknown grid leaves the load blank. */
export function comebackLoad(load: number | null, spec: GymLoadSpec | null, setup: SetupType, stage: ReturnStage): number | null {
  if (load === null || !Number.isFinite(load) || load < 0) return null;
  if (setup === "bodyweight_plus_added") return 0; // No added weight is the conservative starting point.
  if (setup === "assisted") return spec ? ceilLoad(spec, load * (stage === 1 ? 1.15 : 1.05), true)
    ?? (spec.max !== undefined ? floorLoad(spec, spec.max, true) : spec.loads?.length ? Math.max(...spec.loads) : null) : null;
  if (!spec || load === 0) return null;
  // Floor to a real rung. If none exists below the target, use the lightest available rung.
  const target = load * (stage === 1 ? 0.85 : 0.95);
  return floorLoad(spec, target) ?? ceilLoad(spec, target);
}

/** A lighter load alone does not establish RIR. Keep reps conservative when effort history is missing. */
export function comebackPrefill(prefill: Prefill, spec: GymLoadSpec | null, setup: SetupType, measure: string, stage: ReturnStage): Prefill {
  if (measure !== "reps") return prefill;
  return { ...prefill, load: comebackLoad(prefill.load, spec, setup, stage) };
}

export function canProgressReturn(plan: ReturnPlan, now: number, finished: readonly { feel: string | null }[]): boolean {
  return plan.active && plan.stage === 1 && now - plan.startedAt >= 7 * 86_400_000 && finished.length > 0
    && finished.at(-1)?.feel !== "heavy";
}

/**
 * Delete Set persistence: the visible working-set count is kept in `session_exercise.set_cap`, which the logger eases again with
 * `comebackSets` while Ease In is on. Store the "normal" count whose eased value is the visible one, so the reduction is not applied twice.
 * Picks the candidate closest to the plan's own count (ties: the smaller), so turning Ease In off gives back the planned sets.
 */
export function storedSetCapForVisible(visible: number, stage: ReturnStage | null | undefined, planSets: number): number {
  const v = Math.max(0, Math.round(visible));
  if (!stage || v < 1) return v;
  let best: number | null = null;
  for (let n = v; n <= Math.max(planSets, v) * 3 + 3; n++) {
    if (comebackSets(n, stage) !== v) continue;
    if (best === null || Math.abs(n - planSets) < Math.abs(best - planSets)) best = n;
  }
  return best ?? v;
}

/**
 * The easing applied to this workout: Ease In's own stage when it is on, else stage 1 while "Feeling tired" is on, else none.
 * Tired never stacks on Ease In.
 */
export function easeStageOf(lo: { comebackStage?: ReturnStage | null; tired?: boolean } | null | undefined): ReturnStage | null {
  if (!lo) return null;
  return lo.comebackStage ?? (lo.tired ? 1 : null);
}

type TiredRow = SetRowDraft;
const isTiredWorkRow = (r: TiredRow) => { const k = kindOf(r); return k !== "warmup" && k !== "drop"; };

/**
 * "Feeling tired" switched on or off mid-workout: re-ease one exercise's rows between two easing stages (null = normal, 1 = Ease In stage 1).
 * - Set count: when easing, trailing unlogged working rows that hold no typed numbers are trimmed down to the eased count (never a logged or
 *   typed row). When restoring, blank rows are added back up to the normal count. `baseCount` is the normal (uneased) visible working count.
 * - Ghost values: an unlogged row whose ghost is still an automatic value (the old prefill, or the old back-off prefill for its position) gets
 *   the new one. Typed numbers and logged rows are never changed.
 */
export function reeaseRows(
  rows: readonly TiredRow[],
  opts: { from: ReturnStage | null; to: ReturnStage | null; baseCount: number; ease: (prefill: Prefill, stage: ReturnStage | null) => Prefill; basePrefill: Prefill; backoff: { topSets: number; last: readonly Prefill[] } | null; newKey: () => string },
): TiredRow[] {
  const target = opts.to ? comebackSets(opts.baseCount, opts.to) : opts.baseCount;
  const blankAt = (i: number): Prefill => (opts.backoff && i >= opts.backoff.topSets ? opts.backoff.last[i] ?? { load: null, reps: null } : opts.basePrefill);
  const same = (a: number | null | undefined, b: number | null | undefined) => (a ?? null) === (b ?? null);
  let workIndex = -1;
  let out: TiredRow[] = rows.map((r) => {
    if (isTiredWorkRow(r)) workIndex += 1;
    if (r.saved || r.load !== null || r.reps !== null || !isTiredWorkRow(r)) return r;
    const old = opts.ease(blankAt(workIndex), opts.from);
    if (!(same(r.ghostLoad, old.load) && same(r.ghostReps, old.reps))) return r;
    const next = opts.ease(blankAt(workIndex), opts.to);
    return { ...r, ghostLoad: next.load, ghostReps: next.reps };
  });
  let working = out.filter(isTiredWorkRow).length;
  for (let i = out.length - 1; i >= 0 && working > target; i -= 1) {
    const r = out[i]!;
    if (!isTiredWorkRow(r) || r.saved || r.load !== null || r.reps !== null) continue;
    out = [...out.slice(0, i), ...out.slice(i + 1)];
    working -= 1;
  }
  if (working < target) {
    const added = initialRows([], target, opts.ease(opts.basePrefill, opts.to), opts.newKey, opts.backoff ? { topSets: opts.backoff.topSets, last: opts.backoff.last.map((b) => opts.ease(b, opts.to)) } : null);
    out = [...out, ...added.slice(working)];
  }
  return out;
}

/**
 * The normal (uneased) working-set count behind what is on screen. A stored set_cap is already a normal count; without one, the visible
 * count is eased by `stage`, so find the normal count whose eased value is the visible one (closest to the plan's own count).
 */
export function baseCountOf(visible: number, setCap: number | null | undefined, stage: ReturnStage | null | undefined, planSets: number): number {
  if (setCap != null) return setCap;
  return storedSetCapForVisible(visible, stage, planSets);
}
