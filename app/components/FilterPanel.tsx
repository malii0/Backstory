"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import {
  X,
  SlidersHorizontal,
  Star,
  AlertCircle,
  Clock,
  ChevronDown,
  Check,
  Ban,
} from "lucide-react";
import {
  getFilterGenres,
  getGenreLabel,
  getTmdbGenreName,
} from "@/lib/constants";
import { ActiveTab } from "@/lib/types";
import {
  DEFAULT_YEAR_RANGE,
  type RuntimeFilter,
} from "@/hooks/useTmdbExplore";
import { useDialog } from "@/hooks/useDialog";
import { useI18n } from "@/lib/i18n";
import { type WatchRegionCode, getWatchRegionName } from "@/lib/region";

interface FilterPanelProps {
  show: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  explore: ReturnType<typeof import("@/hooks/useTmdbExplore").useTmdbExplore>;
  displayedItemsLength: number | string;
  showRuntimeFilter: boolean;
  showExcludeGenres: boolean;
  watchRegion: WatchRegionCode;
}

type SectionKey = "genres" | "year" | "rating" | "platform" | "runtime";

const CURRENT_YEAR = new Date().getFullYear();

const DECADE_PRESETS: Array<{
  id: string;
  decade?: number;
  start: number;
  end: number;
}> = [
  { id: "2020s", decade: 2020, start: 2020, end: CURRENT_YEAR },
  { id: "2010s", decade: 2010, start: 2010, end: 2019 },
  { id: "2000s", decade: 2000, start: 2000, end: 2009 },
  { id: "1990s", decade: 1990, start: 1990, end: 1999 },
  { id: "1980s", decade: 1980, start: 1980, end: 1989 },
  { id: "classic", start: 1900, end: 1979 },
];

