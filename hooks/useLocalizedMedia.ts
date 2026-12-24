"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { MediaItem } from "@/lib/types";
import { Lang, getTmdbLanguage } from "@/lib/i18n";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import { clearLocalizedMediaCache } from "@/lib/sessionCleanup";
import {
  type LocalizedCacheMap,
  type LocalizedMeta,
  applyLocalizedMeta,
  extractLocalizedMeta,
  isLocalizedEntryFresh,
  isSameLocalizedMeta,
  readPersistentLocalizedCache,
  writePersistentLocalizedCache,
} from "@/lib/localizedMedia";
import {
  type LocalizationTarget,
  LocalizedMediaScheduler,
} from "@/lib/localizedMediaQueue";
import {
  getTmdbBackoffRemainingMs,
  recordTmdbRateLimit,
} from "@/lib/tmdbRateLimitBackoff";
import type { StorageMode } from "@/lib/logSessionGuard";

// Stay safely inside /api/tmdb limits (100/60s local IP, 300/60s signed-in user)
const LOCAL_CONCURRENCY = 2;
const CLOUD_CONCURRENCY = 3;
const LOCAL_MIN_INTERVAL_MS = 700;
const CLOUD_MIN_INTERVAL_MS = 250;
const OBSERVER_ROOT_MARGIN = "200px 0px";

export type ObserveLocalizationFn = (
  el: Element,
  target: LocalizationTarget,
) => () => void;

