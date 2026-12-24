"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Star,
  Eye,
  Bookmark,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  Film,
  Compass,
} from "lucide-react";
import { MediaItem, LogMetadata } from "@/lib/types";
import { getEffectiveWatchCount } from "@/lib/utils";
import { onActivateKey } from "@/lib/a11y";
import { useI18n } from "@/lib/i18n";
import type { ObserveLocalizationFn } from "@/hooks/useLocalizedMedia";

interface MediaCardProps {
  item: MediaItem;
  log?: LogMetadata;
  isNowPlaying?: boolean;
  onSelect?: (item: MediaItem) => void;
  onToggleCompleted?: (item: MediaItem) => void;
  onToggleWatchlist?: (item: MediaItem) => void;
  onObserveElement?: ObserveLocalizationFn;
}

function MediaCardComponent({
  item,
  log,
  isNowPlaying,
  onSelect,
  onToggleCompleted,
  onToggleWatchlist,
  onObserveElement,
}: MediaCardProps) {
  const { t } = useI18n();
  const [failedPosterPath, setFailedPosterPath] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const mediaType = item.media_type === "tv" ? "tv" : "movie";

  useEffect(() => {
    if (!onObserveElement || !cardRef.current) return;
    return onObserveElement(cardRef.current, { mediaType, id: item.id });
  }, [onObserveElement, mediaType, item.id]);

  const title = item.title || item.name || t.common.untitled;
  const releaseYear = (item.release_date || item.first_air_date || "").split(
    "-",
  )[0];
  const watchCount = getEffectiveWatchCount(log);

  const isCompleted = !!log?.isCompleted;
  const isWatchlist = !!log?.isWatchlist;
  const userRating = log?.rating ?? 0;

  const handleSelect = useCallback(() => {
    if (onSelect) onSelect(item);
  }, [onSelect, item]);

  const handleCompleted = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (onToggleCompleted) onToggleCompleted(item);
    },
    [onToggleCompleted, item],
  );

  const handleWatchlist = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (onToggleWatchlist) onToggleWatchlist(item);
    },
    [onToggleWatchlist, item],
  );

  const getCardStyle = () => {
    if (isCompleted && isWatchlist) {
      return {
        borderColor: "var(--app-completed)",
        boxShadow:
          "0 2px 10px -2px color-mix(in srgb, var(--app-completed) 40%, transparent), 0 0 0 1.5px var(--app-accent)",
      };
    }
    if (isCompleted) {
      return {
        borderColor: "var(--app-completed)",
        boxShadow:
          "0 2px 10px -2px color-mix(in srgb, var(--app-completed) 35%, transparent)",
      };
    }
    if (isWatchlist) {
      return {
        borderColor: "var(--app-accent)",
        boxShadow:
          "0 2px 10px -2px color-mix(in srgb, var(--app-accent) 35%, transparent)",
      };
    }
    return {};
  };

  const showPoster = Boolean(item.poster_path) && failedPosterPath !== item.poster_path;

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      aria-label={t.card.openDetailsAria(title)}
      onClick={handleSelect}
      onKeyDown={onActivateKey(handleSelect)}
      style={getCardStyle()}
      className={`motion-card group bg-card dark:bg-card/70 rounded-2xl overflow-hidden cursor-pointer flex flex-col h-full relative border shadow-xs dark:shadow-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
        !isCompleted && !isWatchlist
          ? "border-border/80 hover:border-border"
          : ""
      }`}
    >
      <div className="relative aspect-[2/3] w-full bg-background overflow-hidden flex-shrink-0">
        {showPoster ? (
          <Image
            src={`https://image.tmdb.org/t/p/w342${item.poster_path}`}
            alt={title}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            className="object-cover group-hover:scale-105 transition-transform duration-200 ease-out motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            onError={() => setFailedPosterPath(item.poster_path ?? null)}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground font-bold text-xs p-3 text-center bg-muted/30 border border-border/40 gap-2">
            <Film className="w-8 h-8 opacity-40" />
            <span className="line-clamp-2 leading-tight">{title}</span>
          </div>
        )}

        {item.recommendationSource && (
          <div className="absolute top-2 left-2 z-10 flex items-center text-[10px] font-extrabold shadow-lg">
            {item.recommendationSource === "similar" && (
              <span className="bg-background/90 border border-accent/50 text-accent-text flex items-center gap-1 px-2 py-0.5 rounded-lg backdrop-blur-md">
                <Sparkles className="w-2.5 h-2.5 fill-current" /> {t.card.badgeSimilar}
              </span>
            )}
            {item.recommendationSource === "genre" && (
              <span className="bg-blue-900/90 border border-blue-400/50 text-blue-200 flex items-center gap-1 px-2 py-0.5 rounded-lg backdrop-blur-md">
                <Film className="w-2.5 h-2.5" /> {t.card.badgeGenre}
              </span>
            )}
            {item.recommendationSource === "wildcard" && (
              <span className="bg-amber-900/90 border border-amber-400/50 text-amber-200 flex items-center gap-1 px-2 py-0.5 rounded-lg backdrop-blur-md">
                <Compass className="w-2.5 h-2.5" /> {t.card.badgeWildcard}
              </span>
            )}
          </div>
        )}

        {userRating > 0 && !item.recommendationSource && (
          <div className="absolute top-2 left-2 z-10 bg-background/90 backdrop-blur-md border border-accent/50 text-accent-text text-[11px] font-black px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-lg">
            <Star className="w-3 h-3 fill-accent text-accent" />
            <span>{userRating}</span>
          </div>
        )}

        <div className="absolute top-2 right-2 flex flex-col gap-1.5 opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:opacity-100 transition-opacity z-20">
          <button
            onClick={handleCompleted}
            aria-label={
              isCompleted
                ? t.card.removeCompletedAria
                : t.card.markCompletedAria
            }
            aria-pressed={isCompleted}
            style={
              isCompleted
                ? {
                    backgroundColor: "var(--app-completed)",
                    borderColor: "var(--app-completed)",
                    color: "var(--app-completed-foreground)",
                  }
                : undefined
            }
            className={`motion-press p-2 rounded-xl backdrop-blur-md border cursor-pointer ${
              isCompleted
                ? "font-bold shadow-md"
                : "bg-background/80 border-border text-muted-foreground hover:text-foreground shadow-md"
            }`}
            title={
              isCompleted ? t.card.removeCompletedTitle : t.card.markCompletedTitle
            }
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleWatchlist}
            aria-label={
              isWatchlist
                ? t.card.removeWatchlistAria
                : t.card.addWatchlistAria
            }
            aria-pressed={isWatchlist}
            className={`motion-press p-2 rounded-xl backdrop-blur-md border cursor-pointer ${
              isWatchlist
                ? "bg-accent border-accent text-accent-foreground font-bold shadow-md"
                : "bg-background/80 border-border text-muted-foreground hover:text-foreground shadow-md"
            }`}
            title={
              isWatchlist
                ? t.card.removeWatchlistTitle
                : t.card.addWatchlistTitle
            }
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="absolute bottom-2 left-2 flex items-center gap-1 z-10">
          {isCompleted && (
            <div
              style={{
                backgroundColor: "var(--app-completed)",
                color: "var(--app-completed-foreground)",
              }}
              className="p-1.5 rounded-xl shadow-lg flex items-center justify-center"
              title={t.common.watched}
            >
              <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
            </div>
          )}

          {isWatchlist && (
            <div
              className="bg-accent text-accent-foreground p-1.5 rounded-xl shadow-lg flex items-center justify-center"
              title={t.card.inWatchlistTitle}
            >
              <Bookmark className="w-4 h-4 fill-current" />
            </div>
          )}

          {watchCount > 1 && (
            <div className="bg-background/90 backdrop-blur-md border border-accent/40 text-accent-text text-[10px] font-black px-1.5 py-1 rounded-xl flex items-center gap-0.5 shadow-lg">
              <RotateCcw className="w-3 h-3" />
              <span>{watchCount}</span>
            </div>
          )}
        </div>
      </div>

      <div className="p-3 flex flex-col flex-1 justify-between gap-1.5">
        <h3
          title={title}
          className="text-xs font-bold text-foreground line-clamp-2 leading-tight min-h-[2.25rem] flex items-center group-hover:text-accent-text transition-colors"
        >
          {title}
        </h3>
        {item.recommendationReason && (
          <p
            title={t.card.becauseYouLiked(item.recommendationReason)}
            className="text-[10px] text-accent-text/90 line-clamp-1 leading-tight"
          >
            {t.card.becauseYouLiked(item.recommendationReason)}
          </p>
        )}
        <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-auto pt-1">
          <div className="flex items-center gap-1.5">
            <span>{releaseYear || "N/A"}</span>
            {isNowPlaying && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-500/15 border border-emerald-600/30 dark:border-emerald-500/20 px-1.5 py-0.2 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse" />
                {t.card.inTheaters}
              </span>
            )}
          </div>
          <span className="flex items-center gap-0.5 text-muted-foreground font-medium">
            <Star className="w-3 h-3 text-accent fill-accent" />
            {item.vote_average?.toFixed(1) || "0"}
          </span>
        </div>
      </div>
    </div>
  );
}

export default React.memo(MediaCardComponent, (prev, next) => {
  return (
    prev.item.id === next.item.id &&
    prev.item.media_type === next.item.media_type &&
    prev.item.title === next.item.title &&
    prev.item.name === next.item.name &&
    prev.item.poster_path === next.item.poster_path &&
    prev.item.recommendationSource === next.item.recommendationSource &&
    prev.item.recommendationReason === next.item.recommendationReason &&
    prev.item.matchScore === next.item.matchScore &&
    prev.isNowPlaying === next.isNowPlaying &&
    prev.onSelect === next.onSelect &&
    prev.onToggleCompleted === next.onToggleCompleted &&
    prev.onToggleWatchlist === next.onToggleWatchlist &&
    prev.onObserveElement === next.onObserveElement &&
    prev.log?.isCompleted === next.log?.isCompleted &&
    prev.log?.isWatchlist === next.log?.isWatchlist &&
    prev.log?.rating === next.log?.rating &&
    prev.log?.watchCount === next.log?.watchCount
  );
});
