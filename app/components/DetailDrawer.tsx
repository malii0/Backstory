"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import {
  X,
  Star,
  Eye,
  Bookmark,
  Layers,
  ExternalLink,
  Film,
  Play,
  Plus,
  Minus,
  RotateCcw,
  Globe,
  Tv,
  Clock,
  User,
  Clapperboard,
  Loader2,
  Users,
  AlertCircle,
  RefreshCw,
  ChevronDown,
} from "lucide-react";
import { MediaItem, MediaDetail, LogMetadata, Collection } from "@/lib/types";
import { getEffectiveWatchCount } from "@/lib/utils";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import { useDialog } from "@/hooks/useDialog";
import { onActivateKey } from "@/lib/a11y";
import { useI18n } from "@/lib/i18n";
import { type WatchRegionCode, getWatchRegionName } from "@/lib/region";
import { filterAndSortPersonCredits } from "@/lib/filmography";
import HorizontalScrollRow from "./HorizontalScrollRow";

interface DetailDrawerProps {
  selectedItem: MediaItem;
  detailData: MediaDetail | null;
  isDetailLoading: boolean;
  detailError: string | null;
  currentLog?: LogMetadata;
  watchRegion?: WatchRegionCode;
  onClose: () => void;
  onGenreSelect?: (genreId: number, mediaType: "movie" | "tv") => void;
  onSelectItem?: (item: MediaItem) => void;
  onToggleCompleted?: () => void;
  onToggleWatchlist?: () => void;
  onUpdateRating?: (rating: number) => void;
  onUpdateWatchCount?: (count: number) => void;
  onRetry?: () => void;
}

interface WatchProviderInfo {
  provider_id: number;
  provider_name: string;
  logo_path: string;
}

let activeDetailDrawerCount = 0;

