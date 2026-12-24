"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  Suspense,
} from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  Search,
  X,
  SlidersHorizontal,
  AlertCircle,
  RefreshCw,
  Dices,
  Sparkles,
  Clapperboard,
  Calendar,
  EyeOff,
  AlertTriangle,
  ShieldCheck,
  ArrowUpDown,
} from "lucide-react";

import Header from "./components/Header";
import MediaCard from "./components/MediaCard";
import DetailDrawer from "./components/DetailDrawer";
import SkeletonGrid from "./components/SkeletonGrid";
import StatsDashboard from "./components/StatsDashboard";
import AuthModal from "./components/AuthModal";
import SettingsPage from "./components/SettingsPage";
import RatingManagerModal from "./components/RatingManagerModal";
import FilterPanel from "./components/FilterPanel";
import PrivacyModal from "./components/PrivacyModal";
import RandomPickModal from "./components/RandomPickModal";
import ToastList, { ToastItemData } from "./components/ToastList";
import LandingPage from "./components/LandingPage";
import HorizontalScrollRow from "./components/HorizontalScrollRow";

import { getTmdbGenreName } from "@/lib/constants";
import { MediaItem, MediaDetail, LogMetadata, ActiveTab } from "@/lib/types";
import { getEffectiveWatchCount } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useMediaLogs, type StorageMode } from "@/hooks/useMediaLogs";
import { buildSessionKey } from "@/lib/logSessionGuard";
import {
  useTmdbExplore,
  DEFAULT_YEAR_RANGE,
  type SortOption,
} from "@/hooks/useTmdbExplore";
import { useRecommendations } from "@/hooks/useRecommendations";
import { useLocalizedMedia } from "@/hooks/useLocalizedMedia";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import {
  type Lang,
  LanguageProvider,
  TRANSLATIONS,
  getTmdbLanguage,
  readSavedLang,
  saveLang,
  resolveAppLang,
} from "@/lib/i18n";
import {
  type WatchRegionCode,
  readSavedWatchRegion,
  saveWatchRegion,
  resolveWatchRegion,
  getWatchRegionName,
} from "@/lib/region";
import {
  getTmdbBackoffRemainingMs,
  recordTmdbRateLimit,
} from "@/lib/tmdbRateLimitBackoff";

