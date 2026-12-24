import test from "node:test";
import assert from "node:assert/strict";
import {
  LogSessionController,
  buildSessionKey,
  loadCloudSessionLogs,
  runGuardedWrite,
} from "@/lib/logSessionGuard";
import {
  LOCALIZED_MEDIA_CACHE_PREFIX,
  clearOfflineLogCaches,
  clearPerUserSessionStorage,
  readScopedSessionCache,
  writeScopedSessionCache,
  type StorageLike,
} from "@/lib/sessionCleanup";
import type { LogMetadata } from "@/lib/types";

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeLog(id: number, title: string): LogMetadata {
  return {
    isCompleted: true,
    isWatchlist: false,
    rating: 8,
    watchCount: 1,
    runtime: 120,
    updatedAt: 1_700_000_000_000,
    itemData: {
      id,
      media_type: "movie",
      title,
    },
  };
}

test("local -> cloud transition resets state and blocks local data from being cached or saved under cloud account", async () => {
  const controller = new LogSessionController();
  const localTransition = controller.transition("local", null);
  const localToken = localTransition.next;

  assert.equal(buildSessionKey("local", undefined), "local");
  assert.equal(controller.isCacheWritable, false);

  // User signs in directly from local mode (never visits "none")
  const cloudTransition = controller.transition("cloud", "user-a");
  const cloudToken = cloudTransition.next;

  assert.equal(cloudTransition.leftCloudUserId, null);
  assert.equal(controller.isTokenCurrent(localToken), false);
  assert.equal(controller.isTokenCurrent(cloudToken), true);
  assert.equal(controller.isCacheWritable, false);
  assert.equal(controller.canWriteOfflineCacheFor("user-a"), false);

  // Stale local write must be blocked
  let staleLocalWriteCalled = false;
  const staleResult = await runGuardedWrite(controller, localToken, async () => {
    staleLocalWriteCalled = true;
    return true;
  });
  assert.equal(staleResult, false);
  assert.equal(staleLocalWriteCalled, false);

  // If cloud user has no offline cache and initial cloud reload fails,
  // cacheWritable MUST remain false so local or empty state is never persisted as user-a's cache
  let hydrated = false;
  let loadingDone = false;
  const failedLoad = await loadCloudSessionLogs({
    controller,
    token: cloudToken,
    getSessionUserId: async () => "user-a",
    readOfflineCache: () => null,
    reloadFromCloud: async () => ({ latest: true, ok: false }),
    onHydrateCache: () => {
      hydrated = true;
    },
    onLoadingDone: () => {
      loadingDone = true;
    },
  });

  assert.equal(failedLoad.ok, false);
  assert.equal(hydrated, false);
  assert.equal(loadingDone, true);
  assert.equal(controller.isCacheWritable, false);
  assert.equal(controller.canWriteOfflineCacheFor("user-a"), false);

  // Once cloud reload succeeds for user-a, cache writing is enabled only for user-a
  let afterOkCalled = false;
  const okLoad = await loadCloudSessionLogs({
    controller,
    token: cloudToken,
    getSessionUserId: async () => "user-a",
    readOfflineCache: () => null,
    reloadFromCloud: async () => ({ latest: true, ok: true }),
    onHydrateCache: () => {},
    onLoadingDone: () => {},
    onAfterCloudOk: () => {
      afterOkCalled = true;
    },
  });

  assert.equal(okLoad.ok, true);
  assert.equal(afterOkCalled, true);
  assert.equal(controller.canWriteOfflineCacheFor("user-a"), true);
  assert.equal(controller.canWriteOfflineCacheFor("user-b"), false);
});

