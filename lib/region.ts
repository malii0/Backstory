import type { Lang } from "./i18n";
import type { StorageMode } from "./logSessionGuard";

export const WATCH_REGION_STORAGE_KEY = "backstory-watch-region";
const LOCAL_WATCH_REGION_KEY = "backstory-watch-region:local";
const USER_WATCH_REGION_PREFIX = "backstory-watch-region:user:";

export interface WatchRegionOption {
  code: WatchRegionCode;
  nameTr: string;
  nameEn: string;
}

export const WATCH_REGIONS = [
  { code: "TR", nameTr: "Türkiye", nameEn: "Turkey" },
  { code: "US", nameTr: "ABD", nameEn: "United States" },
  { code: "GB", nameTr: "Birleşik Krallık", nameEn: "United Kingdom" },
  { code: "DE", nameTr: "Almanya", nameEn: "Germany" },
  { code: "FR", nameTr: "Fransa", nameEn: "France" },
  { code: "CA", nameTr: "Kanada", nameEn: "Canada" },
  { code: "AU", nameTr: "Avustralya", nameEn: "Australia" },
  { code: "NL", nameTr: "Hollanda", nameEn: "Netherlands" },
  { code: "ES", nameTr: "İspanya", nameEn: "Spain" },
  { code: "IT", nameTr: "İtalya", nameEn: "Italy" },
  { code: "SE", nameTr: "İsveç", nameEn: "Sweden" },
  { code: "NO", nameTr: "Norveç", nameEn: "Norway" },
  { code: "DK", nameTr: "Danimarka", nameEn: "Denmark" },
  { code: "FI", nameTr: "Finlandiya", nameEn: "Finland" },
  { code: "PL", nameTr: "Polonya", nameEn: "Poland" },
  { code: "CH", nameTr: "İsviçre", nameEn: "Switzerland" },
  { code: "AT", nameTr: "Avusturya", nameEn: "Austria" },
  { code: "BE", nameTr: "Belçika", nameEn: "Belgium" },
  { code: "IE", nameTr: "İrlanda", nameEn: "Ireland" },
  { code: "PT", nameTr: "Portekiz", nameEn: "Portugal" },
  { code: "BR", nameTr: "Brezilya", nameEn: "Brazil" },
  { code: "MX", nameTr: "Meksika", nameEn: "Mexico" },
  { code: "AR", nameTr: "Arjantin", nameEn: "Argentina" },
  { code: "JP", nameTr: "Japonya", nameEn: "Japan" },
  { code: "KR", nameTr: "Güney Kore", nameEn: "South Korea" },
  { code: "IN", nameTr: "Hindistan", nameEn: "India" },
  { code: "SG", nameTr: "Singapur", nameEn: "Singapore" },
  { code: "NZ", nameTr: "Yeni Zelanda", nameEn: "New Zealand" },
] as const;

export type WatchRegionCode = (typeof WATCH_REGIONS)[number]["code"];

const WATCH_REGION_SET = new Set<string>(WATCH_REGIONS.map((r) => r.code));

const LANGUAGE_TO_DEFAULT_REGION: Record<string, WatchRegionCode> = {
  tr: "TR",
  en: "US",
  de: "DE",
  fr: "FR",
  es: "ES",
  it: "IT",
  nl: "NL",
  sv: "SE",
  nb: "NO",
  nn: "NO",
  no: "NO",
  da: "DK",
  fi: "FI",
  pl: "PL",
  pt: "BR",
  ja: "JP",
  ko: "KR",
  hi: "IN",
};

export function isValidWatchRegion(value: unknown): value is WatchRegionCode {
  return typeof value === "string" && WATCH_REGION_SET.has(value);
}

export function getWatchRegionStorageKey(
  storageMode: StorageMode = "local",
  userId?: string,
): string | null {
  if (storageMode === "cloud") {
    return userId ? `${USER_WATCH_REGION_PREFIX}${userId}` : null;
  }
  if (storageMode === "local") {
    return LOCAL_WATCH_REGION_KEY;
  }
  return null;
}

export function readSavedWatchRegion(
  storageMode: StorageMode = "local",
  userId?: string,
): WatchRegionCode | null {
  if (typeof window === "undefined") return null;
  const scopedKey = getWatchRegionStorageKey(storageMode, userId);
  if (!scopedKey) return null;
  try {
    const raw = localStorage.getItem(scopedKey);
    if (raw) {
      const upper = raw.toUpperCase();
      if (isValidWatchRegion(upper)) return upper;
    }
    // Only local mode falls back to the legacy unscoped key so signed-in users
    // never inherit a country picked in local mode.
    if (storageMode === "local") {
      const legacy = localStorage.getItem(WATCH_REGION_STORAGE_KEY);
      if (legacy) {
        const upper = legacy.toUpperCase();
        if (isValidWatchRegion(upper)) return upper;
      }
    }
  } catch {}
  return null;
}

export function saveWatchRegion(
  region: WatchRegionCode,
  storageMode: StorageMode = "local",
  userId?: string,
): void {
  if (typeof window === "undefined") return;
  const scopedKey = getWatchRegionStorageKey(storageMode, userId);
  if (!scopedKey) return;
  try {
    localStorage.setItem(scopedKey, region);
  } catch {}
}

function extractRegionFromLocaleTag(tag: string): WatchRegionCode | null {
  const cleaned = tag.trim().replace(/_/g, "-");
  if (!cleaned) return null;
  const parts = cleaned.split("-");
  for (let i = 1; i < parts.length; i++) {
    const subtag = parts[i].toUpperCase();
    if (/^[A-Z]{2}$/.test(subtag) && isValidWatchRegion(subtag)) {
      return subtag;
    }
  }
  return null;
}

export function detectBrowserWatchRegion(
  locales?: readonly string[],
): WatchRegionCode {
  const candidates: string[] = [];
  if (locales && locales.length > 0) {
    candidates.push(...locales);
  } else if (typeof navigator !== "undefined") {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      candidates.push(...navigator.languages);
    }
    if (navigator.language) {
      candidates.push(navigator.language);
    }
  }

  for (const tag of candidates) {
    const region = extractRegionFromLocaleTag(tag);
    if (region) return region;
  }

  for (const tag of candidates) {
    const primary = tag.trim().replace(/_/g, "-").split("-")[0]?.toLowerCase();
    if (primary && LANGUAGE_TO_DEFAULT_REGION[primary]) {
      return LANGUAGE_TO_DEFAULT_REGION[primary];
    }
  }

  return "US";
}

export function resolveWatchRegion(
  savedRegion: WatchRegionCode | null,
  isAuthenticated: boolean,
  browserLocales?: readonly string[],
  isAuthLoading: boolean = false,
): WatchRegionCode {
  if (isAuthLoading) {
    return "TR";
  }
  if (savedRegion && isValidWatchRegion(savedRegion)) {
    return savedRegion;
  }
  // Signed-in users default to Turkey unless they explicitly chose a country
  if (isAuthenticated) {
    return "TR";
  }
  return detectBrowserWatchRegion(browserLocales);
}

export function getWatchRegionName(
  code: WatchRegionCode,
  lang: Lang,
): string {
  const found = WATCH_REGIONS.find((r) => r.code === code);
  if (!found) return code;
  return lang === "en" ? found.nameEn : found.nameTr;
}