function TabParamHandler({ onTabMatch }: { onTabMatch: () => void }) {
  const searchParams = useSearchParams();

  useEffect(() => {
    if (searchParams.get("tab") === "profile") {
      onTabMatch();
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [searchParams, onTabMatch]);

  return null;
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("explore");
  const [savedLang, setSavedLang] = useState<Lang | null>(readSavedLang);
  const handleLangChange = useCallback((nextLang: Lang) => {
    saveLang(nextLang);
    setSavedLang(nextLang);
  }, []);
  const [showFab, setShowFab] = useState(false);
  const [isHeaderHidden, setIsHeaderHidden] = useState(false);
  const lastScrollY = useRef(0);

  const [isRatingManagerOpen, setIsRatingManagerOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [randomPick, setRandomPick] = useState<MediaItem | null>(null);
  const [randomPickRollId, setRandomPickRollId] = useState(0);

  const [hideLoggedItems, setHideLoggedItems] = useState(false);

  const [toasts, setToasts] = useState<ToastItemData[]>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (msg: string, type?: "success" | "error") => {
      const id = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message: msg, type }]);
      setTimeout(() => {
        dismissToast(id);
      }, 6000);
    },
    [dismissToast],
  );

  const auth = useAuth();
  const storageMode: StorageMode = auth.isAuthenticated
    ? "cloud"
    : auth.isLocalMode
      ? "local"
      : "none";
  const canAccessApp = auth.isAuthenticated || auth.isLocalMode;
  const sessionKey = buildSessionKey(storageMode, auth.userId);

  const [regionState, setRegionState] = useState<{
    sessionKey: string;
    region: WatchRegionCode | null;
  }>(() => ({
    sessionKey,
    region: readSavedWatchRegion(storageMode, auth.userId),
  }));

  if (regionState.sessionKey !== sessionKey) {
    setRegionState({
      sessionKey,
      region: readSavedWatchRegion(storageMode, auth.userId),
    });
  }

  const handleWatchRegionChange = useCallback(
    (nextRegion: WatchRegionCode) => {
      saveWatchRegion(nextRegion, storageMode, auth.userId);
      setRegionState({ sessionKey, region: nextRegion });
    },
    [storageMode, auth.userId, sessionKey],
  );

  const lang = resolveAppLang(savedLang, auth.isAuthenticated);
  const watchRegion = resolveWatchRegion(
    regionState.region,
    auth.isAuthenticated,
    undefined,
    auth.isAuthLoading,
  );
  const tmdbLang = getTmdbLanguage(lang);
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const [showLogin, setShowLogin] = useState(false);
  const [showLanding, setShowLanding] = useState(false);
  const [isLocalBannerDismissed, setIsLocalBannerDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return sessionStorage.getItem("backstory_local_banner_dismissed") === "1";
    } catch {
      return false;
    }
  });

  const isLoginModalVisible =
    auth.isSupabaseConfigured &&
    (auth.isInviteMode || (showLogin && !auth.isAuthenticated));

  const logsManager = useMediaLogs(
    storageMode,
    showToast,
    auth.isAuthLoading,
    lang,
    auth.userId,
    watchRegion,
  );
  const {
    logs: mediaLogs,
    getItemKey,
    toggleCompleted,
    toggleWatchlist,
  } = logsManager;
  const { localizeItem, seedLocalizedMeta, localizedMap } = useLocalizedMedia(
    mediaLogs,
    lang,
    canAccessApp,
    sessionKey,
    storageMode,
  );
  const explore = useTmdbExplore(activeTab, canAccessApp, lang, watchRegion);
  const {
    setShowFilters,
    exploreMode,
    isLoading: isExploreLoading,
    isFetchingMore: isExploreFetchingMore,
    hasMore: exploreHasMore,
    page: explorePage,
    fetchContent,
  } = explore;
  const recommendations = useRecommendations(
    mediaLogs,
    `${sessionKey}:${lang}`,
    lang,
    storageMode,
    localizeItem,
  );
  const {
    isFetchingMore: isRecsFetchingMore,
    isLoading: isRecsLoading,
    hasMore: recsHasMore,
    hasFetched: recsHasFetched,
    error: recsError,
    fetchRecommendations,
    loadMore: loadMoreRecs,
  } = recommendations;

  useEffect(() => {
    if (
      canAccessApp &&
      activeTab === "explore" &&
      exploreMode === "personalized" &&
      !recsHasFetched &&
      !isRecsLoading &&
      !recsError
    ) {
      void fetchRecommendations();
    }
  }, [
    canAccessApp,
    activeTab,
    exploreMode,
    recsHasFetched,
    isRecsLoading,
    recsError,
    fetchRecommendations,
  ]);

  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [detailData, setDetailData] = useState<MediaDetail | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRequestIdRef = useRef(0);

  const [prevSessionKey, setPrevSessionKey] = useState<string>(sessionKey);
  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    if (prevSessionKey !== "none") {
      setSelectedItem(null);
      setDetailData(null);
      setDetailError(null);
      setIsDetailLoading(false);
      setRandomPick(null);
      setIsRatingManagerOpen(false);
      setToasts([]);
      setIsLocalBannerDismissed(false);
    }
  }

  const prevEffectSessionKeyRef = useRef<string>(sessionKey);
  useEffect(() => {
    const prevKey = prevEffectSessionKeyRef.current;
    prevEffectSessionKeyRef.current = sessionKey;
    if (prevKey !== sessionKey && prevKey !== "none") {
      detailRequestIdRef.current += 1;
      setShowFilters(false);
    }
  }, [sessionKey, setShowFilters]);

  const [prevSelectedItem, setPrevSelectedItem] = useState<MediaItem | null>(
    selectedItem,
  );
  if (selectedItem !== prevSelectedItem) {
    setPrevSelectedItem(selectedItem);
    if (!selectedItem) {
      setDetailData(null);
      setDetailError(null);
      setIsDetailLoading(false);
    }
  }

  const handleCloseDrawer = useCallback(() => {
    setSelectedItem(null);
  }, []);

  const handleSelectItem = useCallback((item: MediaItem) => {
    setSelectedItem(item);
  }, []);

  const handleCardToggleCompleted = useCallback(
    (item: MediaItem) => {
      toggleCompleted(item, null, null);
    },
    [toggleCompleted],
  );

  const handleCardToggleWatchlist = useCallback(
    (item: MediaItem) => {
      toggleWatchlist(item, null, null);
    },
    [toggleWatchlist],
  );

  const handleDrawerToggleCompleted = useCallback(() => {
    if (selectedItem) {
      logsManager.toggleCompleted(selectedItem, selectedItem, detailData);
    }
  }, [logsManager, selectedItem, detailData]);

  const handleDrawerToggleWatchlist = useCallback(() => {
    if (selectedItem) {
      logsManager.toggleWatchlist(selectedItem, selectedItem, detailData);
    }
  }, [logsManager, selectedItem, detailData]);

  const handleDrawerUpdateRating = useCallback(
    (rating: number) => {
      if (selectedItem) {
        logsManager.setRating(selectedItem, rating, selectedItem, detailData);
      }
    },
    [logsManager, selectedItem, detailData],
  );

  const handleDrawerUpdateWatchCount = useCallback(
    (count: number) => {
      if (selectedItem) {
        logsManager.updateWatchCount(
          selectedItem,
          count,
          selectedItem,
          detailData,
        );
      }
    },
    [logsManager, selectedItem, detailData],
  );

  const handleSelectPersonalized = () => {
    explore.setExploreMode("personalized");
    recommendations.fetchRecommendations();
  };

  const scrollTickingRef = useRef(false);

  useEffect(() => {
    const onScroll = () => {
      if (scrollTickingRef.current) return;
      scrollTickingRef.current = true;

      window.requestAnimationFrame(() => {
        const currentScrollY = window.scrollY;

        setShowFab(currentScrollY > 200);

        if (currentScrollY < 50) {
          setIsHeaderHidden(false);
        } else if (currentScrollY > lastScrollY.current) {
          setIsHeaderHidden(true);
        } else if (currentScrollY < lastScrollY.current) {
          setIsHeaderHidden(false);
        }

        lastScrollY.current = currentScrollY;

        if (activeTab === "explore") {
          const docEl = document.documentElement;
          if (window.innerHeight + currentScrollY >= docEl.offsetHeight - 500) {
            if (exploreMode === "personalized") {
              if (!isRecsFetchingMore && !isRecsLoading && recsHasMore) {
                loadMoreRecs();
              }
            } else {
              if (
                !isExploreLoading &&
                !isExploreFetchingMore &&
                exploreHasMore
              ) {
                fetchContent(explorePage + 1);
              }
            }
          }
        }

        scrollTickingRef.current = false;
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [
    activeTab,
    exploreMode,
    isExploreLoading,
    isExploreFetchingMore,
    exploreHasMore,
    explorePage,
    fetchContent,
    isRecsFetchingMore,
    isRecsLoading,
    recsHasMore,
    loadMoreRecs,
  ]);

  useEffect(() => {
    const locked = Boolean(
      selectedItem ||
        randomPick ||
        isLoginModalVisible ||
        isRatingManagerOpen ||
        isPrivacyModalOpen ||
        explore.showFilters,
    );
    document.documentElement.style.overflow = locked ? "hidden" : "";
    document.body.style.overflow = locked ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    };
  }, [
    selectedItem,
    randomPick,
    isLoginModalVisible,
    isRatingManagerOpen,
    isPrivacyModalOpen,
    explore.showFilters,
  ]);

  const focusInlineSearch = useCallback(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 180);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (activeTab === "stats" || activeTab === "settings") {
          setActiveTab("explore");
        }
        focusInlineSearch();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, focusInlineSearch]);

  const handleUndo = () => {
    logsManager.undo();
    setToasts([]);
  };

  const fetchDetails = useCallback(async () => {
    if (!selectedItem) {
      detailRequestIdRef.current += 1;
      setDetailData(null);
      setDetailError(null);
      return;
    }

    const requestId = ++detailRequestIdRef.current;
    setIsDetailLoading(true);
    setDetailError(null);
    try {
      const type = selectedItem.media_type || "movie";
      const proxyParams = new URLSearchParams({
        endpoint: `/${type}/${selectedItem.id}`,
        language: tmdbLang,
        append_to_response: "videos,watch/providers,external_ids,credits,images",
        include_image_language: lang === "tr" ? "tr,en,null" : "en,null",
      });

      const res = await fetchWithAuth(`/api/tmdb?${proxyParams.toString()}`);
      if (detailRequestIdRef.current !== requestId) return;
      if (!res.ok) throw new Error(t.page.detailFetchError);
      const data = await res.json();
      if (detailRequestIdRef.current !== requestId) return;
      seedLocalizedMeta(type, selectedItem.id, data);
      setDetailData({ ...data, media_type: type });
    } catch (err: unknown) {
      if (detailRequestIdRef.current !== requestId) return;
      setDetailError(
        err instanceof Error ? err.message : t.common.unexpectedError,
      );
    } finally {
      if (detailRequestIdRef.current === requestId) {
        setIsDetailLoading(false);
      }
    }
  }, [selectedItem, lang, tmdbLang, t, seedLocalizedMeta]);

  useEffect(() => {
    if (!selectedItem) return;
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      await fetchDetails();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [selectedItem, fetchDetails]);

  useEffect(() => {
    if (!randomPick) return;
    const type = randomPick.media_type || "movie";
    const key = `${type}_${randomPick.id}`;
    if (Object.prototype.hasOwnProperty.call(localizedMap, key)) return;
    if (getTmdbBackoffRemainingMs() > 0) return;

    let cancelled = false;
    const localizeRandomPick = async () => {
      try {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/${type}/${randomPick.id}&language=${tmdbLang}`,
        );
        if (cancelled) return;
        if (res.status === 429) {
          recordTmdbRateLimit(res.headers.get("Retry-After"));
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data && typeof data === "object") {
          seedLocalizedMeta(type, randomPick.id, data);
        }
      } catch {}
    };
    void localizeRandomPick();
    return () => {
      cancelled = true;
    };
  }, [randomPick, localizedMap, tmdbLang, seedLocalizedMeta]);

  const displayedItems = useMemo(() => {
    if (activeTab === "explore") {
      let results =
        explore.exploreMode === "personalized"
          ? recommendations.recommendations
          : explore.searchResults;

      if (hideLoggedItems || explore.exploreMode === "personalized") {
        results = results.filter((item) => {
          const key = getItemKey(item);
          const log = mediaLogs[key];
          return !log?.isCompleted && !log?.isWatchlist;
        });
      }
      return results;
    }

    let filtered = Object.values(mediaLogs)
      .filter((log) => {
        if (activeTab === "completed") return log.isCompleted;
        if (activeTab === "watchlist") return log.isWatchlist;
        return false;
      })
      .map((log) => ({ item: log.itemData, log }))
      .filter(
        (entry): entry is { item: MediaItem; log: LogMetadata } =>
          entry.item !== undefined,
      );

    if (explore.query.trim()) {
      const q = explore.query.toLowerCase();
      filtered = filtered.filter((entry) => {
        const storedTitle = (
          entry.item.title ||
          entry.item.name ||
          ""
        ).toLowerCase();
        const display = localizeItem(entry.item);
        const displayTitle = (display.title || display.name || "").toLowerCase();
        return storedTitle.includes(q) || displayTitle.includes(q);
      });
    }

    if (explore.selectedMediaType !== "all") {
      filtered = filtered.filter(
        (entry) => entry.item.media_type === explore.selectedMediaType,
      );
    }

    if (explore.minRating > 0) {
      filtered = filtered.filter((entry) => {
        const score =
          activeTab === "completed"
            ? entry.log?.rating || 0
            : entry.item.vote_average || 0;
        return score >= explore.minRating;
      });
    }

    if (explore.isYearRangeActive) {
      filtered = filtered.filter((entry) => {
        const dateStr = entry.item.release_date || entry.item.first_air_date;
        if (!dateStr) return false;
        const year = new Date(dateStr).getFullYear();
        return year >= explore.yearRange.start && year <= explore.yearRange.end;
      });
    }

    if (explore.selectedGenreId !== null) {
      filtered = filtered.filter((entry) =>
        entry.item.genre_ids?.includes(explore.selectedGenreId!),
      );
    }

    if (explore.excludedGenreIds.length > 0) {
      filtered = filtered.filter(
        (entry) =>
          !entry.item.genre_ids?.some((id) =>
            explore.excludedGenreIds.includes(id),
          ),
      );
    }

    if (explore.runtimeFilter !== "any") {
      filtered = filtered.filter((entry) => {
        if (entry.item.media_type !== "movie") return false;
        const itemDataRecord = entry.item as unknown as Record<string, unknown>;
        const itemRuntime =
          typeof itemDataRecord.runtime === "number"
            ? itemDataRecord.runtime
            : 0;
        const mins =
          entry.log.runtime && entry.log.runtime > 0
            ? entry.log.runtime
            : itemRuntime;
        if (!mins || mins <= 0) return false;
        if (explore.runtimeFilter === "short") return mins <= 90;
        if (explore.runtimeFilter === "medium") return mins >= 90 && mins <= 150;
        return mins >= 150;
      });
    }

    if (explore.selectedProviderId !== null) {
      filtered = filtered.filter((entry) => {
        const providers = entry.log?.providers || [];
        return providers.includes(explore.selectedProviderId!);
      });
    }

    filtered.sort((a, b) => {
      if (explore.sortBy === "my_rating.desc") {
        return b.log.rating - a.log.rating;
      }
      if (explore.sortBy === "watch_count.desc") {
        return getEffectiveWatchCount(b.log) - getEffectiveWatchCount(a.log);
      }
      if (explore.sortBy === "vote_average.desc") {
        return (b.item.vote_average || 0) - (a.item.vote_average || 0);
      }
      if (explore.sortBy === "vote_count.desc") {
        return (b.item.vote_count || 0) - (a.item.vote_count || 0);
      }
      if (explore.sortBy === "popularity.desc") {
        return (
          (b.item.popularity ?? b.item.vote_count ?? 0) -
          (a.item.popularity ?? a.item.vote_count ?? 0)
        );
      }
      if (explore.sortBy === "newest.desc") {
        const dateA = new Date(
          a.item.release_date || a.item.first_air_date || 0,
        ).getTime();
        const dateB = new Date(
          b.item.release_date || b.item.first_air_date || 0,
        ).getTime();
        return dateB - dateA;
      }
      return (b.log.updatedAt || 0) - (a.log.updatedAt || 0);
    });

    return filtered.map((entry) => localizeItem(entry.item));
  }, [
    activeTab,
    hideLoggedItems,
    explore.exploreMode,
    explore.searchResults,
    explore.query,
    explore.selectedMediaType,
    explore.minRating,
    explore.isYearRangeActive,
    explore.yearRange.start,
    explore.yearRange.end,
    explore.selectedGenreId,
    explore.excludedGenreIds,
    explore.runtimeFilter,
    explore.selectedProviderId,
    explore.sortBy,
    recommendations.recommendations,
    mediaLogs,
    getItemKey,
    localizeItem,
  ]);

  const tabDataCapabilities = useMemo(() => {
    if (activeTab === "explore") {
      return {
        hasRuntimeData: explore.selectedMediaType !== "tv",
        hasGenreData: true,
      };
    }
    const entries = Object.values(mediaLogs).filter((log) => {
      if (activeTab === "completed") return log.isCompleted && log.itemData;
      if (activeTab === "watchlist") return log.isWatchlist && log.itemData;
      return false;
    });
    const hasRuntimeData =
      explore.selectedMediaType !== "tv" &&
      entries.some((log) => {
        if (log.itemData?.media_type !== "movie") return false;
        const rec = log.itemData as unknown as Record<string, unknown>;
        return (
          (log.runtime && log.runtime > 0) ||
          (typeof rec.runtime === "number" && rec.runtime > 0)
        );
      });
    const hasGenreData = entries.some(
      (log) => (log.itemData?.genre_ids?.length || 0) > 0,
    );
    return { hasRuntimeData, hasGenreData };
  }, [activeTab, mediaLogs, explore.selectedMediaType]);

  const handlePickRandomFromWatchlist = () => {
    if (displayedItems.length === 0) return;
    let pool = displayedItems;
    if (randomPick && displayedItems.length > 1) {
      const others = displayedItems.filter(
        (it) => !(it.id === randomPick.id && it.media_type === randomPick.media_type),
      );
      if (others.length > 0) pool = others;
    }
    const randomIndex = Math.floor(Math.random() * pool.length);
    setRandomPick(pool[randomIndex]);
    setRandomPickRollId((n) => n + 1);
  };

  const handleAuthSuccess = async () => {
    await auth.finishRecoveryFlow();
    setShowLogin(false);
    setShowLanding(false);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  const clearTransientUiState = useCallback(() => {
    detailRequestIdRef.current += 1;
    setSelectedItem(null);
    setDetailData(null);
    setDetailError(null);
    setIsDetailLoading(false);
    setRandomPick(null);
    setIsRatingManagerOpen(false);
    setToasts([]);
    setIsLocalBannerDismissed(false);
    setShowFilters(false);
  }, [setShowFilters]);

  const handleLogoutClick = async () => {
    clearTransientUiState();
    setShowLogin(false);
    setShowLanding(false);
    setActiveTab("explore");
    await auth.handleLogout();
  };

  const handleOpenLanding = useCallback(() => {
    setShowLanding(true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, []);

  const handleBackToLibrary = useCallback(() => {
    setShowLanding(false);
  }, []);

  const handleDismissLocalBanner = () => {
    setIsLocalBannerDismissed(true);
    try {
      sessionStorage.setItem("backstory_local_banner_dismissed", "1");
    } catch {}
  };

  if (auth.isAuthLoading) {
    return <main className="min-h-dvh bg-background" />;
  }

  if (
    !auth.isInviteMode &&
    (showLanding || (!auth.isAuthenticated && !auth.isLocalMode))
  ) {
    return (
      <LanguageProvider lang={lang} setLang={handleLangChange}>
        <LandingPage
          onSignIn={() => setShowLogin(true)}
          onUseLocalMode={() => {
            setShowLanding(false);
            auth.enterLocalMode();
          }}
          isSupabaseConfigured={auth.isSupabaseConfigured}
          isReturningUser={canAccessApp}
          isAuthenticated={auth.isAuthenticated}
          onBackToLibrary={handleBackToLibrary}
          onPrivacyClick={() => setIsPrivacyModalOpen(true)}
          lang={lang}
          onLangChange={handleLangChange}
        />
        <AuthModal
          isOpen={isLoginModalVisible}
          isInviteMode={auth.isInviteMode}
          onSuccess={handleAuthSuccess}
          onClose={() => setShowLogin(false)}
        />
        <PrivacyModal
          isOpen={isPrivacyModalOpen}
          onClose={() => setIsPrivacyModalOpen(false)}
          lang={lang}
          onLangChange={handleLangChange}
        />
      </LanguageProvider>
    );
  }

  return (
    <LanguageProvider lang={lang} setLang={handleLangChange}>
    <main className="min-h-dvh bg-background text-foreground font-sans p-4 sm:p-6 md:p-8 lg:p-10 relative pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <Suspense fallback={null}>
        <TabParamHandler onTabMatch={() => setActiveTab("stats")} />
      </Suspense>

      <AuthModal
        isOpen={isLoginModalVisible}
        isInviteMode={auth.isInviteMode}
        onSuccess={handleAuthSuccess}
        onClose={!auth.isInviteMode ? () => setShowLogin(false) : undefined}
      />

      <PrivacyModal
        isOpen={isPrivacyModalOpen}
        onClose={() => setIsPrivacyModalOpen(false)}
        lang={lang}
        onLangChange={handleLangChange}
      />

      <ToastList
        toasts={toasts}
        onUndo={handleUndo}
        canUndo={logsManager.canUndo}
      />

      {showFab && activeTab !== "stats" && activeTab !== "settings" && (
        <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2">
          <button
            type="button"
            onClick={focusInlineSearch}
            aria-label={t.page.fabSearchAria}
            className="motion-press bg-card/95 backdrop-blur-md text-foreground hover:text-accent-text font-bold px-3.5 py-3 rounded-2xl shadow-2xl flex items-center gap-2 border border-border cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span className="text-xs hidden sm:inline">{t.page.fabSearch}</span>
          </button>

          <button
            type="button"
            onClick={() => explore.setShowFilters(true)}
            className="motion-press bg-accent text-accent-foreground font-bold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 border border-accent/30 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="text-xs">{t.page.fabFilterSearch}</span>
            {explore.activeFilterCount > 0 && (
              <span className="w-5 h-5 bg-background text-accent-text text-[10px] rounded-full flex items-center justify-center font-black ml-0.5">
                {explore.activeFilterCount}
              </span>
            )}
          </button>
        </div>
      )}

      <RandomPickModal
        item={randomPick ? localizeItem(randomPick) : null}
        candidates={activeTab === "watchlist" ? displayedItems : []}
        rollId={randomPickRollId}
        onClose={() => setRandomPick(null)}
        onSelect={(item) => {
          setSelectedItem(item);
          setRandomPick(null);
        }}
        onReroll={handlePickRandomFromWatchlist}
      />

      {selectedItem && (
        <DetailDrawer
          selectedItem={localizeItem(selectedItem)}
          detailData={detailData}
          isDetailLoading={isDetailLoading}
          detailError={detailError}
          currentLog={logsManager.logs[logsManager.getItemKey(selectedItem)]}
          watchRegion={watchRegion}
          onClose={handleCloseDrawer}
          onGenreSelect={(tmdbGenreId: number, mediaType: "movie" | "tv") => {
            explore.setExploreGenreId(tmdbGenreId, mediaType);
            setSelectedItem(null);
            setActiveTab("explore");
          }}
          onSelectItem={handleSelectItem}
          onToggleCompleted={handleDrawerToggleCompleted}
          onToggleWatchlist={handleDrawerToggleWatchlist}
          onUpdateRating={handleDrawerUpdateRating}
          onUpdateWatchCount={handleDrawerUpdateWatchCount}
          onRetry={fetchDetails}
        />
      )}

      <RatingManagerModal
        isOpen={isRatingManagerOpen}
        logs={logsManager.logs}
        localizeItem={localizeItem}
        onClose={() => setIsRatingManagerOpen(false)}
        onUpdateRating={(item, rating) => logsManager.setRating(item, rating)}
        onBulkUpdateRating={(items, rating) =>
          logsManager.bulkUpdateRating(items, rating)
        }
        onSelectItem={handleSelectItem}
      />

      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        <Header
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isAuthenticated={auth.isAuthenticated}
          isLocalMode={auth.isLocalMode}
          isSupabaseConfigured={auth.isSupabaseConfigured}
          onLogoClick={handleOpenLanding}
          onLoginClick={() => setShowLogin(true)}
          onLogoutClick={handleLogoutClick}
          onPrivacyClick={() => setIsPrivacyModalOpen(true)}
          isHidden={isHeaderHidden}
        />

        {auth.isLocalMode &&
          !auth.isAuthenticated &&
          !isLocalBannerDismissed && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start sm:items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5 sm:mt-0" />
                <p className="leading-relaxed">
                  <span className="font-bold">{t.page.localBannerPrefix}</span>{" "}
                  {t.page.localBannerBody}
                </p>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                {activeTab !== "settings" && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("settings")}
                    className="px-3 py-1.5 rounded-xl bg-amber-200/80 hover:bg-amber-200 text-amber-950 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-200 font-bold text-[11px] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t.page.backupImportBtn}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDismissLocalBanner}
                  aria-label={t.page.dismissBannerAria}
                  className="p-1 text-amber-800 hover:text-amber-950 dark:text-amber-300/80 dark:hover:text-amber-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        {activeTab === "stats" ? (
          <StatsDashboard
            logs={logsManager.logs}
            localizeItem={localizeItem}
            onOpenRatingManager={() => setIsRatingManagerOpen(true)}
            onSelectItem={handleSelectItem}
            onToggleCompleted={handleCardToggleCompleted}
            onToggleWatchlist={handleCardToggleWatchlist}
            userId={auth.userId}
            isAuthenticated={auth.isAuthenticated}
            isSupabaseConfigured={auth.isSupabaseConfigured}
            onLoginClick={() => setShowLogin(true)}
          />
        ) : activeTab === "settings" ? (
          <SettingsPage
            isAuthenticated={auth.isAuthenticated}
            isLocalMode={auth.isLocalMode}
            isSupabaseConfigured={auth.isSupabaseConfigured}
            logs={logsManager.logs}
            watchRegion={watchRegion}
            onWatchRegionChange={handleWatchRegionChange}
            onImportLocalLogs={logsManager.importLocalLogs}
            onLoginClick={() => setShowLogin(true)}
            onExitLocalMode={() => {
              clearTransientUiState();
              setShowLogin(false);
              setShowLanding(false);
              setActiveTab("explore");
              auth.exitLocalMode();
            }}
            onPrivacyClick={() => setIsPrivacyModalOpen(true)}
          />
        ) : (
          <section className="space-y-4">
            {activeTab === "explore" && !explore.query.trim() && (
              <HorizontalScrollRow
                compact
                className="w-full"
                scrollClassName="w-full pb-1.5"
              >
                <div className="flex items-center gap-2 min-w-max px-1 justify-start md:justify-center">
                  <button
                    onClick={() => explore.setExploreMode("standard")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap ${
                      explore.exploreMode === "standard"
                        ? "bg-muted border-border text-accent-text shadow-sm"
                        : "bg-card/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.page.modeAll}
                  </button>

                  <button
                    onClick={handleSelectPersonalized}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap flex items-center gap-1.5 ${
                      explore.exploreMode === "personalized"
                        ? "bg-accent/15 border-accent/35 text-accent-text shadow-sm"
                        : "bg-card/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-accent" />
                    {t.page.modePersonalized}
                  </button>

                  <button
                    onClick={() => explore.setExploreMode("now_playing")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap flex items-center gap-1.5 ${
                      explore.exploreMode === "now_playing"
                        ? "bg-accent/15 border-accent/35 text-accent-text shadow-sm"
                        : "bg-card/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Clapperboard className="w-3.5 h-3.5" />{" "}
                    {t.page.modeNowPlaying}
                  </button>
                  <button
                    onClick={() => explore.setExploreMode("upcoming")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap flex items-center gap-1.5 ${
                      explore.exploreMode === "upcoming"
                        ? "bg-accent/15 border-accent/35 text-accent-text shadow-sm"
                        : "bg-card/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" /> {t.page.modeUpcoming}
                  </button>

                  <button
                    onClick={() => setHideLoggedItems(!hideLoggedItems)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap flex items-center gap-1.5 ${
                      hideLoggedItems
                        ? "bg-emerald-500/15 border-emerald-600/35 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 shadow-sm"
                        : "bg-card/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    {hideLoggedItems
                      ? t.page.loggedHidden
                      : t.page.hideLogged}
                  </button>
                </div>
              </HorizontalScrollRow>
            )}

            <div className="relative max-w-2xl mx-auto space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    ref={searchInputRef}
                    type="text"
                    maxLength={150}
                    placeholder={
                      activeTab === "explore"
                        ? t.page.searchExplore
                        : activeTab === "completed"
                          ? t.page.searchCompleted
                          : t.page.searchWatchlist
                    }
                    value={explore.query}
                    onChange={(e) => explore.setQuery(e.target.value)}
                    className="w-full bg-card border border-border rounded-2xl py-3 pl-10 pr-12 sm:pr-16 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-border/80 transition-all shadow-inner"
                  />
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {explore.query ? (
                      <button
                        onClick={() => explore.setQuery("")}
                        aria-label={t.common.clearSearch}
                        className="text-muted-foreground hover:text-foreground p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <kbd className="hidden sm:inline-block bg-background border border-border text-[10px] text-muted-foreground px-1.5 py-0.5 rounded font-mono">
                        ⌘K
                      </kbd>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => explore.setShowFilters(!explore.showFilters)}
                  aria-label={t.page.toggleFiltersAria}
                  aria-pressed={explore.showFilters}
                  className={`relative p-3 rounded-2xl border transition-all flex items-center justify-center flex-shrink-0 ${
                    explore.showFilters || explore.activeFilterCount > 0
                      ? "bg-accent/15 border-accent/35 text-accent-text"
                      : "bg-card border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  {explore.activeFilterCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-accent text-accent-foreground text-[10px] font-bold rounded-full flex items-center justify-center">
                      {explore.activeFilterCount}
                    </span>
                  )}
                </button>
              </div>

              {explore.activeFilterCount > 0 &&
                (explore.query.trim() !== "" ||
                  (explore.exploreMode !== "standard" &&
                    activeTab === "explore") ||
                  explore.selectedMediaType !== "all" ||
                  (!(activeTab === "explore" && explore.query.trim() !== "") &&
                    (explore.minRating > 0 ||
                      explore.isYearRangeActive ||
                      explore.selectedGenreId !== null ||
                      explore.excludedGenreIds.length > 0 ||
                      explore.runtimeFilter !== "any" ||
                      explore.selectedProviderId !== null))) && (
                  <HorizontalScrollRow
                    compact
                    scrollClassName="flex items-center gap-2 pb-2"
                  >
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {t.page.activeLabel}
                    </span>

                    {explore.query.trim() !== "" && (
                      <button
                        onClick={() => explore.setQuery("")}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                      >
                        <span>{t.page.chipSearch(explore.query)}</span>
                        <X className="w-3.5 h-3.5 text-muted-foreground" />
                      </button>
                    )}

                    {explore.exploreMode !== "standard" &&
                      activeTab === "explore" && (
                        <button
                          onClick={() => explore.setExploreMode("standard")}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                        >
                          <span>
                            {explore.exploreMode === "now_playing"
                              ? t.page.chipNowPlaying
                              : explore.exploreMode === "personalized"
                                ? t.page.chipPersonalized
                                : t.page.chipUpcoming}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      )}

                    {explore.selectedMediaType !== "all" && (
                      <button
                        onClick={() => explore.setSelectedMediaType("all")}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                      >
                        <span>
                          {explore.selectedMediaType === "movie"
                            ? t.common.movies
                            : t.common.shows}
                        </span>
                        <X className="w-3.5 h-3.5 text-muted-foreground" />
                      </button>
                    )}

                    {!(activeTab === "explore" && explore.query.trim() !== "") &&
                      explore.minRating > 0 && (
                        <button
                          onClick={() => explore.setMinRating(0)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                        >
                          <span>
                            {activeTab === "completed"
                              ? t.page.chipMinRating(
                                  explore.minRating.toFixed(1),
                                )
                              : t.page.chipMinTmdbRating(
                                  explore.minRating.toFixed(1),
                                )}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      )}

                    {!(activeTab === "explore" && explore.query.trim() !== "") &&
                      explore.isYearRangeActive && (
                        <button
                          onClick={() => explore.setYearRange(DEFAULT_YEAR_RANGE)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                        >
                          <span>
                            {explore.yearRange.start} - {explore.yearRange.end}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      )}

                    {!(activeTab === "explore" && explore.query.trim() !== "") &&
                      explore.selectedGenreId !== null && (
                        <button
                          onClick={() => explore.setSelectedGenreId(null)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                        >
                          <span>
                            {getTmdbGenreName(explore.selectedGenreId, lang) ||
                              t.page.chipCategoryFallback}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      )}

                    {!(activeTab === "explore" && explore.query.trim() !== "") &&
                      explore.excludedGenreIds.map((exId) => (
                        <button
                          key={exId}
                          onClick={() => explore.toggleExcludedGenreId(exId)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-red-500/30 rounded-lg text-xs text-red-700 dark:text-red-400 transition-colors whitespace-nowrap"
                        >
                          <span>
                            {t.page.chipExcludeGenre(
                              getTmdbGenreName(exId, lang) ||
                                t.page.chipCategoryFallback,
                            )}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      ))}

                    {!(activeTab === "explore" && explore.query.trim() !== "") &&
                      explore.runtimeFilter !== "any" && (
                        <button
                          onClick={() => explore.setRuntimeFilter("any")}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                        >
                          <span>
                            {t.page.chipRuntime(
                              explore.runtimeFilter === "short"
                                ? t.filter.runtimeShort
                                : explore.runtimeFilter === "medium"
                                  ? t.filter.runtimeMedium
                                  : t.filter.runtimeLong,
                            )}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      )}

                    {!(activeTab === "explore" && explore.query.trim() !== "") &&
                      explore.selectedProviderId !== null && (
                        <button
                          onClick={() => explore.setSelectedProviderId(null)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-card border border-border rounded-lg text-xs text-accent-text transition-colors whitespace-nowrap"
                        >
                          <span>
                            {explore.providers.find(
                              (p) => p.provider_id === explore.selectedProviderId,
                            )?.provider_name || t.page.chipPlatformFallback}
                          </span>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </button>
                      )}

                    <button
                      onClick={explore.handleResetFilters}
                      className="text-xs text-muted-foreground hover:text-foreground underline ml-auto whitespace-nowrap"
                    >
                      {t.common.clear}
                    </button>
                  </HorizontalScrollRow>
                )}

              <FilterPanel
                show={explore.showFilters}
                onClose={() => explore.setShowFilters(false)}
                activeTab={activeTab}
                explore={explore}
                watchRegion={watchRegion}
                showRuntimeFilter={tabDataCapabilities.hasRuntimeData}
                showExcludeGenres={tabDataCapabilities.hasGenreData}
                displayedItemsLength={
                  activeTab === "explore" &&
                  explore.exploreMode !== "personalized"
                    ? explore.totalResults >= 1000
                      ? "1000+"
                      : explore.totalResults
                    : displayedItems.length
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <h2 className="text-xs sm:text-sm font-semibold tracking-wide uppercase text-muted-foreground">
                {activeTab === "explore"
                  ? explore.query.trim()
                    ? t.page.headingSearchResults(explore.query)
                    : explore.exploreMode === "personalized"
                      ? t.page.headingPersonalized
                      : explore.exploreMode === "now_playing"
                        ? t.page.headingNowPlaying(
                            getWatchRegionName(watchRegion, lang),
                          )
                        : explore.exploreMode === "upcoming"
                          ? t.page.headingUpcoming
                          : t.page.headingDiscover
                  : activeTab === "completed"
                    ? t.page.headingCompleted(displayedItems.length)
                    : t.page.headingWatchlist(displayedItems.length)}
              </h2>

              <div className="flex items-center gap-2 ml-auto">
                {((activeTab === "explore" &&
                  !explore.query.trim() &&
                  explore.exploreMode === "standard") ||
                  activeTab === "completed" ||
                  activeTab === "watchlist") && (
                  <label className="inline-flex items-center gap-1.5 bg-card border border-border rounded-xl px-2.5 py-1.5 text-xs text-foreground">
                    <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <select
                      aria-label={t.filter.sortAria}
                      value={explore.sortBy}
                      onChange={(e) =>
                        explore.setSortBy(e.target.value as SortOption)
                      }
                      className="bg-card text-xs font-semibold text-foreground focus:outline-none cursor-pointer pr-1"
                    >
                      {activeTab === "explore" ? (
                        <>
                          <option value="popularity.desc">
                            {t.filter.sortTmdbPopularity}
                          </option>
                          <option value="vote_average.desc">
                            {t.filter.sortTmdbRating}
                          </option>
                          <option value="newest.desc">
                            {t.filter.sortNewest}
                          </option>
                          <option value="vote_count.desc">
                            {t.filter.sortTmdbVotes}
                          </option>
                        </>
                      ) : activeTab === "completed" ? (
                        <>
                          <option value="updated_at.desc">
                            {t.filter.sortRecentlyAdded}
                          </option>
                          <option value="my_rating.desc">
                            {t.filter.sortMyRating}
                          </option>
                          <option value="watch_count.desc">
                            {t.filter.sortWatchCount}
                          </option>
                          <option value="vote_average.desc">
                            {t.filter.sortTmdbRating}
                          </option>
                          <option value="popularity.desc">
                            {t.filter.sortTmdbPopularity}
                          </option>
                          <option value="newest.desc">
                            {t.filter.sortNewest}
                          </option>
                        </>
                      ) : (
                        <>
                          <option value="updated_at.desc">
                            {t.filter.sortRecentlyAdded}
                          </option>
                          <option value="vote_average.desc">
                            {t.filter.sortTmdbRating}
                          </option>
                          <option value="popularity.desc">
                            {t.filter.sortTmdbPopularity}
                          </option>
                          <option value="newest.desc">
                            {t.filter.sortNewest}
                          </option>
                        </>
                      )}
                    </select>
                  </label>
                )}

                {activeTab === "explore" &&
                  explore.exploreMode === "personalized" && (
                    <button
                      onClick={() =>
                        recommendations.fetchRecommendations(undefined, true)
                      }
                      className="bg-accent/15 hover:bg-accent/25 text-accent-text border border-accent/35 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> {t.page.recalculate}
                    </button>
                  )}

                {activeTab === "watchlist" && displayedItems.length > 0 && (
                  <button
                    onClick={handlePickRandomFromWatchlist}
                    className="bg-accent/15 hover:bg-accent/25 text-accent-text border border-accent/35 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Dices className="w-4 h-4" /> {t.page.randomPickBtn}
                  </button>
                )}
              </div>
            </div>

            {(explore.errorMessage || recommendations.error) && (
              <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-4 text-center max-w-md mx-auto space-y-3">
                <div className="flex items-center justify-center gap-2 text-red-700 dark:text-red-400 font-medium text-sm">
                  <AlertCircle className="w-4 h-4" />
                  {explore.errorMessage || recommendations.error}
                </div>
                <button
                  onClick={() => {
                    if (explore.exploreMode === "personalized") {
                      recommendations.fetchRecommendations(undefined, true);
                    } else {
                      explore.fetchContent(1, true);
                    }
                  }}
                  className="bg-muted hover:bg-muted/80 text-foreground text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 mx-auto transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> {t.common.tryAgain}
                </button>
              </div>
            )}

            {(explore.isLoading &&
              activeTab === "explore" &&
              explore.exploreMode !== "personalized") ||
            (recommendations.isLoading &&
              explore.exploreMode === "personalized") ||
            (logsManager.isLogsLoading && activeTab !== "explore") ? (
              <SkeletonGrid />
            ) : (
              <>
                {!explore.errorMessage &&
                  !recommendations.error &&
                  displayedItems.length === 0 && (
                    <div className="text-center py-16 sm:py-20 space-y-3">
                      <p className="text-muted-foreground text-sm">
                        {activeTab === "explore"
                          ? hideLoggedItems
                            ? t.page.emptyExploreHidden
                            : t.page.emptyExplore
                          : activeTab === "completed"
                            ? t.page.emptyCompleted
                            : t.page.emptyWatchlist}
                      </p>
                      {activeTab === "explore" && hideLoggedItems && (
                        <button
                          onClick={() => setHideLoggedItems(false)}
                          className="bg-card hover:bg-muted text-accent-text text-xs px-4 py-2 rounded-xl border border-border transition-all inline-block"
                        >
                          {t.page.showLoggedBtn}
                        </button>
                      )}
                      {activeTab !== "explore" &&
                        explore.activeFilterCount > 0 && (
                          <button
                            onClick={explore.handleResetFilters}
                            className="bg-card hover:bg-muted text-accent-text text-xs px-4 py-2 rounded-xl border border-border transition-all inline-block"
                          >
                            {t.page.clearFiltersBtn}
                          </button>
                        )}
                    </div>
                  )}

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                  {displayedItems.map((item) => {
                    const key = logsManager.getItemKey(item);
                    const log = logsManager.logs[key];

                    return (
                      <MediaCard
                        key={key}
                        item={item}
                        log={log}
                        isNowPlaying={
                          item.media_type === "movie" &&
                          explore.nowPlayingIds.has(item.id)
                        }
                        onSelect={handleSelectItem}
                        onToggleCompleted={handleCardToggleCompleted}
                        onToggleWatchlist={handleCardToggleWatchlist}
                      />
                    );
                  })}
                </div>
              </>
            )}

            {((explore.isFetchingMore &&
              explore.exploreMode !== "personalized") ||
              (recommendations.isFetchingMore &&
                explore.exploreMode === "personalized")) && (
              <div className="text-center py-6 text-muted-foreground text-xs animate-pulse">
                {t.common.loadingMore}
              </div>
            )}

            {activeTab === "explore" &&
              explore.exploreMode === "personalized" &&
              !recommendations.isLoading &&
              !recommendations.hasMore &&
              displayedItems.length > 0 && (
                <div className="text-center py-8 text-muted-foreground text-xs font-medium">
                  {t.page.seenAllPersonalized}
                </div>
              )}
          </section>
        )}

        {activeTab !== "explore" && activeTab !== "settings" && (
          <footer className="pt-8 mt-8 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-card border border-border hover:border-border/80 transition-all opacity-90 hover:opacity-100"
            >
              <Image
                src="/tmdb-logo.svg"
                alt="TMDB Logo"
                width={60}
                height={14}
                unoptimized
                className="h-3.5 w-auto object-contain flex-shrink-0"
              />
              <span className="text-[11px] leading-snug">
                This product uses the TMDB API but is not endorsed or certified
                by TMDB.
              </span>
            </a>

            <button
              type="button"
              onClick={() => setIsPrivacyModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-accent-text transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.common.privacyLabel}</span>
            </button>
          </footer>
        )}
      </div>
    </main>
    </LanguageProvider>
  );
}
