import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { MediaItem, ActiveTab, WatchProviderInfo } from "@/lib/types";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import { type Lang, getTmdbLanguage, TRANSLATIONS } from "@/lib/i18n";
import type { WatchRegionCode } from "@/lib/region";

export type YearRange = { start: number; end: number };
export type ExploreMode =
  | "standard"
  | "now_playing"
  | "upcoming"
  | "personalized";

export type FilterableTab = "explore" | "completed" | "watchlist";

export type RuntimeFilter = "any" | "short" | "medium" | "long";

export type SortOption =
  | "popularity.desc"
  | "vote_average.desc"
  | "vote_count.desc"
  | "newest.desc"
  | "my_rating.desc"
  | "watch_count.desc"
  | "updated_at.desc";

export interface TabFilterState {
  query: string;
  selectedMediaType: "all" | "movie" | "tv";
  selectedGenreId: number | null;
  excludedGenreIds: number[];
  selectedProviderId: number | null;
  yearRange: YearRange;
  minRating: number;
  runtimeFilter: RuntimeFilter;
  sortBy: SortOption;
}

export const DEFAULT_YEAR_RANGE: YearRange = {
  start: 1900,
  end: new Date().getFullYear(),
};

const MAX_EXCLUDED_GENRES = 6;

function createDefaultTabState(tab: FilterableTab): TabFilterState {
  return {
    query: "",
    selectedMediaType: "all",
    selectedGenreId: null,
    excludedGenreIds: [],
    selectedProviderId: null,
    yearRange: { ...DEFAULT_YEAR_RANGE },
    minRating: 0,
    runtimeFilter: "any",
    sortBy: tab === "explore" ? "popularity.desc" : "updated_at.desc",
  };
}

