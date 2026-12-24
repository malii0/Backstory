import { LogMetadata, MediaItem } from "./types";
import type { Lang } from "./i18n";

export const LOCAL_BACKUP_APP_ID = "backstory";
export const LOCAL_BACKUP_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_BACKUP_ITEMS = 10_000;

export interface LocalBackupPayload {
  app: typeof LOCAL_BACKUP_APP_ID;
  version: typeof LOCAL_BACKUP_VERSION;
  exportedAt: string;
  itemCount: number;
  logs: Record<string, LogMetadata>;
}

export type ParseBackupResult =
  | {
      ok: true;
      logs: Record<string, LogMetadata>;
      count: number;
      skipped: number;
    }
  | {
      ok: false;
      error: string;
    };

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function sanitizeOptionalString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== "string") return undefined;
  return val.slice(0, maxLen);
}

function sanitizeImagePath(val: unknown): string | null | undefined {
  if (val === null) return null;
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (
    trimmed.length > 200 ||
    !trimmed.startsWith("/") ||
    trimmed.includes("..") ||
    trimmed.includes("://")
  ) {
    return null;
  }
  return trimmed;
}

function sanitizeFiniteNumber(
  val: unknown,
  min: number,
  max: number,
): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  if (val < min || val > max) return undefined;
  return val;
}

function sanitizeIntArray(val: unknown, maxLen: number): number[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const result: number[] = [];
  for (const item of val) {
    if (result.length >= maxLen) break;
    if (typeof item === "number" && Number.isInteger(item) && item > 0) {
      result.push(item);
    }
  }
  return result;
}

function sanitizeMediaItem(
  raw: unknown,
  expectedType: "movie" | "tv",
  expectedId: number,
): MediaItem | null {
  if (!isPlainObject(raw)) return null;

  const rawId = raw.id;
  const id =
    typeof rawId === "number" && Number.isInteger(rawId) && rawId > 0
      ? rawId
      : expectedId;
  if (id !== expectedId) return null;

  const mediaType =
    raw.media_type === "movie" || raw.media_type === "tv"
      ? raw.media_type
      : expectedType;
  if (mediaType !== expectedType) return null;

  const title = sanitizeOptionalString(raw.title, 300);
  const name = sanitizeOptionalString(raw.name, 300);
  if (!title && !name) return null;

  const clean: MediaItem = {
    id,
    media_type: mediaType,
  };

  if (title !== undefined) clean.title = title;
  if (name !== undefined) clean.name = name;

  const overview = sanitizeOptionalString(raw.overview, 5000);
  if (overview !== undefined) clean.overview = overview;

  const posterPath = sanitizeImagePath(raw.poster_path);
  if (posterPath !== undefined) clean.poster_path = posterPath;

  const backdropPath = sanitizeImagePath(raw.backdrop_path);
  if (backdropPath !== undefined) clean.backdrop_path = backdropPath;

  const voteAverage = sanitizeFiniteNumber(raw.vote_average, 0, 10);
  if (voteAverage !== undefined) clean.vote_average = voteAverage;

  const voteCount = sanitizeFiniteNumber(raw.vote_count, 0, 100_000_000);
  if (voteCount !== undefined) clean.vote_count = voteCount;

  const popularity = sanitizeFiniteNumber(raw.popularity, 0, 10_000_000);
  if (popularity !== undefined) clean.popularity = popularity;

  const releaseDate = sanitizeOptionalString(raw.release_date, 30);
  if (releaseDate !== undefined) clean.release_date = releaseDate;

  const firstAirDate = sanitizeOptionalString(raw.first_air_date, 30);
  if (firstAirDate !== undefined) clean.first_air_date = firstAirDate;

  const genreIds = sanitizeIntArray(raw.genre_ids, 30);
  if (genreIds !== undefined) clean.genre_ids = genreIds;

  return clean;
}

export function createLocalBackupPayload(
  logs: Record<string, LogMetadata>,
): LocalBackupPayload {
  const cleanLogs: Record<string, LogMetadata> = {};
  for (const [key, log] of Object.entries(logs)) {
    if (!log) continue;
    cleanLogs[key] = {
      isCompleted: Boolean(log.isCompleted),
      isWatchlist: Boolean(log.isWatchlist),
      rating: typeof log.rating === "number" ? log.rating : 0,
      watchCount: typeof log.watchCount === "number" ? log.watchCount : 0,
      ...(log.itemData ? { itemData: log.itemData } : {}),
      ...(typeof log.runtime === "number" ? { runtime: log.runtime } : {}),
      ...(typeof log.updatedAt === "number" ? { updatedAt: log.updatedAt } : {}),
      ...(Array.isArray(log.providers) ? { providers: log.providers } : {}),
    };
  }

  return {
    app: LOCAL_BACKUP_APP_ID,
    version: LOCAL_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    itemCount: Object.keys(cleanLogs).length,
    logs: cleanLogs,
  };
}