test("cross-tab account switch (cloud user-a -> cloud user-b) isolates logs, blocks stale writes, and clears previous user cache", async () => {
  const controller = new LogSessionController();
  const localStorageMock = new MemoryStorage();

  const tA = controller.transition("cloud", "user-a").next;
  controller.enableOfflineCache(tA);
  assert.equal(controller.canWriteOfflineCacheFor("user-a"), true);

  localStorageMock.setItem(
    "backstory_offline_logs:user-a",
    JSON.stringify({ movie_1: makeLog(1, "User A Movie") }),
  );
  localStorageMock.setItem(
    "backstory_runtime_skip:user-a",
    JSON.stringify({ movie_99: Date.now() }),
  );
  localStorageMock.setItem(
    "backstory_offline_logs:user-b",
    JSON.stringify({ movie_2: makeLog(2, "User B Movie") }),
  );

  // Start an in-flight cloud reload for user-a that resolves AFTER cross-tab switch to user-b
  let resolveReloadA!: (value: { latest: boolean; ok: boolean }) => void;
  const reloadAPromise = new Promise<{ latest: boolean; ok: boolean }>(
    (resolve) => {
      resolveReloadA = resolve;
    },
  );

  let afterOkA = false;
  const loadAPromise = loadCloudSessionLogs({
    controller,
    token: tA,
    getSessionUserId: async () => "user-a",
    readOfflineCache: () => null,
    reloadFromCloud: () => reloadAPromise,
    onHydrateCache: () => {},
    onLoadingDone: () => {},
    onAfterCloudOk: () => {
      afterOkA = true;
    },
  });

  // Cross-tab auth change switches directly from user-a to user-b
  const switchResult = controller.transition("cloud", "user-b");
  const tB = switchResult.next;

  assert.equal(switchResult.leftCloudUserId, "user-a");
  assert.equal(buildSessionKey("cloud", "user-a") !== buildSessionKey("cloud", "user-b"), true);
  assert.equal(controller.isCacheWritable, false);
  assert.equal(controller.canWriteOfflineCacheFor("user-a"), false);
  assert.equal(controller.canWriteOfflineCacheFor("user-b"), false);

  // Cleanup for previous account removes only user-a caches
  clearOfflineLogCaches({
    onlyUserId: switchResult.leftCloudUserId!,
    storage: localStorageMock,
  });
  assert.equal(localStorageMock.getItem("backstory_offline_logs:user-a"), null);
  assert.equal(localStorageMock.getItem("backstory_runtime_skip:user-a"), null);
  assert.notEqual(
    localStorageMock.getItem("backstory_offline_logs:user-b"),
    null,
  );

  // Resolve user-a's late cloud load: must be completely ignored
  resolveReloadA({ latest: true, ok: true });
  const lateResultA = await loadAPromise;
  assert.equal(lateResultA.ok, false);
  assert.equal(afterOkA, false);
  assert.equal(controller.isCacheWritable, false);

  // Any queued write captured under user-a MUST NOT run after switching to user-b
  let userAWriteExecuted = false;
  const writeAResult = await runGuardedWrite(controller, tA, async () => {
    userAWriteExecuted = true;
    return true;
  });
  assert.equal(writeAResult, false);
  assert.equal(userAWriteExecuted, false);

  // Load user-b's cloud session and verify user-b writes succeed
  let hydratedUserB: Record<string, LogMetadata> | null = null;
  const loadB = await loadCloudSessionLogs({
    controller,
    token: tB,
    getSessionUserId: async () => "user-b",
    readOfflineCache: (uid) => {
      const raw = localStorageMock.getItem(`backstory_offline_logs:${uid}`);
      return raw ? (JSON.parse(raw) as Record<string, LogMetadata>) : null;
    },
    reloadFromCloud: async () => ({ latest: true, ok: true }),
    onHydrateCache: (logs) => {
      hydratedUserB = logs;
    },
    onLoadingDone: () => {},
  });

  assert.equal(loadB.ok, true);
  assert.equal(loadB.hydratedFromCache, true);
  assert.deepEqual(Object.keys(hydratedUserB ?? {}), ["movie_2"]);

  let userBWriteExecuted = false;
  const writeBResult = await runGuardedWrite(controller, tB, async () => {
    userBWriteExecuted = true;
    return true;
  });
  assert.equal(writeBResult, true);
  assert.equal(userBWriteExecuted, true);
});

