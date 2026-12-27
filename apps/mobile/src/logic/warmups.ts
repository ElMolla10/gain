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


/** Placeholder warm-up rows (added from the exercise menu) are never saved until logged. Their key marks them, so reloads and reorders keep them on top. */
export const autoWarmupKey = (sessionId: string, exerciseId: string, i: number) => `${sessionId}:${exerciseId}:awu${i}`;
export const isAutoWarmupKey = (key: string) => /:awu\d+$/.test(key);
export const isAutoWarmupPlaceholder = (r: { key: string; saved: boolean }) => !r.saved && isAutoWarmupKey(r.key);

/** Warm-up rows added from the menu (placeholders and logged ones) first, everything else in its own order. */
export function autoWarmupsFirst<T extends { key: string }>(list: readonly T[]): T[] {
  const step = (r: { key: string }) => Number(/:awu(\d+)$/.exec(r.key)?.[1] ?? -1);
  // In ladder order (step 0, 1, ...), so a logged first warm-up stays above the later ones.
  const top = list.filter((r) => isAutoWarmupKey(r.key)).sort((a, b) => step(a) - step(b));
  return top.length === 0 ? [...list] : [...top, ...list.filter((r) => !isAutoWarmupKey(r.key))];
}

const warmupIndex = (key: string) => Number(/:awu(\d+)$/.exec(key)?.[1] ?? -1);

/**
 * Menu-added warm-ups already on screen: refresh them, never add one back.
 * - `sets === null`: warm-ups not added (or removed) for this exercise: drop the unlogged placeholders.
 * - Otherwise: each unlogged placeholder keeps its place and takes the ghost load and reps computed for its step now. A step that no
 *   longer exists is dropped unless the lifter typed into it. A placeholder deleted on its own is not put back.
 * Returns the same array when nothing changed.
 */
export function refreshAutoWarmups(list: SetRowDraft[], sets: readonly { load: number; reps: number }[] | null, sessionId: string, exerciseId: string): SetRowDraft[] {
  if (!list.some(isAutoWarmupPlaceholder)) return list;
  if (sets === null) {
    const out = list.filter((r) => !isAutoWarmupPlaceholder(r));
    return out.length === list.length ? list : out;
  }
  void sessionId; void exerciseId;
  const out: SetRowDraft[] = [];
  for (const r of list) {
    if (!isAutoWarmupPlaceholder(r)) { out.push(r); continue; }
    const w = sets[warmupIndex(r.key)];
    if (!w) { if (r.load !== null || r.reps !== null) out.push(r); continue; }
    out.push(r.ghostLoad === w.load && r.ghostReps === w.reps ? r : { ...r, ghostLoad: w.load, ghostReps: w.reps });
  }
  return out.length === list.length && out.every((r, i) => r === list[i]) ? list : out;
}

/**
 * The logger was opened again (or "Add warm-ups" was tapped): put the whole ladder above the working sets, except the steps already
 * logged as warm-ups (their saved rows are on top already) – a step's key is its set id once logged, so it is never added twice.
 */
export function restoreAutoWarmups(list: SetRowDraft[], sets: readonly { load: number; reps: number }[], sessionId: string, exerciseId: string): SetRowDraft[] {
  const logged = new Set(list.filter((r) => r.saved && isAutoWarmupKey(r.key)).map((r) => r.key));
  const placeholders = list.filter(isAutoWarmupPlaceholder);
  const rest = list.filter((r) => !isAutoWarmupPlaceholder(r));
  const next: SetRowDraft[] = [];
  sets.forEach((w, i) => {
    const key = autoWarmupKey(sessionId, exerciseId, i);
    if (logged.has(key)) return;
    const old = placeholders.find((p) => p.key === key);
    next.push(old ? (old.ghostLoad === w.load && old.ghostReps === w.reps ? old : { ...old, ghostLoad: w.load, ghostReps: w.reps }) : { key, load: null, reps: null, rir: null, warmup: true, tags: [], saved: false, dirty: false, ghostLoad: w.load, ghostReps: w.reps });
  });
  const out = autoWarmupsFirst([...next, ...rest]);
  return out.length === list.length && out.every((r, i) => r === list[i]) ? list : out;
}
