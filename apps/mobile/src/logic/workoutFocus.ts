import { currentRowKey, kindOf, type SetRowDraft } from "./workoutRows";
import { isAutoWarmupPlaceholder } from "./warmups";

/** An edited saved set remains work to finish even though its row still has a database ID. */
const isWork = (r: SetRowDraft) => { const k = kindOf(r); return k !== "warmup" && k !== "drop"; };
/** Once a working set of the exercise is logged, unlogged placeholder warm-ups are skipped by focus (never come back to a warm-up). */
const skipPlaceholders = (rows: SetRowDraft[]) => rows.some(r => r.saved && isWork(r));
const focusable = (rows: SetRowDraft[]) => (skipPlaceholders(rows) ? rows.filter(r => !isAutoWarmupPlaceholder(r)) : rows);
export const focusedRowKey = (rows: SetRowDraft[]): string | null => { const f = focusable(rows); return f.find(row => row.saved && row.dirty)?.key ?? currentRowKey(f); };
/** Whether the exercise still has work: unlogged placeholder warm-ups never make an exercise unfinished. */
export const exerciseUnfinished = (rows: SetRowDraft[]): boolean => { const f = rows.filter(r => !isAutoWarmupPlaceholder(r)); return (f.find(row => row.saved && row.dirty) ?? f.find(r => !r.saved)) !== undefined; };

/** Each completed set's next-set answer stays beside its own exercise. */
export const livePromptVisible = (_action: string, _active: boolean): boolean => true;

const workDone = (rows: readonly SetRowDraft[]) => rows.filter((r) => r.saved && !r.warmup).length;
const typing = (rows: readonly SetRowDraft[]) => rows.some((r) => !r.saved && (r.load !== null || r.reps !== null));

/**
 * Superset turn-taking (logger spec PR A): after A1 set n, A2 set n; after the last member, back to A1 for set n+1. Only once the
 * touched exercise has a logged work set and nothing half-typed, so tapping into A2 first never yanks focus away.
 */
function supersetNext(ids: readonly string[], rows: Record<string, SetRowDraft[]>, preferred: string, groups: Readonly<Record<string, string | null | undefined>>): string | null {
  const g = groups[preferred];
  if (!g) return null;
  const members = ids.filter((id) => groups[id] === g);
  const at = members.indexOf(preferred);
  if (members.length < 2 || at < 0) return null;
  const mine = rows[preferred] ?? [];
  const n = workDone(mine);
  if (n < 1 || typing(mine)) return null;
  for (let k = 1; k < members.length; k++) {
    const id = members[(at + k) % members.length]!;
    const list = rows[id] ?? [];
    if (!exerciseUnfinished(list)) continue;
    const wrapped = at + k >= members.length;
    if (wrapped ? workDone(list) <= n : workDone(list) < n) return id;
  }
  return null;
}

/** Follow the exercise the lifter touched (superset-aware when `groups` maps exercise id → superset group); advance only when all its rows are saved. */
export function focusedExercise(ids: readonly string[], rows: Record<string, SetRowDraft[]>, preferred: string | null, groups?: Readonly<Record<string, string | null | undefined>>): string | null {
  const unfinished = (id: string) => exerciseUnfinished(rows[id] ?? []);
  if (preferred && groups && ids.includes(preferred)) {
    const next = supersetNext(ids, rows, preferred, groups);
    if (next) return next;
  }
  return preferred && ids.includes(preferred) && unfinished(preferred)
    ? preferred : ids.find(unfinished) ?? null;
}

/** exerciseId → superset group for the shown list (exercise state is keyed by slot). */
export const supersetGroups = (shown: readonly { slot: string; exerciseId: string }[], exState: Readonly<Record<string, { superset?: string | null } | undefined>>): Record<string, string | null> =>
  Object.fromEntries(shown.map((ex) => [ex.exerciseId, exState[ex.slot]?.superset ?? null]));
