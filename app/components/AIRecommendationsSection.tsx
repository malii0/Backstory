"use client";

import React from "react";
import { useAIRecommendations } from "@/hooks/useAIRecommendations";
import { MediaItem, LogMetadata, AIInsightItem } from "@/lib/types";
import MediaCard from "@/app/components/MediaCard";
import { RefreshCw } from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface Props {
  watchlist: MediaItem[];
  favorites: MediaItem[];
  logs: Record<string, LogMetadata>;
  userId?: string;
  isAuthenticated?: boolean;
  onSelectItem?: (item: MediaItem) => void;
  onToggleCompleted?: (item: MediaItem) => void;
  onToggleWatchlist?: (item: MediaItem) => void;
}

export default function AIRecommendationsSection({
  watchlist,
  favorites,
  logs,
  userId,
  isAuthenticated = false,
  onSelectItem,
  onToggleCompleted,
  onToggleWatchlist,
}: Props) {
  const { lang, t } = useI18n();
  const { data, loading, error, fetchInsights } = useAIRecommendations(
    isAuthenticated ? userId : undefined,
    lang,
  );

  const loggedKeys = React.useMemo(() => {
    return Object.keys(logs);
  }, [logs]);

  if (!isAuthenticated) {
    return null;
  }

  const handleTrigger = (force = false) => {
    fetchInsights(watchlist, favorites, loggedKeys, force);
  };

  return (
    <section className="space-y-3">
      <div className="px-4 py-3.5 bg-card/60 border border-border/80 rounded-2xl space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-foreground">
              {t.ai.title}
            </h3>
            <p className="text-[11px] sm:text-xs text-muted-foreground">
              {t.ai.subtitle}
            </p>
          </div>

          {data ? (
            <button
              type="button"
              onClick={() => handleTrigger(true)}
              disabled={loading}
              className="bg-accent/15 hover:bg-accent/25 text-accent-text border border-accent/35 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 flex-shrink-0 self-start sm:self-center disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              {t.ai.reanalyzeBtn}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleTrigger(false)}
              disabled={loading}
              className="px-3.5 py-2 bg-accent hover:opacity-90 disabled:bg-muted disabled:text-muted-foreground text-accent-foreground rounded-xl transition-all font-bold text-xs flex-shrink-0 self-start sm:self-center cursor-pointer"
            >
              {loading ? t.ai.analyzingBtn : t.ai.fetchBtn}
            </button>
          )}
        </div>

        {error && (
          <p className="text-red-700 dark:text-red-400 text-xs">{error}</p>
        )}

        {data && (
          <div className="space-y-3 pt-1">
            <div className="p-3 bg-background/60 border border-border/60 rounded-xl flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{data.rationale}</p>
              <div className="flex gap-1.5 flex-wrap">
                {data.matchedKeywords.map((kw, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 bg-accent/15 text-accent-text border border-accent/30 text-[10px] rounded-lg font-medium"
                  >
                    #{kw}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
              {data.recommendedItems.map((item: AIInsightItem) => {
                const mediaItem: MediaItem = {
                  id: item.id,
                  title: item.title,
                  media_type: item.media_type,
                  poster_path: item.poster_path,
                  release_date: item.release_date,
                  first_air_date: item.first_air_date,
                  vote_average: item.vote_average,
                  overview: item.overview,
                };

                const key = `${item.media_type}_${item.id}`;
                const currentLog = logs[key];

                return (
                  <div key={key} className="flex flex-col space-y-1.5">
                    <MediaCard
                      item={mediaItem}
                      log={currentLog}
                      onSelect={onSelectItem || (() => {})}
                      onToggleCompleted={onToggleCompleted || (() => {})}
                      onToggleWatchlist={onToggleWatchlist || (() => {})}
                    />
                    {item.reason && (
                      <p
                        className="text-[10px] text-muted-foreground bg-muted/60 border border-border/80 px-2 py-1.5 rounded-lg leading-tight line-clamp-2"
                        title={item.reason}
                      >
                        {item.reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
