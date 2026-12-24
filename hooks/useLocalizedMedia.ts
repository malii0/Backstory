"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { LogMetadata, MediaItem } from "@/lib/types";
import { Lang, getTmdbLanguage } from "@/lib/i18n";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import {
  clearLocalizedMediaCache,
  readScopedSessionCache,
  writeScopedSessionCache,
} from "@/lib/sessionCleanup";
import {
  type LocalizedMeta,
  applyLocalizedMeta,
  extractLocalizedMeta,
  getLocalizedCacheKey,
} from "@/lib/localizedMedia";
import {
  getTmdbBackoffRemainingMs,
  recordTmdbRateLimit,
} from "@/lib/tmdbRateLimitBackoff";
import type { StorageMode } from "@/lib/logSessionGuard";

type LocalizedCache = Record<string, LocalizedMeta>;

const LOCAL_MAX_FETCH_PER_RUN = 25;
const CLOUD_MAX_FETCH_PER_RUN = 40;
const LOCAL_CONCURRENCY = 1;
const CLOUD_CONCURRENCY = 2;
const LOCAL_REQUEST_DELAY_MS = 650;
const CLOUD_REQUEST_DELAY_MS = 200;

function readSessionCache(lang: Lang, sessionKey: string): LocalizedCache {
  if (!sessionKey || sessionKey === "none") return {};
  const data = readScopedSessionCache<LocalizedCache>(
    getLocalizedCacheKey(lang),
    sessionKey,
  );
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

function writeSessionCache(
  lang: Lang,
  sessionKey: string,
  cache: LocalizedCache,
) {
  if (!sessionKey || sessionKey === "none") return;
  writeScopedSessionCache(
    getLocalizedCacheKey(lang),
    sessionKey,
    cache,
  );
}

export function useLocalizedMedia(
  logs: Record<string, LogMetadata>,
  lang: Lang,
  enabled: boolean,
  sessionKey: string = "none",
  storageMode: StorageMode = "none",
) {
  const [cacheByLang, setCacheByLang] = useState<Record<Lang, LocalizedCache>>(
    () => ({
      tr: readSessionCache("tr", sessionKey),
      en: readSessionCache("en", sessionKey),
    }),
  );
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);

  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    setCacheByLang({
      tr: readSessionCache("tr", sessionKey),
      en: readSessionCache("en", sessionKey),
    });
  }

  const cacheRef = useRef(cacheByLang);
  useEffect(() => {
    cacheRef.current = cacheByLang;
  }, [cacheByLang]);

  const inFlightRef = useRef<Set<string>>(new Set());
  const runIdRef = useRef(0);
  const prevEffectSessionKeyRef = useRef(sessionKey);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const prevKey = prevEffectSessionKeyRef.current;
    prevEffectSessionKeyRef.current = sessionKey;
    if (prevKey !== sessionKey) {
      runIdRef.current += 1;
      inFlightRef.current.clear();
      if (prevKey !== "none") {
        clearLocalizedMediaCache();
      }
    }
  }, [sessionKey]);

  useEffect(() => {
    if (!enabled || sessionKey === "none") return;

    const remainingBackoffMs = getTmdbBackoffRemainingMs();
    if (remainingBackoffMs > 0) {
      const timer = setTimeout(() => {
        setRetryTick((tick) => tick + 1);
      }, remainingBackoffMs + 100);
      return () => clearTimeout(timer);
    }

    const runId = ++runIdRef.current;
    const tmdbLang = getTmdbLanguage(lang);
    const currentLangCache = cacheRef.current[lang] || {};
    const isLocal = storageMode === "local";
    const maxFetchPerRun = isLocal
      ? LOCAL_MAX_FETCH_PER_RUN
      : CLOUD_MAX_FETCH_PER_RUN;
    const concurrency = isLocal ? LOCAL_CONCURRENCY : CLOUD_CONCURRENCY;
    const requestDelayMs = isLocal
      ? LOCAL_REQUEST_DELAY_MS
      : CLOUD_REQUEST_DELAY_MS;

    const missingEntries = Object.entries(logs)
      .filter(([key, log]) => {
        if (!log.itemData?.id || !log.itemData?.media_type) return false;
        if (Object.prototype.hasOwnProperty.call(currentLangCache, key)) {
          return false;
        }
        if (inFlightRef.current.has(`${sessionKey}:${lang}:${key}`)) {
          return false;
        }
        return true;
      })
      .sort(([, a], [, b]) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, maxFetchPerRun);

    if (missingEntries.length === 0) return;

    let cursor = 0;
    let rateLimited = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      });

    const worker = async () => {
      while (cursor < missingEntries.length) {
        if (cancelled || rateLimited || runIdRef.current !== runId) return;
        if (getTmdbBackoffRemainingMs() > 0) {
          rateLimited = true;
          return;
        }

        const [key, log] = missingEntries[cursor++];
        const item = log.itemData;
        if (!item?.id || !item?.media_type) continue;

        const flightKey = `${sessionKey}:${lang}:${key}`;
        if (inFlightRef.current.has(flightKey)) continue;
        inFlightRef.current.add(flightKey);

        try {
          const res = await fetchWithAuth(
            `/api/tmdb?endpoint=/${item.media_type}/${item.id}&language=${tmdbLang}`,
          );

          if (res.status === 429) {
            rateLimited = true;
            const backoffMs = recordTmdbRateLimit(
              res.headers.get("Retry-After"),
            );
            if (!cancelled && runIdRef.current === runId && !retryTimer) {
              retryTimer = setTimeout(() => {
                setRetryTick((tick) => tick + 1);
              }, backoffMs + 100);
            }
            return;
          }

          if (!res.ok) continue;
          const data = await res.json();
          if (!data || typeof data !== "object") continue;

          const meta = extractLocalizedMeta(data);

          if (cancelled || runIdRef.current !== runId) return;

          setCacheByLang((prev) => {
            const nextLangCache: LocalizedCache = {
              ...prev[lang],
              [key]: meta,
            };
            writeSessionCache(lang, sessionKey, nextLangCache);
            return {
              ...prev,
              [lang]: nextLangCache,
            };
          });
        } catch {
          // Display falls back silently to stored itemData
        } finally {
          inFlightRef.current.delete(flightKey);
        }

        if (
          !cancelled &&
          !rateLimited &&
          runIdRef.current === runId &&
          cursor < missingEntries.length
        ) {
          await sleep(requestDelayMs);
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(concurrency, missingEntries.length) },
      () => worker(),
    );
    void Promise.all(workers);

    return () => {
      cancelled = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
    };
  }, [logs, lang, enabled, sessionKey, storageMode, retryTick]);

  const seedLocalizedMeta = useCallback(
    (mediaType: "movie" | "tv", id: number, data: unknown) => {
      if (!sessionKey || sessionKey === "none") return;
      const meta = extractLocalizedMeta(data);
      const key = `${mediaType}_${id}`;
      setCacheByLang((prev) => {
        const existing = prev[lang]?.[key];
        if (
          existing &&
          existing.title === meta.title &&
          existing.name === meta.name &&
          existing.overview === meta.overview &&
          existing.poster_path === meta.poster_path
        ) {
          return prev;
        }
        const nextLangCache: LocalizedCache = {
          ...prev[lang],
          [key]: meta,
        };
        writeSessionCache(lang, sessionKey, nextLangCache);
        return {
          ...prev,
          [lang]: nextLangCache,
        };
      });
    },
    [lang, sessionKey],
  );

  const localizeItem = useCallback(
    (item: MediaItem): MediaItem => {
      const langCache = cacheByLang[lang];
      if (!langCache) return item;
      const key = `${item.media_type || "movie"}_${item.id}`;
      return applyLocalizedMeta(item, langCache[key]);
    },
    [cacheByLang, lang],
  );

  return { localizeItem, seedLocalizedMeta, localizedMap: cacheByLang[lang] };
}