test("loadCloudSessionLogs aborts if live Supabase session userId mismatches expected token userId", async () => {
  const controller = new LogSessionController();
  const tokenA = controller.transition("cloud", "user-a").next;

  let hydrated = false;
  let reloaded = false;
  const res = await loadCloudSessionLogs({
    controller,
    token: tokenA,
    getSessionUserId: async () => "user-b",
    readOfflineCache: () => ({ movie_1: makeLog(1, "Should Not Load") }),
    reloadFromCloud: async () => {
      reloaded = true;
      return { latest: true, ok: true };
    },
    onHydrateCache: () => {
      hydrated = true;
    },
    onLoadingDone: () => {},
  });

  assert.equal(res.ok, false);
  assert.equal(hydrated, false);
  assert.equal(reloaded, false);
  assert.equal(controller.isCacheWritable, false);
});

test("logout clears per-user sessionStorage, offline localStorage caches, and blocks writes in none mode", async () => {
  const sessionStorageMock = new MemoryStorage();
  const localStorageMock = new MemoryStorage();

  sessionStorageMock.setItem("ai_insights_cache_user-a_tr", '{"ok":true}');
  sessionStorageMock.setItem("ai_insights_cache_user-a_en", '{"ok":true}');
  writeScopedSessionCache(
    `${LOCALIZED_MEDIA_CACHE_PREFIX}tr`,
    "cloud:user-a",
    { movie_1: { title: "Gizli Film" } },
    sessionStorageMock,
  );
  sessionStorageMock.setItem("backstory_local_banner_dismissed", "1");
  sessionStorageMock.setItem("unrelated_session_key", "keep");

  localStorageMock.setItem("backstory_offline_logs", "{}");
  localStorageMock.setItem("backstory_offline_logs:user-a", "{}");
  localStorageMock.setItem("backstory_runtime_skip:user-a", "{}");
  localStorageMock.setItem("backstory-theme-mode", "dark");

  clearPerUserSessionStorage(sessionStorageMock);
  clearOfflineLogCaches({ storage: localStorageMock });

  assert.equal(sessionStorageMock.getItem("ai_insights_cache_user-a_tr"), null);
  assert.equal(sessionStorageMock.getItem("ai_insights_cache_user-a_en"), null);
  assert.equal(
    sessionStorageMock.getItem(`${LOCALIZED_MEDIA_CACHE_PREFIX}tr`),
    null,
  );
  assert.equal(
    sessionStorageMock.getItem("backstory_local_banner_dismissed"),
    null,
  );
  assert.equal(sessionStorageMock.getItem("unrelated_session_key"), "keep");

  assert.equal(localStorageMock.getItem("backstory_offline_logs"), null);
  assert.equal(localStorageMock.getItem("backstory_offline_logs:user-a"), null);
  assert.equal(localStorageMock.getItem("backstory_runtime_skip:user-a"), null);
  assert.equal(localStorageMock.getItem("backstory-theme-mode"), "dark");

  const controller = new LogSessionController();
  const noneToken = controller.transition("none", null).next;
  let writeAttempted = false;
  const wrote = await runGuardedWrite(controller, noneToken, async () => {
    writeAttempted = true;
    return true;
  });
  assert.equal(wrote, false);
  assert.equal(writeAttempted, false);
});

test("scoped localized sessionStorage cache rejects cross-account and legacy unscoped entries", () => {
  const sessionStorageMock = new MemoryStorage();
  const key = `${LOCALIZED_MEDIA_CACHE_PREFIX}en`;

  writeScopedSessionCache(
    key,
    "cloud:user-a",
    { movie_42: { title: "User A Title" } },
    sessionStorageMock,
  );

  // Same user can read it
  assert.deepEqual(
    readScopedSessionCache(key, "cloud:user-a", sessionStorageMock),
    { movie_42: { title: "User A Title" } },
  );

  // Different account cannot read it, and stale entry is evicted
  assert.equal(
    readScopedSessionCache(key, "cloud:user-b", sessionStorageMock),
    null,
  );
  assert.equal(sessionStorageMock.getItem(key), null);

  // Legacy unscoped entry is also rejected and cleared
  sessionStorageMock.setItem(key, JSON.stringify({ movie_42: { title: "Old" } }));
  assert.equal(
    readScopedSessionCache(key, "local", sessionStorageMock),
    null,
  );
  assert.equal(sessionStorageMock.getItem(key), null);
});
