import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import {
  LogMetadata,
  MediaItem,
  MediaDetail,
  WatchProviderInfo,
} from "@/lib/types";
import {
  fetchLogsFromSupabase,
  saveLogToSupabase,
  deleteLogFromSupabase,
  saveBulkLogsToSupabase,
  deleteBulkLogsFromSupabase,
} from "@/lib/db";
import {
  fetchLogsFromLocalDb,
  saveLogToLocalDb,
  deleteLogFromLocalDb,
  saveBulkLogsToLocalDb,
  deleteBulkLogsFromLocalDb,
  replaceAllLogsInLocalDb,
} from "@/lib/localDb";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import { type Lang, TRANSLATIONS, getTmdbLanguage } from "@/lib/i18n";
import type { WatchRegionCode } from "@/lib/region";
import {
  LogSessionController,
  type SessionToken,
  type StorageMode,
  buildSessionKey,
  loadCloudSessionLogs,
  runGuardedWrite,
} from "@/lib/logSessionGuard";
import {
  clearOfflineLogCaches,
  clearPerUserSessionStorage,
} from "@/lib/sessionCleanup";
import {
  getTmdbBackoffRemainingMs,
  recordTmdbRateLimit,
} from "@/lib/tmdbRateLimitBackoff";
import {
  createTabId,
  mergeExternalLocalLogs,
  notifyLocalLogsChanged,
  subscribeLocalLogsChanged,
} from "@/lib/localSyncChannel";

const RUNTIME_SKIP_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOCAL_MAX_RUNTIME_REPAIRS = 20;
const CLOUD_MAX_RUNTIME_REPAIRS = 50;
const LOCAL_RUNTIME_REPAIR_DELAY_MS = 1200;
const CLOUD_RUNTIME_REPAIR_DELAY_MS = 500;

export type { StorageMode };

