import type { PersistentStorageStatus } from "./types";

/**
 * Asks the browser to keep IndexedDB around under storage pressure.
 * Best-effort: several mobile browsers, including iOS Safari, refuse.
 * The log still works; export is the backup when persistence is denied.
 */
export async function requestPersistentStorage(): Promise<PersistentStorageStatus> {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.persist !== "function") {
    return { supported: false, persisted: false };
  }
  try {
    if (typeof storage.persisted === "function" && (await storage.persisted())) {
      return { supported: true, persisted: true };
    }
    const persisted = await storage.persist();
    return { supported: true, persisted: Boolean(persisted) };
  } catch {
    return { supported: true, persisted: false };
  }
}
