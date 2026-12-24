import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function getSupabaseConnectOrigin(): string | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.origin;
    }
  } catch {}
  return null;
}

export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isVercel = Boolean(process.env.VERCEL);
  const isDev = process.env.NODE_ENV === "development";
  const supabaseOrigin = getSupabaseConnectOrigin();

  const scriptSources = ["'self'", `'nonce-${nonce}'`];
  if (isDev) {
    scriptSources.push("'unsafe-eval'");
  }
  const connectSources = ["'self'"];

  if (supabaseOrigin) {
    connectSources.push(supabaseOrigin);
  }
  if (isVercel) {
    scriptSources.push("https://va.vercel-scripts.com");
    connectSources.push(
      "https://va.vercel-scripts.com",
      "https://vitals.vercel-insights.com",
    );
  }

  const cspHeader = [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https://image.tmdb.org data: blob:",
    "font-src 'self' data:",
    "frame-src 'self' https://www.youtube-nocookie.com",
    `connect-src ${connectSources.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set("Content-Security-Policy", cspHeader);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
