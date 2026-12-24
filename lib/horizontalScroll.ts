export const SCROLL_EDGE_EPSILON = 2;

export interface HorizontalScrollMetrics {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

export interface HorizontalScrollState {
  canScrollLeft: boolean;
  canScrollRight: boolean;
}

export function getHorizontalScrollState({
  scrollLeft,
  scrollWidth,
  clientWidth,
}: HorizontalScrollMetrics): HorizontalScrollState {
  if (clientWidth <= 0 || scrollWidth <= clientWidth + SCROLL_EDGE_EPSILON) {
    return { canScrollLeft: false, canScrollRight: false };
  }

  return {
    canScrollLeft: scrollLeft > SCROLL_EDGE_EPSILON,
    canScrollRight: scrollLeft + clientWidth < scrollWidth - SCROLL_EDGE_EPSILON,
  };
}

export function getHorizontalScrollStep(clientWidth: number): number {
  if (!Number.isFinite(clientWidth) || clientWidth <= 0) return 240;
  return Math.max(120, Math.round(clientWidth * 0.85));
}
