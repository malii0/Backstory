import test from "node:test";
import assert from "node:assert/strict";
import { getClientIp } from "@/lib/rateLimit";
import { validateTmdbProxyParams } from "@/lib/tmdbValidation";
import {
  getTmdbBackoffRemainingMs,
  parseRetryAfterMs,
  recordTmdbRateLimit,
  resetTmdbBackoff,
} from "@/lib/tmdbRateLimitBackoff";

test("getClientIp trusts only x-vercel-forwarded-for on Vercel and ignores spoofed headers", () => {
  const reqWithSpoof = new Request("https://example.com/api/tmdb", {
    headers: {
      "x-forwarded-for": "1.2.3.4",
      "x-real-ip": "5.6.7.8",
    },
  });
  assert.equal(getClientIp(reqWithSpoof, { VERCEL: "1" }), "unknown");

  const reqOnVercel = new Request("https://example.com/api/tmdb", {
    headers: {
      "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
      "x-forwarded-for": "1.2.3.4",
    },
  });
  assert.equal(getClientIp(reqOnVercel, { VERCEL: "1" }), "203.0.113.10");

  // Off Vercel, spoofed x-vercel-forwarded-for must not override x-forwarded-for
  const reqSelfHosted = new Request("https://example.com/api/tmdb", {
    headers: {
      "x-vercel-forwarded-for": "198.51.100.99",
      "x-forwarded-for": "192.0.2.44, 10.0.0.1",
    },
  });
  assert.equal(getClientIp(reqSelfHosted, {}), "192.0.2.44");
});

test("validateTmdbProxyParams accepts valid app queries and rejects abused parameters", () => {
  const validDetail = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/movie/550",
      language: "en-US",
      append_to_response: "recommendations,similar,videos,watch/providers,external_ids,credits,images",
      include_image_language: "en,null",
    }),
  );
  assert.equal(validDetail.ok, true);

  const validDiscover = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/discover/movie",
      language: "tr-TR",
      page: "2",
      sort_by: "primary_release_date.desc",
      "vote_count.gte": "1500",
      "vote_average.gte": "7.5",
      with_genres: "878",
      without_genres: "27,10749",
      "with_runtime.gte": "90",
      "with_runtime.lte": "150",
      with_watch_providers: "8",
      watch_region: "TR",
      "primary_release_date.gte": "2000-01-01",
      "primary_release_date.lte": "2024-12-31",
    }),
  );
  assert.equal(validDiscover.ok, true);

  const validTvDiscover = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/discover/tv",
      language: "en-US",
      sort_by: "first_air_date.desc",
      with_genres: "10765",
      without_genres: "10764",
    }),
  );
  assert.equal(validTvDiscover.ok, true);

  const badRuntime = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/discover/movie",
      "with_runtime.lte": "9999",
    }),
  );
  assert.equal(badRuntime.ok, false);

  // Disallowed endpoint -> 403
  const badEndpoint = validateTmdbProxyParams(
    new URLSearchParams({ endpoint: "/account/123" }),
  );
  assert.equal(badEndpoint.ok, false);
  if (!badEndpoint.ok) assert.equal(badEndpoint.status, 403);

  // Disallowed append_to_response token -> 400
  const badAppend = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/movie/550",
      append_to_response: "credits,account_states",
    }),
  );
  assert.equal(badAppend.ok, false);
  if (!badAppend.ok) assert.equal(badAppend.status, 400);

  // Unknown extra parameter -> 400
  const extraParam = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/search/movie",
      query: "Matrix",
      include_adult: "true",
    }),
  );
  assert.equal(extraParam.ok, false);
  if (!extraParam.ok) assert.equal(extraParam.status, 400);

  // Invalid sort_by -> 400
  const badSort = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/discover/movie",
      sort_by: "revenue.desc",
    }),
  );
  assert.equal(badSort.ok, false);

  // Invalid date -> 400
  const badDate = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/discover/movie",
      "primary_release_date.gte": "2024-02-31",
    }),
  );
  assert.equal(badDate.ok, false);

  // Overly long query -> 400
  const longQuery = validateTmdbProxyParams(
    new URLSearchParams({
      endpoint: "/search/multi",
      query: "a".repeat(151),
    }),
  );
  assert.equal(longQuery.ok, false);
});

test("tmdbRateLimitBackoff parses Retry-After and enforces backoff window", () => {
  resetTmdbBackoff();
  assert.equal(getTmdbBackoffRemainingMs(1000), 0);

  assert.equal(parseRetryAfterMs("30"), 30_000);
  assert.equal(parseRetryAfterMs("1"), 5_000);
  assert.equal(parseRetryAfterMs("999"), 120_000);
  assert.equal(parseRetryAfterMs(null), 60_000);

  recordTmdbRateLimit("45", 10_000);
  assert.equal(getTmdbBackoffRemainingMs(20_000), 35_000);
  assert.equal(getTmdbBackoffRemainingMs(60_000), 0);

  resetTmdbBackoff();
});
