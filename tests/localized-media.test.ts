import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLocalizedMeta,
  extractLocalizedMeta,
  getLocalizedCacheKey,
  isLocalizedEntryFresh,
  pruneLocalizedCache,
  readPersistentLocalizedCache,
  sanitizeLocalizedGenres,
  sanitizeTmdbPosterPath,
  writePersistentLocalizedCache,
  type LocalizedCacheMap,
} from "@/lib/localizedMedia";
import {
  LocalizedMediaScheduler,
  type FetchOutcome,
  type LocalizationTarget,
} from "@/lib/localizedMediaQueue";
import {
  clearLocalizedMediaCache,
  clearOfflineLogCaches,
  clearPerUserSessionStorage,
  type StorageLike,
} from "@/lib/sessionCleanup";
import type { MediaItem } from "@/lib/types";

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

test("extractLocalizedMeta extracts title, overview, genres, and poster_path", () => {
  const meta = extractLocalizedMeta({
    title: "Interstellar",
    overview: "A team of explorers travel through a wormhole.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    genres: [
      { id: 12, name: "Adventure" },
      { id: 878, name: " Science Fiction " },
      { id: 12, name: "Duplicate" },
      { id: -1, name: "Invalid" },
      { id: 18, name: "" },
    ],
  });

  assert.deepEqual(meta, {
    title: "Interstellar",
    overview: "A team of explorers travel through a wormhole.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    genres: [
      { id: 12, name: "Adventure" },
      { id: 878, name: "Science Fiction" },
    ],
  });
});

test("sanitizeTmdbPosterPath and sanitizeLocalizedGenres reject invalid values", () => {
  assert.equal(sanitizeTmdbPosterPath(null), undefined);
  assert.equal(sanitizeTmdbPosterPath(""), undefined);
  assert.equal(sanitizeTmdbPosterPath("https://evil.example/a.jpg"), undefined);
  assert.equal(sanitizeTmdbPosterPath("/../secret.jpg"), undefined);
  assert.equal(
    sanitizeTmdbPosterPath("/abc123_XYZ.jpg"),
    "/abc123_XYZ.jpg",
  );
  assert.equal(sanitizeLocalizedGenres(null), undefined);
  assert.equal(sanitizeLocalizedGenres([]), undefined);
  assert.equal(sanitizeLocalizedGenres([{ id: "bad", name: "Drama" }]), undefined);
});

test("applyLocalizedMeta overrides fields at display time without mutating stored item", () => {
  const stored: MediaItem = {
    id: 157336,
    media_type: "movie",
    title: "Yıldızlararası",
    overview: "Türkçe özet",
    poster_path: "/turkishPoster.jpg",
  };
  const snapshot = structuredClone(stored);

  const localized = applyLocalizedMeta(stored, {
    title: "Interstellar",
    overview: "English overview",
    poster_path: "/englishPoster.jpg",
    genres: [
      { id: 12, name: "Adventure" },
      { id: 18, name: "Drama" },
    ],
  });

  assert.equal(localized.title, "Interstellar");
  assert.equal(localized.overview, "English overview");
  assert.equal(localized.poster_path, "/englishPoster.jpg");
  assert.deepEqual(localized.genre_ids, [12, 18]);
  assert.deepEqual(stored, snapshot);
});

test("applyLocalizedMeta falls back to stored poster_path when localized poster is missing", () => {
  const stored: MediaItem = {
    id: 496243,
    media_type: "movie",
    title: "Parazit",
    poster_path: "/defaultPoster.jpg",
  };

  const localized = applyLocalizedMeta(stored, {
    title: "Parasite",
    overview: "English overview",
  });

  assert.equal(localized.title, "Parasite");
  assert.equal(localized.poster_path, "/defaultPoster.jpg");
});

