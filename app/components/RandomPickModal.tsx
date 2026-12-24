"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { X, Dices, Star, Film } from "lucide-react";
import { MediaItem } from "@/lib/types";
import { useDialog } from "@/hooks/useDialog";
import { useI18n } from "@/lib/i18n";

interface RandomPickModalProps {
  item: MediaItem | null;
  candidates?: MediaItem[];
  rollId?: number;
  onClose: () => void;
  onSelect: (item: MediaItem) => void;
  onReroll: () => void;
}

const SHUFFLE_STEPS = 4;
const SHUFFLE_STEP_MS = 65;

export default function RandomPickModal({
  item,
  candidates = [],
  rollId = 0,
  onClose,
  onSelect,
  onReroll,
}: RandomPickModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [shufflePreview, setShufflePreview] = useState<MediaItem | null>(null);
  const [isShuffling, setIsShuffling] = useState(false);

  useDialog({
    isOpen: Boolean(item),
    onClose,
    containerRef: dialogRef,
  });

  const candidatesRef = useRef(candidates);
  useEffect(() => {
    candidatesRef.current = candidates;
  }, [candidates]);

  const itemId = item?.id ?? null;
  const itemMediaType = item?.media_type ?? null;

  useEffect(() => {
    if (itemId === null) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const pool = candidatesRef.current.filter(
      (c) => !(c.id === itemId && c.media_type === itemMediaType),
    );

    if (prefersReducedMotion || pool.length === 0) {
      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];

    timers.push(
      setTimeout(() => {
        setIsShuffling(true);
        setShufflePreview(pool[Math.floor(Math.random() * pool.length)]);
      }, 0),
    );

    for (let step = 1; step < SHUFFLE_STEPS; step++) {
      timers.push(
        setTimeout(() => {
          setShufflePreview(pool[Math.floor(Math.random() * pool.length)]);
        }, step * SHUFFLE_STEP_MS),
      );
    }

    timers.push(
      setTimeout(() => {
        setShufflePreview(null);
        setIsShuffling(false);
      }, SHUFFLE_STEPS * SHUFFLE_STEP_MS),
    );

    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      setShufflePreview(null);
      setIsShuffling(false);
    };
  }, [itemId, itemMediaType, rollId]);

  if (!item) return null;

  const shown = shufflePreview || item;
  const title = shown.title || shown.name || t.common.untitled;
  const releaseYear = (shown.release_date || shown.first_air_date || "").split(
    "-",
  )[0];
  const rating =
    shown.vote_average && shown.vote_average > 0
      ? shown.vote_average.toFixed(1)
      : null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="motion-backdrop fixed inset-0 bg-slate-950/50 dark:bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="random-pick-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="motion-modal bg-card border border-border p-5 sm:p-6 rounded-3xl max-w-sm w-full space-y-4 text-center shadow-2xl relative outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          className="motion-press absolute top-4 right-4 text-muted-foreground hover:text-foreground p-1.5 rounded-full bg-muted/70 border border-border cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <p className="text-[10px] font-bold uppercase tracking-wider text-accent-text pt-0.5">
          {t.randomPick.eyebrow}
        </p>

        {/* Poster + animated shuffle reveal */}
        <div
          key={isShuffling ? `shuffle-${shown.id}` : `final-${item.id}-${rollId}`}
          className={`flex flex-col items-center space-y-3 ${
            isShuffling ? "opacity-75 scale-[0.98]" : "motion-pop"
          } [transition:transform_150ms_ease-out,opacity_150ms_ease-out] motion-reduce:transition-none`}
        >
          <div className="w-36 sm:w-40 aspect-[2/3] relative rounded-2xl overflow-hidden border border-border shadow-xl bg-muted">
            {shown.poster_path ? (
              <Image
                src={`https://image.tmdb.org/t/p/w342${shown.poster_path}`}
                alt={title}
                fill
                sizes="160px"
                className="object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                <Film className="w-10 h-10 opacity-45" />
              </div>
            )}
          </div>

          <div className="space-y-1.5 w-full">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="bg-accent/15 text-accent-text border border-accent/35 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider">
                {shown.media_type === "tv" ? t.common.tv : t.common.movie}
              </span>
              {releaseYear && (
                <span className="bg-background text-foreground border border-border text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums">
                  {releaseYear}
                </span>
              )}
              {rating && (
                <span className="inline-flex items-center gap-1 bg-background text-accent-text border border-border text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums">
                  <Star className="w-2.5 h-2.5 fill-accent text-accent" />
                  {rating}
                </span>
              )}
            </div>

            <h3
              id="random-pick-modal-title"
              className="text-lg font-extrabold text-foreground leading-snug line-clamp-2 px-1"
            >
              {title}
            </h3>
          </div>

          <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
            {shown.overview || t.randomPick.noOverview}
          </p>
        </div>

        <div className="pt-1 flex gap-2">
          <button
            type="button"
            disabled={isShuffling}
            onClick={() => onSelect(item)}
            className="motion-press flex-1 bg-accent text-accent-foreground text-xs font-bold py-2.5 rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {t.randomPick.viewDetails}
          </button>
          <button
            type="button"
            disabled={isShuffling}
            onClick={onReroll}
            className="motion-press bg-muted hover:bg-muted/80 text-foreground px-3.5 py-2.5 rounded-xl border border-border cursor-pointer disabled:opacity-60 inline-flex items-center justify-center"
            title={t.randomPick.rerollTitle}
            aria-label={t.randomPick.rerollTitle}
          >
            <Dices
              className={`w-4 h-4 transition-transform duration-200 ${
                isShuffling ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
