import { arabicFirstName, readPrivateEdition, type PrivateEdition } from "@gain/sync";
import type { SecretStore } from "../sync/secretStore";
import { localEditionForName } from "./localEdition";

export type EditionState = { kind: "unanswered" } | { kind: "standard" } | { kind: "active"; edition: PrivateEdition; welcomed: boolean; enabled?: boolean };
/** Legacy activated devices have no enabled field and remain enabled. */
export function selectedPrivateEdition(state: EditionState): PrivateEdition | null {
  return state.kind === "active" && state.enabled !== false ? state.edition : null;
}

/** The optional name prompt is shown on the first launch with this feature, including upgrades. */
export function shouldShowEditionGate(state: EditionState, requested = false): boolean {
  return state.kind === "unanswered" || (state.kind === "active" ? !state.welcomed : requested);
}
const STATE = "private-edition.state.v1";

export async function readEditionState(store: SecretStore): Promise<EditionState> {
  const value = await store.get(STATE);
  if (value === "standard") return { kind: "standard" };
  if (value) {
    try {
      const data = JSON.parse(value);
      const edition = readPrivateEdition(data?.edition);
      if (edition) return { kind: "active", edition, welcomed: data.welcomed === true, ...(data.enabled === false ? { enabled: false } : {}) };
    } catch { /* invalid cache is not a valid edition */ }
  }
  return { kind: "unanswered" };
}

export async function skipEdition(store: SecretStore): Promise<EditionState> {
  await store.set(STATE, "standard");
  return { kind: "standard" };
}

export async function claimEdition(store: SecretStore, rawName: string): Promise<EditionState> {
  const name = arabicFirstName(rawName);
  if (!name) throw new Error("invalid_name");
  const edition = localEditionForName(name);
  if (!edition) return skipEdition(store);
  const state: EditionState = { kind: "active", edition, welcomed: false };
  await store.set(STATE, JSON.stringify(state));
  return state;
}
export async function markEditionWelcomed(store: SecretStore, state: Extract<EditionState, { kind: "active" }>): Promise<EditionState> {
  const next = { ...state, welcomed: true };
  await store.set(STATE, JSON.stringify(next));
  return next;
}

/** Switch only the local appearance. The unlocked edition and prior greeting remain intact. */
export async function setEditionAppearance(store: SecretStore, state: Extract<EditionState, { kind: "active" }>, enabled: boolean): Promise<EditionState> {
  const next: EditionState = { kind: "active", edition: state.edition, welcomed: state.welcomed, ...(enabled ? {} : { enabled: false }) };
  await store.set(STATE, JSON.stringify(next));
  return next;
}