export function useMediaLogs(
  storageMode: StorageMode,
  showToast: (msg: string, type?: "success" | "error") => void,
  isAuthLoading: boolean = false,
  lang: Lang = "tr",
  userId?: string,
  watchRegion: WatchRegionCode = "TR",
) {
  const sessionKey = buildSessionKey(storageMode, userId);
  const [logs, setLogs] = useState<Record<string, LogMetadata>>({});
  const [isLogsLoading, setIsLogsLoading] = useState<boolean>(true);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [prevSessionKey, setPrevSessionKey] = useState<string>(sessionKey);

  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    setLogs({});
    setCanUndo(false);
    setIsLogsLoading(storageMode !== "none");
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("backstory_offline_logs");
      } catch {}
    }
  }, []);

  const sessionControllerRef = useRef<LogSessionController>(
    new LogSessionController(),
  );
  const logsRef = useRef<Record<string, LogMetadata>>(logs);
  const langRef = useRef<Lang>(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const watchRegionRef = useRef<WatchRegionCode>(watchRegion);
  useEffect(() => {
    watchRegionRef.current = watchRegion;
  }, [watchRegion]);

  const lastReloadAtRef = useRef<number>(0);
  const lastReloadOkAtRef = useRef<number>(0);
  const runtimeSkipMapRef = useRef<{
    userId: string;
    map: Record<string, number>;
  } | null>(null);
  const localRuntimeSkipRef = useRef<Record<string, number>>({});
  const initialLoadRunIdRef = useRef<number>(0);
  const runtimeAttemptedKeysRef = useRef<Set<string>>(new Set());
  const runtimeRepairCountRef = useRef<number>(0);
  const writeQueueRef = useRef<Map<string, Promise<unknown>>>(new Map());
  const keyVersionsRef = useRef<Map<string, number>>(new Map());
  const undoRecordRef = useRef<{
    entries: Array<{ key: string; prev: LogMetadata | null }>;
  } | null>(null);
  const fetchRequestIdRef = useRef(0);
  const tabIdRef = useRef<string>(createTabId());

  const setUndoRecord = useCallback(
    (
      record: {
        entries: Array<{ key: string; prev: LogMetadata | null }>;
      } | null,
    ) => {
      undoRecordRef.current = record;
      setCanUndo(record !== null && record.entries.length > 0);
    },
    [],
  );

  const incrementKeyVersion = useCallback((key: string): number => {
    const next = (keyVersionsRef.current.get(key) ?? 0) + 1;
    keyVersionsRef.current.set(key, next);
    return next;
  }, []);

  const enqueueKeyWrite = useCallback(
    (key: string, fn: () => Promise<boolean>): Promise<boolean> => {
      const prev = writeQueueRef.current.get(key) ?? Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(fn)
        .catch((err) => {
          if (process.env.NODE_ENV !== "production") {
            console.error(err);
          }
          return false;
        });
      const tracked = next.finally(() => {
        if (writeQueueRef.current.get(key) === tracked) {
          writeQueueRef.current.delete(key);
        }
      });
      writeQueueRef.current.set(key, tracked);
      return next;
    },
    [],
  );

  const enqueueKeysWrite = useCallback(
    (keys: string[], fn: () => Promise<boolean>): Promise<boolean> => {
      const uniqueKeys = Array.from(new Set(keys));
      const prevPromises = uniqueKeys.map(
        (key) => writeQueueRef.current.get(key) ?? Promise.resolve(),
      );
      const next = Promise.all(prevPromises.map((p) => p.catch(() => {})))
        .then(fn)
        .catch((err) => {
          if (process.env.NODE_ENV !== "production") {
            console.error(err);
          }
          return false;
        });
      const tracked = next.finally(() => {
        for (const key of uniqueKeys) {
          if (writeQueueRef.current.get(key) === tracked) {
            writeQueueRef.current.delete(key);
          }
        }
      });
      for (const key of uniqueKeys) {
        writeQueueRef.current.set(key, tracked);
      }
      return next;
    },
    [],
  );

  const persistOfflineCache = useCallback(
    (uid: string, nextLogs: Record<string, LogMetadata>) => {
      if (
        typeof window !== "undefined" &&
        sessionControllerRef.current.canWriteOfflineCacheFor(uid)
      ) {
        try {
          localStorage.setItem(
            `backstory_offline_logs:${uid}`,
            JSON.stringify(nextLogs),
          );
        } catch {}
      }
    },
    [],
  );

  useEffect(() => {
    logsRef.current = logs;
    if (
      storageMode === "cloud" &&
      userId &&
      sessionControllerRef.current.canWriteOfflineCacheFor(userId)
    ) {
      persistOfflineCache(userId, logs);
    }
  }, [logs, storageMode, userId, persistOfflineCache]);

  const reloadFromCloud = useCallback(
    async (
      expectedToken?: SessionToken,
    ): Promise<{
      latest: boolean;
      ok: boolean;
    }> => {
      const controller = sessionControllerRef.current;
      const token = expectedToken ?? controller.captureToken();
      if (
        token.storageMode !== "cloud" ||
        !token.userId ||
        !controller.isTokenCurrent(token)
      ) {
        return { latest: false, ok: false };
      }

      const currentRequestId = ++fetchRequestIdRef.current;
      lastReloadAtRef.current = Date.now();
      const versionsBeforeFetch = new Map(keyVersionsRef.current);
      const { data, error } = await fetchLogsFromSupabase(token.userId);

      if (
        currentRequestId === fetchRequestIdRef.current &&
        controller.isTokenCurrent(token)
      ) {
        if (!error && data) {
          lastReloadOkAtRef.current = Date.now();
          const protectedKeys = new Set<string>(writeQueueRef.current.keys());
          for (const [key, currentVersion] of keyVersionsRef.current.entries()) {
            if (versionsBeforeFetch.get(key) !== currentVersion) {
              protectedKeys.add(key);
            }
          }

          const mergedForRef: Record<string, LogMetadata> = { ...data };
          for (const key of protectedKeys) {
            if (Object.prototype.hasOwnProperty.call(logsRef.current, key)) {
              mergedForRef[key] = logsRef.current[key];
            } else {
              delete mergedForRef[key];
            }
          }
          logsRef.current = mergedForRef;
          controller.enableOfflineCache(token);
          persistOfflineCache(token.userId, mergedForRef);

          setLogs((prev) => {
            const merged: Record<string, LogMetadata> = { ...data };
            for (const key of protectedKeys) {
              if (Object.prototype.hasOwnProperty.call(prev, key)) {
                merged[key] = prev[key];
              } else {
                delete merged[key];
              }
            }
            return merged;
          });

          return { latest: true, ok: true };
        }
        return { latest: true, ok: false };
      }
      return { latest: false, ok: false };
    },
    [persistOfflineCache],
  );

  const reloadFromLocalDb = useCallback(async (): Promise<boolean> => {
    const controller = sessionControllerRef.current;
    const token = controller.captureToken();
    if (token.storageMode !== "local" || !controller.isTokenCurrent(token)) {
      return false;
    }

    const currentRequestId = ++fetchRequestIdRef.current;
    const versionsBeforeFetch = new Map(keyVersionsRef.current);
    const { data, error } = await fetchLogsFromLocalDb();

    if (
      error ||
      currentRequestId !== fetchRequestIdRef.current ||
      !controller.isTokenCurrent(token)
    ) {
      return false;
    }

    const protectedKeys = new Set<string>(writeQueueRef.current.keys());
    for (const [key, currentVersion] of keyVersionsRef.current.entries()) {
      if (versionsBeforeFetch.get(key) !== currentVersion) {
        protectedKeys.add(key);
      }
    }

    const mergedForRef = mergeExternalLocalLogs(
      data,
      logsRef.current,
      protectedKeys,
    );
    logsRef.current = mergedForRef;
    setLogs((prev) => mergeExternalLocalLogs(data, prev, protectedKeys));
    setUndoRecord(null);
    return true;
  }, [setUndoRecord]);

  useEffect(() => {
    if (storageMode !== "local") return;
    return subscribeLocalLogsChanged(tabIdRef.current, () => {
      void reloadFromLocalDb();
    });
  }, [storageMode, reloadFromLocalDb]);

  const getRuntimeSkipMap = useCallback(
    (token?: SessionToken): Record<string, number> => {
      const active = token ?? sessionControllerRef.current.current;
      if (active.storageMode === "local") {
        return localRuntimeSkipRef.current;
      }

      const uid = active.userId;
      if (!uid) return {};
      if (
        runtimeSkipMapRef.current &&
        runtimeSkipMapRef.current.userId === uid
      ) {
        return runtimeSkipMapRef.current.map;
      }

      const cleanMap: Record<string, number> = {};
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem(`backstory_runtime_skip:${uid}`);
          if (raw) {
            const parsed: unknown = JSON.parse(raw);
            if (
              parsed !== null &&
              typeof parsed === "object" &&
              !Array.isArray(parsed)
            ) {
              const now = Date.now();
              let dropped = false;
              for (const [k, v] of Object.entries(
                parsed as Record<string, unknown>,
              )) {
                if (typeof v === "number" && Number.isFinite(v)) {
                  if (now - v <= RUNTIME_SKIP_TTL_MS) {
                    cleanMap[k] = v;
                  } else {
                    dropped = true;
                  }
                } else {
                  dropped = true;
                }
              }
              if (dropped) {
                try {
                  localStorage.setItem(
                    `backstory_runtime_skip:${uid}`,
                    JSON.stringify(cleanMap),
                  );
                } catch {}
              }
            }
          }
        } catch {}
      }

      runtimeSkipMapRef.current = { userId: uid, map: cleanMap };
      return cleanMap;
    },
    [],
  );

  const recordRuntimeSkip = useCallback(
    (key: string, token: SessionToken) => {
      if (!sessionControllerRef.current.isTokenCurrent(token)) return;
      if (token.storageMode === "local") {
        localRuntimeSkipRef.current[key] = Date.now();
        return;
      }

      const uid = token.userId;
      if (!uid || typeof window === "undefined") return;
      const map = getRuntimeSkipMap(token);
      map[key] = Date.now();
      try {
        localStorage.setItem(
          `backstory_runtime_skip:${uid}`,
          JSON.stringify(map),
        );
      } catch {}
    },
    [getRuntimeSkipMap],
  );

  const backfillRuntime = useCallback(
    async (
      key: string,
      type: string,
      id: number,
      expectedToken?: SessionToken,
    ): Promise<"ok" | "rate_limited" | "skipped"> => {
      const controller = sessionControllerRef.current;
      const token = expectedToken ?? controller.captureToken();
      if (!controller.isTokenCurrent(token) || token.storageMode === "none") {
        return "skipped";
      }
      if (getTmdbBackoffRemainingMs() > 0) {
        return "rate_limited";
      }
      if (runtimeAttemptedKeysRef.current.has(key)) return "skipped";
      runtimeAttemptedKeysRef.current.add(key);

      try {
        const tmdbLang = getTmdbLanguage(langRef.current);
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/${type}/${id}&language=${tmdbLang}`,
        );
        if (!controller.isTokenCurrent(token)) return "skipped";

        if (res.status === 429) {
          runtimeAttemptedKeysRef.current.delete(key);
          recordTmdbRateLimit(res.headers.get("Retry-After"));
          return "rate_limited";
        }
        if (res.status === 404) {
          recordRuntimeSkip(key, token);
          return "skipped";
        }
        if (!res.ok) return "skipped";

        const data = await res.json();
        if (!data || !controller.isTokenCurrent(token)) return "skipped";

        let computedRuntime = 0;
        if (type === "movie") {
          computedRuntime = data.runtime || 0;
        } else if (type === "tv") {
          const epCount = data.number_of_episodes || 0;
          const epTime = data.episode_run_time?.[0] || 45;
          computedRuntime = epCount > 0 ? epCount * epTime : 0;
        }

        if (computedRuntime <= 0) {
          recordRuntimeSkip(key, token);
          return "skipped";
        }

        const curr = logsRef.current[key];
        if (!curr || !curr.isCompleted || (curr.runtime ?? 0) > 0) {
          return "skipped";
        }

        const updatedLog: LogMetadata = {
          ...curr,
          runtime: computedRuntime,
        };

        incrementKeyVersion(key);
        logsRef.current = {
          ...logsRef.current,
          [key]: updatedLog,
        };

        setLogs((prev) => {
          if (!controller.isTokenCurrent(token)) return prev;
          const existing = prev[key];
          if (
            !existing ||
            !existing.isCompleted ||
            (existing.runtime ?? 0) > 0
          ) {
            return prev;
          }
          return {
            ...prev,
            [key]: {
              ...existing,
              runtime: computedRuntime,
            },
          };
        });

        void enqueueKeyWrite(key, async () => {
          const ok = await runGuardedWrite(controller, token, () =>
            token.storageMode === "local"
              ? saveLogToLocalDb(key, updatedLog)
              : saveLogToSupabase(key, updatedLog, token.userId ?? undefined),
          );
          if (ok && token.storageMode === "local") {
            notifyLocalLogsChanged(tabIdRef.current);
          }
          return ok;
        });
        return "ok";
      } catch {
        return "skipped";
      }
    },
    [incrementKeyVersion, enqueueKeyWrite, recordRuntimeSkip],
  );

  const runtimeRepair = useCallback(
    async (runId: number, token: SessionToken): Promise<void> => {
      const controller = sessionControllerRef.current;
      if (!controller.isTokenCurrent(token) || token.storageMode === "none") {
        return;
      }

      const maxRepairs =
        token.storageMode === "local"
          ? LOCAL_MAX_RUNTIME_REPAIRS
          : CLOUD_MAX_RUNTIME_REPAIRS;
      const delayMs =
        token.storageMode === "local"
          ? LOCAL_RUNTIME_REPAIR_DELAY_MS
          : CLOUD_RUNTIME_REPAIR_DELAY_MS;
      const skipMap = getRuntimeSkipMap(token);

      const candidates = Object.entries(logsRef.current)
        .filter(
          ([key, log]) =>
            log.isCompleted &&
            (log.runtime ?? 0) <= 0 &&
            !runtimeAttemptedKeysRef.current.has(key) &&
            !Object.prototype.hasOwnProperty.call(skipMap, key) &&
            Boolean(log.itemData?.id && log.itemData?.media_type),
        )
        .sort(([, a], [, b]) => {
          const aOrder = a.itemData?.media_type === "tv" ? 0 : 1;
          const bOrder = b.itemData?.media_type === "tv" ? 0 : 1;
          return aOrder - bOrder;
        });

      for (let i = 0; i < candidates.length; i++) {
        if (
          initialLoadRunIdRef.current !== runId ||
          !controller.isTokenCurrent(token) ||
          runtimeRepairCountRef.current >= maxRepairs ||
          getTmdbBackoffRemainingMs() > 0
        ) {
          return;
        }

        const [key, log] = candidates[i];
        if (runtimeAttemptedKeysRef.current.has(key)) {
          continue;
        }
        const itemData = log.itemData;
        if (!itemData?.id || !itemData?.media_type) {
          continue;
        }

        runtimeRepairCountRef.current += 1;
        const status = await backfillRuntime(
          key,
          itemData.media_type,
          itemData.id,
          token,
        );

        if (
          status === "rate_limited" ||
          initialLoadRunIdRef.current !== runId ||
          !controller.isTokenCurrent(token) ||
          runtimeRepairCountRef.current >= maxRepairs
        ) {
          return;
        }

        if (i < candidates.length - 1) {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, delayMs);
          });
        }
      }
    },
    [backfillRuntime, getRuntimeSkipMap],
  );

  useEffect(() => {
    const controller = sessionControllerRef.current;
    const transition = controller.transition(storageMode, userId ?? null);
    const token = transition.next;

    initialLoadRunIdRef.current += 1;
    fetchRequestIdRef.current += 1;
    const runId = initialLoadRunIdRef.current;

    runtimeAttemptedKeysRef.current.clear();
    runtimeRepairCountRef.current = 0;
    runtimeSkipMapRef.current = null;
    lastReloadOkAtRef.current = 0;
    lastReloadAtRef.current = 0;
    keyVersionsRef.current.clear();
    logsRef.current = {};
    undoRecordRef.current = null;

    if (transition.leftCloudUserId) {
      clearOfflineLogCaches({ onlyUserId: transition.leftCloudUserId });
      clearPerUserSessionStorage();
    }

    if (storageMode === "none") {
      if (isAuthLoading) return;
      clearOfflineLogCaches();
      clearPerUserSessionStorage();

      const clearLoggedOutState = async () => {
        if (!controller.isTokenCurrent(token)) return;
        setUndoRecord(null);
        setLogs({});
        setIsLogsLoading(false);
      };
      void clearLoggedOutState();
      return;
    }

    if (storageMode === "local") {
      const loadLocalLogs = async () => {
        setUndoRecord(null);
        setLogs({});
        setIsLogsLoading(true);
        const { data, error } = await fetchLogsFromLocalDb();
        if (
          initialLoadRunIdRef.current !== runId ||
          !controller.isTokenCurrent(token)
        ) {
          return;
        }

        if (error) {
          const msg =
            error === "idb_unsupported"
              ? TRANSLATIONS[langRef.current].errors.idbUnsupported
              : TRANSLATIONS[langRef.current].errors.idbReadFailed;
          showToast(msg, "error");
          logsRef.current = {};
          setLogs({});
          setIsLogsLoading(false);
          return;
        }

        logsRef.current = data;
        setLogs(data);
        setIsLogsLoading(false);
        void runtimeRepair(runId, token);
      };

      void loadLocalLogs();
      return;
    }

    const loadCloudLogs = async () => {
      setUndoRecord(null);
      setLogs({});
      setIsLogsLoading(true);
      if (!supabase || !token.userId) {
        if (controller.isTokenCurrent(token)) {
          setIsLogsLoading(false);
        }
        return;
      }

      await loadCloudSessionLogs({
        controller,
        token,
        getSessionUserId: async () => {
          if (!supabase) return null;
          const {
            data: { session },
          } = await supabase.auth.getSession();
          return session?.user?.id ?? null;
        },
        readOfflineCache: (uid) => {
          if (typeof window === "undefined") return null;
          try {
            const raw = localStorage.getItem(`backstory_offline_logs:${uid}`);
            if (!raw) return null;
            const parsed: unknown = JSON.parse(raw);
            if (
              parsed !== null &&
              typeof parsed === "object" &&
              !Array.isArray(parsed)
            ) {
              return parsed as Record<string, LogMetadata>;
            }
          } catch {}
          return null;
        },
        reloadFromCloud: (activeToken) => reloadFromCloud(activeToken),
        onHydrateCache: (cachedLogs) => {
          logsRef.current = cachedLogs;
          setLogs(cachedLogs);
        },
        onLoadingDone: () => {
          setIsLogsLoading(false);
        },
        onAfterCloudOk: () => {
          if (
            initialLoadRunIdRef.current === runId &&
            controller.isTokenCurrent(token)
          ) {
            void runtimeRepair(runId, token);
          }
        },
      });
    };

    void loadCloudLogs();
  }, [
    storageMode,
    userId,
    isAuthLoading,
    reloadFromCloud,
    runtimeRepair,
    showToast,
    setUndoRecord,
  ]);

  useEffect(() => {
    if (storageMode !== "cloud" || !userId) return;

    const handleReturnOrOnline = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastReloadOkAtRef.current >= 30_000 &&
        Date.now() - lastReloadAtRef.current >= 5_000
      ) {
        void reloadFromCloud();
      }
    };

    document.addEventListener("visibilitychange", handleReturnOrOnline);
    window.addEventListener("online", handleReturnOrOnline);

    return () => {
      document.removeEventListener("visibilitychange", handleReturnOrOnline);
      window.removeEventListener("online", handleReturnOrOnline);
    };
  }, [storageMode, userId, reloadFromCloud]);

  const getItemKey = useCallback(
    (item: { media_type: string; id: number }) =>
      `${item.media_type}_${item.id}`,
    [],
  );

  const updateLog = useCallback(
    async (
      item: MediaItem,
      updates: Partial<LogMetadata>,
      selectedItem?: MediaItem | null,
      detailData?: MediaDetail | null,
      options?: { silent?: boolean },
    ) => {
      const controller = sessionControllerRef.current;
      const token = controller.captureToken();
      if (
        token.storageMode === "none" ||
        (token.storageMode === "cloud" && !token.userId)
      ) {
        return;
      }

      const key = getItemKey(item);
      const prevLog = logsRef.current[key] ? { ...logsRef.current[key] } : null;
      const currentLog = prevLog || {
        isCompleted: false,
        isWatchlist: false,
        rating: 0,
        watchCount: 0,
      };

      const type = item.media_type || "movie";
      let calculatedRuntime = currentLog.runtime || 0;

      if (type === "movie") {
        calculatedRuntime =
          (selectedItem?.id === item.id ? detailData?.runtime : undefined) ||
          (item as unknown as { runtime?: number })?.runtime ||
          currentLog.runtime ||
          0;
      } else if (type === "tv") {
        const epCount =
          (selectedItem?.id === item.id
            ? detailData?.number_of_episodes
            : undefined) ||
          (item as unknown as { number_of_episodes?: number })
            ?.number_of_episodes ||
          0;
        const epTime =
          (selectedItem?.id === item.id
            ? detailData?.episode_run_time?.[0]
            : undefined) ||
          (item as unknown as { episode_run_time?: number[] })
            ?.episode_run_time?.[0] ||
          45;
        calculatedRuntime =
          epCount > 0 ? epCount * epTime : currentLog.runtime || 0;
      }

      let cachedProviders = currentLog.providers;
      const activeRegion = watchRegionRef.current;

      if (detailData?.["watch/providers"]?.results?.[activeRegion]?.flatrate) {
        cachedProviders = detailData["watch/providers"].results[
          activeRegion
        ]!.flatrate!.map((p) => p.provider_id);
      } else if (
        detailData &&
        !detailData["watch/providers"]?.results?.[activeRegion]?.flatrate
      ) {
        cachedProviders = [];
      }

      const cleanItem: MediaItem = { ...item };
      delete cleanItem.recommendationSource;
      delete cleanItem.recommendationReason;
      delete cleanItem.matchScore;

      const updatedLog: LogMetadata = {
        ...currentLog,
        ...updates,
        // Preserve already-stored itemData so display-time localization never rewrites stored records
        itemData: prevLog?.itemData ?? cleanItem,
        updatedAt: options?.silent ? currentLog.updatedAt : Date.now(),
        runtime: calculatedRuntime,
        providers: cachedProviders,
      };

      if (!options?.silent) {
        setUndoRecord({ entries: [{ key, prev: prevLog }] });
      }

      const writeVersion = incrementKeyVersion(key);

      if (
        !updatedLog.isCompleted &&
        !updatedLog.isWatchlist &&
        updatedLog.rating === 0
      ) {
        const nextLogs = { ...logsRef.current };
        delete nextLogs[key];
        logsRef.current = nextLogs;

        setLogs((prev) => {
          const newLogs = { ...prev };
          delete newLogs[key];
          return newLogs;
        });

        const success = await enqueueKeyWrite(key, () =>
          runGuardedWrite(controller, token, () =>
            token.storageMode === "local"
              ? deleteLogFromLocalDb(key)
              : deleteLogFromSupabase(key, token.userId ?? undefined),
          ),
        );
        if (!controller.isTokenCurrent(token)) return;
        if (success && token.storageMode === "local") {
          notifyLocalLogsChanged(tabIdRef.current);
        }
        if (!success) {
          if (keyVersionsRef.current.get(key) === writeVersion) {
            if (prevLog) {
              logsRef.current = { ...logsRef.current, [key]: prevLog };
            } else {
              const restoredLogs = { ...logsRef.current };
              delete restoredLogs[key];
              logsRef.current = restoredLogs;
            }
            setLogs((prev) => {
              const next = { ...prev };
              if (prevLog) {
                next[key] = prevLog;
              } else {
                delete next[key];
              }
              return next;
            });
          }
          if (
            !options?.silent &&
            undoRecordRef.current?.entries.length === 1 &&
            undoRecordRef.current.entries[0].key === key
          ) {
            setUndoRecord(null);
          }
          showToast(
            token.storageMode === "local"
              ? TRANSLATIONS[lang].toasts.localSaveFailed
              : TRANSLATIONS[lang].toasts.cloudSaveFailed,
            "error",
          );
        }
      } else {
        logsRef.current = { ...logsRef.current, [key]: updatedLog };

        setLogs((prev) => ({
          ...prev,
          [key]: updatedLog,
        }));

        const success = await enqueueKeyWrite(key, () =>
          runGuardedWrite(controller, token, () =>
            token.storageMode === "local"
              ? saveLogToLocalDb(key, updatedLog)
              : saveLogToSupabase(key, updatedLog, token.userId ?? undefined),
          ),
        );
        if (!controller.isTokenCurrent(token)) return;
        if (success && token.storageMode === "local") {
          notifyLocalLogsChanged(tabIdRef.current);
        }
        if (!success) {
          if (keyVersionsRef.current.get(key) === writeVersion) {
            if (prevLog) {
              logsRef.current = { ...logsRef.current, [key]: prevLog };
            } else {
              const restoredLogs = { ...logsRef.current };
              delete restoredLogs[key];
              logsRef.current = restoredLogs;
            }
            setLogs((prev) => {
              const next = { ...prev };
              if (prevLog) {
                next[key] = prevLog;
              } else {
                delete next[key];
              }
              return next;
            });
          }
          if (
            !options?.silent &&
            undoRecordRef.current?.entries.length === 1 &&
            undoRecordRef.current.entries[0].key === key
          ) {
            setUndoRecord(null);
          }
          showToast(
            token.storageMode === "local"
              ? TRANSLATIONS[lang].toasts.localSaveFailed
              : TRANSLATIONS[lang].toasts.cloudSaveFailed,
            "error",
          );
        } else {
          if (
            cachedProviders === undefined &&
            getTmdbBackoffRemainingMs() === 0
          ) {
            fetchWithAuth(
              `/api/tmdb?endpoint=/${type}/${item.id}/watch/providers`,
            )
              .then((res) => {
                if (res.status === 429) {
                  recordTmdbRateLimit(res.headers.get("Retry-After"));
                  return null;
                }
                return res.ok ? res.json() : null;
              })
              .then((data) => {
                if (!controller.isTokenCurrent(token)) return;
                if (data) {
                  const regionProviders =
                    data.results?.[watchRegionRef.current]?.flatrate;
                  const fetchedProviders = regionProviders
                    ? regionProviders.map(
                        (p: WatchProviderInfo) => p.provider_id,
                      )
                    : [];

                  const curr = logsRef.current[key];
                  if (!curr) return;

                  const silentlyUpdatedLog: LogMetadata = {
                    ...curr,
                    providers: fetchedProviders,
                  };

                  incrementKeyVersion(key);
                  logsRef.current = {
                    ...logsRef.current,
                    [key]: silentlyUpdatedLog,
                  };

                  setLogs((prev) => {
                    if (!controller.isTokenCurrent(token)) return prev;
                    const existing = prev[key];
                    if (!existing) return prev;
                    return {
                      ...prev,
                      [key]: {
                        ...existing,
                        providers: fetchedProviders,
                      },
                    };
                  });

                  void enqueueKeyWrite(key, async () => {
                    const ok = await runGuardedWrite(controller, token, () =>
                      token.storageMode === "local"
                        ? saveLogToLocalDb(key, silentlyUpdatedLog)
                        : saveLogToSupabase(
                            key,
                            silentlyUpdatedLog,
                            token.userId ?? undefined,
                          ),
                    );
                    if (ok && token.storageMode === "local") {
                      notifyLocalLogsChanged(tabIdRef.current);
                    }
                    return ok;
                  });
                }
              })
              .catch(() => {});
          }
          if (updatedLog.isCompleted && (updatedLog.runtime ?? 0) <= 0) {
            void backfillRuntime(key, type, item.id, token);
          }
        }
      }
    },
    [
      getItemKey,
      showToast,
      setUndoRecord,
      incrementKeyVersion,
      enqueueKeyWrite,
      backfillRuntime,
      lang,
    ],
  );

  const bulkUpdateRating = useCallback(
    async (items: MediaItem[], rating: number) => {
      const controller = sessionControllerRef.current;
      const token = controller.captureToken();
      if (
        token.storageMode === "none" ||
        (token.storageMode === "cloud" && !token.userId)
      ) {
        return;
      }

      const updatedLogs = { ...logsRef.current };
      const keysToDelete: string[] = [];
      const updatesToSave: { key: string; log: LogMetadata }[] = [];
      const undoMap = new Map<string, LogMetadata | null>();
      const writeVersions = new Map<string, number>();

      for (const item of items) {
        const key = getItemKey(item);
        if (!undoMap.has(key)) {
          undoMap.set(
            key,
            logsRef.current[key] ? { ...logsRef.current[key] } : null,
          );
        }

        const currentLog = updatedLogs[key] || {
          isCompleted: false,
          isWatchlist: false,
          rating: 0,
          watchCount: 0,
        };

        const cleanItem = { ...item };
        delete cleanItem.recommendationSource;
        delete cleanItem.matchScore;

        const updatedLog = {
          ...currentLog,
          rating,
          isCompleted: rating > 0 ? true : currentLog.isCompleted,
          isWatchlist: rating > 0 ? false : currentLog.isWatchlist,
          watchCount:
            rating > 0 && !currentLog.watchCount ? 1 : currentLog.watchCount,
          itemData: currentLog.itemData ?? cleanItem,
          updatedAt: Date.now(),
          providers: currentLog.providers || [],
        };

        const writeVersion = incrementKeyVersion(key);
        writeVersions.set(key, writeVersion);

        if (
          !updatedLog.isCompleted &&
          !updatedLog.isWatchlist &&
          updatedLog.rating === 0
        ) {
          delete updatedLogs[key];
          keysToDelete.push(key);
        } else {
          updatedLogs[key] = updatedLog;
          updatesToSave.push({ key, log: updatedLog });
        }
      }

      const bulkUndoRecord = {
        entries: Array.from(undoMap.entries()).map(([key, prev]) => ({
          key,
          prev,
        })),
      };
      setUndoRecord(bulkUndoRecord);

      logsRef.current = updatedLogs;
      setLogs(updatedLogs);

      const keysToSave = updatesToSave.map((u) => u.key);
      const deletePromise =
        keysToDelete.length > 0
          ? enqueueKeysWrite(keysToDelete, () =>
              runGuardedWrite(controller, token, () =>
                token.storageMode === "local"
                  ? deleteBulkLogsFromLocalDb(keysToDelete)
                  : deleteBulkLogsFromSupabase(
                      keysToDelete,
                      token.userId ?? undefined,
                    ),
              ),
            )
          : Promise.resolve(true);
      const savePromise =
        updatesToSave.length > 0
          ? enqueueKeysWrite(keysToSave, () =>
              runGuardedWrite(controller, token, () =>
                token.storageMode === "local"
                  ? saveBulkLogsToLocalDb(updatesToSave)
                  : saveBulkLogsToSupabase(
                      updatesToSave,
                      token.userId ?? undefined,
                    ),
              ),
            )
          : Promise.resolve(true);

      const [deleteSuccess, saveSuccess] = await Promise.all([
        deletePromise,
        savePromise,
      ]);

      if (!controller.isTokenCurrent(token)) return;

      if (
        token.storageMode === "local" &&
        ((keysToDelete.length > 0 && deleteSuccess) ||
          (updatesToSave.length > 0 && saveSuccess))
      ) {
        notifyLocalLogsChanged(tabIdRef.current);
      }

      if (!deleteSuccess || !saveSuccess) {
        const failedKeys = new Set<string>();
        if (!deleteSuccess) {
          for (const key of keysToDelete) {
            failedKeys.add(key);
          }
        }
        if (!saveSuccess) {
          for (const key of keysToSave) {
            failedKeys.add(key);
          }
        }

        const keysToRestore: string[] = [];
        for (const key of failedKeys) {
          if (keyVersionsRef.current.get(key) === writeVersions.get(key)) {
            keysToRestore.push(key);
          }
        }

        if (keysToRestore.length > 0) {
          const nextLogsRef = { ...logsRef.current };
          for (const key of keysToRestore) {
            const prevVal = undoMap.get(key) ?? null;
            if (prevVal) {
              nextLogsRef[key] = prevVal;
            } else {
              delete nextLogsRef[key];
            }
          }
          logsRef.current = nextLogsRef;

          setLogs((prev) => {
            const next = { ...prev };
            for (const key of keysToRestore) {
              const prevVal = undoMap.get(key) ?? null;
              if (prevVal) {
                next[key] = prevVal;
              } else {
                delete next[key];
              }
            }
            return next;
          });
        }

        if (undoRecordRef.current === bulkUndoRecord) {
          setUndoRecord(null);
        }
        showToast(
          token.storageMode === "local"
            ? TRANSLATIONS[lang].toasts.localSaveFailed
            : TRANSLATIONS[lang].toasts.cloudSaveFailed,
          "error",
        );
        if (token.storageMode === "cloud") {
          void reloadFromCloud(token);
        }
      } else {
        showToast(TRANSLATIONS[lang].toasts.bulkUpdated(items.length));
      }
    },
    [
      getItemKey,
      showToast,
      incrementKeyVersion,
      setUndoRecord,
      enqueueKeysWrite,
      reloadFromCloud,
      lang,
    ],
  );

  const undo = useCallback(async () => {
    const controller = sessionControllerRef.current;
    const token = controller.captureToken();
    if (
      token.storageMode === "none" ||
      (token.storageMode === "cloud" && !token.userId)
    ) {
      return;
    }

    const record = undoRecordRef.current;
    if (!record || record.entries.length === 0) return;

    const entries = record.entries;
    setUndoRecord(null);

    const beforeMap = new Map<string, LogMetadata | null>();
    const undoVersions = new Map<string, number>();

    const nextLogs = { ...logsRef.current };
    for (const { key, prev } of entries) {
      if (!beforeMap.has(key)) {
        beforeMap.set(
          key,
          logsRef.current[key] ? { ...logsRef.current[key] } : null,
        );
      }
      const version = incrementKeyVersion(key);
      undoVersions.set(key, version);
      if (prev) {
        nextLogs[key] = prev;
      } else {
        delete nextLogs[key];
      }
    }
    logsRef.current = nextLogs;

    setLogs((prevLogs) => {
      const updated = { ...prevLogs };
      for (const { key, prev } of entries) {
        if (prev) {
          updated[key] = prev;
        } else {
          delete updated[key];
        }
      }
      return updated;
    });

    const results = await Promise.all(
      entries.map(({ key, prev }) =>
        enqueueKeyWrite(key, () =>
          runGuardedWrite(controller, token, () =>
            token.storageMode === "local"
              ? prev
                ? saveLogToLocalDb(key, prev)
                : deleteLogFromLocalDb(key)
              : prev
                ? saveLogToSupabase(key, prev, token.userId ?? undefined)
                : deleteLogFromSupabase(key, token.userId ?? undefined),
          ),
        ),
      ),
    );

    if (!controller.isTokenCurrent(token)) return;

    if (token.storageMode === "local" && results.some((ok) => ok)) {
      notifyLocalLogsChanged(tabIdRef.current);
    }

    if (results.some((ok) => !ok)) {
      const keysToRevert: string[] = [];
      entries.forEach(({ key }, idx) => {
        if (
          !results[idx] &&
          keyVersionsRef.current.get(key) === undoVersions.get(key)
        ) {
          keysToRevert.push(key);
        }
      });

      if (keysToRevert.length > 0) {
        const revertedLogsRef = { ...logsRef.current };
        for (const key of keysToRevert) {
          const beforeVal = beforeMap.get(key) ?? null;
          if (beforeVal) {
            revertedLogsRef[key] = beforeVal;
          } else {
            delete revertedLogsRef[key];
          }
        }
        logsRef.current = revertedLogsRef;

        setLogs((prevLogs) => {
          const updated = { ...prevLogs };
          for (const key of keysToRevert) {
            const beforeVal = beforeMap.get(key) ?? null;
            if (beforeVal) {
              updated[key] = beforeVal;
            } else {
              delete updated[key];
            }
          }
          return updated;
        });
      }

      if (undoRecordRef.current === null) {
        setUndoRecord(record);
      }
      showToast(
        token.storageMode === "local"
          ? TRANSLATIONS[lang].toasts.localUndoFailed
          : TRANSLATIONS[lang].toasts.cloudUndoFailed,
        "error",
      );
      if (token.storageMode === "cloud") {
        void reloadFromCloud(token);
      }
    }
  }, [
    setUndoRecord,
    incrementKeyVersion,
    enqueueKeyWrite,
    reloadFromCloud,
    showToast,
    lang,
  ]);

  const importLocalLogs = useCallback(
    async (
      incomingLogs: Record<string, LogMetadata>,
      mode: "merge" | "replace",
    ): Promise<{ ok: boolean; added: number; updated: number; total: number }> => {
      const controller = sessionControllerRef.current;
      const token = controller.captureToken();
      if (token.storageMode !== "local") {
        return { ok: false, added: 0, updated: 0, total: 0 };
      }

      const current = logsRef.current;
      let nextLogs: Record<string, LogMetadata>;
      let added = 0;
      let updated = 0;

      if (mode === "replace") {
        nextLogs = { ...incomingLogs };
        added = Object.keys(incomingLogs).length;
      } else {
        nextLogs = { ...current };
        for (const [key, log] of Object.entries(incomingLogs)) {
          if (Object.prototype.hasOwnProperty.call(current, key)) {
            updated += 1;
          } else {
            added += 1;
          }
          nextLogs[key] = log;
        }
      }

      const allKeys = Array.from(
        new Set([...Object.keys(current), ...Object.keys(nextLogs)]),
      );

      const ok = await enqueueKeysWrite(allKeys, () =>
        runGuardedWrite(controller, token, () =>
          mode === "replace"
            ? replaceAllLogsInLocalDb(nextLogs)
            : saveBulkLogsToLocalDb(
                Object.entries(incomingLogs).map(([key, log]) => ({
                  key,
                  log,
                })),
              ),
        ),
      );

      if (!ok || !controller.isTokenCurrent(token)) {
        return {
          ok: false,
          added: 0,
          updated: 0,
          total: Object.keys(current).length,
        };
      }

      for (const key of allKeys) {
        incrementKeyVersion(key);
      }
      setUndoRecord(null);
      logsRef.current = nextLogs;
      setLogs(nextLogs);
      notifyLocalLogsChanged(tabIdRef.current);

      return {
        ok: true,
        added,
        updated,
        total: Object.keys(nextLogs).length,
      };
    },
    [enqueueKeysWrite, incrementKeyVersion, setUndoRecord],
  );

  const toggleCompleted = useCallback(
    (
      item: MediaItem,
      selectedItem?: MediaItem | null,
      detailData?: MediaDetail | null,
    ) => {
      const key = getItemKey(item);
      const currentLog = logsRef.current[key];
      const isComp = currentLog?.isCompleted;
      const hadRating = (currentLog?.rating ?? 0) > 0;
      const title =
        item.title || item.name || TRANSLATIONS[lang].common.untitled;

      updateLog(
        item,
        {
          isCompleted: !isComp,
          isWatchlist: !isComp ? false : currentLog?.isWatchlist,
          watchCount: !isComp ? 1 : 0,
          ...(isComp ? { rating: 0 } : {}),
        },
        selectedItem,
        detailData,
      );

      showToast(
        !isComp
          ? TRANSLATIONS[lang].toasts.markedWatched(title)
          : hadRating
            ? TRANSLATIONS[lang].toasts.removedWatchedWithRating(title)
            : TRANSLATIONS[lang].toasts.removedWatched(title),
      );
    },
    [getItemKey, updateLog, showToast, lang],
  );

  const toggleWatchlist = useCallback(
    (
      item: MediaItem,
      selectedItem?: MediaItem | null,
      detailData?: MediaDetail | null,
    ) => {
      const key = getItemKey(item);
      const currentLog = logsRef.current[key];
      const title =
        item.title || item.name || TRANSLATIONS[lang].common.untitled;

      updateLog(
        item,
        {
          isWatchlist: !currentLog?.isWatchlist,
        },
        selectedItem,
        detailData,
      );

      showToast(
        !currentLog?.isWatchlist
          ? TRANSLATIONS[lang].toasts.addedWatchlist(title)
          : TRANSLATIONS[lang].toasts.removedWatchlist(title),
      );
    },
    [getItemKey, updateLog, showToast, lang],
  );

  const setRating = useCallback(
    (
      item: MediaItem,
      rawRating: number,
      selectedItem?: MediaItem | null,
      detailData?: MediaDetail | null,
    ) => {
      const key = getItemKey(item);
      const currentLog = logsRef.current[key];
      const title =
        item.title || item.name || TRANSLATIONS[lang].common.untitled;

      updateLog(
        item,
        {
          rating: rawRating,
          isCompleted: rawRating > 0 ? true : currentLog?.isCompleted,
          isWatchlist: rawRating > 0 ? false : currentLog?.isWatchlist,
          watchCount:
            rawRating > 0 && !currentLog?.watchCount
              ? 1
              : currentLog?.watchCount,
        },
        selectedItem,
        detailData,
      );

      if (rawRating > 0) {
        showToast(TRANSLATIONS[lang].toasts.ratedItem(title, rawRating));
      }
    },
    [getItemKey, updateLog, showToast, lang],
  );

  const updateWatchCount = useCallback(
    (
      item: MediaItem,
      count: number,
      selectedItem?: MediaItem | null,
      detailData?: MediaDetail | null,
    ) => {
      const title =
        item.title || item.name || TRANSLATIONS[lang].common.untitled;
      updateLog(
        item,
        {
          watchCount: count,
          isCompleted: count > 0,
          ...(count <= 0 ? { rating: 0 } : {}),
        },
        selectedItem,
        detailData,
      );

      showToast(TRANSLATIONS[lang].toasts.updatedWatchCount(title, count));
    },
    [updateLog, showToast, lang],
  );

  return {
    logs,
    isLogsLoading,
    canUndo,
    undo,
    getItemKey,
    updateLog,
    bulkUpdateRating,
    toggleCompleted,
    toggleWatchlist,
    setRating,
    updateWatchCount,
    importLocalLogs,
  };
}
