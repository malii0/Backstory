"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  getHorizontalScrollState,
  getHorizontalScrollStep,
} from "@/lib/horizontalScroll";

interface HorizontalScrollRowProps {
  children: React.ReactNode;
  className?: string;
  scrollClassName?: string;
  as?: "div" | "nav";
  ariaLabel?: string;
  compact?: boolean;
}

export default function HorizontalScrollRow({
  children,
  className = "",
  scrollClassName = "",
  as = "div",
  ariaLabel,
  compact = false,
}: HorizontalScrollRowProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLElement | null>(null);
  const setScrollEl = useCallback((node: HTMLElement | null) => {
    scrollRef.current = node;
  }, []);
  const [scrollState, setScrollState] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const next = getHorizontalScrollState({
      scrollLeft: el.scrollLeft,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    });
    setScrollState((prev) =>
      prev.canScrollLeft === next.canScrollLeft &&
      prev.canScrollRight === next.canScrollRight
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const raf = window.requestAnimationFrame(updateScrollState);
    el.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateScrollState)
        : null;
    resizeObserver?.observe(el);

    const mutationObserver =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(updateScrollState)
        : null;
    mutationObserver?.observe(el, { childList: true, subtree: true });

    return () => {
      window.cancelAnimationFrame(raf);
      el.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [updateScrollState]);

  const handleScrollBy = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const distance = getHorizontalScrollStep(el.clientWidth) * direction;
    el.scrollBy({
      left: distance,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  const buttonSizeClass = compact ? "w-6 h-6" : "w-8 h-8";
  const iconSizeClass = compact ? "w-3.5 h-3.5" : "w-4 h-4";

  const scrollElement =
    as === "nav" ? (
      <nav
        ref={setScrollEl}
        aria-label={ariaLabel}
        className={`overflow-x-auto no-scrollbar ${scrollClassName}`}
      >
        {children}
      </nav>
    ) : (
      <div
        ref={setScrollEl}
        aria-label={ariaLabel}
        className={`overflow-x-auto no-scrollbar ${scrollClassName}`}
      >
        {children}
      </div>
    );

  return (
    <div className={`relative ${className}`}>
      {scrollElement}

      {scrollState.canScrollLeft && (
        <button
          type="button"
          onClick={() => handleScrollBy(-1)}
          aria-label={t.common.scrollLeft}
          title={t.common.scrollLeft}
          className={`hidden [@media(hover:hover)_and_(pointer:fine)]:flex items-center justify-center absolute left-1 top-1/2 -translate-y-1/2 z-10 ${buttonSizeClass} rounded-full bg-card/95 hover:bg-muted text-foreground border border-border shadow-md backdrop-blur-sm cursor-pointer motion-press focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none`}
        >
          <ChevronLeft className={iconSizeClass} />
        </button>
      )}

      {scrollState.canScrollRight && (
        <button
          type="button"
          onClick={() => handleScrollBy(1)}
          aria-label={t.common.scrollRight}
          title={t.common.scrollRight}
          className={`hidden [@media(hover:hover)_and_(pointer:fine)]:flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 z-10 ${buttonSizeClass} rounded-full bg-card/95 hover:bg-muted text-foreground border border-border shadow-md backdrop-blur-sm cursor-pointer motion-press focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none`}
        >
          <ChevronRight className={iconSizeClass} />
        </button>
      )}
    </div>
  );
}
