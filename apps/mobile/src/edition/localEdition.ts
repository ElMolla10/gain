import { arabicFirstName, type PrivateEdition } from "@gain/sync";

// Appearance-only switch. These literals are deliberately not plaintext personal
// copy in the source; they are recoverable from the app and are not authentication.
const TRIGGER = "\u0633\u0644\u0645\u0649";
const EDITION: PrivateEdition = {
  displayName: String.fromCharCode(83, 97, 108, 109, 97),
  welcome: "\u0623\u064e\u0647\u0652\u0644\u064b\u0627 \u0628\u0650\u064a\u0643\u0650 \u064a\u064e\u0627 \u0633\u064e\u0644\u0652\u0645\u064e\u0649 (\u0645\u0650\u0634\u0652 \u0633\u064e\u0644\u0652\u0645\u0650\u064a)\n\n\u062d\u064e\u0635\u0652\u0631\u0650\u064a\u0651\u064b\u0627 \u0644\u064e\u0643\u0650",
};

export function localEditionForName(rawName: string): PrivateEdition | null {
  return arabicFirstName(rawName) === TRIGGER ? { ...EDITION } : null;
}