export function useLocalizedMedia(
  lang: Lang,
  enabled: boolean,
  sessionKey: string = "none",
  storageMode: StorageMode = "none",
) {
  const [cacheByLang, setCacheByLang] = useState<
    Record<Lang, LocalizedCacheMap>
  >(() => ({
    tr: readPersistentLocalizedCache("tr", sessionKey),
    en: readPersistentLocalizedCache("en", sessionKey),
  }));
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);

  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    setCacheByLang({
      tr: readPersistentLocalizedCache("tr", sessionKey),
      en: readPersistentLocalizedCache("en", sessionKey),
    });
  }

  const cacheRef = useRef(cacheByLang);
  useEffect(() => {
    cacheRef.current = cacheByLang;
  }, [cacheByLang]);

  const observedTargetsRef = useRef<Map<Element, LocalizationTarget>>(
    new Map(),
  );
  const observerRef = useRef<IntersectionObserver | null>(null);
  const schedulerRef = useRef<LocalizedMediaScheduler | null>(null);
  const prevEffectSessionKeyRef = useRef(sessionKey);

  useEffect(() => {
    const prevKey = prevEffectSessionKeyRef.current;
    prevEffectSessionKeyRef.current = sessionKey;
    if (prevKey !== sessionKey && prevKey !== "none") {
      clearLocalizedMediaCache();
    }
  }, [sessionKey]);

  const commitLocalizedMeta = useCallback(
    (
      targetLang: Lang,
      targetSessionKey: string,
      key: string,
      meta: LocalizedMeta,
    ) => {
      if (!targetSessionKey || targetSessionKey === "none") return;
      const now = Date.now();
      const currentLangCache = cacheRef.current[targetLang] || {};
      const existing = currentLangCache[key];
      if (
        existing &&
        isLocalizedEntryFresh(existing, now) &&
        isSameLocalizedMeta(existing, meta)
      ) {
        return;
      }

      const persisted = writePersistentLocalizedCache(
        targetLang,
        targetSessionKey,
        {
          ...currentLangCache,
          [key]: { ...meta, cachedAt: now },
        },
        { now },
      );

      cacheRef.current = {
        ...cacheRef.current,
        [targetLang]: persisted,
      };
      setCacheByLang((prev) => ({
        ...prev,
        [targetLang]: persisted,
      }));
    },
    [],
  );

  useEffect(() => {
    if (!enabled || sessionKey === "none") {
      schedulerRef.current?.dispose();
      schedulerRef.current = null;
      observerRef.current?.disconnect();
      observerRef.current = null;
      return;
    }

    const tmdbLang = getTmdbLanguage(lang);
    const isLocal = storageMode === "local";

    const scheduler = new LocalizedMediaScheduler({
      concurrency: isLocal ? LOCAL_CONCURRENCY : CLOUD_CONCURRENCY,
      minIntervalMs: isLocal ? LOCAL_MIN_INTERVAL_MS : CLOUD_MIN_INTERVAL_MS,
      isCached: (key) => isLocalizedEntryFresh(cacheRef.current[lang]?.[key]),
      getBackoffRemainingMs: getTmdbBackoffRemainingMs,
      recordRateLimit: recordTmdbRateLimit,
      fetcher: async (target) => {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/${target.mediaType}/${target.id}&language=${tmdbLang}`,
        );
        if (res.status === 429) {
          return {
            status: "rate_limited",
            retryAfterHeader: res.headers.get("Retry-After"),
          };
        }
        if (!res.ok) {
          return { status: "error" };
        }
        const data: unknown = await res.json();
        if (!data || typeof data !== "object") {
          return { status: "error" };
        }
        return { status: "ok", data };
      },
      onResult: (_target, key, data) => {
        const meta = extractLocalizedMeta(data);
        commitLocalizedMeta(lang, sessionKey, key, meta);
      },
    });

    schedulerRef.current = scheduler;

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const target = observedTargetsRef.current.get(entry.target);
            if (!target) continue;
            const key = `${target.mediaType}_${target.id}`;
            if (isLocalizedEntryFresh(cacheRef.current[lang]?.[key])) {
              observer?.unobserve(entry.target);
              continue;
            }
            scheduler.enqueue(target, "normal");
          }
        },
        {
          rootMargin: OBSERVER_ROOT_MARGIN,
          threshold: 0.01,
        },
      );
      observerRef.current = observer;

      for (const el of observedTargetsRef.current.keys()) {
        observer.observe(el);
      }
    } else {
      observerRef.current = null;
      for (const target of observedTargetsRef.current.values()) {
        scheduler.enqueue(target, "normal");
      }
    }

    return () => {
      scheduler.dispose();
      if (schedulerRef.current === scheduler) {
        schedulerRef.current = null;
      }
      if (observer) {
        observer.disconnect();
        if (observerRef.current === observer) {
          observerRef.current = null;
        }
      }
    };
  }, [lang, enabled, sessionKey, storageMode, commitLocalizedMeta]);

  const observeElement = useCallback<ObserveLocalizationFn>((el, target) => {
    observedTargetsRef.current.set(el, target);
    if (observerRef.current) {
      observerRef.current.observe(el);
    } else if (schedulerRef.current) {
      schedulerRef.current.enqueue(target, "normal");
    }

    return () => {
      observedTargetsRef.current.delete(el);
      observerRef.current?.unobserve(el);
    };
  }, []);

  const requestLocalization = useCallback(
    (item: MediaItem, priority: "normal" | "high" = "high") => {
      if (!item?.id) return;
      const target: LocalizationTarget = {
        mediaType: item.media_type === "tv" ? "tv" : "movie",
        id: item.id,
      };
      schedulerRef.current?.enqueue(target, priority);
    },
    [],
  );

  const seedLocalizedMeta = useCallback(
    (mediaType: "movie" | "tv", id: number, data: unknown) => {
      if (!sessionKey || sessionKey === "none") return;
      const meta = extractLocalizedMeta(data);
      const key = `${mediaType}_${id}`;
      commitLocalizedMeta(lang, sessionKey, key, meta);
    },
    [lang, sessionKey, commitLocalizedMeta],
  );

  const localizeItem = useCallback(
    (item: MediaItem): MediaItem => {
      const langCache = cacheByLang[lang];
      if (!langCache) return item;
      const key = `${item.media_type === "tv" ? "tv" : "movie"}_${item.id}`;
      return applyLocalizedMeta(item, langCache[key]);
    },
    [cacheByLang, lang],
  );

  return {
    localizeItem,
    seedLocalizedMeta,
    requestLocalization,
    observeElement,
    localizedMap: cacheByLang[lang],
  };
}
