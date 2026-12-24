export interface LocalizationTarget {
  mediaType: "movie" | "tv";
  id: number;
}

export type FetchOutcome =
  | { status: "ok"; data: unknown }
  | { status: "rate_limited"; retryAfterHeader: string | null }
  | { status: "error" };

export interface LocalizedSchedulerConfig {
  concurrency: number;
  minIntervalMs: number;
  isCached: (key: string) => boolean;
  getBackoffRemainingMs: () => number;
  recordRateLimit: (retryAfterHeader: string | null) => number;
  fetcher: (target: LocalizationTarget) => Promise<FetchOutcome>;
  onResult: (target: LocalizationTarget, key: string, data: unknown) => void;
}

export class LocalizedMediaScheduler {
  private config: LocalizedSchedulerConfig;
  private queue: Array<{ key: string; target: LocalizationTarget }> = [];
  private queuedKeys = new Set<string>();
  private inFlightKeys = new Set<string>();
  private activeCount = 0;
  private generation = 0;
  private lastDispatchAt = 0;
  private pumpTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(config: LocalizedSchedulerConfig) {
    this.config = config;
  }

  enqueue(
    target: LocalizationTarget,
    priority: "normal" | "high" = "normal",
  ): boolean {
    if (this.disposed) return false;
    const key = `${target.mediaType}_${target.id}`;
    if (this.config.isCached(key) || this.inFlightKeys.has(key)) {
      return false;
    }

    if (this.queuedKeys.has(key)) {
      if (priority === "high") {
        const idx = this.queue.findIndex((entry) => entry.key === key);
        if (idx > 0) {
          const [item] = this.queue.splice(idx, 1);
          this.queue.unshift(item);
        }
      }
      return false;
    }

    this.queuedKeys.add(key);
    if (priority === "high") {
      this.queue.unshift({ key, target });
    } else {
      this.queue.push({ key, target });
    }
    this.pump();
    return true;
  }

  getPendingCount(): number {
    return this.queue.length + this.inFlightKeys.size;
  }

  dispose(): void {
    this.disposed = true;
    this.generation += 1;
    this.queue = [];
    this.queuedKeys.clear();
    this.inFlightKeys.clear();
    if (this.pumpTimer) {
      clearTimeout(this.pumpTimer);
      this.pumpTimer = null;
    }
  }

  private schedulePump(delayMs: number): void {
    if (this.disposed || this.pumpTimer) return;
    this.pumpTimer = setTimeout(() => {
      this.pumpTimer = null;
      this.pump();
    }, Math.max(0, delayMs));
  }

  private pump(): void {
    if (this.disposed || this.queue.length === 0) return;

    const backoffMs = this.config.getBackoffRemainingMs();
    if (backoffMs > 0) {
      this.schedulePump(backoffMs + 100);
      return;
    }

    while (
      !this.disposed &&
      this.activeCount < this.config.concurrency &&
      this.queue.length > 0
    ) {
      const now = Date.now();
      const sinceLast = now - this.lastDispatchAt;
      if (this.lastDispatchAt > 0 && sinceLast < this.config.minIntervalMs) {
        this.schedulePump(this.config.minIntervalMs - sinceLast);
        return;
      }

      const next = this.queue.shift()!;
      this.queuedKeys.delete(next.key);

      if (this.config.isCached(next.key) || this.inFlightKeys.has(next.key)) {
        continue;
      }

      this.lastDispatchAt = Date.now();
      this.activeCount += 1;
      this.inFlightKeys.add(next.key);

      const gen = this.generation;
      void this.runTask(next.key, next.target, gen);
    }
  }

  private async runTask(
    key: string,
    target: LocalizationTarget,
    gen: number,
  ): Promise<void> {
    try {
      const outcome = await this.config.fetcher(target);
      if (this.disposed || this.generation !== gen) return;

      if (outcome.status === "rate_limited") {
        const backoffMs = this.config.recordRateLimit(outcome.retryAfterHeader);
        // Re-queue at front so visible item retries automatically once backoff ends
        if (!this.queuedKeys.has(key) && !this.config.isCached(key)) {
          this.queuedKeys.add(key);
          this.queue.unshift({ key, target });
        }
        this.schedulePump(backoffMs + 100);
      } else if (outcome.status === "ok") {
        this.config.onResult(target, key, outcome.data);
      }
    } catch {
      // Display falls back silently to stored record
    } finally {
      this.inFlightKeys.delete(key);
      this.activeCount = Math.max(0, this.activeCount - 1);
      if (!this.disposed && this.generation === gen) {
        this.pump();
      }
    }
  }
}
