import type { MediaItem } from "@/lib/types";
import type { Lang } from "@/lib/i18n";
import { LOCALIZED_MEDIA_CACHE_PREFIX } from "@/lib/sessionCleanup";

export const LOCALIZED_MEDIA_CACHE_VERSION = "v2";

export interface LocalizedMeta {
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string;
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

  return meta;
}

export function applyLocalizedMeta(
  item: MediaItem,
  override?: LocalizedMeta,
): MediaItem {
  if (!override) return item;
  const nextPoster = override.poster_path ?? item.poster_path;
  if (
    (!override.title || override.title === item.title) &&
    (!override.name || override.name === item.name) &&
    (!override.overview || override.overview === item.overview) &&
    nextPoster === item.poster_path
  ) {
    return item;
  }

  return {
    ...item,
    ...(override.title ? { title: override.title } : {}),
    ...(override.name ? { name: override.name } : {}),
    ...(override.overview ? { overview: override.overview } : {}),
    ...(override.poster_path ? { poster_path: override.poster_path } : {}),
  };
}
