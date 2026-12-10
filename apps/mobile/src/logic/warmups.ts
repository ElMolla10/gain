import { generateWarmups, type GymLoadSpec, type SetupType, type WarmupSet } from "@gain/engine";
import type { SetRowDraft } from "./workoutRows";

export type WarmupNone = "no_target" | "already_started" | "assisted" | "too_light" | "no_loads";
export type WarmupOffer = { kind: "offer"; sets: WarmupSet[]; workingLoad: number } | { kind: "none"; reason: WarmupNone };

/**
 * Warm-ups for one exercise, from the working load decided for today, on the standard steps for this equipment.
 * Offered only before anything is logged for the exercise today (a second tap or a restart never doubles them),
 * and never for assisted lines. They are logged as warm-ups: the engine ignores them for the next target.
 */
export function warmupOffer(p: { workingLoad: number | null; spec: GymLoadSpec | null; setup: SetupType; loggedToday: number; isolation?: boolean }): WarmupOffer {
  if (p.workingLoad === null || !(p.workingLoad > 0)) return { kind: "none", reason: "no_target" };
  if (p.loggedToday > 0) return { kind: "none", reason: "already_started" };
  const plan = generateWarmups(p.workingLoad, p.spec, { setup: p.setup, isolation: p.isolation });
  if (plan.sets.length > 0) return { kind: "offer", sets: plan.sets, workingLoad: p.workingLoad };
  return { kind: "none", reason: plan.skipped === "assisted_line" ? "assisted" : plan.skipped === "no_gym_loads" ? "no_loads" : "too_light" };
}

/** Movement patterns of single-joint (isolation) work. A big lift earlier in the session has already warmed the muscle. */
const ISOLATION = new Set(["shoulder_isolation", "rear_delt", "elbow_extension", "elbow_flexion", "knee_extension", "knee_flexion", "calf"]);

export const isIsolationPattern = (pattern: string | undefined): boolean => pattern !== undefined && ISOLATION.has(pattern);

/**
 * A later isolation exercise (third or later in the session) usually needs no warm-up sets. The offer is not removed: it is shown as
 * "add anyway" instead of a prompt, and the session-length estimate does not count warm-ups for it (see `duration.ts`).
 * `position` is 0-based in the order shown today.
 */
export function warmupsUsuallySkipped(position: number, pattern: string | undefined): boolean {
  return position >= 2 && pattern !== undefined && ISOLATION.has(pattern);
}


/** Placeholder warm-up rows are never saved until logged. Their key marks them, so reloads and reorders keep them on top. */
export const autoWarmupKey = (sessionId: string, exerciseId: string, i: number) => `${sessionId}:${exerciseId}:awu${i}`;
export const isAutoWarmupKey = (key: string) => /:awu\d+$/.test(key);
export const isAutoWarmupPlaceholder = (r: { key: string; saved: boolean }) => !r.saved && isAutoWarmupKey(r.key);

/** Auto warm-up rows (placeholders and logged ones) first, everything else in its own order. */
export function autoWarmupsFirst<T extends { key: string }>(list: readonly T[]): T[] {
  const top = list.filter((r) => isAutoWarmupKey(r.key));
  return top.length === 0 ? [...list] : [...top, ...list.filter((r) => !isAutoWarmupKey(r.key))];
}

/**
 * Bring one exercise's placeholder warm-up rows in line with the warm-ups computed for today's working load.
 * - `sets === null`: no auto warm-ups for this exercise now (something logged, later isolation exercise, no offer, dismissed): drop the unlogged placeholders.
 * - Otherwise: the unlogged placeholders become exactly these sets (ghost load and reps). A placeholder the lifter typed into keeps the typed numbers.
 *   Logged warm-ups (already saved) are left alone. Placeholders sit above the working rows.
 * Returns the same array when nothing changed.
 */
export function syncAutoWarmups(list: SetRowDraft[], sets: readonly { load: number; reps: number }[] | null, sessionId: string, exerciseId: string): SetRowDraft[] {
  const placeholders = list.filter(isAutoWarmupPlaceholder);
  const rest = list.filter((r) => !isAutoWarmupPlaceholder(r));
  const wanted = sets ?? [];
  const next: SetRowDraft[] = wanted.map((w, i) => {
    const old = placeholders[i];
    if (old) return old.ghostLoad === w.load && old.ghostReps === w.reps ? old : { ...old, ghostLoad: w.load, ghostReps: w.reps };
    return { key: autoWarmupKey(sessionId, exerciseId, i), load: null, reps: null, rir: null, warmup: true, tags: [], saved: false, dirty: false, ghostLoad: w.load, ghostReps: w.reps };
  });
  // Keep a typed placeholder even if the ladder got shorter: typed numbers are never thrown away.
  for (const old of placeholders.slice(wanted.length)) if (old.load !== null || old.reps !== null) next.push(old);
  const out = [...next, ...rest];
  return out.length === list.length && out.every((r, i) => r === list[i]) ? list : out;
}
