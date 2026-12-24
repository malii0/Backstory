import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectBrowserWatchRegion,
  resolveWatchRegion,
  getWatchRegionName,
  getWatchRegionStorageKey,
} from "../lib/region";

describe("watch region resolution", () => {
  it("extracts supported country from BCP 47 browser locale tags", () => {
    assert.equal(detectBrowserWatchRegion(["en-GB", "en"]), "GB");
    assert.equal(detectBrowserWatchRegion(["de-AT"]), "AT");
    assert.equal(detectBrowserWatchRegion(["tr-TR"]), "TR");
    assert.equal(detectBrowserWatchRegion(["zh-Hant-SG"]), "SG");
  });

  it("falls back to language default when no region subtag is present", () => {
    assert.equal(detectBrowserWatchRegion(["de"]), "DE");
    assert.equal(detectBrowserWatchRegion(["tr"]), "TR");
    assert.equal(detectBrowserWatchRegion(["ja"]), "JP");
    assert.equal(detectBrowserWatchRegion(["en"]), "US");
  });

  it("keeps existing signed-in users on TR when no per-user region is saved", () => {
    assert.equal(resolveWatchRegion(null, true, ["en-US"]), "TR");
    assert.equal(resolveWatchRegion(null, true, ["de-DE"]), "TR");
  });

  it("defaults to TR while auth is still loading", () => {
    assert.equal(resolveWatchRegion(null, false, ["en-US"], true), "TR");
  });

  it("scopes region storage keys separately for cloud users and local mode", () => {
    assert.equal(
      getWatchRegionStorageKey("cloud", "user-123"),
      "backstory-watch-region:user:user-123",
    );
    assert.equal(getWatchRegionStorageKey("cloud", undefined), null);
    assert.equal(
      getWatchRegionStorageKey("local"),
      "backstory-watch-region:local",
    );
    assert.equal(getWatchRegionStorageKey("none"), null);
  });

  it("respects an explicit saved region for both signed-in and local users", () => {
    assert.equal(resolveWatchRegion("GB", true, ["tr-TR"]), "GB");
    assert.equal(resolveWatchRegion("DE", false, ["en-US"]), "DE");
  });

  it("defaults local users from browser locale", () => {
    assert.equal(resolveWatchRegion(null, false, ["fr-FR"]), "FR");
    assert.equal(resolveWatchRegion(null, false, ["en-CA"]), "CA");
  });

  it("formats region names in TR and EN", () => {
    assert.equal(getWatchRegionName("TR", "tr"), "Türkiye");
    assert.equal(getWatchRegionName("TR", "en"), "Turkey");
    assert.equal(getWatchRegionName("DE", "tr"), "Almanya");
    assert.equal(getWatchRegionName("DE", "en"), "Germany");
  });
});