function toFilterableTab(tab: ActiveTab): FilterableTab {
  if (tab === "completed" || tab === "watchlist") return tab;
  return "explore";
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const PREFERRED_PROVIDER_IDS = [
  8, // Netflix
  119, // Amazon Prime Video
  9, // Amazon Prime Video (US/regional)
  337, // Disney+
  1899, // Max
  384, // HBO Max
  350, // Apple TV+
  15, // Hulu
  531, // Paramount+
  386, // Peacock
  283, // Crunchyroll
  11, // MUBI
  341, // BluTV
  1887, // GAIN
  1791, // Exxen
];

export function useTmdbExplore(
  activeTab: ActiveTab,
  canAccessApp: boolean,
  lang: Lang = "tr",
  watchRegion: WatchRegionCode = "TR",
) {
  const tmdbLang = getTmdbLanguage(lang);
  const currentTab: FilterableTab = toFilterableTab(activeTab);

  const [filtersByTab, setFiltersByTab] = useState<
    Record<FilterableTab, TabFilterState>
  >(() => ({
    explore: createDefaultTabState("explore"),
    completed: createDefaultTabState("completed"),
    watchlist: createDefaultTabState("watchlist"),
  }));

  const currentFilters = filtersByTab[currentTab];
  const exploreFilters = filtersByTab.explore;

  const [debouncedExploreQuery, setDebouncedExploreQuery] = useState("");
  const [debouncedExploreYearRange, setDebouncedExploreYearRange] =
    useState<YearRange>(DEFAULT_YEAR_RANGE);
  const [debouncedExploreMinRating, setDebouncedExploreMinRating] =
    useState<number>(0);

  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [totalResults, setTotalResults] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const requestIdRef = useRef(0);
  const isFetchingRef = useRef(false);

  const [nowPlayingIds, setNowPlayingIds] = useState<Set<number>>(new Set());
  const [providers, setProviders] = useState<WatchProviderInfo[]>([]);
  const [exploreMode, setExploreMode] = useState<ExploreMode>("standard");
  const [showFilters, setShowFilters] = useState(false);

  const [prevWatchRegion, setPrevWatchRegion] =
    useState<WatchRegionCode>(watchRegion);
  if (watchRegion !== prevWatchRegion) {
    setPrevWatchRegion(watchRegion);
    setFiltersByTab((prev) => ({
      explore: { ...prev.explore, selectedProviderId: null },
      completed: { ...prev.completed, selectedProviderId: null },
      watchlist: { ...prev.watchlist, selectedProviderId: null },
    }));
  }

  const updateCurrentTab = useCallback(
    (updater: (prev: TabFilterState) => TabFilterState) => {
      setFiltersByTab((prev) => ({
        ...prev,
        [currentTab]: updater(prev[currentTab]),
      }));
    },
    [currentTab],
  );

  const setQuery = useCallback(
    (value: string) => {
      updateCurrentTab((prev) => ({ ...prev, query: value }));
    },
    [updateCurrentTab],
  );

  const setSelectedMediaType = useCallback(
    (value: "all" | "movie" | "tv") => {
      updateCurrentTab((prev) => ({
        ...prev,
        selectedMediaType: value,
        // Clear genre & runtime selections if switching into TV where movie-only IDs/runtime do not apply
        selectedGenreId:
          prev.selectedMediaType !== value ? null : prev.selectedGenreId,
        excludedGenreIds:
          prev.selectedMediaType !== value ? [] : prev.excludedGenreIds,
        runtimeFilter: value === "tv" ? "any" : prev.runtimeFilter,
      }));
    },
    [updateCurrentTab],
  );

  const setSelectedGenreId = useCallback(
    (value: number | null) => {
      updateCurrentTab((prev) => ({
        ...prev,
        selectedGenreId: value,
        excludedGenreIds:
          value === null
            ? prev.excludedGenreIds
            : prev.excludedGenreIds.filter((id) => id !== value),
      }));
    },
    [updateCurrentTab],
  );

  const toggleExcludedGenreId = useCallback(
    (genreId: number) => {
      updateCurrentTab((prev) => {
        const exists = prev.excludedGenreIds.includes(genreId);
        if (exists) {
          return {
            ...prev,
            excludedGenreIds: prev.excludedGenreIds.filter(
              (id) => id !== genreId,
            ),
          };
        }
        if (prev.excludedGenreIds.length >= MAX_EXCLUDED_GENRES) {
          return prev;
        }
        return {
          ...prev,
          selectedGenreId:
            prev.selectedGenreId === genreId ? null : prev.selectedGenreId,
          excludedGenreIds: [...prev.excludedGenreIds, genreId],
        };
      });
    },
    [updateCurrentTab],
  );

  const setExploreGenreId = useCallback(
    (value: number | null, mediaType?: "movie" | "tv") => {
      setFiltersByTab((prev) => ({
        ...prev,
        explore: {
          ...prev.explore,
          selectedMediaType: mediaType ?? prev.explore.selectedMediaType,
          selectedGenreId: value,
          excludedGenreIds:
            value === null
              ? prev.explore.excludedGenreIds
              : prev.explore.excludedGenreIds.filter((id) => id !== value),
          runtimeFilter:
            mediaType === "tv" ? "any" : prev.explore.runtimeFilter,
        },
      }));
      setExploreMode("standard");
    },
    [],
  );

  const setSelectedProviderId = useCallback(
    (value: number | null) => {
      updateCurrentTab((prev) => ({ ...prev, selectedProviderId: value }));
    },
    [updateCurrentTab],
  );

  const setYearRange = useCallback(
    (value: YearRange | ((prev: YearRange) => YearRange)) => {
      updateCurrentTab((prev) => ({
        ...prev,
        yearRange:
          typeof value === "function" ? value(prev.yearRange) : value,
      }));
    },
    [updateCurrentTab],
  );

  const setMinRating = useCallback(
    (value: number) => {
      updateCurrentTab((prev) => ({ ...prev, minRating: value }));
    },
    [updateCurrentTab],
  );

  const setRuntimeFilter = useCallback(
    (value: RuntimeFilter) => {
      updateCurrentTab((prev) => ({ ...prev, runtimeFilter: value }));
    },
    [updateCurrentTab],
  );

  const setSortBy = useCallback(
    (value: SortOption) => {
      updateCurrentTab((prev) => ({ ...prev, sortBy: value }));
    },
    [updateCurrentTab],
  );

  if (
    exploreMode === "personalized" &&
    (exploreFilters.query.trim() !== "" ||
      exploreFilters.selectedGenreId !== null ||
      exploreFilters.excludedGenreIds.length > 0 ||
      exploreFilters.selectedProviderId !== null ||
      exploreFilters.minRating > 0 ||
      exploreFilters.runtimeFilter !== "any")
  ) {
    setExploreMode("standard");
  }

  if (exploreFilters.query === "" && debouncedExploreQuery !== "") {
    setDebouncedExploreQuery("");
  }

  useEffect(() => {
    if (exploreFilters.query === "") {
      return;
    }
    const timer = setTimeout(
      () => setDebouncedExploreQuery(exploreFilters.query),
      350,
    );
    return () => clearTimeout(timer);
  }, [exploreFilters.query]);

  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedExploreYearRange(exploreFilters.yearRange),
      350,
    );
    return () => clearTimeout(timer);
  }, [exploreFilters.yearRange]);

  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedExploreMinRating(exploreFilters.minRating),
      350,
    );
    return () => clearTimeout(timer);
  }, [exploreFilters.minRating]);

  useEffect(() => {
    if (!canAccessApp) return;
    let cancelled = false;
    const fetchProviders = async () => {
      try {
        const [movieRes, tvRes] = await Promise.all([
          fetchWithAuth(
            `/api/tmdb?endpoint=/watch/providers/movie&watch_region=${watchRegion}`,
          ),
          fetchWithAuth(
            `/api/tmdb?endpoint=/watch/providers/tv&watch_region=${watchRegion}`,
          ),
        ]);
        if (cancelled) return;

        let allProviders: WatchProviderInfo[] = [];
        if (movieRes.ok) {
          const mData = await movieRes.json();
          allProviders = [...allProviders, ...(mData.results || [])];
        }
        if (tvRes.ok) {
          const tData = await tvRes.json();
          allProviders = [...allProviders, ...(tData.results || [])];
        }
        if (cancelled) return;

        const uniqueMap = new Map<number, WatchProviderInfo>();
        allProviders.forEach((p) => {
          if (!uniqueMap.has(p.provider_id)) {
            uniqueMap.set(p.provider_id, p);
          }
        });

        const uniqueList = Array.from(uniqueMap.values());
        const preferred = uniqueList
          .filter((p) => PREFERRED_PROVIDER_IDS.includes(p.provider_id))
          .sort(
            (a, b) =>
              PREFERRED_PROVIDER_IDS.indexOf(a.provider_id) -
              PREFERRED_PROVIDER_IDS.indexOf(b.provider_id),
          );

        const picked = [...preferred];
        if (picked.length < 6) {
          const pickedIds = new Set(picked.map((p) => p.provider_id));
          const extras = uniqueList
            .filter((p) => !pickedIds.has(p.provider_id))
            .sort(
              (a, b) =>
                (a.display_priority ?? 999) - (b.display_priority ?? 999),
            )
            .slice(0, 8 - picked.length);
          picked.push(...extras);
        }

        setProviders(picked.slice(0, 8));
      } catch {}
    };
    void fetchProviders();
    return () => {
      cancelled = true;
    };
  }, [canAccessApp, watchRegion]);

  useEffect(() => {
    if (!canAccessApp) return;
    let cancelled = false;
    const fetchNowPlayingIds = async () => {
      try {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/movie/now_playing&region=${watchRegion}`,
        );
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (cancelled) return;
          const ids = new Set<number>(
            data.results?.map((m: { id: number }) => m.id) || [],
          );
          setNowPlayingIds(ids);
        }
      } catch {}
    };
    void fetchNowPlayingIds();
    return () => {
      cancelled = true;
    };
  }, [canAccessApp, watchRegion]);

  const isYearRangeActive =
    currentFilters.yearRange.start !== DEFAULT_YEAR_RANGE.start ||
    currentFilters.yearRange.end !== DEFAULT_YEAR_RANGE.end;

  const isDebouncedExploreYearRangeActive =
    debouncedExploreYearRange.start !== DEFAULT_YEAR_RANGE.start ||
    debouncedExploreYearRange.end !== DEFAULT_YEAR_RANGE.end;

  const activeFilterCount = useMemo(() => {
    return (
      [
        currentFilters.selectedMediaType !== "all",
        currentFilters.minRating > 0,
        isYearRangeActive,
        currentFilters.selectedGenreId !== null,
        currentFilters.selectedProviderId !== null,
        currentFilters.runtimeFilter !== "any",
        exploreMode !== "standard" && activeTab === "explore",
        currentFilters.query.trim() !== "",
      ].filter(Boolean).length + currentFilters.excludedGenreIds.length
    );
  }, [
    currentFilters.selectedMediaType,
    currentFilters.minRating,
    isYearRangeActive,
    currentFilters.selectedGenreId,
    currentFilters.excludedGenreIds.length,
    currentFilters.selectedProviderId,
    currentFilters.runtimeFilter,
    exploreMode,
    activeTab,
    currentFilters.query,
  ]);

  const handleResetFilters = useCallback(() => {
    setFiltersByTab((prev) => ({
      ...prev,
      [currentTab]: createDefaultTabState(currentTab),
    }));
    if (currentTab === "explore") {
      setDebouncedExploreQuery("");
      setDebouncedExploreYearRange(DEFAULT_YEAR_RANGE);
      setDebouncedExploreMinRating(0);
      setExploreMode("standard");
      setTotalResults(0);
    }
  }, [currentTab]);

  const fetchContent = useCallback(
    async (pageNum: number, isNewSearch = false) => {
      if (
        !canAccessApp ||
        activeTab !== "explore" ||
        exploreMode === "personalized"
      )
        return;
      if (isFetchingRef.current && !isNewSearch) return;

      isFetchingRef.current = true;
      const currentRequestId = ++requestIdRef.current;

      if (pageNum === 1 || isNewSearch) {
        setIsLoading(true);
      } else {
        setIsFetchingMore(true);
      }
      setErrorMessage(null);

      try {
        const proxyParams = new URLSearchParams();
        proxyParams.append("language", tmdbLang);

        if (debouncedExploreQuery.trim()) {
          const endpoint =
            exploreFilters.selectedMediaType === "movie"
              ? "/search/movie"
              : exploreFilters.selectedMediaType === "tv"
                ? "/search/tv"
                : "/search/multi";
          proxyParams.append("endpoint", endpoint);
          proxyParams.append("query", debouncedExploreQuery.trim());
          proxyParams.append("page", pageNum.toString());
        } else if (exploreMode === "now_playing") {
          proxyParams.append("endpoint", "/movie/now_playing");
          proxyParams.append("region", watchRegion);
          proxyParams.append("page", pageNum.toString());
        } else if (exploreMode === "upcoming") {
          proxyParams.append("endpoint", "/movie/upcoming");
          proxyParams.append("region", watchRegion);
          proxyParams.append("page", pageNum.toString());
        } else {
          const type =
            exploreFilters.selectedMediaType === "tv" ? "tv" : "movie";
          const dateKey =
            type === "movie" ? "primary_release_date" : "first_air_date";

          let effectiveSortBy: string;
          if (exploreFilters.sortBy === "newest.desc") {
            effectiveSortBy =
              type === "movie"
                ? "primary_release_date.desc"
                : "first_air_date.desc";
          } else if (
            exploreFilters.sortBy === "my_rating.desc" ||
            exploreFilters.sortBy === "watch_count.desc" ||
            exploreFilters.sortBy === "updated_at.desc"
          ) {
            effectiveSortBy = "popularity.desc";
          } else {
            effectiveSortBy = exploreFilters.sortBy;
          }

          let minVotes = 0;
          if (effectiveSortBy === "vote_average.desc") {
            minVotes = type === "tv" ? 800 : 1500;
          } else if (exploreFilters.sortBy === "newest.desc") {
            minVotes = 10;
          }
          if (debouncedExploreMinRating > 0) {
            minVotes = Math.max(minVotes, 200);
          }

          proxyParams.append("endpoint", `/discover/${type}`);
          proxyParams.append("page", pageNum.toString());
          proxyParams.append("sort_by", effectiveSortBy);
          proxyParams.append("vote_count.gte", minVotes.toString());

          if (exploreFilters.selectedGenreId !== null) {
            proxyParams.append(
              "with_genres",
              String(exploreFilters.selectedGenreId),
            );
          }

          if (exploreFilters.excludedGenreIds.length > 0) {
            proxyParams.append(
              "without_genres",
              exploreFilters.excludedGenreIds.join(","),
            );
          }

          if (type === "movie" && exploreFilters.runtimeFilter !== "any") {
            if (exploreFilters.runtimeFilter === "short") {
              proxyParams.append("with_runtime.lte", "90");
            } else if (exploreFilters.runtimeFilter === "medium") {
              proxyParams.append("with_runtime.gte", "90");
              proxyParams.append("with_runtime.lte", "150");
            } else if (exploreFilters.runtimeFilter === "long") {
              proxyParams.append("with_runtime.gte", "150");
            }
          }

          if (debouncedExploreMinRating > 0) {
            proxyParams.append(
              "vote_average.gte",
              debouncedExploreMinRating.toString(),
            );
          }

          if (exploreFilters.selectedProviderId) {
            proxyParams.append(
              "with_watch_providers",
              exploreFilters.selectedProviderId.toString(),
            );
            proxyParams.append("watch_region", watchRegion);
          }

          if (isDebouncedExploreYearRangeActive) {
            proxyParams.append(
              `${dateKey}.gte`,
              `${debouncedExploreYearRange.start}-01-01`,
            );
            proxyParams.append(
              `${dateKey}.lte`,
              `${debouncedExploreYearRange.end}-12-31`,
            );
          } else if (exploreFilters.sortBy === "newest.desc") {
            proxyParams.append(`${dateKey}.lte`, getTodayIsoDate());
          }
        }

        const res = await fetchWithAuth(`/api/tmdb?${proxyParams.toString()}`);
        if (currentRequestId !== requestIdRef.current) return;

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || TRANSLATIONS[lang].errors.exploreLoadFailed,
          );
        }

        const data = await res.json();
        if (currentRequestId !== requestIdRef.current) return;

        const results: MediaItem[] = (data.results || [])
          .filter(
            (item: MediaItem) =>
              item.media_type === "movie" ||
              item.media_type === "tv" ||
              !item.media_type,
          )
          .map((item: MediaItem) => ({
            ...item,
            media_type:
              item.media_type ||
              (exploreMode !== "standard"
                ? "movie"
                : exploreFilters.selectedMediaType === "tv"
                  ? "tv"
                  : "movie"),
          }));

        if (pageNum === 1 || isNewSearch) {
          setSearchResults(results);
          setTotalResults(data.total_results || 0);
          setPage(1);
        } else {
          setSearchResults((prev) => {
            const existingKeys = new Set(
              prev.map((i) => `${i.media_type}_${i.id}`),
            );
            const uniqueNewItems = results.filter(
              (i) => !existingKeys.has(`${i.media_type}_${i.id}`),
            );
            return [...prev, ...uniqueNewItems];
          });
          setPage(pageNum);
        }

        setHasMore(pageNum < (data.total_pages || 1));
      } catch (err: unknown) {
        if (currentRequestId === requestIdRef.current) {
          const msg =
            err instanceof Error
              ? err.message
              : TRANSLATIONS[lang].common.unexpectedError;
          setErrorMessage(msg);
        }
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsLoading(false);
          setIsFetchingMore(false);
          isFetchingRef.current = false;
        }
      }
    },
    [
      debouncedExploreQuery,
      exploreMode,
      exploreFilters.selectedMediaType,
      exploreFilters.sortBy,
      exploreFilters.selectedGenreId,
      exploreFilters.excludedGenreIds,
      exploreFilters.runtimeFilter,
      debouncedExploreMinRating,
      exploreFilters.selectedProviderId,
      isDebouncedExploreYearRangeActive,
      debouncedExploreYearRange,
      activeTab,
      canAccessApp,
      lang,
      tmdbLang,
      watchRegion,
    ],
  );

  useEffect(() => {
    if (
      !canAccessApp ||
      activeTab !== "explore" ||
      exploreMode === "personalized"
    )
      return;
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      await fetchContent(1, true);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    canAccessApp,
    lang,
    watchRegion,
    debouncedExploreQuery,
    exploreFilters.selectedMediaType,
    exploreFilters.selectedGenreId,
    exploreFilters.excludedGenreIds,
    exploreFilters.runtimeFilter,
    exploreFilters.selectedProviderId,
    debouncedExploreYearRange,
    debouncedExploreMinRating,
    exploreFilters.sortBy,
    exploreMode,
    activeTab,
    fetchContent,
  ]);

  return {
    query: currentFilters.query,
    setQuery,
    searchResults,
    totalResults,
    isLoading,
    isFetchingMore,
    errorMessage,
    page,
    setPage,
    hasMore,
    nowPlayingIds,
    providers,
    selectedProviderId: currentFilters.selectedProviderId,
    setSelectedProviderId,
    exploreMode,
    setExploreMode,
    showFilters,
    setShowFilters,
    selectedMediaType: currentFilters.selectedMediaType,
    setSelectedMediaType,
    selectedGenreId: currentFilters.selectedGenreId,
    setSelectedGenreId,
    excludedGenreIds: currentFilters.excludedGenreIds,
    toggleExcludedGenreId,
    setExploreGenreId,
    yearRange: currentFilters.yearRange,
    setYearRange,
    minRating: currentFilters.minRating,
    setMinRating,
    runtimeFilter: currentFilters.runtimeFilter,
    setRuntimeFilter,
    sortBy: currentFilters.sortBy,
    setSortBy,
    isYearRangeActive,
    activeFilterCount,
    handleResetFilters,
    fetchContent,
  };
}
