import { useSyncExternalStore } from "react";
import type { PrivateEdition } from "@gain/sync";

let current: PrivateEdition | null = null;
const listeners = new Set<() => void>();
export function setPrivateEdition(edition: PrivateEdition | null) {
  if (current === edition) return;
  current = edition;
  listeners.forEach(fn => fn());
}
export const getPrivateEdition = () => current;
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function usePrivateEdition() {
  return useSyncExternalStore(subscribe, getPrivateEdition, getPrivateEdition);
}
