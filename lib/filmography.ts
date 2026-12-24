import type { MediaItem } from "./types";

export interface PersonCredit {
  id: number;
  title?: string;
  name?: string;
  job?: string;
  department?: string;
  character?: string;
  genre_ids?: number[];
  popularity?: number;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  media_type?: "movie" | "tv";
  vote_average?: number;
  vote_count?: number;
  episode_count?: number;
  video?: boolean;
}

export type PersonRole = "Director" | "Creator" | "Actor";

const EXCLUDED_GENRE_IDS = new Set<number>([
  99, // Documentary
  10763, // News
  10764, // Reality
  10767, // Talk
]);

const SELF_CHARACTER_PATTERN =
  /\b(self|himself|herself|themselves|narrator|archive footage|uncredited|host|guest|panelist|presenter|correspondent|contestant|interviewee|kendisi|sunucu|konuk|anlatıcı)\b/i;

const NON_FEATURE_TITLE_PATTERN =
  /\b(making of|behind the scenes|featurette|gag reel|deleted scenes|short film|tribute to|academy awards|the oscars|golden globes|bafta|saturday night live|late night with|the tonight show|the late show|jimmy kimmel|jimmy fallon|graham norton|conan|ellen degeneres|inside the actors studio|actors on actors|variety studio)\b/i;

const PRIMARY_MIN_VOTE_COUNT = 25;
const FALLBACK_MIN_VOTE_COUNT = 5;

function isSelfAppearance(credit: PersonCredit): boolean {
  const character = (credit.character || "").trim();
  if (!character) {
    // Uncredited or guest 1-2 episode TV credits without a character name are usually talk/special appearances
    if (
      credit.media_type === "tv" &&
      typeof credit.episode_count === "number" &&
      credit.episode_count <= 2
    ) {
      return true;
    }
    return false;
  }
  return SELF_CHARACTER_PATTERN.test(character);
}

function isExcludedCredit(credit: PersonCredit, role: PersonRole): boolean {
  if (!credit.id) return true;
  if (credit.video === true) return true;

  if (credit.genre_ids?.some((id) => EXCLUDED_GENRE_IDS.has(id))) {
    return true;
  }

  const title = (credit.title || credit.name || "").trim();
  if (!title || NON_FEATURE_TITLE_PATTERN.test(title)) {
    return true;
  }

  if (role === "Actor" && isSelfAppearance(credit)) {
    return true;
  }

  return false;
}

function computeCreditRankScore(credit: PersonCredit): number {
  const votes = Math.max(0, credit.vote_count || 0);
  const pop = Math.max(0, credit.popularity || 0);
  const voteComponent = Math.log10(votes + 1) * 28;
  const popularityComponent = Math.min(pop, 120) * 0.7;
  const mainstreamBonus = votes >= 500 ? 12 : votes >= 100 ? 5 : 0;
  return voteComponent + popularityComponent + mainstreamBonus;
}

export function filterAndSortPersonCredits(
  data: { cast?: PersonCredit[]; crew?: PersonCredit[] },
  role: PersonRole,
): MediaItem[] {
  let rawItems: PersonCredit[] = [];

  if (role === "Director") {
    rawItems = (data.crew || []).filter((c) => c.job === "Director");
  } else if (role === "Creator") {
    rawItems = (data.crew || []).filter(
      (c) =>
        c.job === "Executive Producer" ||
        c.department === "Production" ||
        c.job === "Creator",
    );
    if (rawItems.length === 0) {
      rawItems = (data.cast || []).filter((c) => !isSelfAppearance(c));
    }
  } else {
    rawItems = data.cast || [];
  }

  const deduped = new Map<string, PersonCredit>();
  for (const item of rawItems) {
    if (isExcludedCredit(item, role)) continue;
    const mType: "movie" | "tv" = item.media_type === "tv" ? "tv" : "movie";
    const key = `${mType}_${item.id}`;
    const existing = deduped.get(key);
    if (
      !existing ||
      computeCreditRankScore(item) > computeCreditRankScore(existing)
    ) {
      deduped.set(key, { ...item, media_type: mType });
    }
  }

  const cleaned = Array.from(deduped.values());

  let voted = cleaned.filter(
    (c) => (c.vote_count || 0) >= PRIMARY_MIN_VOTE_COUNT,
  );
  if (voted.length < 3) {
    voted = cleaned.filter(
      (c) => (c.vote_count || 0) >= FALLBACK_MIN_VOTE_COUNT,
    );
  }

  voted.sort((a, b) => computeCreditRankScore(b) - computeCreditRankScore(a));

  return voted.map((item) => ({
    id: item.id,
    title: item.title,
    name: item.name,
    poster_path: item.poster_path,
    release_date: item.release_date,
    first_air_date: item.first_air_date,
    vote_average: item.vote_average,
    vote_count: item.vote_count,
    popularity: item.popularity,
    genre_ids: item.genre_ids,
    media_type: item.media_type === "tv" ? "tv" : "movie",
  }));
}
