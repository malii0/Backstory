import type { LogMetadata } from "./types";

export type StorageMode = "none" | "cloud" | "local";

export interface SessionToken {
  readonly epoch: number;
  readonly storageMode: StorageMode;
  readonly userId: string | null;
}

export interface SessionTransitionResult {
  readonly prev: SessionToken;
  readonly next: SessionToken;
  readonly leftCloudUserId: string | null;
}

export function buildSessionKey(
  storageMode: StorageMode,
  userId?: string | null,
): string {
  return storageMode === "cloud" ? `cloud:${userId ?? ""}` : storageMode;
}

export class LogSessionController {
  private epoch = 0;
  private storageMode: StorageMode = "none";
  private userId: string | null = null;
  private cacheWritable = false;

  get current(): SessionToken {
    return {
      epoch: this.epoch,
      storageMode: this.storageMode,
      userId: this.userId,
    };
  }

  get isCacheWritable(): boolean {
    return this.cacheWritable;
  }

  transition(
    nextMode: StorageMode,
    nextUserId?: string | null,
  ): SessionTransitionResult {
    const prev = this.current;
    const normalizedUserId = nextMode === "cloud" ? (nextUserId ?? null) : null;

    this.epoch += 1;
    this.storageMode = nextMode;
    this.userId = normalizedUserId;
    this.cacheWritable = false;

    const leftCloudUserId =
      prev.storageMode === "cloud" &&
      prev.userId &&
      (nextMode !== "cloud" || prev.userId !== normalizedUserId)
        ? prev.userId
        : null;

    return {
      prev,
      next: this.current,
      leftCloudUserId,
    };
  }

  captureToken(): SessionToken {
    return this.current;
  }

  isTokenCurrent(token: SessionToken): boolean {
    return (
      this.epoch === token.epoch &&
      this.storageMode === token.storageMode &&
      this.userId === token.userId
    );
  }

  enableOfflineCache(token: SessionToken): boolean {
    if (
      !this.isTokenCurrent(token) ||
      token.storageMode !== "cloud" ||
      !token.userId
    ) {
      return false;
    }
    this.cacheWritable = true;
    return true;
  }

  canWriteOfflineCacheFor(userId: string | null | undefined): boolean {
    return (
      this.cacheWritable &&
      this.storageMode === "cloud" &&
      Boolean(userId) &&
      this.userId === userId
    );
  }
}

export interface LoadCloudSessionDeps {
  controller: LogSessionController;
  token: SessionToken;
  getSessionUserId: () => Promise<string | null>;
  readOfflineCache: (userId: string) => Record<string, LogMetadata> | null;
  reloadFromCloud: (
    token: SessionToken,
  ) => Promise<{ latest: boolean; ok: boolean }>;
  onHydrateCache: (logs: Record<string, LogMetadata>) => void;
  onLoadingDone: () => void;
  onAfterCloudOk?: () => void;
}

export async function loadCloudSessionLogs(
  deps: LoadCloudSessionDeps,
): Promise<{ ok: boolean; hydratedFromCache: boolean }> {
  const {
    controller,
    token,
    getSessionUserId,
    readOfflineCache,
    reloadFromCloud,
    onHydrateCache,
    onLoadingDone,
    onAfterCloudOk,
  } = deps;

  if (token.storageMode !== "cloud" || !token.userId) {
    if (controller.isTokenCurrent(token)) {
      onLoadingDone();
    }
    return { ok: false, hydratedFromCache: false };
  }

  let hydratedFromCache = false;
  try {
    const activeUid = await getSessionUserId();
    if (!controller.isTokenCurrent(token)) {
      return { ok: false, hydratedFromCache: false };
    }

    if (!activeUid || activeUid !== token.userId) {
      onLoadingDone();
      return { ok: false, hydratedFromCache: false };
    }

    const cachedLogs = readOfflineCache(activeUid);
    if (cachedLogs) {
      onHydrateCache(cachedLogs);
      controller.enableOfflineCache(token);
      onLoadingDone();
      hydratedFromCache = true;
    }
  } catch {
    if (!controller.isTokenCurrent(token)) {
      return { ok: false, hydratedFromCache: false };
    }
  }

  const { latest, ok } = await reloadFromCloud(token);
  if (!controller.isTokenCurrent(token)) {
    return { ok: false, hydratedFromCache };
  }

  if (ok) {
    controller.enableOfflineCache(token);
  }
  if (latest) {
    onLoadingDone();
  }
  if (ok && onAfterCloudOk) {
    onAfterCloudOk();
  }

  return { ok, hydratedFromCache };
}

export async function runGuardedWrite(
  controller: LogSessionController,
  token: SessionToken,
  writeFn: () => Promise<boolean>,
): Promise<boolean> {
  if (!controller.isTokenCurrent(token)) {
    return false;
  }
  if (token.storageMode === "none") {
    return false;
  }
  if (token.storageMode === "cloud" && !token.userId) {
    return false;
  }
  return writeFn();
}
