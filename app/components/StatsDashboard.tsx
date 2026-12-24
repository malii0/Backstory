"use client";

import React, { useEffect, useMemo, useState, useRef } from "react";
import Image from "next/image";
import { LogMetadata, MediaItem } from "@/lib/types";
import { getEffectiveWatchCount } from "@/lib/utils";
import { STATS_TIER_THRESHOLDS, getTmdbGenreName } from "@/lib/constants";
import AIRecommendationsSection from "@/app/components/AIRecommendationsSection";
import { useI18n } from "@/lib/i18n";
import { useDialog } from "@/hooks/useDialog";
import { onActivateKey } from "@/lib/a11y";
import type { ObserveLocalizationFn } from "@/hooks/useLocalizedMedia";
import {
  Star,
  Film,
  SlidersHorizontal,
  RotateCcw,
  X,
  ChevronRight,
} from "lucide-react";

interface StatsDashboardProps {
  logs: Record<string, LogMetadata>;
  localizeItem?: (item: MediaItem) => MediaItem;
  onObserveElement?: ObserveLocalizationFn;
  onOpenRatingManager?: () => void;
  onSelectItem?: (item: MediaItem) => void;
  onToggleCompleted: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  userId: string | undefined;
  isAuthenticated: boolean;
  isSupabaseConfigured: boolean;
  onLoginClick?: () => void;
}

type DrilldownFilter =
  | { type: "rating"; value: number }
  | { type: "genre"; id: number; name: string };

const UNKNOWN_GENRE_ID = -1;

function StatsHighlightCard({
  item,
  title,
  rating,
  watchCount,
  isRewatchLead,
  subtitle,
  onSelect,
  onObserveElement,
}: {
  item: MediaItem;
  title: string;
  rating: number;
  watchCount: number;
  isRewatchLead: boolean;
  subtitle: string;
  onSelect: () => void;
  onObserveElement?: ObserveLocalizationFn;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const mediaType = item.media_type === "tv" ? "tv" : "movie";

  useEffect(() => {
    if (!onObserveElement || !cardRef.current) return;
    return onObserveElement(cardRef.current, { mediaType, id: item.id });
  }, [onObserveElement, mediaType, item.id]);

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={onActivateKey(onSelect)}
      className="motion-card bg-card/60 border border-border/80 hover:border-border rounded-2xl p-2 relative group flex flex-col cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <div className="w-full aspect-[2/3] relative rounded-xl overflow-hidden mb-2 bg-muted">
        {item.poster_path ? (
          <Image
            src={`https://image.tmdb.org/t/p/w185${item.poster_path}`}
            alt={title}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 16vw"
            className="object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
            <Film className="w-6 h-6" />
          </div>
        )}

        {isRewatchLead && (
          <span className="absolute top-1.5 left-1.5 bg-background/90 backdrop-blur-md text-accent-text text-[10px] font-black px-1.5 py-0.5 rounded-md border border-accent/40 flex items-center gap-0.5 shadow-md tabular-nums">
            <RotateCcw className="w-2.5 h-2.5" />
            {watchCount}x
          </span>
        )}

        {rating > 0 && (
          <span className="absolute top-1.5 right-1.5 bg-background/90 backdrop-blur-md text-accent-text text-[10px] font-black px-1.5 py-0.5 rounded-md border border-accent/40 flex items-center gap-0.5 shadow-md tabular-nums">
            <Star className="w-2.5 h-2.5 fill-accent text-accent" />
            {rating}
          </span>
        )}
      </div>

      <p className="text-xs font-semibold text-foreground group-hover:text-accent-text transition-colors line-clamp-1">
        {title}
      </p>
      <p className="text-[10px] text-muted-foreground line-clamp-1 mt-0.5">
        {subtitle}
      </p>
    </div>
  );
}

