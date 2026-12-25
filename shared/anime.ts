// Tvar dat v data/anime.json (generuje scripts/build-dataset.mjs).
import type { Tier } from "./protocol";
export type { Tier };

export interface AnimeCharacter {
  id: number;
  name: string; // jak se mu říká (bez příjmení)
  full: string; // celé jméno z AniListu
  native: string | null;
  alt: string[];
  image: string;
  role: "MAIN" | "SUPPORTING" | "BACKGROUND";
  gender: string | null;
  favourites: number;
}

export interface AnimeTheme {
  type: "OP" | "ED";
  sequence: number;
  slug: string; // "OP1"
  song: string | null;
  artists: string[];
  episodes: string | null;
  spoiler: boolean;
  nsfw: boolean;
  audio: string | null; // https://a.animethemes.moe/...ogg
  video: string | null; // https://v.animethemes.moe/...webm
  from?: string; // název další řady, ze které je (chybí = z téhle)
}

export interface Anime {
  id: number; // AniList ID
  idMal: number | null;
  title: string; // anglický název, jinak romaji
  romaji: string;
  english: string | null;
  native: string | null;
  synonyms: string[];
  format: string | null; // TV, MOVIE, ONA, OVA...
  status: string | null;
  episodes: number | null;
  duration: number | null;
  season: string | null;
  year: number | null;
  genres: string[];
  tags: string[];
  studios: string[];
  score: number | null; // 0–100
  popularity: number;
  favourites: number;
  source: string | null;
  country: string | null;
  cover: string | null;
  color: string | null;
  banner: string | null;
  characters: AnimeCharacter[];
  themes: AnimeTheme[];
  seasons?: { id: number; title: string }[]; // další řady, ze kterých jsou i openingy
  pics?: { cover: string | null; banner: string | null }[]; // obrázky dalších řad a filmů, ať se v hrách střídají
  seenBy: string[]; // kdo z party to viděl (podle data/lists)
}

export interface AnimeDataset {
  generatedAt: string | null;
  people: string[];
  anime: Anime[];
}

// ---------- Obtížnost podle toho, kolik lidí anime vidělo ----------


export const TIER_LABEL: Record<Tier, string> = {
  niche: "Niche (viděl 1)",
  mid: "Střední (2–3)",
  known: "Známé (4+)",
};

/** 1 člověk = niche, 2–3 = střední, 4 a víc = známé. */
export function tierOf(seenCount: number): Tier {
  if (seenCount >= 4) return "known";
  if (seenCount >= 2) return "mid";
  return "niche";
}

/** Tier počítaný jen z lidí, kteří zrovna hrají (např. když chybí půlka party). */
export function tierAmong(anime: Anime, people: string[]): Tier | null {
  const n = anime.seenBy.filter((p) => people.includes(p)).length;
  return n === 0 ? null : tierOf(n);
}
