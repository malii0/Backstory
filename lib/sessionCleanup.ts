export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const AI_CACHE_PREFIX = "ai_insights_cache_";
export const LOCALIZED_MEDIA_CACHE_PREFIX = "backstory_tmdb_l10n:";
export const LOCAL_BANNER_DISMISSED_KEY = "backstory_local_banner_dismissed";
export const OFFLINE_LOGS_PREFIX = "backstory_offline_logs";
export const RUNTIME_SKIP_PREFIX = "backstory_runtime_skip";

function getDefaultSessionStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function getDefaultLocalStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function removeKeysMatching(
  storage: StorageLike | null,
  predicate: (key: string) => boolean,
): string[] {
  if (!storage) return [];
  const removed: string[] = [];
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && predicate(key)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
      removed.push(key);
    }
  } catch {}
  return removed;
}

export function clearLocalizedMediaCache(
  sessionStorageOverride?: StorageLike,
  localStorageOverride?: StorageLike,
): string[] {
  const fromSession = removeKeysMatching(
    sessionStorageOverride ?? getDefaultSessionStorage(),
    (key) => key.startsWith(LOCALIZED_MEDIA_CACHE_PREFIX),
  );
  const fromLocal = removeKeysMatching(
    localStorageOverride ?? getDefaultLocalStorage(),
    (key) => key.startsWith(LOCALIZED_MEDIA_CACHE_PREFIX),
  );
  return [...fromSession, ...fromLocal];
}

export function clearPerUserSessionStorage(
  storage?: StorageLike,
  localStorageOverride?: StorageLike,
): string[] {
  const fromSession = removeKeysMatching(
    storage ?? getDefaultSessionStorage(),
    (key) =>
      key.startsWith(AI_CACHE_PREFIX) ||
      key.startsWith(LOCALIZED_MEDIA_CACHE_PREFIX) ||
      key === LOCAL_BANNER_DISMISSED_KEY,
  );
  const fromLocal = removeKeysMatching(
    localStorageOverride ?? getDefaultLocalStorage(),
    (key) => key.startsWith(LOCALIZED_MEDIA_CACHE_PREFIX),
  );
  return [...fromSession, ...fromLocal];
}

export function clearOfflineLogCaches(options?: {
  onlyUserId?: string;
  storage?: StorageLike;
}): string[] {
  const targetStorage = options?.storage ?? getDefaultLocalStorage();
  const onlyUserId = options?.onlyUserId;

  if (onlyUserId) {
    return removeKeysMatching(
      targetStorage,
      (key) =>
        key === `${OFFLINE_LOGS_PREFIX}:${onlyUserId}` ||
        key === `${RUNTIME_SKIP_PREFIX}:${onlyUserId}` ||
        key.startsWith(LOCALIZED_MEDIA_CACHE_PREFIX),
    );
  }

  return removeKeysMatching(
    targetStorage,
    (key) =>
      key === OFFLINE_LOGS_PREFIX ||
      key.startsWith(`${OFFLINE_LOGS_PREFIX}:`) ||
      key.startsWith(`${RUNTIME_SKIP_PREFIX}:`) ||
      key.startsWith(LOCALIZED_MEDIA_CACHE_PREFIX),
  );
}

interface ScopedCacheEnvelope<T> {
  sessionKey: string;
  data: T;
}

export function readScopedSessionCache<T>(
  key: string,
  expectedSessionKey: string,
  storage?: StorageLike,
): T | null {
  const targetStorage = storage ?? getDefaultSessionStorage();
  if (!targetStorage || !expectedSessionKey) return null;
  try {
    const raw = targetStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      "sessionKey" in parsed &&
      "data" in parsed
    ) {
      const envelope = parsed as ScopedCacheEnvelope<T>;
      if (envelope.sessionKey === expectedSessionKey) {
        return envelope.data;
      }
      targetStorage.removeItem(key);
      return null;
    }
    // Legacy unscoped cache entry: discard to prevent cross-account bleed
    targetStorage.removeItem(key);
    return null;
  } catch {
    return null;
  }
}

export function writeScopedSessionCache<T>(
  key: string,
  sessionKey: string,
  data: T,
  storage?: StorageLike,
): void {
  const targetStorage = storage ?? getDefaultSessionStorage();
  if (!targetStorage || !sessionKey) return;
  try {
    const envelope: ScopedCacheEnvelope<T> = { sessionKey, data };
    targetStorage.setItem(key, JSON.stringify(envelope));
  } catch {}
}
