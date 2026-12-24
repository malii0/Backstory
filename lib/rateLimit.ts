import { redis } from "@/lib/redis";

const RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
else
  local ttl = redis.call("TTL", KEYS[1])
  if ttl == -1 then
    redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
  end
end
return current
`;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

interface MemoryRateEntry {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_RATE_ENTRIES = 10_000;
const memoryRateStore = new Map<string, MemoryRateEntry>();

function sanitizeIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64 || /\s/.test(trimmed)) return null;
  return trimmed;
}

export function getClientIp(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): string {
  if (env.VERCEL) {
    const vercelIp = sanitizeIp(
      req.headers.get("x-vercel-forwarded-for")?.split(",")[0],
    );
    return vercelIp ?? "unknown";
  }

  const forwardedFor = sanitizeIp(
    req.headers.get("x-forwarded-for")?.split(",")[0],
  );
  if (forwardedFor) return forwardedFor;

  const realIp = sanitizeIp(req.headers.get("x-real-ip"));
  if (realIp) return realIp;

  return "unknown";
}

export function checkInMemoryRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const existing = memoryRateStore.get(key);

  if (!existing || now >= existing.resetAt) {
    if (memoryRateStore.size >= MAX_MEMORY_RATE_ENTRIES) {
      for (const [k, v] of memoryRateStore.entries()) {
        if (now >= v.resetAt) {
          memoryRateStore.delete(k);
        }
      }
      if (memoryRateStore.size >= MAX_MEMORY_RATE_ENTRIES) {
        const oldestKey = memoryRateStore.keys().next().value;
        if (oldestKey !== undefined) {
          memoryRateStore.delete(oldestKey);
        }
      }
    }
    memoryRateStore.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: 1 <= limit,
      remaining: Math.max(0, limit - 1),
    };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= limit,
    remaining: Math.max(0, limit - existing.count),
  };
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  if (!redis) {
    return checkInMemoryRateLimit(key, limit, windowSeconds);
  }

  const count = await redis.eval<[number], number>(
    RATE_LIMIT_LUA,
    [key],
    [windowSeconds],
  );

  const numericCount = Number(count);
  return {
    allowed: numericCount <= limit,
    remaining: Math.max(0, limit - numericCount),
  };
}
