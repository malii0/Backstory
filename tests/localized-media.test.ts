import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLocalizedMeta,
  extractLocalizedMeta,
  getLocalizedCacheKey,
  sanitizeTmdbPosterPath,
} from "@/lib/localizedMedia";
import {
  clearLocalizedMediaCache,
  clearPerUserSessionStorage,
  readScopedSessionCache,
  writeScopedSessionCache,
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

test("extractLocalizedMeta extracts localized poster_path alongside title, name, and overview", () => {
  const meta = extractLocalizedMeta({
    title: "Interstellar",
    overview: "A team of explorers travel through a wormhole.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
  });

  assert.deepEqual(meta, {
    title: "Interstellar",
    overview: "A team of explorers travel through a wormhole.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
  });
});

test("sanitizeTmdbPosterPath rejects null, empty, and unsafe paths", () => {
  assert.equal(sanitizeTmdbPosterPath(null), undefined);
  assert.equal(sanitizeTmdbPosterPath(""), undefined);
  assert.equal(sanitizeTmdbPosterPath("https://evil.example/a.jpg"), undefined);
  assert.equal(sanitizeTmdbPosterPath("/../secret.jpg"), undefined);
  assert.equal(
    sanitizeTmdbPosterPath("/abc123_XYZ.jpg"),
    "/abc123_XYZ.jpg",
  );
});

test("applyLocalizedMeta overrides poster_path at display time without mutating stored item", () => {
  const stored: MediaItem = {
    id: 157336,
    media_type: "movie",
    title: "Yıldızlararası",
    overview: "Türkçe özet",
    poster_path: "/turkishPoster.jpg",
  };
  const snapshot = { ...stored };

  const localized = applyLocalizedMeta(stored, {
    title: "Interstellar",
    overview: "English overview",
    poster_path: "/englishPoster.jpg",
  });

  assert.equal(localized.title, "Interstellar");
  assert.equal(localized.overview, "English overview");
  assert.equal(localized.poster_path, "/englishPoster.jpg");
  assert.deepEqual(stored, snapshot);
});

test("applyLocalizedMeta falls back to default stored poster_path when localized poster is missing", () => {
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

test("versioned localized media cache is scoped per session and cleared by cleanup helpers", () => {
  const storage = new MemoryStorage();
  const enKey = getLocalizedCacheKey("en");
  const trKey = getLocalizedCacheKey("tr");

  writeScopedSessionCache(
    enKey,
    "local",
    { movie_1: { title: "Dune", poster_path: "/en-dune.jpg" } },
    storage,
  );
  writeScopedSessionCache(
    trKey,
    "local",
    { movie_1: { title: "Dune: Çöl Gezegeni", poster_path: "/tr-dune.jpg" } },
    storage,
  );

  assert.deepEqual(readScopedSessionCache(enKey, "local", storage), {
    movie_1: { title: "Dune", poster_path: "/en-dune.jpg" },
  });
  assert.equal(readScopedSessionCache(enKey, "cloud:user-a", storage), null);

  clearLocalizedMediaCache(storage);
  assert.equal(storage.length, 0);

  writeScopedSessionCache(trKey, "cloud:user-a", { movie_1: {} }, storage);
  clearPerUserSessionStorage(storage);
  assert.equal(storage.length, 0);
});
