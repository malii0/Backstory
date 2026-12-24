import { NextRequest, NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { verifyServerAuth } from "@/lib/serverAuth";
import {
  checkRateLimit,
  checkInMemoryRateLimit,
  getClientIp,
} from "@/lib/rateLimit";
import { validateTmdbProxyParams } from "@/lib/tmdbValidation";

const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

export async function GET(request: NextRequest) {
  if (!TMDB_API_KEY) {
    return NextResponse.json(
      { error: "Server configuration error: TMDB API Key is missing." },
      { status: 500 },
    );
  }

  const hasAuthHeader = Boolean(request.headers.get("authorization"));
  const userId = hasAuthHeader ? await verifyServerAuth(request) : null;
  if (hasAuthHeader && !userId) {
    return NextResponse.json(
      { error: "Yetkisiz erişim. Giriş yapman gerekiyor." },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const validation = validateTmdbProxyParams(searchParams);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  const { endpoint, tmdbLanguage, allowedEntries } = validation;
  const rateLimitMessage =
    tmdbLanguage === "en-US"
      ? "Too many requests. Try again in a minute."
      : "Çok fazla istek gönderdin. Bir dakika sonra tekrar dene.";

  const rateKey = userId
    ? `ratelimit:tmdb:${userId}`
    : `ratelimit:tmdb:ip:${getClientIp(request)}`;
  const rateLimit = userId ? 300 : 100;
  const rateWindowSeconds = 60;

  try {
    const { allowed } = await checkRateLimit(
      rateKey,
      rateLimit,
      rateWindowSeconds,
    );
    if (!allowed) {
      return NextResponse.json(
        { error: rateLimitMessage },
        {
          status: 429,
          headers: { "Retry-After": String(rateWindowSeconds) },
        },
      );
    }
  } catch (err) {
    console.error("TMDB RATE LIMIT REDIS ERROR:", err);
    const { allowed } = checkInMemoryRateLimit(
      rateKey,
      rateLimit,
      rateWindowSeconds,
    );
    if (!allowed) {
      return NextResponse.json(
        { error: rateLimitMessage },
        {
          status: 429,
          headers: { "Retry-After": String(rateWindowSeconds) },
        },
      );
    }
  }

  const targetUrl = new URL(`${TMDB_BASE_URL}${endpoint}`);
  targetUrl.searchParams.set("api_key", TMDB_API_KEY);
  targetUrl.searchParams.set("language", tmdbLanguage);

  const canonicalEntries: Array<[string, string]> = [
    ["language", tmdbLanguage],
    ...allowedEntries,
  ];
  canonicalEntries.sort(([a], [b]) => a.localeCompare(b));

  const cacheParams = new URLSearchParams();
  for (const [k, v] of canonicalEntries) {
    cacheParams.append(k, v);
  }
  for (const [k, v] of allowedEntries) {
    targetUrl.searchParams.set(k, v);
  }

  const cacheKey = `tmdb:${endpoint}?${cacheParams.toString()}`;

  if (redis) {
    try {
      const cachedData = await redis.get(cacheKey);
      if (cachedData) {
        const parsedData =
          typeof cachedData === "string" ? JSON.parse(cachedData) : cachedData;
        return NextResponse.json(parsedData, {
          headers: {
            "X-Cache": "HIT",
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    } catch {}
  }

  try {
    const res = await fetch(targetUrl.toString(), {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      return NextResponse.json(
        { error: errorData.status_message || "TMDB API error" },
        { status: res.status },
      );
    }

    const data = await res.json();

    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(data), { ex: 86400 });
      } catch {}
    }

    return NextResponse.json(data, {
      headers: {
        "X-Cache": "MISS",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    if (isTimeout) {
      return NextResponse.json(
        {
          error:
            tmdbLanguage === "en-US"
              ? "TMDB took too long to respond. Try again."
              : "TMDB yanıt vermekte gecikti. Tekrar dene.",
        },
        { status: 504 },
      );
    }
    return NextResponse.json(
      {
        error:
          tmdbLanguage === "en-US"
            ? "Could not reach TMDB right now. Try again."
            : "TMDB'ye şu anda ulaşılamıyor. Tekrar dene.",
      },
      { status: 500 },
    );
  }
}
