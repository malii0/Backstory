export interface TmdbEndpointRule {
  pattern: RegExp;
  allowedParams: ReadonlySet<string>;
}

export const ALLOWED_TMDB_PATTERNS: readonly TmdbEndpointRule[] = [
  {
    pattern: /^\/search\/multi$/,
    allowedParams: new Set(["query", "page"]),
  },
  {
    pattern: /^\/search\/(movie|tv)$/,
    allowedParams: new Set(["query", "page"]),
  },
  {
    pattern: /^\/discover\/movie$/,
    allowedParams: new Set([
      "page",
      "sort_by",
      "vote_count.gte",
      "with_genres",
      "without_genres",
      "with_runtime.gte",
      "with_runtime.lte",
      "vote_average.gte",
      "with_watch_providers",
      "watch_region",
      "primary_release_date.gte",
      "primary_release_date.lte",
    ]),
  },
  {
    pattern: /^\/discover\/tv$/,
    allowedParams: new Set([
      "page",
      "sort_by",
      "vote_count.gte",
      "with_genres",
      "without_genres",
      "vote_average.gte",
      "with_watch_providers",
      "watch_region",
      "first_air_date.gte",
      "first_air_date.lte",
    ]),
  },
  {
    pattern: /^\/(movie|tv)\/\d{1,10}$/,
    allowedParams: new Set(["append_to_response", "include_image_language"]),
  },
  {
    pattern: /^\/(movie|tv)\/\d{1,10}\/recommendations$/,
    allowedParams: new Set([]),
  },
  {
    pattern: /^\/trending\/all\/week$/,
    allowedParams: new Set(["page"]),
  },
  {
    pattern: /^\/collection\/\d{1,10}$/,
    allowedParams: new Set([]),
  },
  {
    pattern: /^\/movie\/(now_playing|upcoming)$/,
    allowedParams: new Set(["region", "page"]),
  },
  {
    pattern: /^\/person\/\d{1,10}\/combined_credits$/,
    allowedParams: new Set([]),
  },
  {
    pattern: /^\/watch\/providers\/(movie|tv)$/,
    allowedParams: new Set(["watch_region"]),
  },
  {
    pattern: /^\/(movie|tv)\/\d{1,10}\/watch\/providers$/,
    allowedParams: new Set([]),
  },
];

const ALLOWED_SORT_BY = new Set([
  "popularity.desc",
  "vote_average.desc",
  "vote_count.desc",
  "primary_release_date.desc",
  "first_air_date.desc",
]);

const ALLOWED_APPEND_TO_RESPONSE = new Set([
  "recommendations",
  "similar",
  "videos",
  "watch/providers",
  "external_ids",
  "credits",
  "images",
]);

const ALLOWED_IMAGE_LANGUAGES = new Set(["en", "tr", "null"]);

const ID_LIST_PATTERN = /^\d{1,6}([,|]\d{1,6}){0,9}$/;
const ISO_REGION_PATTERN = /^[A-Z]{2}$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1870 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateTokenList(
  value: string,
  allowlist: ReadonlySet<string>,
  maxTokens: number,
): string | null {
  const tokens = value.split(",");
  if (tokens.length === 0 || tokens.length > maxTokens) return null;
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!token || !allowlist.has(token) || seen.has(token)) {
      return null;
    }
    seen.add(token);
  }
  return Array.from(seen).join(",");
}

