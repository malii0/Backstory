import { supabase } from "./supabase";

let refreshPromise: Promise<string | null> | null = null;

function refreshAccessTokenOnce(): Promise<string | null> {
  if (!supabase) return Promise.resolve(null);
  if (!refreshPromise) {
    const client = supabase;
    refreshPromise = client.auth
      .refreshSession()
      .then(({ data, error }) => {
        if (error || !data.session?.access_token) {
          return null;
        }
        return data.session.access_token;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function fetchWithAuth(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  if (!supabase) {
    return fetch(input, init);
  }

  let accessToken: string | null = null;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    accessToken = session?.access_token ?? null;
  } catch {
    accessToken = null;
  }

  const headers = new Headers(init?.headers);
  const hadSession = Boolean(accessToken);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(input, { ...init, headers });

  if (
    response.status === 401 &&
    hadSession &&
    (init?.body === undefined || typeof init.body === "string")
  ) {
    const newAccessToken = await refreshAccessTokenOnce();
    if (!newAccessToken) {
      return response;
    }

    const retryHeaders = new Headers(init?.headers);
    retryHeaders.set("Authorization", `Bearer ${newAccessToken}`);
    return fetch(input, { ...init, headers: retryHeaders });
  }

  return response;
}
