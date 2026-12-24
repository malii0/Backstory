import { useState, useCallback, useRef, useEffect } from "react";
import { AIInsightResponse, MediaItem } from "@/lib/types";
import { fetchWithAuth } from "@/lib/fetchWithAuth";
import { type Lang, TRANSLATIONS } from "@/lib/i18n";

export function useAIRecommendations(userId?: string, lang: Lang = "tr") {
  const [data, setData] = useState<AIInsightResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stateKey = `${userId ?? ""}:${lang}`;
  const [prevStateKey, setPrevStateKey] = useState(stateKey);

  const requestIdRef = useRef(0);
  const stateKeyRef = useRef(stateKey);

  if (stateKey !== prevStateKey) {
    setPrevStateKey(stateKey);
    setData(null);
    setError(null);
    setLoading(false);
  }

  useEffect(() => {
    stateKeyRef.current = stateKey;
    requestIdRef.current += 1;
  }, [stateKey]);

  const cacheKey = userId ? `ai_insights_cache_${userId}_${lang}` : null;

  const fetchInsights = useCallback(
    async (
      watchlist: MediaItem[],
      favorites: MediaItem[],
      loggedKeys: string[],
      forceRefresh = false,
    ) => {
      if (!userId) {
        setError(TRANSLATIONS[lang].ai.authRequiredError);
        return;
      }

      if (!forceRefresh && cacheKey) {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          try {
            setData(JSON.parse(cached));
            return;
          } catch {}
        }
      }

      setLoading(true);
      setError(null);
      const requestId = ++requestIdRef.current;
      const expectedStateKey = stateKey;

      try {
        const res = await fetchWithAuth("/api/ai-recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ watchlist, favorites, loggedKeys, lang }),
        });

        if (
          requestIdRef.current !== requestId ||
          stateKeyRef.current !== expectedStateKey
        ) {
          return;
        }

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || TRANSLATIONS[lang].ai.fetchError);
        }

        const result: AIInsightResponse = await res.json();

        if (
          requestIdRef.current !== requestId ||
          stateKeyRef.current !== expectedStateKey
        ) {
          return;
        }

        if (cacheKey) {
          sessionStorage.setItem(cacheKey, JSON.stringify(result));
        }
        setData(result);
      } catch (err: unknown) {
        if (
          requestIdRef.current !== requestId ||
          stateKeyRef.current !== expectedStateKey
        ) {
          return;
        }
        const errorMessage =
          err instanceof Error ? err.message : TRANSLATIONS[lang].ai.fetchError;
        setError(errorMessage);
      } finally {
        if (
          requestIdRef.current === requestId &&
          stateKeyRef.current === expectedStateKey
        ) {
          setLoading(false);
        }
      }
    },
    [cacheKey, userId, lang, stateKey],
  );

  return { data, loading, error, fetchInsights };
}