export function downloadLocalBackup(logs: Record<string, LogMetadata>): {
  filename: string;
  itemCount: number;
} {
  const payload = createLocalBackupPayload(logs);
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `backstory-backup-${datePart}.json`;

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return { filename, itemCount: payload.itemCount };
}

const KEY_REGEX = /^(movie|tv)_(\d+)$/;

export function parseAndValidateLocalBackup(
  rawText: string,
  lang: Lang = "tr",
): ParseBackupResult {
  const isEn = lang === "en";
  if (!rawText || !rawText.trim()) {
    return {
      ok: false,
      error: isEn ? "The selected file is empty." : "Seçilen dosya boş.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: isEn
        ? "Could not parse the JSON file."
        : "JSON dosyası okunamadı.",
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: isEn
        ? "Invalid backup file structure."
        : "Geçersiz yedek dosyası yapısı.",
    };
  }

  if (parsed.app !== LOCAL_BACKUP_APP_ID) {
    return {
      ok: false,
      error: isEn
        ? "This file is not a valid Backstory backup."
        : "Bu dosya geçerli bir Backstory yedeği değil.",
    };
  }

  if (parsed.version !== LOCAL_BACKUP_VERSION) {
    return {
      ok: false,
      error: isEn
        ? "Unsupported backup file version."
        : "Desteklenmeyen yedek dosyası sürümü.",
    };
  }

  if (!isPlainObject(parsed.logs)) {
    return {
      ok: false,
      error: isEn
        ? "No valid records found in this backup file."
        : "Bu yedek dosyasında geçerli kayıt yok.",
    };
  }

  const rawEntries = Object.entries(parsed.logs);
  if (rawEntries.length > MAX_BACKUP_ITEMS) {
    return {
      ok: false,
      error: isEn
        ? `Backup file can contain at most ${MAX_BACKUP_ITEMS} records.`
        : `Yedek dosyası en fazla ${MAX_BACKUP_ITEMS} kayıt içerebilir.`,
    };
  }

  const sanitizedLogs: Record<string, LogMetadata> = {};
  let skipped = 0;

  for (const [rawKey, rawLog] of rawEntries) {
    const match = KEY_REGEX.exec(rawKey);
    if (!match || !isPlainObject(rawLog)) {
      skipped += 1;
      continue;
    }

    const expectedType = match[1] as "movie" | "tv";
    const expectedId = Number(match[2]);
    if (!Number.isSafeInteger(expectedId) || expectedId <= 0) {
      skipped += 1;
      continue;
    }

    const itemData = sanitizeMediaItem(rawLog.itemData, expectedType, expectedId);
    if (!itemData) {
      skipped += 1;
      continue;
    }

    const isCompleted = Boolean(rawLog.isCompleted);
    const isWatchlist = Boolean(rawLog.isWatchlist);
    const rawRating = sanitizeFiniteNumber(rawLog.rating, 0, 10) ?? 0;
    const rating = Math.round(rawRating * 10) / 10;

    if (!isCompleted && !isWatchlist && rating === 0) {
      skipped += 1;
      continue;
    }

    const rawWatchCount = sanitizeFiniteNumber(rawLog.watchCount, 0, 9999);
    const watchCount =
      rawWatchCount !== undefined
        ? Math.floor(rawWatchCount)
        : isCompleted
          ? 1
          : 0;

    const runtime = Math.round(
      sanitizeFiniteNumber(rawLog.runtime, 0, 1_000_000) ?? 0,
    );

    const updatedAt =
      sanitizeFiniteNumber(rawLog.updatedAt, 0, 8_640_000_000_000_000) ??
      Date.now();

    const providers = sanitizeIntArray(rawLog.providers, 50);

    const canonicalKey = `${expectedType}_${expectedId}`;
    sanitizedLogs[canonicalKey] = {
      isCompleted,
      isWatchlist,
      rating,
      watchCount,
      itemData,
      runtime,
      updatedAt,
      ...(providers !== undefined ? { providers } : {}),
    };
  }

  const validCount = Object.keys(sanitizedLogs).length;
  if (rawEntries.length > 0 && validCount === 0) {
    return {
      ok: false,
      error: isEn
        ? "No valid records found in this backup file."
        : "Bu yedek dosyasında geçerli kayıt yok.",
    };
  }

  return {
    ok: true,
    logs: sanitizedLogs,
    count: validCount,
    skipped,
  };
}