test("pruneLocalizedCache enforces TTL expiry, maxEntries, and maxBytes limits", () => {
  const now = 1_000_000;
  const ttlMs = 10_000;
  const entries: LocalizedCacheMap = {
    movie_expired: { title: "Old", cachedAt: now - ttlMs - 1 },
    movie_1: { title: "One", overview: "A".repeat(40), cachedAt: now - 400 },
    movie_2: { title: "Two", overview: "B".repeat(40), cachedAt: now - 300 },
    movie_3: { title: "Three", overview: "C".repeat(40), cachedAt: now - 200 },
    movie_4: { title: "Four", overview: "D".repeat(40), cachedAt: now - 100 },
  };

  assert.equal(isLocalizedEntryFresh(entries.movie_expired, now, ttlMs), false);
  assert.equal(isLocalizedEntryFresh(entries.movie_4, now, ttlMs), true);

  const byCount = pruneLocalizedCache(entries, {
    now,
    ttlMs,
    maxEntries: 2,
    maxBytes: 100_000,
    sessionKey: "local",
  });
  assert.deepEqual(Object.keys(byCount), ["movie_4", "movie_3"]);

  const byBytes = pruneLocalizedCache(entries, {
    now,
    ttlMs,
    maxEntries: 10,
    maxBytes: 220,
    sessionKey: "local",
  });
  const serialized = JSON.stringify({ sessionKey: "local", entries: byBytes });
  assert.ok(serialized.length <= 220);
  assert.ok(Object.keys(byBytes).includes("movie_4"));
  assert.ok(!Object.keys(byBytes).includes("movie_expired"));
});

test("persistent localized cache stores per language, enforces session isolation, and clears on logout/account switch", () => {
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  const now = 5_000_000;

  writePersistentLocalizedCache(
    "en",
    "local",
    {
      movie_1: {
        title: "Dune",
        overview: "Desert planet",
        poster_path: "/en-dune.jpg",
        genres: [{ id: 878, name: "Science Fiction" }],
        cachedAt: now,
      },
    },
    { storage: local, now },
  );
  writePersistentLocalizedCache(
    "tr",
    "local",
    {
      movie_1: {
        title: "Dune: Çöl Gezegeni",
        poster_path: "/tr-dune.jpg",
        cachedAt: now,
      },
    },
    { storage: local, now },
  );

  const enRead = readPersistentLocalizedCache("en", "local", {
    storage: local,
    now: now + 1000,
  });
  assert.equal(enRead.movie_1?.title, "Dune");
  assert.equal(enRead.movie_1?.poster_path, "/en-dune.jpg");
  assert.deepEqual(enRead.movie_1?.genres, [
    { id: 878, name: "Science Fiction" },
  ]);

  // Different account cannot read previous session's cache and purges it
  const wrongAccountRead = readPersistentLocalizedCache("en", "cloud:user-a", {
    storage: local,
    now: now + 1000,
  });
  assert.deepEqual(wrongAccountRead, {});
  assert.equal(local.getItem(getLocalizedCacheKey("en")), null);

  // Logout / account switch cleanup clears both sessionStorage and localStorage
  session.setItem(getLocalizedCacheKey("en"), "legacy");
  writePersistentLocalizedCache(
    "en",
    "cloud:user-a",
    { movie_2: { title: "Arrival", cachedAt: now } },
    { storage: local, now },
  );
  clearPerUserSessionStorage(session, local);
  assert.equal(session.length, 0);
  assert.equal(local.getItem(getLocalizedCacheKey("en")), null);
  assert.equal(local.getItem(getLocalizedCacheKey("tr")), null);

  writePersistentLocalizedCache(
    "en",
    "cloud:user-b",
    { movie_3: { title: "Heat", cachedAt: now } },
    { storage: local, now },
  );
  clearOfflineLogCaches({ storage: local });
  assert.equal(local.getItem(getLocalizedCacheKey("en")), null);

  writePersistentLocalizedCache(
    "en",
    "local",
    { movie_4: { title: "Alien", cachedAt: now } },
    { storage: local, now },
  );
  clearLocalizedMediaCache(session, local);
  assert.equal(local.length, 0);
});

