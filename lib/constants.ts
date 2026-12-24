import type { Lang } from "./i18n";

export const STATS_TIER_THRESHOLDS = { BASIC: 10 };

export interface GenreDefinition {
  id: number;
  name: string;
  nameEn: string;
}

// Exact TMDB movie genres (unmerged)
export const MOVIE_GENRES: GenreDefinition[] = [
  { id: 28, name: "Aksiyon", nameEn: "Action" },
  { id: 12, name: "Macera", nameEn: "Adventure" },
  { id: 16, name: "Animasyon", nameEn: "Animation" },
  { id: 35, name: "Komedi", nameEn: "Comedy" },
  { id: 80, name: "Suç", nameEn: "Crime" },
  { id: 99, name: "Belgesel", nameEn: "Documentary" },
  { id: 18, name: "Dram", nameEn: "Drama" },
  { id: 10751, name: "Aile", nameEn: "Family" },
  { id: 14, name: "Fantastik", nameEn: "Fantasy" },
  { id: 36, name: "Tarih", nameEn: "History" },
  { id: 27, name: "Korku", nameEn: "Horror" },
  { id: 10402, name: "Müzik", nameEn: "Music" },
  { id: 9648, name: "Gizem", nameEn: "Mystery" },
  { id: 10749, name: "Romantik", nameEn: "Romance" },
  { id: 878, name: "Bilim kurgu", nameEn: "Science fiction" },
  { id: 53, name: "Gerilim", nameEn: "Thriller" },
  { id: 10752, name: "Savaş", nameEn: "War" },
  { id: 37, name: "Western", nameEn: "Western" },
];

// Exact TMDB TV genres (preserving TMDB's native combined TV genres)
export const TV_GENRES: GenreDefinition[] = [
  { id: 10759, name: "Aksiyon ve macera", nameEn: "Action & Adventure" },
  { id: 16, name: "Animasyon", nameEn: "Animation" },
  { id: 35, name: "Komedi", nameEn: "Comedy" },
  { id: 80, name: "Suç", nameEn: "Crime" },
  { id: 99, name: "Belgesel", nameEn: "Documentary" },
  { id: 18, name: "Dram", nameEn: "Drama" },
  { id: 10751, name: "Aile", nameEn: "Family" },
  { id: 10762, name: "Çocuk", nameEn: "Kids" },
  { id: 9648, name: "Gizem", nameEn: "Mystery" },
  { id: 10763, name: "Haber", nameEn: "News" },
  { id: 10764, name: "Reality", nameEn: "Reality" },
  { id: 10765, name: "Bilim kurgu ve fantastik", nameEn: "Sci-Fi & Fantasy" },
  { id: 10766, name: "Pembe dizi", nameEn: "Soap" },
  { id: 10767, name: "Sohbet", nameEn: "Talk" },
  { id: 10768, name: "Savaş ve politika", nameEn: "War & Politics" },
  { id: 37, name: "Western", nameEn: "Western" },
];

const EXTRA_GENRES: GenreDefinition[] = [
  { id: 10770, name: "TV filmi", nameEn: "TV Movie" },
];

const GENRE_ID_TO_DEF_MAP = new Map<number, GenreDefinition>();

[...MOVIE_GENRES, ...TV_GENRES, ...EXTRA_GENRES].forEach((genre) => {
  if (!GENRE_ID_TO_DEF_MAP.has(genre.id)) {
    GENRE_ID_TO_DEF_MAP.set(genre.id, genre);
  }
});

// Deduplicated combined list for mixed "all" library tabs
export const ALL_GENRES_LIST: GenreDefinition[] = Array.from(
  GENRE_ID_TO_DEF_MAP.values(),
).filter((g) => g.id !== 10770);

export function getFilterGenres(
  mediaType: "all" | "movie" | "tv",
  isExploreTab: boolean,
): GenreDefinition[] {
  if (mediaType === "tv") return TV_GENRES;
  if (mediaType === "movie" || isExploreTab) return MOVIE_GENRES;
  return ALL_GENRES_LIST;
}

export function getGenreLabel(genre: GenreDefinition, lang: Lang): string {
  return lang === "en" ? genre.nameEn : genre.name;
}

export function getTmdbGenreName(
  tmdbId: number,
  lang: Lang,
): string | undefined {
  const def = GENRE_ID_TO_DEF_MAP.get(tmdbId);
  if (!def) return undefined;
  return lang === "en" ? def.nameEn : def.name;
}
