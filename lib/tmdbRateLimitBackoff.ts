const DEFAULT_RETRY_AFTER_SECONDS = 60;
const MIN_RETRY_AFTER_SECONDS = 5;
const MAX_RETRY_AFTER_SECONDS = 120;

let backoffUntilMs = 0;

export function parseRetryAfterMs(headerValue?: string | null): number {
  if (!headerValue) {
    return DEFAULT_RETRY_AFTER_SECONDS * 1000;
  }

  const trimmed = headerValue.trim();
  const numericSeconds = Number(trimmed);
  if (Number.isFinite(numericSeconds) && numericSeconds > 0) {
    const clamped = Math.min(
      MAX_RETRY_AFTER_SECONDS,
      Math.max(MIN_RETRY_AFTER_SECONDS, Math.ceil(numericSeconds)),
    );
    return clamped * 1000;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const diffSeconds = Math.ceil((parsedDate - Date.now()) / 1000);
    if (diffSeconds > 0) {
      const clamped = Math.min(
        MAX_RETRY_AFTER_SECONDS,
        Math.max(MIN_RETRY_AFTER_SECONDS, diffSeconds),
      );
      return clamped * 1000;
    }
  }

  return DEFAULT_RETRY_AFTER_SECONDS * 1000;
}

export function recordTmdbRateLimit(
  retryAfterHeader?: string | null,
  now: number = Date.now(),
): number {
  const delayMs = parseRetryAfterMs(retryAfterHeader);
  const nextUntil = now + delayMs;
  if (nextUntil > backoffUntilMs) {
    backoffUntilMs = nextUntil;
  }
  return delayMs;
}

export function getTmdbBackoffRemainingMs(now: number = Date.now()): number {
  return Math.max(0, backoffUntilMs - now);
}

export function resetTmdbBackoff(): void {
  backoffUntilMs = 0;
}
