import { useState, useCallback, useRef, useEffect } from "react";
import { MediaItem, LogMetadata } from "@/lib/types";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import { type Lang, getTmdbLanguage, TRANSLATIONS } from "@/lib/i18n";
import type { StorageMode } from "@/lib/logSessionGuard";
import {
  getTmdbBackoffRemainingMs,
  recordTmdbRateLimit,
} from "@/lib/tmdbRateLimitBackoff";

interface ScoredLogItem {
  id: number;
  type: "movie" | "tv";
  title: string;
  weight: number;
  isFavorite: boolean;
  genres: number[];
  updatedAt: number;
}

interface CandidateEntry {
  item: MediaItem;
  source: "similar" | "genre" | "wildcard";
  baseScore: number;
  seedMatches: Array<{ title: string; weight: number }>;
  extraSources: number;
}

const LOCAL_SEED_COUNT = 8;
const CLOUD_SEED_COUNT = 10;
const OVERLAP_SEED_BONUS = 45;
const EXTRA_SOURCE_BONUS = 12;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export function useRecommendations(
  logs: Record<string, LogMetadata>,
  sessionKey: string = "default",
  lang: Lang = "tr",
  storageMode: StorageMode = "none",
  localizeItem?: (item: MediaItem) => MediaItem,
) {
  const tmdbLang = getTmdbLanguage(lang);
  const [recommendations, setRecommendations] = useState<MediaItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);

  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    setRecommendations([]);
    setError(null);
    setHasFetched(false);
    setHasMore(true);
  }

  const fullPoolRef = useRef<MediaItem[]>([]);
  const poolIndexRef = useRef<number>(0);
  const currentPageRef = useRef<number>(1);
  const loggedIdsRef = useRef<Set<string>>(new Set());
  const topGenresStrRef = useRef<string>("");
  const isColdStartRef = useRef<boolean>(false);

  const requestIdRef = useRef<number>(0);

  const localizeItemRef = useRef(localizeItem);
  useEffect(() => {
    localizeItemRef.current = localizeItem;
  }, [localizeItem]);

  useEffect(() => {
    requestIdRef.current += 1;
    fullPoolRef.current = [];
    poolIndexRef.current = 0;
    currentPageRef.current = 1;
    loggedIdsRef.current = new Set();
    topGenresStrRef.current = "";
    isColdStartRef.current = false;
  }, [sessionKey]);

  const fetchRecommendations = useCallback(
    async (
      _overrideLogs?: Record<string, LogMetadata>,
      forceRefresh = false,
    ) => {
      if (!forceRefresh && fullPoolRef.current.length > 0) {
        return;
      }

      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      setError(null);
      poolIndexRef.current = 0;

      try {
        const activeLogs = _overrideLogs || logs;
        const loggedIds = new Set<string>();
        const completedLogs: LogMetadata[] = [];

        Object.entries(activeLogs).forEach(([key, log]) => {
          if (log.isCompleted || log.isWatchlist) {
            if (log.itemData?.id) {
              const type = log.itemData.media_type || "movie";
              loggedIds.add(`${type}_${log.itemData.id}`);
            } else {
              loggedIds.add(key);
            }
          }

          if (log.isCompleted && log.itemData?.id) {
            completedLogs.push(log);
          }
        });

        loggedIdsRef.current = loggedIds;

        if (completedLogs.length < 3) {
          isColdStartRef.current = true;
          currentPageRef.current = 1;

          const res = await fetchWithAuth(
            `/api/tmdb?endpoint=/trending/all/week&page=1&language=${tmdbLang}`,
          );
          if (requestIdRef.current !== requestId) return;
          if (res.status === 429) {
            recordTmdbRateLimit(res.headers.get("Retry-After"));
            throw new Error(TRANSLATIONS[lang].errors.trendingLoadFailed);
          }
          if (!res.ok) throw new Error(TRANSLATIONS[lang].errors.trendingLoadFailed);
          const data = await res.json();
          if (requestIdRef.current !== requestId) return;

          const filtered = (data.results || [])
            .filter((item: MediaItem) => {
              const type = item.media_type || "movie";
              return !loggedIds.has(`${type}_${item.id}`);
            })
            .map((item: MediaItem) => ({
              ...item,
              media_type: item.media_type || "movie",
              recommendationSource: "wildcard" as const,
              matchScore: (item.vote_average || 5) + 40,
            }))
            .sort(
              (a: MediaItem, b: MediaItem) =>
                (b.matchScore || 0) - (a.matchScore || 0),
            );

          fullPoolRef.current = filtered;
          setRecommendations(filtered.slice(0, 20));
          poolIndexRef.current = 20;
          setHasMore(filtered.length > 20);
          setHasFetched(true);
          setIsLoading(false);
          return;
        }

        isColdStartRef.current = false;
        currentPageRef.current = 1;

        const localize = localizeItemRef.current;

        const scoredItems: ScoredLogItem[] = completedLogs.map((log) => {
          const item = log.itemData!;
          const localized = localize ? localize(item) : item;
          const type = (item.media_type || "movie") as "movie" | "tv";
          const title =
            localized.title ||
            localized.name ||
            item.title ||
            item.name ||
            TRANSLATIONS[lang].common.untitledItem;

          let baseWeight = 1.0;
          if (log.rating && log.rating > 0) {
            baseWeight += (log.rating - 5) * 0.35;
          }

          const watchCount = log.watchCount || (log.isCompleted ? 1 : 0);
          if (watchCount > 1) {
            baseWeight += Math.min((watchCount - 1) * 0.5, 1.5);
          }

          const isFavorite = (log.rating || 0) >= 7 || watchCount > 1;

          return {
            id: item.id,
            type,
            title,
            weight: Math.max(baseWeight, 0.2),
            isFavorite,
            genres: item.genre_ids || [],
            updatedAt: log.updatedAt || 0,
          };
        });

        scoredItems.sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) {
            return a.isFavorite ? -1 : 1;
          }
          if (b.weight !== a.weight) {
            return b.weight - a.weight;
          }
          return b.updatedAt - a.updatedAt;
        });

        const maxSeeds =
          storageMode === "local" ? LOCAL_SEED_COUNT : CLOUD_SEED_COUNT;
        const targetSeeds = scoredItems.slice(0, maxSeeds);

        const genreWeights: Record<number, number> = {};
        scoredItems.forEach((si) => {
          si.genres.forEach((gId) => {
            genreWeights[gId] = (genreWeights[gId] || 0) + si.weight;
          });
        });

        const sortedGenres = Object.entries(genreWeights)
          .sort(([, a], [, b]) => b - a)
          .map(([gId]) => parseInt(gId, 10));

        const topGenresStr = sortedGenres.slice(0, 2).join(",");
        topGenresStrRef.current = topGenresStr;

        const responses: Array<{
          results: MediaItem[];
          source: "similar" | "genre" | "wildcard";
          sourceWeight: number;
          seedTitle?: string;
          seedWeight?: number;
        }> = [];

        const isLocal = storageMode === "local";
        const seedConcurrency = isLocal ? 2 : 3;
        const seedDelayMs = isLocal ? 120 : 40;
        let rateLimited = getTmdbBackoffRemainingMs() > 0;

        // Fetch recommendations from 8–10 favorite seeds in small throttled batches
        let seedCursor = 0;
        const runSeedWorker = async () => {
          while (seedCursor < targetSeeds.length) {
            if (requestIdRef.current !== requestId || rateLimited) return;
            if (getTmdbBackoffRemainingMs() > 0) {
              rateLimited = true;
              return;
            }
            const seed = targetSeeds[seedCursor++];
            try {
              const res = await fetchWithAuth(
                `/api/tmdb?endpoint=/${seed.type}/${seed.id}/recommendations&language=${tmdbLang}`,
              );
              if (requestIdRef.current !== requestId) return;
              if (res.status === 429) {
                recordTmdbRateLimit(res.headers.get("Retry-After"));
                rateLimited = true;
                return;
              }
              if (res.ok) {
                const data = await res.json();
                responses.push({
                  results: data.results || [],
                  source: "similar",
                  sourceWeight: 100 + Math.min(seed.weight * 8, 32),
                  seedTitle: seed.title,
                  seedWeight: seed.weight,
                });
              }
            } catch {
              // Skip failed seed and continue with remaining seeds
            }

            if (
              seedDelayMs > 0 &&
              seedCursor < targetSeeds.length &&
              !rateLimited &&
              requestIdRef.current === requestId
            ) {
              await sleep(seedDelayMs);
            }
          }
        };

        await Promise.all(
          Array.from(
            { length: Math.min(seedConcurrency, targetSeeds.length) },
            () => runSeedWorker(),
          ),
        );
        if (requestIdRef.current !== requestId) return;

        // Supplement with 1 page of genre discovery + trending if we are not rate-limited
        if (!rateLimited && getTmdbBackoffRemainingMs() === 0) {
          const rawGenreWeight =
            sortedGenres.length > 0 ? genreWeights[sortedGenres[0]] || 1 : 1;
          const normalizedGenreBonus = Math.min(rawGenreWeight * 3, 25);
          const genreQuery = topGenresStr ? `&with_genres=${topGenresStr}` : "";

          const supplementalTasks: Array<() => Promise<void>> = [
            async () => {
              const r = await fetchWithAuth(
                `/api/tmdb?endpoint=/discover/movie${genreQuery}&sort_by=vote_average.desc&vote_count.gte=200&page=1&language=${tmdbLang}`,
              );
              if (r.status === 429) {
                recordTmdbRateLimit(r.headers.get("Retry-After"));
                return;
              }
              if (r.ok) {
                const d = await r.json();
                responses.push({
                  results: (d.results || []).map((m: MediaItem) => ({
                    ...m,
                    media_type: "movie" as const,
                  })),
                  source: "genre",
                  sourceWeight: 65 + normalizedGenreBonus,
                });
              }
            },
            async () => {
              const r = await fetchWithAuth(
                `/api/tmdb?endpoint=/discover/tv${genreQuery}&sort_by=vote_average.desc&vote_count.gte=200&page=1&language=${tmdbLang}`,
              );
              if (r.status === 429) {
                recordTmdbRateLimit(r.headers.get("Retry-After"));
                return;
              }
              if (r.ok) {
                const d = await r.json();
                responses.push({
                  results: (d.results || []).map((tv: MediaItem) => ({
                    ...tv,
                    media_type: "tv" as const,
                  })),
                  source: "genre",
                  sourceWeight: 65 + normalizedGenreBonus,
                });
              }
            },
            async () => {
              const r = await fetchWithAuth(
                `/api/tmdb?endpoint=/trending/all/week&language=${tmdbLang}`,
              );
              if (r.status === 429) {
                recordTmdbRateLimit(r.headers.get("Retry-After"));
                return;
              }
              if (r.ok) {
                const d = await r.json();
                responses.push({
                  results: d.results || [],
                  source: "wildcard",
                  sourceWeight: 40,
                });
              }
            },
          ];

          await Promise.all(
            supplementalTasks.map((fn) => fn().catch(() => {})),
          );
          if (requestIdRef.current !== requestId) return;
        }

        const candidateMap = new Map<string, CandidateEntry>();

        const SOURCE_PRIORITY: Record<
          "similar" | "genre" | "wildcard",
          number
        > = {
          similar: 3,
          genre: 2,
          wildcard: 1,
        };

        responses.forEach(
          ({ results, source, sourceWeight, seedTitle, seedWeight }) => {
            results.forEach((item) => {
              if (!item || !item.id) return;
              const type =
                item.media_type === "movie" || item.media_type === "tv"
                  ? item.media_type
                  : item.title
                    ? "movie"
                    : "tv";
              const key = `${type}_${item.id}`;

              if (loggedIds.has(key)) return;

              const score = sourceWeight + (item.vote_average || 0) * 2;
              const existing = candidateMap.get(key);

              if (existing) {
                const existingPriority = SOURCE_PRIORITY[existing.source];
                const incomingPriority = SOURCE_PRIORITY[source];
                if (incomingPriority > existingPriority) {
                  existing.source = source;
                }
                existing.baseScore = Math.max(existing.baseScore, score);

                if (
                  source === "similar" &&
                  seedTitle &&
                  !existing.seedMatches.some((s) => s.title === seedTitle)
                ) {
                  existing.seedMatches.push({
                    title: seedTitle,
                    weight: seedWeight ?? 1,
                  });
                } else {
                  existing.extraSources += 1;
                }
              } else {
                candidateMap.set(key, {
                  item: { ...item, media_type: type },
                  source,
                  baseScore: score,
                  seedMatches:
                    source === "similar" && seedTitle
                      ? [{ title: seedTitle, weight: seedWeight ?? 1 }]
                      : [],
                  extraSources: 0,
                });
              }
            });
          },
        );

        const pool: MediaItem[] = Array.from(candidateMap.values())
          .map((entry) => {
            const seedOverlapCount = entry.seedMatches.length;
            const overlapBonus =
              seedOverlapCount > 1
                ? (seedOverlapCount - 1) * OVERLAP_SEED_BONUS
                : 0;
            const finalScore =
              entry.baseScore +
              overlapBonus +
              entry.extraSources * EXTRA_SOURCE_BONUS;

            let bestSeedTitle: string | undefined;
            if (entry.seedMatches.length > 0) {
              const topSeed = entry.seedMatches.reduce((best, cur) =>
                cur.weight > best.weight ? cur : best,
              );
              bestSeedTitle = topSeed.title;
            }

            return {
              ...entry.item,
              recommendationSource: entry.source,
              recommendationReason: bestSeedTitle,
              matchScore: finalScore,
            };
          })
          .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));

        fullPoolRef.current = pool;
        setRecommendations(pool.slice(0, 20));
        poolIndexRef.current = 20;
        setHasMore(pool.length > 20);
        setHasFetched(true);
      } catch (err: unknown) {
        if (requestIdRef.current !== requestId) return;
        console.error("Öneriler yüklenirken hata oluştu:", err);
        setError(TRANSLATIONS[lang].errors.recommendationsLoadFailed);
      } finally {
        if (requestIdRef.current === requestId) {
          setIsLoading(false);
        }
      }
    },
    [logs, lang, tmdbLang, storageMode],
  );

  const loadMore = useCallback(async () => {
    if (isFetchingMore || !hasMore) return;

    const currentPool = fullPoolRef.current;
    const currentIndex = poolIndexRef.current;

    if (currentIndex + 20 <= currentPool.length) {
      const nextBatch = currentPool.slice(0, currentIndex + 20);
      setRecommendations(nextBatch);
      poolIndexRef.current = currentIndex + 20;
      setHasMore(poolIndexRef.current < currentPool.length);
      return;
    }

    if (getTmdbBackoffRemainingMs() > 0) {
      return;
    }

    setIsFetchingMore(true);
    const requestId = requestIdRef.current;
    const nextPage = currentPageRef.current + 1;

    try {
      const loggedIds = loggedIdsRef.current;
      const existingKeys = new Set(
        fullPoolRef.current.map((i) => `${i.media_type}_${i.id}`),
      );
      const freshItems: MediaItem[] = [];

      if (isColdStartRef.current) {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/trending/all/week&page=${nextPage}&language=${tmdbLang}`,
        );
        if (res.status === 429) {
          recordTmdbRateLimit(res.headers.get("Retry-After"));
        } else if (res.ok) {
          const data = await res.json();
          (data.results || []).forEach((item: MediaItem) => {
            const type = item.media_type || "movie";
            const key = `${type}_${item.id}`;
            if (!loggedIds.has(key) && !existingKeys.has(key)) {
              freshItems.push({
                ...item,
                media_type: type,
                recommendationSource: "wildcard",
                matchScore: (item.vote_average || 5) + 40,
              });
            }
          });
        }
      } else {
        const topGenresStr = topGenresStrRef.current;
        const genreQuery = topGenresStr ? `&with_genres=${topGenresStr}` : "";

        const [movieRes, tvRes] = await Promise.all([
          fetchWithAuth(
            `/api/tmdb?endpoint=/discover/movie${genreQuery}&sort_by=vote_average.desc&vote_count.gte=200&page=${nextPage}&language=${tmdbLang}`,
          ).then((r) => {
            if (r.status === 429) {
              recordTmdbRateLimit(r.headers.get("Retry-After"));
              return { results: [] };
            }
            return r.ok ? r.json() : { results: [] };
          }),
          fetchWithAuth(
            `/api/tmdb?endpoint=/discover/tv${genreQuery}&sort_by=vote_average.desc&vote_count.gte=200&page=${nextPage}&language=${tmdbLang}`,
          ).then((r) => {
            if (r.status === 429) {
              recordTmdbRateLimit(r.headers.get("Retry-After"));
              return { results: [] };
            }
            return r.ok ? r.json() : { results: [] };
          }),
        ]);

        const newResults: MediaItem[] = [
          ...(movieRes.results || []).map((m: MediaItem) => ({
            ...m,
            media_type: "movie" as const,
          })),
          ...(tvRes.results || []).map((t: MediaItem) => ({
            ...t,
            media_type: "tv" as const,
          })),
        ];

        newResults.forEach((item) => {
          const key = `${item.media_type}_${item.id}`;
          if (!loggedIds.has(key) && !existingKeys.has(key)) {
            freshItems.push({
              ...item,
              recommendationSource: "genre",
              matchScore: 65 + (item.vote_average || 0) * 2,
            });
          }
        });
      }

      if (requestIdRef.current !== requestId) return;

      if (freshItems.length > 0) {
        currentPageRef.current = nextPage;
        const updatedPool = [...fullPoolRef.current, ...freshItems];
        fullPoolRef.current = updatedPool;

        const nextBatch = updatedPool.slice(0, currentIndex + 20);
        setRecommendations(nextBatch);
        poolIndexRef.current = currentIndex + 20;
        setHasMore(poolIndexRef.current < updatedPool.length);
      } else {
        if (currentIndex < currentPool.length) {
          setRecommendations(currentPool);
          poolIndexRef.current = currentPool.length;
        }
        setHasMore(false);
      }
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      console.error("Ek öneriler çekilirken hata oluştu:", err);
      setHasMore(false);
    } finally {
      if (requestIdRef.current === requestId) {
        setIsFetchingMore(false);
      }
    }
  }, [isFetchingMore, hasMore, tmdbLang]);

  return {
    recommendations,
    isLoading,
    isFetchingMore,
    error,
    hasFetched,
    hasMore,
    fetchRecommendations,
    refreshRecommendations: fetchRecommendations,
    loadMore,
  };
}
