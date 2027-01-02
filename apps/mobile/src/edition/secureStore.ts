import * as SecureStore from "expo-secure-store";
import type { SecretStore } from "../sync/secretStore";

/** The appearance choice stays with the phone, not a sync account or a transferable iOS keychain backup. */
export function createEditionStore(): SecretStore {
  const namespaced = (key: string) => `gain.edition.${key}`;
  return {
    get: key => SecureStore.getItemAsync(namespaced(key)),
    set: (key, value) => SecureStore.setItemAsync(namespaced(key), value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
    delete: key => SecureStore.deleteItemAsync(namespaced(key)),
  };
}
