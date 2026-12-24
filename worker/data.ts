// Anime data z data/anime.json (generuje GitHub Action z anime listů).
import raw from "../data/anime.json";
import off from "../data/vyrazene.json";
import { tierOf, type Anime, type AnimeCharacter, type AnimeDataset } from "../shared/anime";
import type { AnimeIndex } from "../shared/protocol";
import { normalize, sameFranchise, similarity } from "../shared/text";
import { shortName } from "./names";

export const dataset = raw as unknown as AnimeDataset;
// AnimeThemes vypisuje kapelu za každou postavu zvlášť („Kessoku Band, Kessoku Band…“).
for (const a of dataset.anime) for (const t of a.themes) t.artists = [...new Set(t.artists)];
for (const a of dataset.anime)
  for (const c of a.characters) {
    c.full = c.name.trim().replace(/\s+/g, " ");
    c.name = shortName(c.name);
  }

/** Všechno, co uznáme, když někdo píše jméno postavy (křestní, příjmení, celé, přezdívka). */
export const namesOf = (c: AnimeCharacter) => [...new Set([c.name, c.full, ...c.alt, ...c.full.split(/[\s-]+/).filter((w) => w.length > 2)])];

// ---------- Paměť večera a vyřazená anime ----------
// Hry si berou anime odsud. Místnost před každou akcí řekne, co je vyřazené a co už dnes bylo
// (enter). Všechno pak běží synchronně, takže se místnosti ve stejném procesu nemíchají.

export const DEFAULT_OFF: number[] = Object.keys(off.off).map(Number);

export type Seen = Record<string, number>;
let hidden = new Set<number>();
let seen: Seen = {};
let popular: Anime[] | null = null;

export function enter(excluded: number[], memory: Seen) {
  hidden = new Set(excluded);
  seen = memory;
  popular = null;
}

/** Anime, která jsou dnes ve hře. */
export function pool(): Anime[] {
  return dataset.anime.filter((a) => !hidden.has(a.id));
}

/** Totéž od nejpopulárnějšího. */
export function byPopularity(): Anime[] {
  return (popular ??= pool().sort((a, b) => b.popularity - a.popularity));
}

type Key = string | number;
/** Zamíchá, ale dopředu dá to, co dnes ještě nebylo, a pak to, co bylo nejdávněji. */
export function fresh<T>(list: readonly T[], key: (x: T) => Key): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.sort((x, y) => (seen[key(x)] ?? 0) - (seen[key(y)] ?? 0));
}
export const freshAnime = (list: readonly Anime[]) => fresh(list, (a) => a.id);

/** Tohle už dnes bylo (anime podle id, ostatní pod textovým klíčem). */
export function used(...keys: Key[]) {
  seen["#"] = (seen["#"] ?? 0) + 1;
  for (const k of keys) seen[k] = seen["#"];
}
/** Vybere n nejčerstvějších a rovnou je označí jako použité. */
export function take<T>(list: readonly T[], n: number, key: (x: T) => Key): T[] {
  const out = fresh(list, key).slice(0, n);
  used(...out.map(key));
  return out;
}
export const wasUsed = (key: Key) => !!seen[key];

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
    off: DEFAULT_OFF,
    anime: dataset.anime.map((a) => ({
      id: a.id,
      title: a.title,
      alts: titlesOf(a).filter((t) => t !== a.title).slice(0, 6),
      tier: tierOf(a.seenBy.length),
      cover: a.cover,
      pop: a.popularity,
      seenBy: a.seenBy,
      op: a.themes.filter((t) => t.type === "OP" && !t.nsfw && (t.audio || t.video)).length,
      ed: a.themes.filter((t) => t.type === "ED" && !t.nsfw && (t.audio || t.video)).length,
    })),
  };
  return indexCache;
}
