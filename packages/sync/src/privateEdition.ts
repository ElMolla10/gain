/** Shared validation for the optional first-install private edition. Never fold ي into ى:
 * the spelling of the recipient's first name is intentional. */
export function arabicFirstName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const name = value.normalize("NFC").trim().replace(/[\u064B-\u065F\u0670]/g, "");
  return /^[\u0621-\u063A\u0641-\u064A]{1,32}$/.test(name) ? name : null;
}
export interface PrivateEdition {
  displayName: string;
  welcome: string;
}
export function readPrivateEdition(value: unknown): PrivateEdition | null {
  if (!value || typeof value !== "object") return null;
  const { displayName, welcome } = value as Record<string, unknown>;
  if (typeof displayName !== "string" || !displayName.trim() || displayName.length > 48 ||
      typeof welcome !== "string" || !welcome.trim() || welcome.length > 500) return null;
  return { displayName, welcome };
}
