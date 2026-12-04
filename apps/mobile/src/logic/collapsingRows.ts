/**
 * Pure merge used by the set-row collapse list: just-removed rows stay in place
 * until their height animation finishes (or Reduce Motion skips it).
 */
export function mergeExiting<T extends { key: string }>(
  items: T[],
  exiting: { key: string; item: T; index: number }[],
): { item: T; exiting: boolean }[] {
  const current = new Set(items.map((i) => i.key));
  const out: { item: T; exiting: boolean }[] = items.map((item) => ({ item, exiting: false }));
  for (const gone of [...exiting].sort((a, b) => a.index - b.index)) {
    if (current.has(gone.key)) continue;
    const i = Math.max(0, Math.min(gone.index, out.length));
    out.splice(i, 0, { item: gone.item, exiting: true });
  }
  return out;
}
