// Anime data z data/anime.json (generuje GitHub Action z anime listů).
import raw from "../data/anime.json";
import { tierOf, type Anime, type AnimeDataset } from "../shared/anime";
import type { AnimeIndex } from "../shared/protocol";
import { normalize, sameFranchise, similarity } from "../shared/text";

export const dataset = raw as unknown as AnimeDataset;
// AnimeThemes vypisuje kapelu za každou postavu zvlášť („Kessoku Band, Kessoku Band…“).
for (const a of dataset.anime) for (const t of a.themes) t.artists = [...new Set(t.artists)];

const byId = new Map<number, Anime>(dataset.anime.map((a) => [a.id, a]));

export function getAnime(id: number): Anime | undefined {
  return byId.get(id);
}

/** Všechny názvy, pod kterými se anime dá poznat (anglicky, romaji, synonyma). */
export function titlesOf(a: Anime): string[] {
  const out = [a.title, a.english, a.romaji, ...a.synonyms].filter((x): x is string => !!x && /[a-z0-9]/i.test(x));
  return [...new Set(out)];
}

export function isSameFranchise(a: Anime, b: Anime): boolean {
  if (a.id === b.id) return true;
  for (const x of titlesOf(a).slice(0, 3)) for (const y of titlesOf(b).slice(0, 3)) if (sameFranchise(x, y)) return true;
  return false;
}

/** Najde anime, které nejlíp odpovídá napsanému textu. */
export function matchText(text: string): { anime: Anime; score: number } | null {
  const q = normalize(text);
  if (q.length < 2) return null;
  let best: { anime: Anime; score: number } | null = null;
  for (const a of dataset.anime) {
    for (const t of titlesOf(a)) {
      const n = normalize(t);
      let score = n === q ? 1 : similarity(q, n);
      // Zkratky a začátky názvů ("jjk" ne, ale "frieren" pro "Frieren: Beyond Journey's End" ano)
      if (score < 0.9 && q.length >= 5 && (n.startsWith(q + " ") || n === q)) score = Math.max(score, 0.9);
      if (!best || score > best.score) best = { anime: a, score };
    }
  }
  return best;
}

let indexCache: AnimeIndex | null = null;

export function animeIndex(): AnimeIndex {
  if (indexCache) return indexCache;
  indexCache = {
    people: dataset.people,
    anime: dataset.anime.map((a) => ({
      id: a.id,
      title: a.title,
      alts: titlesOf(a).filter((t) => t !== a.title).slice(0, 6),
      tier: tierOf(a.seenBy.length),
      op: a.themes.filter((t) => t.type === "OP" && !t.nsfw && (t.audio || t.video)).length,
      ed: a.themes.filter((t) => t.type === "ED" && !t.nsfw && (t.audio || t.video)).length,
    })),
  };
  return indexCache;
}
