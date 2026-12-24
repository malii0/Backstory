import type { MediaItem } from "@/lib/types";
import type { Lang } from "@/lib/i18n";
import {
  LOCALIZED_MEDIA_CACHE_PREFIX,
  type StorageLike,
} from "@/lib/sessionCleanup";

export const LOCALIZED_MEDIA_CACHE_VERSION = "v3";
export const LOCALIZED_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const LOCALIZED_CACHE_MAX_ENTRIES = 500;
export const LOCALIZED_CACHE_MAX_BYTES = 512 * 1024; // 512 KB per language

export interface LocalizedGenre {
  id: number;
  name: string;
}

export interface LocalizedMeta {
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string;
  genres?: LocalizedGenre[];
}

export interface StoredLocalizedEntry extends LocalizedMeta {
  cachedAt: number;
}

export type LocalizedCacheMap = Record<string, StoredLocalizedEntry>;

interface PersistentLocalizedEnvelope {
  sessionKey: string;
  entries: LocalizedCacheMap;
}

const SAFE_TMDB_IMAGE_PATH = /^\/[A-Za-z0-9._-]+$/;

export function getLocalizedCacheKey(lang: Lang): string {
  return `${LOCALIZED_MEDIA_CACHE_PREFIX}${LOCALIZED_MEDIA_CACHE_VERSION}:${lang}`;
}

export function sanitizeTmdbPosterPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || !SAFE_TMDB_IMAGE_PATH.test(trimmed)) return undefined;
  return trimmed;
}

export function sanitizeLocalizedGenres(
  value: unknown,
): LocalizedGenre[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result: LocalizedGenre[] = [];
  const seen = new Set<number>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = rec.id;
    const name = rec.name;
    if (
      typeof id === "number" &&
      Number.isInteger(id) &&
      id > 0 &&
      typeof name === "string" &&
      name.trim().length > 0 &&
      !seen.has(id)
    ) {
      seen.add(id);
      result.push({ id, name: name.trim() });
    }
  }
  return result.length > 0 ? result : undefined;
}

export function extractLocalizedMeta(data: unknown): LocalizedMeta {
  if (!data || typeof data !== "object") return {};
  const record = data as Record<string, unknown>;
  const meta: LocalizedMeta = {};

  if (typeof record.title === "string" && record.title.trim()) {
    meta.title = record.title;
  }
  if (typeof record.name === "string" && record.name.trim()) {
    meta.name = record.name;
  }
  if (typeof record.overview === "string" && record.overview.trim()) {
    meta.overview = record.overview;
  }
  const posterPath = sanitizeTmdbPosterPath(record.poster_path);
  if (posterPath) {
    meta.poster_path = posterPath;
  }
  const genres = sanitizeLocalizedGenres(record.genres);
  if (genres) {
    meta.genres = genres;
  }

  return meta;
}

function sameGenres(
  a?: LocalizedGenre[],
  b?: LocalizedGenre[],
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].name !== b[i].name) return false;
  }
  return true;
}

export function isSameLocalizedMeta(
  a?: LocalizedMeta,
  b?: LocalizedMeta,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.title === b.title &&
    a.name === b.name &&
    a.overview === b.overview &&
    a.poster_path === b.poster_path &&
    sameGenres(a.genres, b.genres)
  );
}

export function isLocalizedEntryFresh(
  entry: StoredLocalizedEntry | undefined,
  now: number = Date.now(),
  ttlMs: number = LOCALIZED_CACHE_TTL_MS,
): boolean {
  if (!entry || typeof entry.cachedAt !== "number") return false;
  return now - entry.cachedAt < ttlMs;
}

export function pruneLocalizedCache(
  entries: LocalizedCacheMap,
  options?: {
    now?: number;
    ttlMs?: number;
    maxEntries?: number;
    maxBytes?: number;
    sessionKey?: string;
  },
): LocalizedCacheMap {
  const now = options?.now ?? Date.now();
  const ttlMs = options?.ttlMs ?? LOCALIZED_CACHE_TTL_MS;
  const maxEntries = options?.maxEntries ?? LOCALIZED_CACHE_MAX_ENTRIES;
  const maxBytes = options?.maxBytes ?? LOCALIZED_CACHE_MAX_BYTES;
  const sessionKey = options?.sessionKey ?? "local";

  const valid = Object.entries(entries)
    .filter(([, entry]) => isLocalizedEntryFresh(entry, now, ttlMs))
    .sort(([, a], [, b]) => b.cachedAt - a.cachedAt);

  const bounded = valid.slice(0, Math.max(0, maxEntries));

  // Enforce serialized byte budget by evicting oldest entries first
  while (bounded.length > 0) {
    const candidate: LocalizedCacheMap = {};
    for (const [k, v] of bounded) {
      candidate[k] = v;
    }
    const envelope: PersistentLocalizedEnvelope = {
      sessionKey,
      entries: candidate,
    };
    const serialized = JSON.stringify(envelope);
    if (serialized.length <= maxBytes) {
      return candidate;
    }
    // Trim oldest entries (at least 1, or ~20% for fast convergence)
    const dropCount = Math.max(1, Math.ceil(bounded.length * 0.2));
    bounded.splice(bounded.length - dropCount, dropCount);
  }

  return {};
}

function getDefaultPersistentStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPersistentLocalizedCache(
  lang: Lang,
  expectedSessionKey: string,
  options?: {
    storage?: StorageLike;
    now?: number;
    ttlMs?: number;
    maxEntries?: number;
    maxBytes?: number;
  },
): LocalizedCacheMap {
  const storage = options?.storage ?? getDefaultPersistentStorage();
  if (!storage || !expectedSessionKey || expectedSessionKey === "none") {
    return {};
  }
  const key = getLocalizedCacheKey(lang);
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      !("sessionKey" in parsed) ||
      !("entries" in parsed)
    ) {
      storage.removeItem(key);
      return {};
    }
    const envelope = parsed as PersistentLocalizedEnvelope;
    if (
      envelope.sessionKey !== expectedSessionKey ||
      !envelope.entries ||
      typeof envelope.entries !== "object" ||
      Array.isArray(envelope.entries)
    ) {
      storage.removeItem(key);
      return {};
    }

    const sanitizedEntries: LocalizedCacheMap = {};
    for (const [entryKey, rawEntry] of Object.entries(envelope.entries)) {
      if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
        continue;
      }
      const rec = rawEntry as unknown as Record<string, unknown>;
      if (typeof rec.cachedAt !== "number" || !Number.isFinite(rec.cachedAt)) {
        continue;
      }
      const meta = extractLocalizedMeta(rec);
      sanitizedEntries[entryKey] = {
        ...meta,
        cachedAt: rec.cachedAt,
      };
    }

    const pruned = pruneLocalizedCache(sanitizedEntries, {
      now: options?.now,
      ttlMs: options?.ttlMs,
      maxEntries: options?.maxEntries,
      maxBytes: options?.maxBytes,
      sessionKey: expectedSessionKey,
    });

    // Persist back if expired/corrupted entries were removed
    if (Object.keys(pruned).length !== Object.keys(envelope.entries).length) {
      writePersistentLocalizedCache(lang, expectedSessionKey, pruned, options);
    }

    return pruned;
  } catch {
    try {
      storage.removeItem(key);
    } catch {}
    return {};
  }
}

export function writePersistentLocalizedCache(
  lang: Lang,
  sessionKey: string,
  entries: LocalizedCacheMap,
  options?: {
    storage?: StorageLike;
    now?: number;
    ttlMs?: number;
    maxEntries?: number;
    maxBytes?: number;
  },
): LocalizedCacheMap {
  const storage = options?.storage ?? getDefaultPersistentStorage();
  if (!storage || !sessionKey || sessionKey === "none") return {};

  const pruned = pruneLocalizedCache(entries, {
    now: options?.now,
    ttlMs: options?.ttlMs,
    maxEntries: options?.maxEntries,
    maxBytes: options?.maxBytes,
    sessionKey,
  });

  const key = getLocalizedCacheKey(lang);
  try {
    const envelope: PersistentLocalizedEnvelope = {
      sessionKey,
      entries: pruned,
    };
    storage.setItem(key, JSON.stringify(envelope));
    return pruned;
  } catch {
    // Handle QuotaExceededError by trimming to half size and retrying once
    const sorted = Object.entries(pruned).sort(
      ([, a], [, b]) => b.cachedAt - a.cachedAt,
    );
    const half: LocalizedCacheMap = {};
    for (const [k, v] of sorted.slice(0, Math.floor(sorted.length / 2))) {
      half[k] = v;
    }
    try {
      storage.setItem(key, JSON.stringify({ sessionKey, entries: half }));
      return half;
    } catch {
      return pruned;
    }
  }
}

export function applyLocalizedMeta(
  item: MediaItem,
  override?: LocalizedMeta,
): MediaItem {
  if (!override) return item;
  const nextPoster = override.poster_path ?? item.poster_path;
  const derivedGenreIds =
    (!item.genre_ids || item.genre_ids.length === 0) &&
    override.genres &&
    override.genres.length > 0
      ? override.genres.map((g) => g.id)
      : undefined;

  if (
    (!override.title || override.title === item.title) &&
    (!override.name || override.name === item.name) &&
    (!override.overview || override.overview === item.overview) &&
    nextPoster === item.poster_path &&
    !derivedGenreIds
  ) {
    return item;
  }

  return {
    ...item,
    ...(override.title ? { title: override.title } : {}),
    ...(override.name ? { name: override.name } : {}),
    ...(override.overview ? { overview: override.overview } : {}),
    ...(override.poster_path ? { poster_path: override.poster_path } : {}),
    ...(derivedGenreIds ? { genre_ids: derivedGenreIds } : {}),
  };
}
