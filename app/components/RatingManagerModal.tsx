"use client";

import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import Image from "next/image";
import {
  X,
  Star,
  Search,
  Film,
  Trash2,
  CheckSquare,
  Square,
} from "lucide-react";
import { LogMetadata, MediaItem } from "@/lib/types";
import { useDialog } from "@/hooks/useDialog";
import { onActivateKey } from "@/lib/a11y";
import { useI18n } from "@/lib/i18n";
import type { ObserveLocalizationFn } from "@/hooks/useLocalizedMedia";

interface RatingManagerModalProps {
  isOpen: boolean;
  logs: Record<string, LogMetadata>;
  localizeItem?: (item: MediaItem) => MediaItem;
  onObserveElement?: ObserveLocalizationFn;
  onClose: () => void;
  onUpdateRating: (item: MediaItem, rating: number) => void;
  onBulkUpdateRating: (items: MediaItem[], rating: number) => void;
  onSelectItem: (item: MediaItem) => void;
}

type SortOption = "rating.desc" | "rating.asc" | "updated.desc" | "title.asc";
type RatingFilter = "all" | "rated" | "unrated";

function RatingManagerRow({
  itemKey,
  shownItem,
  title,
  releaseYear,
  rating,
  displayScore,
  isSelected,
  onToggleSelect,
  onOpenDetails,
  onHoverStar,
  onLeaveStars,
  onStarToggle,
  onClearRating,
  onObserveElement,
}: {
  itemKey: string;
  shownItem: MediaItem;
  title: string;
  releaseYear: string;
  rating: number;
  displayScore: number;
  isSelected: boolean;
  onToggleSelect: () => void;
  onOpenDetails: () => void;
  onHoverStar: (star: number) => void;
  onLeaveStars: () => void;
  onStarToggle: (star: number) => void;
  onClearRating: () => void;
  onObserveElement?: ObserveLocalizationFn;
}) {
  const { t } = useI18n();
  const rowRef = useRef<HTMLDivElement>(null);
  const mediaType = shownItem.media_type === "tv" ? "tv" : "movie";

  useEffect(() => {
    if (!onObserveElement || !rowRef.current) return;
    return onObserveElement(rowRef.current, { mediaType, id: shownItem.id });
  }, [onObserveElement, mediaType, shownItem.id]);

  return (
    <div
      ref={rowRef}
      data-item-key={itemKey}
      className={`border rounded-2xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 transition-colors group ${
        isSelected
          ? "bg-accent/10 border-accent"
          : rating > 0
            ? "bg-card/70 border-border/80 hover:border-border"
            : "bg-background/40 border-border/50 hover:border-accent/30"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 w-full">
        <button
          type="button"
          onClick={onToggleSelect}
          aria-label={t.ratingManager.selectItemAria(title)}
          aria-pressed={isSelected}
          className="text-muted-foreground hover:text-foreground p-1 flex-shrink-0 cursor-pointer"
        >
          {isSelected ? (
            <CheckSquare className="w-4 h-4 text-accent" />
          ) : (
            <Square className="w-4 h-4" />
          )}
        </button>

        <div
          role="button"
          tabIndex={0}
          onClick={onOpenDetails}
          onKeyDown={onActivateKey(onOpenDetails)}
          className="flex items-center gap-3 min-w-0 cursor-pointer flex-1 rounded-xl focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          {shownItem.poster_path ? (
            <div className="w-10 h-14 relative flex-shrink-0 rounded-xl overflow-hidden border border-border">
              <Image
                src={`https://image.tmdb.org/t/p/w92${shownItem.poster_path}`}
                alt={title}
                fill
                sizes="40px"
                className="object-cover"
              />
            </div>
          ) : (
            <div className="w-10 h-14 bg-background rounded-xl border border-border flex items-center justify-center text-muted-foreground flex-shrink-0">
              <Film className="w-5 h-5" />
            </div>
          )}

          <div className="min-w-0 space-y-0.5">
            <h4 className="text-xs font-bold text-foreground group-hover:text-accent-text transition-colors truncate">
              {title}
            </h4>
            <p className="text-[10px] text-muted-foreground flex items-center gap-1.5">
              <span className="uppercase font-bold text-accent-text">
                {shownItem.media_type === "tv" ? t.common.tv : t.common.movie}
              </span>
              {releaseYear && <span>• {releaseYear}</span>}
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-1.5 sm:gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60">
        <div
          onMouseLeave={onLeaveStars}
          className="flex items-center justify-between sm:justify-start flex-1 sm:flex-none gap-0 sm:gap-0.5 bg-background border border-border/80 px-1.5 py-1 rounded-xl min-w-0"
        >
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((star) => (
            <button
              key={star}
              type="button"
              onMouseEnter={() => onHoverStar(star)}
              onClick={() => onStarToggle(star)}
              className="p-0.5 hover:scale-110 transition-transform rounded cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              title={t.detail.ratingTitle(star)}
              aria-label={t.detail.ratingAria(star)}
              aria-pressed={rating === star}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  displayScore >= star
                    ? "text-accent fill-accent"
                    : "text-slate-300 dark:text-zinc-700"
                }`}
              />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span
            className={`text-xs font-black min-w-[2.4rem] text-right tabular-nums ${
              displayScore > 0
                ? "text-accent-text"
                : "text-muted-foreground font-normal"
            }`}
          >
            {displayScore > 0 ? `${displayScore}/10` : t.common.noRating}
          </span>

          {rating > 0 && (
            <button
              type="button"
              onClick={onClearRating}
              className="p-1 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
              title={t.ratingManager.removeRatingTitle}
              aria-label={t.ratingManager.removeRatingAria}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RatingManagerModal({
  isOpen,
  logs,
  localizeItem,
  onObserveElement,
  onClose,
  onUpdateRating,
  onBulkUpdateRating,
  onSelectItem,
}: RatingManagerModalProps) {
  const { lang, t } = useI18n();
  const displayItem = useCallback(
    (item: MediaItem) => (localizeItem ? localizeItem(item) : item),
    [localizeItem],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMediaType, setSelectedMediaType] = useState<
    "all" | "movie" | "tv"
  >("all");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("rating.desc");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [hoverRating, setHoverRating] = useState<{
    key: string;
    star: number;
  } | null>(null);

  const [frozenKeys, setFrozenKeys] = useState<string[]>([]);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  // Include watched titles even if they are also on the watchlist for a rewatch
  const validLogs = useMemo(() => {
    return Object.entries(logs).filter(
      ([, log]) => Boolean(log.itemData) && (log.isCompleted || log.rating > 0),
    );
  }, [logs]);

  const compareEntries = useCallback(
    (
      a: { key: string; log: LogMetadata; item: MediaItem },
      b: { key: string; log: LogMetadata; item: MediaItem },
      activeSort: SortOption,
    ) => {
      if (activeSort === "rating.desc") {
        if (b.log.rating === a.log.rating) {
          return (b.log.updatedAt || 0) - (a.log.updatedAt || 0);
        }
        return b.log.rating - a.log.rating;
      }
      if (activeSort === "rating.asc") {
        if (a.log.rating === b.log.rating) {
          return (b.log.updatedAt || 0) - (a.log.updatedAt || 0);
        }
        return a.log.rating - b.log.rating;
      }
      if (activeSort === "title.asc") {
        const itemA = displayItem(a.item);
        const itemB = displayItem(b.item);
        const titleA = itemA.title || itemA.name || "";
        const titleB = itemB.title || itemB.name || "";
        return titleA.localeCompare(titleB, lang);
      }
      return (b.log.updatedAt || 0) - (a.log.updatedAt || 0);
    },
    [displayItem, lang],
  );

  const computeFrozenOrder = useCallback(
    (activeSort: SortOption) => {
      const sorted = validLogs.map(([key, log]) => ({
        key,
        log,
        item: log.itemData!,
      }));
      sorted.sort((a, b) => compareEntries(a, b, activeSort));
      return sorted.map((i) => i.key);
    },
    [validLogs, compareEntries],
  );

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (!isOpen) {
      setFrozenKeys([]);
      setSelectedKeys(new Set());
      setHoverRating(null);
    } else {
      setFrozenKeys(computeFrozenOrder(sortBy));
    }
  }

  const handleSortChange = (newSort: SortOption) => {
    setSortBy(newSort);
    setFrozenKeys(computeFrozenOrder(newSort));
  };

  const handleRatingFilterChange = (newFilter: RatingFilter) => {
    setRatingFilter(newFilter);
    setFrozenKeys(computeFrozenOrder(sortBy));
    setSelectedKeys(new Set());
  };

  const handleMediaTypeChange = (type: "all" | "movie" | "tv") => {
    setSelectedMediaType(type);
    setFrozenKeys(computeFrozenOrder(sortBy));
    setSelectedKeys(new Set());
  };

  const filteredLogs = useMemo(() => {
    let list = validLogs.map(([key, log]) => ({
      key,
      log,
      item: log.itemData!,
    }));

    if (ratingFilter === "rated") {
      list = list.filter(({ log }) => log.rating > 0);
    } else if (ratingFilter === "unrated") {
      list = list.filter(({ log }) => log.rating === 0);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(({ item }) => {
        const localized = displayItem(item);
        const storedTitle = (item.title || item.name || "").toLowerCase();
        const localizedTitle = (
          localized.title ||
          localized.name ||
          ""
        ).toLowerCase();
        return storedTitle.includes(q) || localizedTitle.includes(q);
      });
    }

    if (selectedMediaType !== "all") {
      list = list.filter(({ item }) => item.media_type === selectedMediaType);
    }

    if (frozenKeys.length > 0) {
      const orderMap = new Map(frozenKeys.map((k, idx) => [k, idx]));
      list.sort((a, b) => {
        const indexA = orderMap.get(a.key);
        const indexB = orderMap.get(b.key);
        if (indexA !== undefined && indexB !== undefined) {
          return indexA - indexB;
        }
        if (indexA !== undefined) return -1;
        if (indexB !== undefined) return 1;
        return compareEntries(a, b, sortBy);
      });
    } else {
      list.sort((a, b) => compareEntries(a, b, sortBy));
    }

    return list;
  }, [
    validLogs,
    searchQuery,
    selectedMediaType,
    ratingFilter,
    frozenKeys,
    displayItem,
    compareEntries,
    sortBy,
  ]);

  const visibleSelectedKeys = useMemo(() => {
    if (selectedKeys.size === 0) return new Set<string>();
    const visible = new Set<string>();
    for (const entry of filteredLogs) {
      if (selectedKeys.has(entry.key)) {
        visible.add(entry.key);
      }
    }
    return visible;
  }, [filteredLogs, selectedKeys]);

  const toggleSelectAll = () => {
    if (
      filteredLogs.length > 0 &&
      visibleSelectedKeys.size === filteredLogs.length
    ) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(filteredLogs.map((i) => i.key)));
    }
  };

  const toggleSelectItem = (key: string) => {
    const next = new Set(visibleSelectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedKeys(next);
  };

  const handleBulkRating = (rating: number) => {
    const itemsToUpdate = filteredLogs
      .filter(({ key }) => visibleSelectedKeys.has(key))
      .map((l) => l.item);
    if (itemsToUpdate.length > 0) {
      onBulkUpdateRating(itemsToUpdate, rating);
    }
    setSelectedKeys(new Set());
  };

  const handleStarToggle = (item: MediaItem, currentRating: number, star: number) => {
    onUpdateRating(item, currentRating === star ? 0 : star);
  };

  const ratedCount = useMemo(
    () => validLogs.filter(([, l]) => l.rating > 0).length,
    [validLogs],
  );
  const unratedCount = useMemo(
    () => validLogs.filter(([, l]) => l.rating === 0).length,
    [validLogs],
  );

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog({
    isOpen,
    onClose,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="motion-backdrop fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rating-manager-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="motion-modal w-full max-w-3xl bg-background border border-border rounded-3xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden relative outline-none"
      >
        <div className="p-4 sm:p-5 border-b border-border/80 flex items-center justify-between gap-3 bg-card/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-accent/10 border border-accent/20 rounded-2xl text-accent shrink-0">
              <Star className="w-4 h-4 sm:w-5 sm:h-5 fill-accent" />
            </div>
            <div className="min-w-0">
              <h2
                id="rating-manager-modal-title"
                className="text-base sm:text-lg font-extrabold text-foreground truncate"
              >
                {t.ratingManager.title}
              </h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                <span className="text-accent-text font-bold">{ratedCount}</span>{" "}
                {t.ratingManager.rated} •{" "}
                <span className="text-muted-foreground font-bold">
                  {unratedCount}
                </span>{" "}
                {t.ratingManager.unrated}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-2 text-muted-foreground hover:text-foreground bg-card border border-border rounded-full transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 border-b border-border/60 bg-card/30 space-y-3 shrink-0">
          <div className="relative">
            <input
              type="text"
              placeholder={t.ratingManager.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-card border border-border rounded-xl py-2 pl-9 pr-8 text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-accent/50 transition-colors"
            />
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t.common.clearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1 bg-card border border-border p-1 rounded-xl">
              <button
                type="button"
                onClick={() => handleRatingFilterChange("all")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                  ratingFilter === "all"
                    ? "bg-muted text-accent-text"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.ratingManager.filterAll(ratedCount + unratedCount)}
              </button>
              <button
                type="button"
                onClick={() => handleRatingFilterChange("rated")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                  ratingFilter === "rated"
                    ? "bg-muted text-accent-text"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.ratingManager.filterRated(ratedCount)}
              </button>
              <button
                type="button"
                onClick={() => handleRatingFilterChange("unrated")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                  ratingFilter === "unrated"
                    ? "bg-muted text-accent-text"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.ratingManager.filterUnrated(unratedCount)}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-card border border-border p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleMediaTypeChange("all")}
                  className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                    selectedMediaType === "all"
                      ? "text-accent-text bg-muted"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.common.all}
                </button>
                <button
                  type="button"
                  onClick={() => handleMediaTypeChange("movie")}
                  className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                    selectedMediaType === "movie"
                      ? "text-accent-text bg-muted"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.common.movie}
                </button>
                <button
                  type="button"
                  onClick={() => handleMediaTypeChange("tv")}
                  className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                    selectedMediaType === "tv"
                      ? "text-accent-text bg-muted"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.common.tv}
                </button>
              </div>

              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className="bg-card border border-border text-foreground text-xs rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-accent/50 cursor-pointer"
              >
                <option value="rating.desc">
                  {t.ratingManager.sortRatingDesc}
                </option>
                <option value="rating.asc">
                  {t.ratingManager.sortRatingAsc}
                </option>
                <option value="updated.desc">
                  {t.ratingManager.sortUpdatedDesc}
                </option>
                <option value="title.asc">
                  {t.ratingManager.sortTitleAsc}
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={toggleSelectAll}
              disabled={filteredLogs.length === 0}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors font-semibold cursor-pointer disabled:opacity-40"
            >
              {visibleSelectedKeys.size > 0 &&
              visibleSelectedKeys.size === filteredLogs.length ? (
                <CheckSquare className="w-4 h-4 text-accent" />
              ) : (
                <Square className="w-4 h-4" />
              )}
              <span>{t.ratingManager.selectAll(filteredLogs.length)}</span>
            </button>

            {visibleSelectedKeys.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-accent-text font-bold tabular-nums">
                  {t.ratingManager.selectedCount(visibleSelectedKeys.size)}
                </span>
                <select
                  value=""
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isNaN(val)) handleBulkRating(val);
                  }}
                  className="bg-background border border-accent/40 text-foreground text-xs rounded-lg px-2 py-1 focus:outline-none cursor-pointer"
                >
                  <option value="" disabled>
                    {t.ratingManager.bulkAssignPlaceholder}
                  </option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => (
                    <option key={s} value={s}>
                      {t.ratingManager.bulkSetScore(s)}
                    </option>
                  ))}
                  <option value={0}>{t.ratingManager.bulkClearScores}</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedKeys(new Set())}
                  className="text-[11px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                >
                  {t.ratingManager.clearSelection}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-y-auto overscroll-contain flex-1 p-3.5 sm:p-4 space-y-2.5">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-xs">
              {t.ratingManager.empty}
            </div>
          ) : (
            filteredLogs.map(({ key, item, log }) => {
              const shownItem = displayItem(item);
              const title =
                shownItem.title || shownItem.name || t.common.untitledItem;
              const releaseYear = (
                shownItem.release_date ||
                shownItem.first_air_date ||
                ""
              ).split("-")[0];
              const isSelected = visibleSelectedKeys.has(key);
              const displayScore =
                hoverRating && hoverRating.key === key
                  ? hoverRating.star
                  : log.rating;

              return (
                <RatingManagerRow
                  key={key}
                  itemKey={key}
                  shownItem={shownItem}
                  title={title}
                  releaseYear={releaseYear}
                  rating={log.rating}
                  displayScore={displayScore}
                  isSelected={isSelected}
                  onToggleSelect={() => toggleSelectItem(key)}
                  onOpenDetails={() => {
                    onSelectItem(shownItem);
                    onClose();
                  }}
                  onHoverStar={(star) => setHoverRating({ key, star })}
                  onLeaveStars={() => setHoverRating(null)}
                  onStarToggle={(star) =>
                    handleStarToggle(shownItem, log.rating, star)
                  }
                  onClearRating={() => onUpdateRating(shownItem, 0)}
                  onObserveElement={onObserveElement}
                />
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