function validateParamValue(key: string, rawValue: string): string | null {
  if (rawValue.length > 200 || CONTROL_CHAR_PATTERN.test(rawValue)) {
    return null;
  }

  switch (key) {
    case "query": {
      const trimmed = rawValue.trim();
      if (trimmed.length === 0 || trimmed.length > 150) return null;
      return trimmed;
    }
    case "page": {
      if (!/^\d+$/.test(rawValue)) return null;
      const pageNum = Number(rawValue);
      if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > 500) {
        return null;
      }
      return String(pageNum);
    }
    case "sort_by": {
      return ALLOWED_SORT_BY.has(rawValue) ? rawValue : null;
    }
    case "vote_count.gte": {
      if (!/^\d+$/.test(rawValue)) return null;
      const count = Number(rawValue);
      if (!Number.isInteger(count) || count < 0 || count > 100_000) {
        return null;
      }
      return String(count);
    }
    case "vote_average.gte": {
      if (!/^\d+(\.\d{1,2})?$/.test(rawValue)) return null;
      const avg = Number(rawValue);
      if (!Number.isFinite(avg) || avg < 0 || avg > 10) return null;
      return rawValue;
    }
    case "with_genres":
    case "without_genres":
    case "with_watch_providers": {
      return ID_LIST_PATTERN.test(rawValue) ? rawValue : null;
    }
    case "with_runtime.gte":
    case "with_runtime.lte": {
      if (!/^\d+$/.test(rawValue)) return null;
      const mins = Number(rawValue);
      if (!Number.isInteger(mins) || mins < 0 || mins > 600) {
        return null;
      }
      return String(mins);
    }
    case "watch_region":
    case "region": {
      return ISO_REGION_PATTERN.test(rawValue) ? rawValue : null;
    }
    case "primary_release_date.gte":
    case "primary_release_date.lte":
    case "first_air_date.gte":
    case "first_air_date.lte": {
      return isValidIsoDate(rawValue) ? rawValue : null;
    }
    case "append_to_response": {
      return validateTokenList(rawValue, ALLOWED_APPEND_TO_RESPONSE, 7);
    }
    case "include_image_language": {
      return validateTokenList(rawValue, ALLOWED_IMAGE_LANGUAGES, 3);
    }
    default:
      return null;
  }
}

export type TmdbValidationResult =
  | {
      ok: true;
      endpoint: string;
      tmdbLanguage: "tr-TR" | "en-US";
      allowedEntries: Array<[string, string]>;
    }
  | {
      ok: false;
      status: 400 | 403;
      error: string;
    };

export function validateTmdbProxyParams(
  searchParams: URLSearchParams,
): TmdbValidationResult {
  const endpoints = searchParams.getAll("endpoint");
  const endpoint = endpoints[0];
  if (!endpoint || endpoints.length > 1) {
    return {
      ok: false,
      status: 400,
      error: "Endpoint parameter is required.",
    };
  }

  if (endpoint.length > 200 || CONTROL_CHAR_PATTERN.test(endpoint)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid parameter value.",
    };
  }

  const matchedRule = ALLOWED_TMDB_PATTERNS.find((rule) =>
    rule.pattern.test(endpoint),
  );
  if (!matchedRule) {
    return {
      ok: false,
      status: 403,
      error: "Endpoint not allowed.",
    };
  }

  const rawLanguages = searchParams.getAll("language");
  if (rawLanguages.length > 1) {
    return {
      ok: false,
      status: 400,
      error: "Invalid language parameter.",
    };
  }
  const rawLanguage = rawLanguages[0];
  if (
    rawLanguage !== undefined &&
    rawLanguage !== "tr-TR" &&
    rawLanguage !== "en-US"
  ) {
    return {
      ok: false,
      status: 400,
      error: "Invalid language parameter.",
    };
  }
  const tmdbLanguage: "tr-TR" | "en-US" =
    rawLanguage === "en-US" ? "en-US" : "tr-TR";

  const seenKeys = new Set<string>();
  const allowedEntries: Array<[string, string]> = [];

  for (const [key, rawValue] of searchParams.entries()) {
    if (key === "endpoint" || key === "language") continue;

    if (!matchedRule.allowedParams.has(key)) {
      return {
        ok: false,
        status: 400,
        error: `Parameter not allowed: ${key}.`,
      };
    }

    if (seenKeys.has(key)) {
      return {
        ok: false,
        status: 400,
        error: `Duplicate parameter: ${key}.`,
      };
    }
    seenKeys.add(key);

    const validatedValue = validateParamValue(key, rawValue);
    if (validatedValue === null) {
      return {
        ok: false,
        status: 400,
        error: `Invalid parameter value: ${key}.`,
      };
    }

    allowedEntries.push([key, validatedValue]);
  }

  allowedEntries.sort(([a], [b]) => a.localeCompare(b));

  return {
    ok: true,
    endpoint,
    tmdbLanguage,
    allowedEntries,
  };
}
