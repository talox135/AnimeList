// Dohledání anime, které nemáme v databázi, přímo na AniListu (pro Krillion).
// Volá to telefon, protože dotazy ze serverů Cloudflare AniList odmítá.
import type { AnimeFacts, AnimeIndex, LookupHit } from "../shared/protocol";
import { normalize, similarity } from "../shared/text";

const QUERY = `query ($q: String) {
  Page(perPage: 6) {
    media(search: $q, type: ANIME, sort: SEARCH_MATCH, isAdult: false) {
      id title { romaji english } synonyms format episodes seasonYear startDate { year } genres
      tags { name rank isMediaSpoiler isGeneralSpoiler }
      studios(isMain: true) { nodes { name } }
      averageScore popularity source
    }
  }
}`;

interface Media {
  id: number;
  title: { romaji: string | null; english: string | null };
  synonyms: string[] | null;
  format: string | null;
  episodes: number | null;
  seasonYear: number | null;
  startDate: { year: number | null } | null;
  genres: string[] | null;
  tags: { name: string; rank: number; isMediaSpoiler: boolean; isGeneralSpoiler: boolean }[] | null;
  studios: { nodes: { name: string }[] } | null;
  averageScore: number | null;
  popularity: number | null;
  source: string | null;
}

/** Máme tohle anime u nás? Pak se na AniList neptáme. */
export function inIndex(index: AnimeIndex | null, text: string): boolean {
  const q = normalize(text);
  return !!index?.anime.some((a) => [a.title, ...a.alts].some((t) => normalize(t) === q || similarity(t, text) >= 0.88));
}

/** Dotaz na AniList. Vyhodí chybu, když neodpoví včas. */
async function ask<T>(query: string, variables: Record<string, unknown>, timeoutMs: number): Promise<T> {
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), timeoutMs);
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: stop.signal,
    });
    if (!res.ok) throw new Error(String(res.status));
    const page = (await res.json())?.data?.Page;
    if (!page) throw new Error("empty");
    return page as T;
  } finally {
    window.clearTimeout(timer);
  }
}

const cache = new Map<string, AnimeFacts | null>();

/** Najde anime podle názvu. null = na AniListu není, "down" = AniList neodpověděl. */
export async function lookupAnime(text: string, timeoutMs: number): Promise<AnimeFacts | null | "down"> {
  const q = normalize(text);
  if (q.length < 2) return null;
  if (cache.has(q)) return cache.get(q)!;
  if (timeoutMs < 600) return "down";
  try {
    const { media } = await ask<{ media: Media[] }>(QUERY, { q: text }, timeoutMs);
    let best: Media | null = null;
    let top = 0.74;
    for (const m of media) {
      const score = Math.max(...[m.title.romaji, m.title.english, ...(m.synonyms ?? [])].filter((t): t is string => !!t).map((t) => (normalize(t) === q ? 1 : q.length >= 5 && normalize(t).startsWith(`${q} `) ? 0.9 : similarity(t, text))), 0);
      if (score > top) {
        best = m;
        top = score;
      }
    }
    const facts: AnimeFacts | null = best && {
      id: best.id,
      romaji: best.title.romaji ?? best.title.english ?? text,
      english: best.title.english,
      format: best.format,
      episodes: best.episodes,
      year: best.seasonYear ?? best.startDate?.year ?? null,
      genres: best.genres ?? [],
      // Stejné síto jako scripts/build-dataset.mjs, ať se měří všem stejně.
      tags: (best.tags ?? [])
        .filter((t) => !t.isMediaSpoiler && !t.isGeneralSpoiler && t.rank >= 50)
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 15)
        .map((t) => t.name),
      studios: (best.studios?.nodes ?? []).map((s) => s.name),
      score: best.averageScore,
      popularity: best.popularity ?? 0,
      source: best.source,
    };
    cache.set(q, facts);
    return facts;
  } catch {
    return "down";
  }
}

const CHARS = `query ($q: String) { Page(perPage: 10) { characters(search: $q, sort: SEARCH_MATCH) { id name { full alternative } favourites media(type: ANIME, perPage: 25, sort: POPULARITY_DESC) { nodes { id } } } } }`;
const STUDIOS = `query ($q: String) { Page(perPage: 8) { studios(search: $q, sort: SEARCH_MATCH) { id name favourites isAnimationStudio } } }`;

interface RawChar {
  id: number;
  name: { full: string; alternative: string[] | null };
  favourites: number | null;
  media: { nodes: { id: number }[] } | null;
}

/** Najde postavy nebo studia. null = AniList neodpověděl. */
export async function lookupItem(kind: "character" | "studio", text: string, timeoutMs: number): Promise<LookupHit[] | null> {
  if (timeoutMs < 600) return null;
  try {
    if (kind === "studio") {
      const { studios } = await ask<{ studios: { id: number; name: string; favourites: number | null; isAnimationStudio: boolean }[] }>(STUDIOS, { q: text }, timeoutMs);
      return studios.filter((s) => s.isAnimationStudio).map((s) => ({ id: s.id, name: s.name, fav: s.favourites ?? 0, media: [] }));
    }
    const { characters } = await ask<{ characters: RawChar[] }>(CHARS, { q: text }, timeoutMs);
    // AniList vrací i vzdáleně podobná jména, ta by neměla projít.
    const like = (n: string) => normalize(n) === normalize(text) || similarity(n, text) >= 0.75;
    return characters
      .filter((c) => [c.name.full, ...c.name.full.split(/[\s-]+/), ...(c.name.alternative ?? [])].some(like))
      .map((c) => ({ id: c.id, name: c.name.full.trim().replace(/\s+/g, " "), fav: c.favourites ?? 0, media: (c.media?.nodes ?? []).map((m) => m.id) }));
  } catch {
    return null;
  }
}