export default function DetailDrawer({
  selectedItem,
  detailData,
  isDetailLoading,
  detailError,
  currentLog,
  watchRegion = "TR",
  onClose,
  onGenreSelect,
  onSelectItem,
  onToggleCompleted,
  onToggleWatchlist,
  onUpdateRating,
  onUpdateWatchCount,
  onRetry,
}: DetailDrawerProps) {
  const { lang, t, tmdbLang } = useI18n();
  const [showTrailer, setShowTrailer] = useState(false);
  const [collectionData, setCollectionData] = useState<Collection | null>(null);
  const [canClose, setCanClose] = useState(false);

  const [isSimilarOpen, setIsSimilarOpen] = useState(false);
  const [similarCache, setSimilarCache] = useState<Record<string, MediaItem[]>>(
    {},
  );
  const [isSimilarLoading, setIsSimilarLoading] = useState(false);

  const [activePerson, setActivePerson] = useState<{
    id: number;
    name: string;
    job: "Director" | "Creator" | "Actor";
  } | null>(null);
  const [filmography, setFilmography] = useState<MediaItem[]>([]);
  const [isFilmographyLoading, setIsFilmographyLoading] = useState(false);
  const [filmographyLimit, setFilmographyLimit] = useState(15);

  const [touchRating, setTouchRating] = useState<number | null>(null);
  const isTouchDraggingRef = useRef(false);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const starContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = starContainerRef.current;
    if (!el) return;

    const handleNativeTouchMove = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      e.preventDefault();
      isTouchDraggingRef.current = true;
      const rect = el.getBoundingClientRect();
      const x = e.touches[0].clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, x / rect.width));
      const calculatedRating = Math.max(1, Math.ceil(ratio * 10));
      setTouchRating(calculatedRating);
    };

    el.addEventListener("touchmove", handleNativeTouchMove, { passive: false });
    return () => el.removeEventListener("touchmove", handleNativeTouchMove);
  }, []);

  const [prevSelectedItem, setPrevSelectedItem] = useState(selectedItem);
  if (selectedItem !== prevSelectedItem) {
    setPrevSelectedItem(selectedItem);
    setCanClose(false);
    setShowTrailer(false);
    setIsSimilarOpen(false);
    setIsSimilarLoading(false);
  }

  const collectionId = detailData?.belongs_to_collection?.id;

  const [prevCollectionId, setPrevCollectionId] = useState<
    number | null | undefined
  >(collectionId);
  if (collectionId !== prevCollectionId) {
    setPrevCollectionId(collectionId);
    if (!collectionId) {
      setCollectionData(null);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setCanClose(true);
    }, 250);
    return () => clearTimeout(timer);
  }, [selectedItem]);

  useEffect(() => {
    activeDetailDrawerCount += 1;
    if (window.location.hash !== "#detail") {
      window.history.pushState({ drawerOpen: true }, "", "#detail");
    }

    const handlePopState = () => {
      if (window.location.hash !== "#detail") {
        onCloseRef.current();
      }
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      activeDetailDrawerCount = Math.max(0, activeDetailDrawerCount - 1);
      window.removeEventListener("popstate", handlePopState);

      setTimeout(() => {
        if (
          activeDetailDrawerCount === 0 &&
          window.location.hash === "#detail"
        ) {
          window.history.back();
        }
      }, 0);
    };
  }, []);

  const drawerRef = useRef<HTMLDivElement>(null);
  const personDialogRef = useRef<HTMLDivElement>(null);

  useDialog({
    isOpen: true,
    onClose,
    containerRef: drawerRef,
  });

  useDialog({
    isOpen: Boolean(activePerson),
    onClose: () => {
      setActivePerson(null);
      setFilmography([]);
    },
    containerRef: personDialogRef,
  });

  const trailerKey = useMemo(() => {
    if (!detailData?.videos?.results) return null;
    const trailer = detailData.videos.results.find(
      (v) =>
        v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"),
    );
    const firstVideo = detailData.videos.results[0];
    const key = trailer
      ? trailer.key
      : firstVideo?.site === "YouTube"
        ? firstVideo.key
        : null;
    return key && /^[A-Za-z0-9_-]{6,20}$/.test(key) ? key : null;
  }, [detailData]);

  useEffect(() => {
    if (!collectionId) return;

    let isMounted = true;
    const fetchCollection = async () => {
      try {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/collection/${collectionId}&language=${tmdbLang}`,
        );
        if (res.ok && isMounted) {
          const data = await res.json();
          if (data.parts) {
            data.parts.sort((a: MediaItem, b: MediaItem) => {
              const dateA = new Date(a.release_date || 0).getTime();
              const dateB = new Date(b.release_date || 0).getTime();
              return dateA - dateB;
            });
          }
          setCollectionData(data);
        }
      } catch {}
    };

    fetchCollection();
    return () => {
      isMounted = false;
    };
  }, [collectionId, tmdbLang]);

  const itemType = selectedItem.media_type || "movie";
  const similarCacheKey = `${itemType}_${selectedItem.id}:${tmdbLang}`;
  const similarItems = similarCache[similarCacheKey];

  useEffect(() => {
    if (!isSimilarOpen || similarItems !== undefined) return;

    let isMounted = true;
    const fetchSimilar = async () => {
      setIsSimilarLoading(true);
      try {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/${itemType}/${selectedItem.id}/recommendations&language=${tmdbLang}`,
        );
        if (res.ok && isMounted) {
          const data = await res.json();
          const results: MediaItem[] = (data.results || [])
            .slice(0, 10)
            .map((item: MediaItem) => ({
              ...item,
              media_type: item.media_type || itemType,
            }));
          setSimilarCache((prev) => ({
            ...prev,
            [similarCacheKey]: results,
          }));
        } else if (isMounted) {
          setSimilarCache((prev) => ({
            ...prev,
            [similarCacheKey]: [],
          }));
        }
      } catch {
        if (isMounted) {
          setSimilarCache((prev) => ({
            ...prev,
            [similarCacheKey]: [],
          }));
        }
      } finally {
        if (isMounted) {
          setIsSimilarLoading(false);
        }
      }
    };

    void fetchSimilar();
    return () => {
      isMounted = false;
    };
  }, [isSimilarOpen, similarItems, itemType, selectedItem.id, tmdbLang, similarCacheKey]);

  useEffect(() => {
    if (!activePerson) {
      return;
    }

    let isMounted = true;
    const fetchPersonFilmography = async () => {
      setIsFilmographyLoading(true);
      setFilmographyLimit(15);
      try {
        const res = await fetchWithAuth(
          `/api/tmdb?endpoint=/person/${activePerson.id}/combined_credits&language=${tmdbLang}`,
        );
        if (res.ok && isMounted) {
          const data = await res.json();
          setFilmography(filterAndSortPersonCredits(data, activePerson.job));
        }
      } catch {
      } finally {
        if (isMounted) {
          setIsFilmographyLoading(false);
        }
      }
    };

    fetchPersonFilmography();
    return () => {
      isMounted = false;
    };
  }, [activePerson, tmdbLang]);

  const collectionOrder = useMemo(() => {
    if (!collectionData?.parts || !selectedItem) return null;
    const index = collectionData.parts.findIndex(
      (p) => p.id === selectedItem.id,
    );
    return index !== -1 ? index + 1 : null;
  }, [collectionData, selectedItem]);

  const directorObj = detailData?.credits?.crew?.find(
    (c) => c.job === "Director",
  );
  const creatorObj = detailData?.created_by?.[0];
  const castList = detailData?.credits?.cast?.slice(0, 12) || [];

  const handleStarClick = (targetRating: number) => {
    if (!onUpdateRating) return;
    if ((currentLog?.rating || 0) === targetRating) {
      onUpdateRating(0);
    } else {
      onUpdateRating(targetRating);
    }
  };

  const handleTouchStart = () => {
    isTouchDraggingRef.current = false;
  };

  const handleTouchEnd = () => {
    if (!onUpdateRating) return;
    if (isTouchDraggingRef.current && touchRating !== null) {
      if ((currentLog?.rating || 0) === touchRating) {
        onUpdateRating(0);
      } else {
        onUpdateRating(touchRating);
      }
    }
    setTouchRating(null);
    isTouchDraggingRef.current = false;
  };

  const title =
    detailData?.title ||
    detailData?.name ||
    selectedItem.title ||
    selectedItem.name ||
    t.detail.defaultTitle;
  const overview = detailData?.overview || selectedItem.overview;
  const posterPath = detailData?.poster_path || selectedItem.poster_path;
  const releaseYear = (
    selectedItem.release_date ||
    selectedItem.first_air_date ||
    ""
  ).split("-")[0];
  const imdbId = detailData?.imdb_id || detailData?.external_ids?.imdb_id;
  const currentWatchCount = getEffectiveWatchCount(currentLog);
  const watchProviders = detailData?.["watch/providers"]?.results?.[watchRegion];

  const activeDisplayRating =
    touchRating !== null ? touchRating : currentLog?.rating || 0;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose) onClose();
      }}
      className="motion-backdrop fixed inset-0 m-0 z-50 h-dvh md:h-auto bg-background md:bg-slate-950/50 md:dark:bg-black/80 md:backdrop-blur-md flex justify-center md:items-center p-0 md:p-6 overflow-hidden overscroll-none"
    >
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 -bottom-24 bg-background md:hidden pointer-events-none"
      />
      {activePerson && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) {
              setActivePerson(null);
              setFilmography([]);
            }
          }}
          className="motion-backdrop fixed inset-0 z-60 bg-slate-950/50 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            ref={personDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t.detail.filmographyAria}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="motion-modal bg-card border border-border rounded-3xl p-6 max-w-lg w-full space-y-4 max-h-[80dvh] flex flex-col shadow-2xl relative outline-none"
          >
            <button
              type="button"
              onClick={() => {
                setActivePerson(null);
                setFilmography([]);
              }}
              aria-label={t.common.close}
              className="absolute top-4 right-4 text-muted-foreground hover:text-foreground p-1 rounded-full bg-muted border border-border cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 border-b border-border pb-3">
              <div className="p-2.5 rounded-xl bg-accent/15 text-accent-text border border-accent/25">
                <Clapperboard className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-accent-text">
                  {activePerson.job === "Director"
                    ? t.detail.directorFilmography
                    : activePerson.job === "Creator"
                      ? t.detail.creatorWorks
                      : t.detail.actorOtherWorks}
                </p>
                <h3 className="text-lg font-extrabold text-foreground">
                  {activePerson.name}
                </h3>
              </div>
            </div>

            {isFilmographyLoading ? (
              <div className="py-12 flex flex-col items-center justify-center space-y-2 text-muted-foreground text-xs">
                <Loader2 className="w-6 h-6 animate-spin text-accent" />
                <span>{t.detail.loadingFilmography}</span>
              </div>
            ) : filmography.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">
                {t.detail.noOtherWorks}
              </p>
            ) : (
              <div className="overflow-y-auto overscroll-contain flex-1 space-y-2 pr-1">
                {filmography.slice(0, filmographyLimit).map((item) => {
                  const mType = item.media_type || "movie";
                  const key = `${mType}_${item.id}`;
                  return (
                    <div
                      key={key}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (onSelectItem) onSelectItem(item);
                        setActivePerson(null);
                        setFilmography([]);
                      }}
                      onKeyDown={onActivateKey(() => {
                        if (onSelectItem) onSelectItem(item);
                        setActivePerson(null);
                        setFilmography([]);
                      })}
                      className="flex items-center gap-3 p-2 rounded-xl bg-background/60 hover:bg-muted/80 border border-border/80 cursor-pointer transition-all group focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                    >
                      {item.poster_path ? (
                        <div className="w-10 h-14 relative flex-shrink-0">
                          <Image
                            src={`https://image.tmdb.org/t/p/w92${item.poster_path}`}
                            alt={item.title || item.name || t.common.poster}
                            fill
                            sizes="40px"
                            className="object-cover rounded-lg"
                          />
                        </div>
                      ) : (
                        <div className="w-10 h-14 bg-muted rounded-lg flex items-center justify-center text-muted-foreground flex-shrink-0">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-foreground group-hover:text-accent-text transition-colors truncate">
                          {item.title || item.name}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {(
                            item.release_date ||
                            item.first_air_date ||
                            ""
                          ).split("-")[0] || "N/A"}{" "}
                          • {mType === "tv" ? t.common.tv : t.common.movie}
                        </p>
                      </div>
                      {item.vote_average && item.vote_average > 0 ? (
                        <span className="text-xs font-bold text-accent-text flex items-center gap-1">
                          <Star className="w-3 h-3 fill-accent text-accent" />
                          {item.vote_average.toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                  );
                })}

                {filmography.length > filmographyLimit && (
                  <button
                    type="button"
                    onClick={() => setFilmographyLimit((prev) => prev + 20)}
                    className="w-full py-2.5 mt-2 bg-muted/60 hover:bg-muted text-accent-text border border-border/60 rounded-xl text-xs font-semibold transition-all text-center cursor-pointer"
                  >
                    {t.detail.showMoreWorks(
                      filmography.length - filmographyLimit,
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-drawer-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="motion-modal relative z-10 w-full max-w-full md:max-w-2xl h-full md:h-auto md:max-h-[90dvh] bg-background border-0 md:border border-border/80 rounded-none md:rounded-3xl shadow-2xl flex flex-col overflow-hidden outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] md:top-4 md:right-4 text-muted-foreground hover:text-foreground bg-card/80 hover:bg-card p-2 rounded-full border border-border transition-colors z-20 backdrop-blur-md cursor-pointer"
          title={t.detail.closeEscTitle}
          aria-label={t.common.close}
        >
          <X className="w-4 h-4" />
        </button>

        <div className="overflow-y-auto overscroll-contain flex-1 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] pl-[calc(1.5rem+env(safe-area-inset-left))] pr-[calc(1.5rem+env(safe-area-inset-right))] md:p-6 space-y-5">
          {detailError && (
            <div className="p-3 bg-red-500/10 border border-red-500/25 rounded-2xl flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-400">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{detailError}</span>
              </div>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 rounded-lg text-[11px] font-bold text-red-800 dark:text-red-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> {t.common.retry}
                </button>
              )}
            </div>
          )}

          {isDetailLoading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              <span>{t.detail.loading}</span>
            </div>
          )}

          {/* Header: Poster + Metadata + Scrollable Overview */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start pr-8">
            <div className="md:col-span-7 flex gap-3.5 items-start">
              {posterPath ? (
                <div className="w-28 h-40 relative rounded-2xl shadow-lg border border-border flex-shrink-0 overflow-hidden">
                  <Image
                    src={`https://image.tmdb.org/t/p/w342${posterPath}`}
                    alt={title}
                    fill
                    sizes="112px"
                    className="object-cover"
                  />
                </div>
              ) : (
                <div className="w-28 h-40 bg-muted rounded-2xl flex items-center justify-center text-muted-foreground border border-border flex-shrink-0">
                  <Film className="w-10 h-10" />
                </div>
              )}

              <div className="flex-1 space-y-2 pt-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="bg-accent/15 text-accent-text border border-accent/35 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider">
                    {selectedItem.media_type === "tv"
                      ? t.common.tv
                      : t.common.movie}
                  </span>
                  {releaseYear && (
                    <span className="bg-card text-foreground border border-border text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums">
                      {releaseYear}
                    </span>
                  )}
                  {imdbId && (
                    <a
                      href={`https://www.imdb.com/title/${imdbId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-card hover:bg-muted text-foreground border border-border text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 transition-colors"
                    >
                      IMDb <ExternalLink className="w-2.5 h-2.5 text-muted-foreground" />
                    </a>
                  )}
                </div>

                <h2
                  id="detail-drawer-title"
                  title={title}
                  className="text-lg md:text-xl font-extrabold text-foreground leading-snug break-words"
                >
                  {title}
                </h2>

                {selectedItem.media_type === "movie" && directorObj && (
                  <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <User className="w-3.5 h-3.5 flex-shrink-0" />{" "}
                      {t.detail.director}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePerson({
                          id: directorObj.id,
                          name: directorObj.name,
                          job: "Director",
                        })
                      }
                      title={directorObj.name}
                      className="text-accent-text font-semibold hover:underline transition-all text-left break-words cursor-pointer"
                    >
                      {directorObj.name}
                    </button>
                  </p>
                )}
                {selectedItem.media_type === "tv" && creatorObj && (
                  <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <User className="w-3.5 h-3.5 flex-shrink-0" />{" "}
                      {t.detail.creator}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePerson({
                          id: creatorObj.id,
                          name: creatorObj.name,
                          job: "Creator",
                        })
                      }
                      title={creatorObj.name}
                      className="text-accent-text font-semibold hover:underline transition-all text-left break-words cursor-pointer"
                    >
                      {creatorObj.name}
                    </button>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="flex items-center gap-1 text-accent-text text-[11px] font-bold bg-card border border-border px-2 py-0.5 rounded-lg tabular-nums">
                    <Star className="w-3 h-3 fill-accent text-accent" />
                    {selectedItem.vote_average?.toFixed(1) || "N/A"}
                  </span>

                  {selectedItem.media_type === "tv" &&
                    detailData?.number_of_seasons && (
                      <div className="flex items-center gap-1 bg-card border border-border px-2 py-0.5 rounded-lg text-[11px] text-foreground font-medium">
                        <Tv className="w-3 h-3 text-muted-foreground" />
                        <span>
                          {detailData.number_of_seasons} {t.common.seasonsShort}
                        </span>
                        {detailData.number_of_episodes && (
                          <span className="text-muted-foreground">
                            • {detailData.number_of_episodes}{" "}
                            {t.common.episodesShort}
                          </span>
                        )}
                      </div>
                    )}

                  {detailData?.runtime ? (
                    <div className="flex items-center gap-1 bg-card border border-border px-2 py-0.5 rounded-lg text-[11px] text-muted-foreground">
                      <Clock className="w-3 h-3 text-muted-foreground" />
                      <span>
                        {detailData.runtime} {t.common.minutesShort}
                      </span>
                    </div>
                  ) : null}
                </div>

                {detailData?.genres && detailData.genres.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {detailData.genres.map((genre) => (
                      <button
                        type="button"
                        key={genre.id}
                        onClick={() =>
                          onGenreSelect &&
                          onGenreSelect(genre.id, selectedItem.media_type)
                        }
                        className="bg-card hover:bg-muted text-muted-foreground hover:text-foreground border border-border text-[10px] font-medium px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                      >
                        {genre.name}
                      </button>
                    ))}
                  </div>
                )}

                {trailerKey && (
                  <button
                    type="button"
                    onClick={() => setShowTrailer(!showTrailer)}
                    className="inline-flex items-center gap-1.5 bg-red-600/15 hover:bg-red-600/25 text-red-700 dark:text-red-400 border border-red-600/30 dark:border-red-500/30 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all mt-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    {showTrailer ? t.detail.closeTrailer : t.detail.watchTrailer}
                  </button>
                )}
              </div>
            </div>

            <div className="md:col-span-5 flex flex-col max-h-40 md:border-l md:border-border/60 md:pl-4">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1 flex-shrink-0">
                {t.detail.overviewHeading}
              </h3>
              <div className="overflow-y-auto overscroll-contain flex-1 pr-1">
                <p className="text-xs text-foreground leading-relaxed">
                  {overview || t.detail.noOverview}
                </p>
              </div>
            </div>
          </div>

          {/* Primary Actions & Rating directly under header */}
          <div className="border-t border-border/60 pt-4 pb-1 space-y-3.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleCompleted}
                className={`motion-press flex-1 min-w-0 py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                  currentLog?.isCompleted
                    ? "bg-emerald-500/15 border-emerald-600/40 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                    : "bg-card border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Eye className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {currentLog?.isCompleted
                    ? t.common.watched
                    : t.common.markWatched}
                </span>
              </button>

              {currentLog?.isCompleted && onUpdateWatchCount && (
                <div
                  className="inline-flex items-center gap-0.5 bg-card border border-border rounded-xl px-1 py-1 shrink-0"
                  title={t.detail.watchCountLabel}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateWatchCount(Math.max(1, currentWatchCount - 1))
                    }
                    aria-label={t.detail.decreaseWatchCountAria}
                    className="p-1.5 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    disabled={currentWatchCount <= 1}
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="inline-flex items-center gap-0.5 text-xs font-bold text-foreground px-1 tabular-nums">
                    <RotateCcw className="w-3 h-3 text-accent" />
                    {currentWatchCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateWatchCount(currentWatchCount + 1)}
                    aria-label={t.detail.increaseWatchCountAria}
                    className="p-1.5 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onToggleWatchlist}
                className={`motion-press flex-1 min-w-0 py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                  currentLog?.isWatchlist
                    ? "bg-accent/15 border-accent/40 text-accent-text"
                    : "bg-card border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Bookmark className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {currentLog?.isWatchlist
                    ? t.common.inWatchlist
                    : t.common.addToWatchlist}
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  {t.detail.yourRating}
                </span>
                <span className="text-xs font-bold text-accent-text tabular-nums">
                  {activeDisplayRating > 0
                    ? `${activeDisplayRating} / 10`
                    : t.common.noRating}
                </span>
              </div>

              <div
                ref={starContainerRef}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="flex items-center justify-between py-1.5 px-0.5 select-none"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => handleStarClick(star)}
                    className="p-1 transition-transform active:scale-125 rounded cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                    title={t.detail.ratingTitle(star)}
                    aria-label={t.detail.ratingAria(star)}
                    aria-pressed={(currentLog?.rating || 0) === star}
                  >
                    <Star
                      className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors ${
                        activeDisplayRating >= star
                          ? "text-accent fill-accent"
                          : "text-slate-300 dark:text-zinc-700"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {showTrailer && trailerKey && (
            <div className="relative aspect-video w-full rounded-2xl overflow-hidden border border-border shadow-xl bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&rel=0`}
                title={t.detail.trailerTitle}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}

          {watchProviders && (
            <div className="pt-4 border-t border-border/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-accent" />
                  {t.detail.whereToWatch(getWatchRegionName(watchRegion, lang))}
                </h3>
                {watchProviders.link && (
                  <a
                    href={watchProviders.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-accent-text hover:underline"
                  >
                    {t.detail.seeAllOptions}
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {watchProviders.flatrate?.map((p: WatchProviderInfo) => (
                  <div
                    key={p.provider_id}
                    className="flex items-center gap-2 bg-card border border-border px-2.5 py-1.5 rounded-xl text-xs font-medium text-foreground"
                  >
                    <div className="w-5 h-5 relative rounded-md overflow-hidden flex-shrink-0">
                      <Image
                        src={`https://image.tmdb.org/t/p/w92${p.logo_path}`}
                        alt={p.provider_name}
                        fill
                        sizes="20px"
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                    <span>{p.provider_name}</span>
                  </div>
                ))}
                {!watchProviders.flatrate && (
                  <p className="text-xs text-muted-foreground">
                    {t.detail.noFlatrate}
                  </p>
                )}
              </div>

              <p className="text-[11px] text-muted-foreground">
                {t.detail.dataSourceJustWatch}
              </p>
            </div>
          )}

          {castList.length > 0 && (
            <div className="pt-4 border-t border-border/60 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-accent" />
                {t.detail.castHeading}
              </h3>
              <HorizontalScrollRow scrollClassName="flex gap-3 pb-1">
                {castList.map((actor) => (
                  <div
                    key={actor.id}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setActivePerson({
                        id: actor.id,
                        name: actor.name,
                        job: "Actor",
                      })
                    }
                    onKeyDown={onActivateKey(() =>
                      setActivePerson({
                        id: actor.id,
                        name: actor.name,
                        job: "Actor",
                      }),
                    )}
                    className="flex-shrink-0 w-20 text-center cursor-pointer group rounded-2xl focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    {actor.profile_path ? (
                      <div className="w-20 h-24 relative mb-1.5 rounded-2xl overflow-hidden border border-border group-hover:border-accent/50 transition-colors">
                        <Image
                          src={`https://image.tmdb.org/t/p/w185${actor.profile_path}`}
                          alt={actor.name}
                          fill
                          sizes="80px"
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-20 h-24 bg-muted rounded-2xl mb-1.5 border border-border flex items-center justify-center text-muted-foreground group-hover:border-accent/50 transition-colors">
                        <User className="w-8 h-8" />
                      </div>
                    )}
                    <p className="text-[11px] font-bold text-foreground line-clamp-1 group-hover:text-accent-text transition-colors">
                      {actor.name}
                    </p>
                    <p className="text-[10px] text-muted-foreground line-clamp-1">
                      {actor.character}
                    </p>
                  </div>
                ))}
              </HorizontalScrollRow>
            </div>
          )}

          {collectionData && (
            <div className="pt-4 border-t border-border/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Layers className="w-3.5 h-3.5 text-accent" />
                  <span>{collectionData.name}</span>
                </h3>
                {collectionOrder && (
                  <span className="bg-accent/15 text-accent-text text-[10px] font-bold px-2 py-0.5 rounded-full border border-accent/30 flex-shrink-0">
                    {t.detail.collectionOrder(collectionOrder)}
                  </span>
                )}
              </div>

              <HorizontalScrollRow scrollClassName="flex gap-3 pb-1">
                {collectionData.parts?.map((part) => {
                  const isCurrent = part.id === selectedItem.id;
                  const partYear = (part.release_date || "").split("-")[0];
                  return (
                    <div
                      key={part.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (onSelectItem)
                          onSelectItem({ ...part, media_type: "movie" });
                      }}
                      onKeyDown={onActivateKey(() => {
                        if (onSelectItem)
                          onSelectItem({ ...part, media_type: "movie" });
                      })}
                      className="flex-shrink-0 w-24 cursor-pointer group focus-visible:outline-none"
                    >
                      <div
                        className={`w-24 h-36 relative rounded-xl overflow-hidden mb-1.5 border transition-all group-focus-visible:ring-2 group-focus-visible:ring-accent ${
                          isCurrent
                            ? "border-accent ring-2 ring-accent"
                            : "border-border group-hover:border-accent/50"
                        }`}
                      >
                        {part.poster_path ? (
                          <Image
                            src={`https://image.tmdb.org/t/p/w185${part.poster_path}`}
                            alt={part.title || t.common.poster}
                            fill
                            sizes="96px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-muted flex items-center justify-center text-muted-foreground">
                            <Film className="w-6 h-6" />
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-foreground line-clamp-2 leading-tight group-hover:text-accent-text transition-colors">
                        {part.title}
                      </p>
                      {partYear && (
                        <p className="text-[10px] text-muted-foreground tabular-nums mt-0.5">
                          {partYear}
                        </p>
                      )}
                    </div>
                  );
                })}
              </HorizontalScrollRow>
            </div>
          )}

          {/* Collapsible Similar Titles (fetched only when expanded) */}
          <div className="pt-4 border-t border-border/60 space-y-3">
            <button
              type="button"
              onClick={() => setIsSimilarOpen((prev) => !prev)}
              aria-expanded={isSimilarOpen}
              className="w-full flex items-center justify-between text-left group cursor-pointer"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground group-hover:text-foreground transition-colors">
                {t.detail.similarHeading}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                  isSimilarOpen ? "rotate-180 text-accent-text" : ""
                }`}
              />
            </button>

            {isSimilarOpen && (
              <div>
                {isSimilarLoading ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                    <span>{t.detail.similarLoading}</span>
                  </div>
                ) : !similarItems || similarItems.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2">
                    {t.detail.similarEmpty}
                  </p>
                ) : (
                  <HorizontalScrollRow scrollClassName="flex gap-3 pb-1">
                    {similarItems.map((rec) => {
                      const rType =
                        rec.media_type || selectedItem.media_type || "movie";
                      const key = `${rType}_${rec.id}`;
                      const recYear = (
                        rec.release_date ||
                        rec.first_air_date ||
                        ""
                      ).split("-")[0];
                      return (
                        <div
                          key={key}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (onSelectItem) onSelectItem(rec);
                          }}
                          onKeyDown={onActivateKey(() => {
                            if (onSelectItem) onSelectItem(rec);
                          })}
                          className="flex-shrink-0 w-24 cursor-pointer group focus-visible:outline-none"
                        >
                          <div className="w-24 h-36 relative rounded-xl overflow-hidden mb-1.5 border border-border group-hover:border-accent/50 group-focus-visible:ring-2 group-focus-visible:ring-accent transition-all">
                            {rec.poster_path ? (
                              <Image
                                src={`https://image.tmdb.org/t/p/w185${rec.poster_path}`}
                                alt={
                                  rec.title ||
                                  rec.name ||
                                  t.detail.recommendationAlt
                                }
                                fill
                                sizes="96px"
                                className="object-cover"
                              />
                            ) : (
                              <div className="w-full h-full bg-muted flex items-center justify-center text-muted-foreground">
                                <Film className="w-6 h-6" />
                              </div>
                            )}
                          </div>
                          <p className="text-[11px] font-semibold text-foreground line-clamp-2 leading-tight group-hover:text-accent-text transition-colors">
                            {rec.title || rec.name}
                          </p>
                          {recYear && (
                            <p className="text-[10px] text-muted-foreground tabular-nums mt-0.5">
                              {recYear}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </HorizontalScrollRow>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