test("LocalizedMediaScheduler respects concurrency limit, deduplicates requests, and prioritizes high priority", async () => {
  let active = 0;
  let maxActive = 0;
  const fetchOrder: string[] = [];
  const cached = new Set<string>();
  const resolvers: Array<() => void> = [];

  const scheduler = new LocalizedMediaScheduler({
    concurrency: 2,
    minIntervalMs: 0,
    isCached: (key) => cached.has(key),
    getBackoffRemainingMs: () => 0,
    recordRateLimit: () => 50,
    fetcher: async (target: LocalizationTarget): Promise<FetchOutcome> => {
      const key = `${target.mediaType}_${target.id}`;
      fetchOrder.push(key);
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => {
        resolvers.push(() => {
          active -= 1;
          resolve();
        });
      });
      return { status: "ok", data: { title: `Title ${target.id}` } };
    },
    onResult: (_target, key) => {
      cached.add(key);
    },
  });

  // Enqueue 4 items; 1 and 2 start immediately, 3 and 4 stay queued
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 1 }), true);
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 2 }), true);
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 3 }), true);
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 4 }), true);

  // Deduplicate in-flight and queued items
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 1 }), false);
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 3 }), false);

  // Promote item 4 to high priority ahead of item 3
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 4 }, "high"), false);

  assert.equal(maxActive, 2);
  assert.deepEqual(fetchOrder, ["movie_1", "movie_2"]);

  // Release all tasks in turn
  while (resolvers.length > 0 || scheduler.getPendingCount() > 0) {
    const next = resolvers.shift();
    if (next) next();
    await new Promise((r) => setTimeout(r, 5));
  }

  assert.equal(maxActive, 2);
  assert.deepEqual(fetchOrder, ["movie_1", "movie_2", "movie_4", "movie_3"]);
  assert.equal(cached.size, 4);

  // Already cached item is not re-enqueued
  assert.equal(scheduler.enqueue({ mediaType: "movie", id: 1 }), false);
  scheduler.dispose();
});

test("LocalizedMediaScheduler handles 429 backoff and retries without a fixed total cap", async () => {
  const cached = new Set<string>();
  let backoffUntil = 0;
  let rateLimitedOnce = false;
  let attemptsForItem2 = 0;

  const scheduler = new LocalizedMediaScheduler({
    concurrency: 3,
    minIntervalMs: 0,
    isCached: (key) => cached.has(key),
    getBackoffRemainingMs: () => Math.max(0, backoffUntil - Date.now()),
    recordRateLimit: () => {
      backoffUntil = Date.now() + 25;
      return 25;
    },
    fetcher: async (target: LocalizationTarget): Promise<FetchOutcome> => {
      if (target.id === 2) {
        attemptsForItem2 += 1;
        if (!rateLimitedOnce) {
          rateLimitedOnce = true;
          return { status: "rate_limited", retryAfterHeader: "1" };
        }
      }
      return { status: "ok", data: { title: `Movie ${target.id}` } };
    },
    onResult: (_target, key) => {
      cached.add(key);
    },
  });

  // Enqueue 65 items to confirm there is no 25/40 fixed cap
  const totalItems = 65;
  for (let id = 1; id <= totalItems; id++) {
    scheduler.enqueue({ mediaType: "movie", id });
  }

  const deadline = Date.now() + 3000;
  while (cached.size < totalItems && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 10));
  }

  assert.equal(attemptsForItem2, 2);
  assert.equal(cached.size, totalItems);
  scheduler.dispose();
});

test("LocalizedMediaScheduler ignores late results after dispose", async () => {
  let receivedResults = 0;
  const resolvers: Array<() => void> = [];

  const scheduler = new LocalizedMediaScheduler({
    concurrency: 1,
    minIntervalMs: 0,
    isCached: () => false,
    getBackoffRemainingMs: () => 0,
    recordRateLimit: () => 50,
    fetcher: async (): Promise<FetchOutcome> => {
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      return { status: "ok", data: { title: "Late Result" } };
    },
    onResult: () => {
      receivedResults += 1;
    },
  });

  scheduler.enqueue({ mediaType: "movie", id: 99 });
  scheduler.dispose();
  assert.equal(resolvers.length, 1);
  resolvers[0]();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(receivedResults, 0);
});