export default function FilterPanel({
  show,
  onClose,
  activeTab,
  explore,
  displayedItemsLength,
  showRuntimeFilter,
  showExcludeGenres,
  watchRegion,
}: FilterPanelProps) {
  const { lang, t } = useI18n();
  const isSearchActive = explore.query.trim().length > 0;
  const panelRef = useRef<HTMLDivElement>(null);

  const [genreMode, setGenreMode] = useState<"include" | "exclude">("include");
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>(
    {
      genres: true,
      year: false,
      rating: false,
      platform: false,
      runtime: false,
    },
  );

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  useDialog({
    isOpen: show,
    onClose,
    containerRef: panelRef,
  });

  const genres = getFilterGenres(
    explore.selectedMediaType,
    activeTab === "explore",
  );

  const ratingLabel =
    activeTab === "completed"
      ? t.filter.minMyRatingLabel
      : t.filter.minTmdbRatingLabel;

  const runtimeOptions: Array<{ id: RuntimeFilter; label: string }> = [
    { id: "any", label: t.filter.runtimeAny },
    { id: "short", label: t.filter.runtimeShort },
    { id: "medium", label: t.filter.runtimeMedium },
    { id: "long", label: t.filter.runtimeLong },
  ];

  const handleFromYearChange = (raw: string) => {
    if (!raw) {
      explore.setYearRange((prev) => ({
        ...prev,
        start: DEFAULT_YEAR_RANGE.start,
      }));
      return;
    }
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(1900, Math.min(parsed, explore.yearRange.end));
    explore.setYearRange((prev) => ({ ...prev, start: clamped }));
  };

  const handleToYearChange = (raw: string) => {
    if (!raw) {
      explore.setYearRange((prev) => ({
        ...prev,
        end: CURRENT_YEAR,
      }));
      return;
    }
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(
      explore.yearRange.start,
      Math.min(parsed, CURRENT_YEAR),
    );
    explore.setYearRange((prev) => ({ ...prev, end: clamped }));
  };

  const handleGenreClick = (genreId: number) => {
    if (showExcludeGenres && genreMode === "exclude") {
      explore.toggleExcludedGenreId(genreId);
      return;
    }
    explore.setSelectedGenreId(
      explore.selectedGenreId === genreId ? null : genreId,
    );
  };

  const activeGenreSummary = (() => {
    const parts: string[] = [];
    if (explore.selectedGenreId !== null) {
      const name = getTmdbGenreName(explore.selectedGenreId, lang);
      if (name) parts.push(name);
    }
    if (explore.excludedGenreIds.length > 0) {
      parts.push(`-${explore.excludedGenreIds.length}`);
    }
    return parts.join(" · ");
  })();

  const selectedProviderName =
    explore.selectedProviderId !== null
      ? explore.providers.find(
          (p) => p.provider_id === explore.selectedProviderId,
        )?.provider_name
      : undefined;

  const activeRuntimeLabel =
    explore.runtimeFilter !== "any"
      ? runtimeOptions.find((o) => o.id === explore.runtimeFilter)?.label
      : undefined;

  return (
    <>
      <div
        className={`fixed inset-0 bg-slate-950/50 dark:bg-black/60 z-50 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
          show
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
      />

      <div
        ref={panelRef}
        role={show ? "dialog" : undefined}
        aria-modal={show ? "true" : undefined}
        aria-labelledby={show ? "filter-panel-title" : undefined}
        aria-hidden={!show ? "true" : undefined}
        inert={!show}
        tabIndex={-1}
        className={`fixed inset-x-0 bottom-0 z-50 bg-card border-t border-border rounded-t-3xl shadow-2xl max-h-[82dvh] max-w-2xl mx-auto flex flex-col overflow-hidden transition-transform duration-200 ease-out motion-reduce:transition-none outline-none ${
          show ? "translate-y-0" : "translate-y-full"
        }`}
      >
        {/* Fixed Sheet Header */}
        <div className="px-5 pt-3 pb-3 border-b border-border shrink-0 space-y-2.5">
          <div className="w-12 h-1 bg-muted-foreground/35 rounded-full mx-auto" />
          <div className="flex items-center justify-between">
            <h3
              id="filter-panel-title"
              className="text-sm font-bold text-foreground flex items-center gap-2"
            >
              <SlidersHorizontal className="w-4 h-4 text-accent-text" />
              {t.filter.title}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg bg-muted/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Filter Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain no-scrollbar px-5 py-4 space-y-4">
          {/* Always-visible Media Type */}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-2">
              {t.filter.mediaTypeLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "all", label: t.common.all },
                { id: "movie", label: t.common.movie },
                { id: "tv", label: t.common.tv },
              ].map((type) => (
                <button
                  type="button"
                  key={type.id}
                  onClick={() =>
                    explore.setSelectedMediaType(
                      type.id as "all" | "movie" | "tv",
                    )
                  }
                  className={`py-2 px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    explore.selectedMediaType === type.id
                      ? "bg-accent/15 border-accent/50 text-accent-text font-semibold"
                      : "bg-background/60 border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {type.label}
                </button>
              ))}
            </div>
          </div>

          {isSearchActive && activeTab === "explore" && (
            <div className="bg-accent/15 border border-accent/30 rounded-xl p-2.5 text-[11px] text-accent-text flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{t.filter.searchFilterNotice}</span>
            </div>
          )}

          <div
            className={
              isSearchActive && activeTab === "explore"
                ? "opacity-40 pointer-events-none divide-y divide-border/60"
                : "divide-y divide-border/60"
            }
          >
            {/* Collapsible Genres (Unified Include / Exclude in one list, no duplicates) */}
            <div className="py-3 first:pt-1">
              <button
                type="button"
                onClick={() => toggleSection("genres")}
                aria-expanded={openSections.genres}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-0.5"
              >
                <span className="text-xs font-semibold text-foreground">
                  {t.filter.categoryLabel}
                </span>
                <span className="flex items-center gap-2 min-w-0">
                  {activeGenreSummary && (
                    <span className="text-[11px] font-semibold text-accent-text bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-md truncate max-w-[10rem]">
                      {activeGenreSummary}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                      openSections.genres ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {openSections.genres && (
                <div className="pt-3 space-y-2.5">
                  {showExcludeGenres && (
                    <div className="inline-flex items-center gap-1 bg-background/70 border border-border p-0.5 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setGenreMode("include")}
                        aria-pressed={genreMode === "include"}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          genreMode === "include"
                            ? "bg-accent/15 text-accent-text"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t.filter.genreModeInclude}
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenreMode("exclude")}
                        aria-pressed={genreMode === "exclude"}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          genreMode === "exclude"
                            ? "bg-red-500/15 text-red-700 dark:text-red-400"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t.filter.genreModeExclude}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {genres.map((genre) => {
                      const isIncluded = explore.selectedGenreId === genre.id;
                      const isExcluded = explore.excludedGenreIds.includes(
                        genre.id,
                      );
                      return (
                        <button
                          type="button"
                          key={genre.id}
                          onClick={() => handleGenreClick(genre.id)}
                          aria-pressed={isIncluded || isExcluded}
                          className={`inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            isIncluded
                              ? "bg-accent/15 border-accent/50 text-accent-text font-semibold"
                              : isExcluded
                                ? "bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-400 font-semibold line-through"
                                : "bg-background/60 border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {isIncluded && <Check className="w-3 h-3 shrink-0" />}
                          {isExcluded && <Ban className="w-3 h-3 shrink-0" />}
                          <span>{getGenreLabel(genre, lang)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Release Year */}
            <div className="py-3">
              <button
                type="button"
                onClick={() => toggleSection("year")}
                aria-expanded={openSections.year}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-0.5"
              >
                <span className="text-xs font-semibold text-foreground">
                  {t.filter.yearRangeLabel}
                </span>
                <span className="flex items-center gap-2">
                  {explore.isYearRangeActive && (
                    <span className="text-[11px] font-semibold text-accent-text bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-md tabular-nums">
                      {explore.yearRange.start} - {explore.yearRange.end}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                      openSections.year ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {openSections.year && (
                <div className="pt-3 space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        explore.setYearRange({ ...DEFAULT_YEAR_RANGE })
                      }
                      className={`py-1 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        !explore.isYearRangeActive
                          ? "bg-accent/15 border-accent/50 text-accent-text font-semibold"
                          : "bg-background/60 border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t.common.all}
                    </button>
                    {DECADE_PRESETS.map((preset) => {
                      const isSelected =
                        explore.yearRange.start === preset.start &&
                        explore.yearRange.end === preset.end;
                      const label =
                        preset.decade !== undefined
                          ? t.filter.decadeLabel(preset.decade)
                          : t.filter.yearClassic;
                      return (
                        <button
                          type="button"
                          key={preset.id}
                          onClick={() =>
                            explore.setYearRange(
                              isSelected
                                ? { ...DEFAULT_YEAR_RANGE }
                                : { start: preset.start, end: preset.end },
                            )
                          }
                          className={`py-1 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-accent/15 border-accent/50 text-accent-text font-semibold"
                              : "bg-background/60 border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="filter-year-from"
                        className="text-[11px] text-muted-foreground block mb-1"
                      >
                        {t.filter.yearFromLabel}
                      </label>
                      <input
                        id="filter-year-from"
                        type="number"
                        inputMode="numeric"
                        min={1900}
                        max={CURRENT_YEAR}
                        value={explore.yearRange.start}
                        onChange={(e) => handleFromYearChange(e.target.value)}
                        className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground tabular-nums focus:outline-none focus:border-accent/50"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="filter-year-to"
                        className="text-[11px] text-muted-foreground block mb-1"
                      >
                        {t.filter.yearToLabel}
                      </label>
                      <input
                        id="filter-year-to"
                        type="number"
                        inputMode="numeric"
                        min={1900}
                        max={CURRENT_YEAR}
                        value={explore.yearRange.end}
                        onChange={(e) => handleToYearChange(e.target.value)}
                        className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground tabular-nums focus:outline-none focus:border-accent/50"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Rating */}
            <div className="py-3">
              <button
                type="button"
                onClick={() => toggleSection("rating")}
                aria-expanded={openSections.rating}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-0.5"
              >
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-accent fill-accent" />
                  {ratingLabel}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-accent-text bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-md tabular-nums">
                    {explore.minRating === 0
                      ? t.filter.allRatings
                      : `${explore.minRating.toFixed(1)}+`}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                      openSections.rating ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {openSections.rating && (
                <div className="pt-3">
                  <input
                    type="range"
                    min="0"
                    max="9.5"
                    step="0.5"
                    value={explore.minRating}
                    onChange={(e) =>
                      explore.setMinRating(parseFloat(e.target.value))
                    }
                    className="w-full accent-accent bg-background h-2 rounded-lg cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Collapsible Streaming Platform */}
            {explore.providers.length > 0 && (
              <div className="py-3">
                <button
                  type="button"
                  onClick={() => toggleSection("platform")}
                  aria-expanded={openSections.platform}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-0.5"
                >
                  <span className="text-xs font-semibold text-foreground">
                    {t.filter.platformLabel(
                      getWatchRegionName(watchRegion, lang),
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    {selectedProviderName && (
                      <span className="text-[11px] font-semibold text-accent-text bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-md">
                        {selectedProviderName}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                        openSections.platform ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </button>

                {openSections.platform && (
                  <div className="pt-3 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {explore.providers.map((provider) => {
                        const isSelected =
                          explore.selectedProviderId === provider.provider_id;
                        return (
                          <button
                            type="button"
                            key={provider.provider_id}
                            onClick={() =>
                              explore.setSelectedProviderId(
                                isSelected ? null : provider.provider_id,
                              )
                            }
                            className={`flex items-center gap-1.5 py-1.5 px-2.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-accent/15 border-accent/50 text-accent-text font-semibold"
                                : "bg-background/60 border-border text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {provider.logo_path && (
                              <div className="w-4 h-4 relative flex-shrink-0">
                                <Image
                                  src={`https://image.tmdb.org/t/p/w45${provider.logo_path}`}
                                  alt={provider.provider_name}
                                  fill
                                  sizes="16px"
                                  unoptimized
                                  className="rounded-md object-cover"
                                />
                              </div>
                            )}
                            <span>{provider.provider_name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {t.detail.dataSourceJustWatch}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Movie Runtime */}
            {showRuntimeFilter && (
              <div className="py-3">
                <button
                  type="button"
                  onClick={() => toggleSection("runtime")}
                  aria-expanded={openSections.runtime}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-0.5"
                >
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-accent" />
                    {t.filter.runtimeLabel}
                  </span>
                  <span className="flex items-center gap-2">
                    {activeRuntimeLabel && (
                      <span className="text-[11px] font-semibold text-accent-text bg-accent/15 border border-accent/30 px-2 py-0.5 rounded-md">
                        {activeRuntimeLabel}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                        openSections.runtime ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </button>

                {openSections.runtime && (
                  <div className="pt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {runtimeOptions.map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => explore.setRuntimeFilter(opt.id)}
                        className={`py-1.5 px-2.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                          explore.runtimeFilter === opt.id
                            ? "bg-accent/15 border-accent/50 text-accent-text font-semibold"
                            : "bg-background/60 border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer with Reset + Show X Results */}
        <div className="px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-border bg-card shrink-0 flex items-center justify-between gap-3">
          {explore.activeFilterCount > 0 ? (
            <button
              type="button"
              onClick={explore.handleResetFilters}
              className="text-xs font-semibold text-muted-foreground hover:text-accent-text transition-colors px-2 py-2 cursor-pointer shrink-0"
            >
              {t.common.reset}
            </button>
          ) : (
            <span className="text-xs text-muted-foreground shrink-0">
              {t.filter.noFilters}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none bg-accent text-accent-foreground font-bold text-xs px-5 py-2.5 rounded-xl transition-opacity hover:opacity-90 flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
          >
            {t.filter.showResultsBtn(displayedItemsLength)}
          </button>
        </div>
      </div>
    </>
  );
}
