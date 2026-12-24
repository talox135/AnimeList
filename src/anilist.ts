// Dohledání anime, které nemáme v databázi, přímo na AniListu (pro Krillion).
// Volá to telefon, protože dotazy ze serverů Cloudflare AniList odmítá.
import type { AnimeFacts, AnimeIndex } from "../shared/protocol";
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

const cache = new Map<string, AnimeFacts | null>();

export async function lookupAnime(text: string, timeoutMs: number): Promise<AnimeFacts | null> {
  const q = normalize(text);
  if (q.length < 3 || timeoutMs < 600) return null;
  if (cache.has(q)) return cache.get(q)!;
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), timeoutMs);
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { q: text } }),
      signal: stop.signal,
    });
    if (!res.ok) return null;
    const media: Media[] = (await res.json())?.data?.Page?.media ?? [];
    let best: Media | null = null;
    let top = 0.74;
    for (const m of media) {
      const score = Math.max(...[m.title.romaji, m.title.english, ...(m.synonyms ?? [])].filter((t): t is string => !!t).map((t) => (normalize(t) === q ? 1 : similarity(t, text))), 0);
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
    return null; // AniList neodpověděl včas: odpověď rozhodne master
  } finally {
    window.clearTimeout(timer);
  }
}