function StatsDrilldownRow({
  item,
  title,
  year,
  mediaLabel,
  rating,
  onSelect,
  onObserveElement,
}: {
  item: MediaItem;
  title: string;
  year: string;
  mediaLabel: string;
  rating: number;
  onSelect: () => void;
  onObserveElement?: ObserveLocalizationFn;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const mediaType = item.media_type === "tv" ? "tv" : "movie";

  useEffect(() => {
    if (!onObserveElement || !rowRef.current) return;
    return onObserveElement(rowRef.current, { mediaType, id: item.id });
  }, [onObserveElement, mediaType, item.id]);

  return (
    <div
      ref={rowRef}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={onActivateKey(onSelect)}
      className="flex items-center gap-3 p-2 rounded-xl bg-background/60 hover:bg-muted/80 border border-border/80 cursor-pointer transition-colors group focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      {item.poster_path ? (
        <div className="w-10 h-14 relative flex-shrink-0 rounded-lg overflow-hidden">
          <Image
            src={`https://image.tmdb.org/t/p/w92${item.poster_path}`}
            alt={title}
            fill
            sizes="40px"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="w-10 h-14 bg-muted rounded-lg flex items-center justify-center text-muted-foreground flex-shrink-0">
          <Film className="w-5 h-5" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-foreground group-hover:text-accent-text transition-colors truncate">
          {title}
        </p>
        <p className="text-[10px] text-muted-foreground">
          {year || "N/A"} • {mediaLabel}
        </p>
      </div>
      {rating > 0 && (
        <span className="text-xs font-bold text-accent-text flex items-center gap-1 tabular-nums shrink-0">
          <Star className="w-3 h-3 fill-accent text-accent" />
          {rating}
        </span>
      )}
    </div>
  );
}

export default function StatsDashboard({
  logs,
  localizeItem,
  onObserveElement,
  onOpenRatingManager,
  onSelectItem,
  onToggleCompleted,
  onToggleWatchlist,
  userId,
  isAuthenticated,
}: StatsDashboardProps) {
  const { lang, t } = useI18n();
  const displayItem = (item: MediaItem) =>
    localizeItem ? localizeItem(item) : item;

  const [drilldown, setDrilldown] = useState<DrilldownFilter | null>(null);
  const drilldownRef = useRef<HTMLDivElement>(null);

  useDialog({
    isOpen: Boolean(drilldown),
    onClose: () => setDrilldown(null),
    containerRef: drilldownRef,
  });

  const stats = useMemo(() => {
    const logEntries = Object.values(logs);
    const completedLogs = logEntries.filter((l) => l.isCompleted);

    const watchlistItems = logEntries
      .filter((l) => l.isWatchlist && l.itemData)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map((l) => l.itemData)
      .filter((item): item is MediaItem => Boolean(item))
      .slice(0, 15);

    const favoriteItems = completedLogs
      .filter((l) => l.rating >= 8 && l.itemData)
      .sort((a, b) => b.rating - a.rating)
      .map((l) => l.itemData)
      .filter((item): item is MediaItem => Boolean(item))
      .slice(0, 15);

    const totalMovies = completedLogs.filter(
      (l) => l.itemData?.media_type === "movie",
    ).length;
    const totalTVs = completedLogs.filter(
      (l) => l.itemData?.media_type === "tv",
    ).length;

    const ratedLogs = completedLogs.filter((l) => l.rating > 0);
    const averageRating =
      ratedLogs.length > 0
        ? ratedLogs.reduce((acc, l) => acc + l.rating, 0) / ratedLogs.length
        : 0;

    const ratingDistribution: Record<number, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
      6: 0,
      7: 0,
      8: 0,
      9: 0,
      10: 0,
    };
    ratedLogs.forEach((l) => {
      const r = Math.round(l.rating);
      if (r >= 1 && r <= 10) {
        ratingDistribution[r] = (ratingDistribution[r] || 0) + 1;
      }
    });

    const maxRatingCount = Math.max(...Object.values(ratingDistribution), 1);

    const totalRuntimeMinutes = completedLogs.reduce((acc, l) => {
      const itemDataRecord = l.itemData as Record<string, unknown> | undefined;
      const isMovie = l.itemData?.media_type === "movie";
      const itemRuntime =
        typeof itemDataRecord?.runtime === "number"
          ? itemDataRecord.runtime
          : 0;

      const duration =
        l.runtime && l.runtime > 0
          ? l.runtime
          : itemRuntime > 0
            ? itemRuntime
            : isMovie
              ? 110
              : 45;

      const count = getEffectiveWatchCount(l);
      return acc + duration * count;
    }, 0);

    const totalHours = Math.floor(totalRuntimeMinutes / 60);
    const daysSpent = Math.floor(totalHours / 24);
    const remainingHoursInDay = totalHours % 24;

    const genreCountMap = new Map<
      number,
      { id: number; name: string; count: number }
    >();
    completedLogs.forEach((l) => {
      const seenForItem = new Set<number>();
      l.itemData?.genre_ids?.forEach((tmdbId) => {
        const genreName = getTmdbGenreName(tmdbId, lang);
        const keyId = genreName ? tmdbId : UNKNOWN_GENRE_ID;
        if (seenForItem.has(keyId)) return;
        seenForItem.add(keyId);
        const existing = genreCountMap.get(keyId);
        if (existing) {
          existing.count += 1;
        } else {
          genreCountMap.set(keyId, {
            id: keyId,
            name: genreName || t.common.other,
            count: 1,
          });
        }
      });
    });

    const totalGenreHits =
      Array.from(genreCountMap.values()).reduce((a, b) => a + b.count, 0) || 1;

    const topGenres = Array.from(genreCountMap.values())
      .map((g) => ({
        ...g,
        percentage: Math.round((g.count / totalGenreHits) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const rewatchChampion = [...completedLogs]
      .filter((l) => getEffectiveWatchCount(l) > 1 && l.itemData)
      .sort((a, b) => {
        const countDiff = getEffectiveWatchCount(b) - getEffectiveWatchCount(a);
        if (countDiff !== 0) return countDiff;
        return b.rating - a.rating;
      })[0];

    const champKey = rewatchChampion?.itemData
      ? `${rewatchChampion.itemData.media_type}_${rewatchChampion.itemData.id}`
      : null;

    const topRatedItems = [...completedLogs]
      .filter((l) => {
        if (l.rating <= 0 || !l.itemData) return false;
        const key = `${l.itemData.media_type}_${l.itemData.id}`;
        return key !== champKey;
      })
      .sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      })
      .slice(0, rewatchChampion ? 5 : 6);

    const mostFrequentRating =
      Object.entries(ratingDistribution).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      "N/A";

    return {
      completedLogs,
      watchlistItems,
      favoriteItems,
      totalMovies,
      totalTVs,
      ratedLogs,
      averageRating,
      ratingDistribution,
      maxRatingCount,
      totalHours,
      daysSpent,
      remainingHoursInDay,
      topGenres,
      rewatchChampion,
      topRatedItems,
      mostFrequentRating,
    };
  }, [logs, lang, t]);

  const drilldownItems = useMemo(() => {
    if (!drilldown) return [];
    const matching = stats.completedLogs.filter((l) => {
      if (!l.itemData) return false;
      if (drilldown.type === "rating") {
        return Math.round(l.rating) === drilldown.value;
      }
      if (drilldown.id === UNKNOWN_GENRE_ID) {
        return l.itemData.genre_ids?.some(
          (id) => !getTmdbGenreName(id, lang),
        );
      }
      return l.itemData.genre_ids?.includes(drilldown.id);
    });
    return matching.sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [drilldown, stats.completedLogs, lang]);

  const highlightCards = useMemo(() => {
    const cards: Array<{
      key: string;
      log: LogMetadata;
      item: MediaItem;
      isRewatchLead: boolean;
      watchCount: number;
    }> = [];

    if (stats.rewatchChampion?.itemData) {
      const item = stats.rewatchChampion.itemData;
      cards.push({
        key: `${item.media_type}_${item.id}`,
        log: stats.rewatchChampion,
        item,
        isRewatchLead: true,
        watchCount: getEffectiveWatchCount(stats.rewatchChampion),
      });
    }

    stats.topRatedItems.forEach((log) => {
      if (!log.itemData) return;
      const item = log.itemData;
      cards.push({
        key: `${item.media_type}_${item.id}`,
        log,
        item,
        isRewatchLead: false,
        watchCount: getEffectiveWatchCount(log),
      });
    });

    return cards;
  }, [stats.rewatchChampion, stats.topRatedItems]);

  return (
    <div className="space-y-8">
      {/* Compact AI recommendations at the top (signed-in only) */}
      {isAuthenticated && (
        <AIRecommendationsSection
          watchlist={stats.watchlistItems}
          favorites={stats.favoriteItems}
          logs={logs}
          userId={userId}
          isAuthenticated={isAuthenticated}
          onSelectItem={onSelectItem}
          onToggleCompleted={onToggleCompleted}
          onToggleWatchlist={onToggleWatchlist}
        />
      )}

      {/* Watch time + summary numbers + Manage ratings action */}
      <section className="space-y-6 pb-6 border-b border-border/60">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              {t.stats.lifeSummary}
            </p>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight tabular-nums">
                {stats.daysSpent > 0
                  ? `${stats.daysSpent} ${t.stats.dayUnit(stats.daysSpent)} ${stats.remainingHoursInDay} ${t.stats.hourUnit(stats.remainingHoursInDay)}`
                  : `${stats.totalHours} ${t.stats.hourUnit(stats.totalHours)}`}
              </p>
              {stats.daysSpent > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {t.stats.totalHoursInline(stats.totalHours)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRatingManager}
            className="bg-accent/15 hover:bg-accent/25 text-accent-text border border-accent/35 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 self-start cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{t.stats.manageBtn}</span>
          </button>
        </div>

        <dl className="grid grid-cols-3 gap-4 sm:gap-8">
          <div>
            <dt className="text-xs text-muted-foreground">{t.common.movies}</dt>
            <dd className="text-2xl sm:text-3xl font-extrabold text-foreground tabular-nums mt-0.5">
              {stats.totalMovies}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{t.common.shows}</dt>
            <dd className="text-2xl sm:text-3xl font-extrabold text-foreground tabular-nums mt-0.5">
              {stats.totalTVs}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              {t.stats.avgRating}
            </dt>
            <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-2xl sm:text-3xl font-extrabold text-foreground tabular-nums">
                {stats.averageRating > 0 ? stats.averageRating.toFixed(1) : "0"}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                / 10
              </span>
              <span className="w-full sm:w-auto text-[11px] text-muted-foreground tabular-nums">
                ({t.stats.ratedCountSub(stats.ratedLogs.length)})
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* Rating distribution and top genres (clickable for drill-down) */}
      {stats.completedLogs.length < STATS_TIER_THRESHOLDS.BASIC ? (
        <div className="py-6 border-b border-border/60 space-y-1.5">
          <h3 className="text-sm font-bold text-foreground">
            {t.stats.needMoreDataTitle}
          </h3>
          <p className="text-xs text-muted-foreground max-w-md">
            {t.stats.needMoreDataBody}
          </p>
        </div>
      ) : (
        <section className="space-y-3 pb-6 border-b border-border/60">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-7 space-y-4 flex flex-col justify-between">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  {t.stats.ratingDistTitle}
                </h3>
                <span className="text-[11px] text-muted-foreground">
                  {t.stats.scaleLabel}
                </span>
              </div>

              <div className="h-40 flex items-end justify-between gap-1.5 pt-2">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((star) => {
                  const count = stats.ratingDistribution[star] || 0;
                  const heightPercent =
                    count > 0
                      ? Math.max((count / stats.maxRatingCount) * 82, 12)
                      : 0;
                  const isActive =
                    drilldown?.type === "rating" && drilldown.value === star;

                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={count === 0}
                      onClick={() =>
                        count > 0 && setDrilldown({ type: "rating", value: star })
                      }
                      aria-label={t.stats.ratingBarAria(star, count)}
                      className={`flex-1 flex flex-col items-center gap-1.5 h-full justify-end rounded-lg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none group ${
                        count > 0 ? "cursor-pointer" : "cursor-default"
                      }`}
                    >
                      <div className="w-full flex-1 flex flex-col items-center justify-end gap-1 border-b border-border/80 pb-1.5">
                        {count > 0 && (
                          <>
                            <span className="text-[10px] font-semibold text-muted-foreground group-hover:text-foreground tabular-nums leading-none transition-colors">
                              {count}
                            </span>
                            <div
                              style={{ height: `${heightPercent}%` }}
                              className={`w-full rounded-t-md transition-opacity duration-200 ${
                                isActive
                                  ? "bg-accent ring-2 ring-accent/50"
                                  : star >= 8
                                    ? "bg-accent group-hover:opacity-85"
                                    : star >= 5
                                      ? "bg-accent/70 group-hover:bg-accent/90"
                                      : "bg-muted-foreground/45 group-hover:bg-muted-foreground/70"
                              }`}
                            />
                          </>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-medium tabular-nums transition-colors ${
                          isActive
                            ? "text-accent-text font-bold"
                            : "text-muted-foreground group-hover:text-foreground"
                        }`}
                      >
                        {star}
                      </span>
                    </button>
                  );
                })}
              </div>

              {stats.ratedLogs.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t.stats.mostFrequentPrefix}{" "}
                  <span className="text-accent-text font-bold">
                    {stats.mostFrequentRating}
                  </span>
                  {t.stats.mostFrequentSuffix.startsWith(".") ? "" : " "}
                  {t.stats.mostFrequentSuffix}
                </p>
              )}
            </div>

            <div className="md:col-span-5 space-y-4">
              <h3 className="text-sm font-bold text-foreground">
                {t.stats.topGenresTitle}
              </h3>

              {stats.topGenres.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  {t.stats.noGenresYet}
                </p>
              ) : (
                <div className="space-y-2">
                  {stats.topGenres.map((g) => {
                    const isActive =
                      drilldown?.type === "genre" && drilldown.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setDrilldown({
                            type: "genre",
                            id: g.id,
                            name: g.name,
                          })
                        }
                        aria-label={t.stats.genreRowAria(g.name, g.count)}
                        className={`w-full text-left p-2 -mx-2 rounded-xl space-y-1.5 transition-colors cursor-pointer group focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                          isActive
                            ? "bg-accent/10"
                            : "hover:bg-card/80"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-foreground font-medium group-hover:text-accent-text transition-colors truncate">
                            {g.name}
                          </span>
                          <span className="text-muted-foreground tabular-nums inline-flex items-center gap-1 shrink-0">
                            {t.stats.genreCountPct(g.count, g.percentage)}
                            <ChevronRight className="w-3 h-3 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-transform" />
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            style={{ width: `${g.percentage}%` }}
                            className="h-full bg-accent rounded-full"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground/80">
            {t.stats.drilldownHint}
          </p>
        </section>
      )}

      {/* Unified Highlights section: Most rewatched + Top rated in one coherent grid */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          {t.stats.highlightsTitle}
        </h3>

        {highlightCards.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">
            {t.stats.noRatedYet}
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {highlightCards.map((entry) => {
              const item = displayItem(entry.item);
              const title = item.title || item.name || t.common.untitled;
              return (
                <StatsHighlightCard
                  key={entry.key}
                  item={item}
                  title={title}
                  rating={entry.log.rating}
                  watchCount={entry.watchCount}
                  isRewatchLead={entry.isRewatchLead}
                  subtitle={
                    entry.isRewatchLead
                      ? t.stats.rewatchChampion
                      : t.stats.topRatedTitle
                  }
                  onSelect={() => onSelectItem?.(item)}
                  onObserveElement={onObserveElement}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Rating / Genre Drill-down Modal */}
      {drilldown && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrilldown(null);
          }}
          className="motion-backdrop fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            ref={drilldownRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="stats-drilldown-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="motion-modal bg-card border border-border rounded-3xl p-5 sm:p-6 max-w-lg w-full max-h-[82dvh] flex flex-col gap-4 shadow-2xl relative outline-none"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <h3
                id="stats-drilldown-title"
                className="text-base font-extrabold text-foreground truncate"
              >
                {drilldown.type === "rating"
                  ? t.stats.drilldownRatingTitle(
                      drilldown.value,
                      drilldownItems.length,
                    )
                  : t.stats.drilldownGenreTitle(
                      drilldown.name,
                      drilldownItems.length,
                    )}
              </h3>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                aria-label={t.common.close}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-full bg-muted border border-border cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain flex-1 space-y-2 pr-1">
              {drilldownItems.map((log) => {
                const item = displayItem(log.itemData!);
                const title = item.title || item.name || t.common.untitled;
                const year = (
                  item.release_date ||
                  item.first_air_date ||
                  ""
                ).split("-")[0];
                return (
                  <StatsDrilldownRow
                    key={`${item.media_type}_${item.id}`}
                    item={item}
                    title={title}
                    year={year}
                    mediaLabel={
                      item.media_type === "tv" ? t.common.tv : t.common.movie
                    }
                    rating={log.rating}
                    onSelect={() => {
                      setDrilldown(null);
                      onSelectItem?.(item);
                    }}
                    onObserveElement={onObserveElement}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
