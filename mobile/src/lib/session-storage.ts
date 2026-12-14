import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";

/**
 * Keeps the Supabase session encrypted on the device. The session can be larger than the secure store
 * reliably accepts, so only the AES key lives there and the encrypted session goes in SQLite.
 *
 * The key is readable from the first unlock after a restart onwards. The default ("when unlocked")
 * would make iOS refuse it while the phone is locked, which is exactly when sharing has to work.
 */
const KEY_NAME = "pinpoint.session-key";
const KEY_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

let cachedKey: AESEncryptionKey | null = null;

async function readKey(): Promise<AESEncryptionKey | null> {
  if (cachedKey) return cachedKey;
  const hex = await SecureStore.getItemAsync(KEY_NAME, KEY_OPTIONS);
  if (hex) cachedKey = await AESEncryptionKey.import(hex, "hex");
  return cachedKey;
}

async function readOrCreateKey(): Promise<AESEncryptionKey> {
  const existing = await readKey();
  if (existing) return existing;
  const created = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(KEY_NAME, await created.encoded("hex"), KEY_OPTIONS);
  cachedKey = created;
  return created;
}

export const sessionStorage = {
  async getItem(name: string): Promise<string | null> {
    const stored = await Storage.getItem(name);
    if (!stored) return null;
    const key = await readKey();
    if (!key) return null;
    try {
      const bytes = await aesDecryptAsync(AESSealedData.fromCombined(stored), key);
      return new TextDecoder().decode(bytes);
    } catch (err) {
      // Unreadable (e.g. restored from a backup without its key): the person signs in again.
      console.warn("Couldn't read the saved session:", err);
      return null;
    }
  },
  async setItem(name: string, value: string): Promise<void> {
    const sealed = await aesEncryptAsync(new TextEncoder().encode(value), await readOrCreateKey());
    await Storage.setItem(name, await sealed.combined("base64"));
  },
  async removeItem(name: string): Promise<void> {
    await Storage.removeItem(name);
  },
};
