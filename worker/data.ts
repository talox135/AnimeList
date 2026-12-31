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
for (const a of dataset.anime) a.title = a.title.replace(/ \(TV\)$/, "");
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
  journal = [];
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
/** Klíč do paměti: krátký otisk, ať je malá a není z ní na první pohled vidět, co přijde. */
export function mark(key: Key): string {
  let h = 0x811c9dc5;
  for (const ch of String(key)) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return h.toString(36);
}

let journal: string[] = []; // co přibylo od posledního enter(), místnost to pošle telefonům
export function drain(): string[] {
  const out = journal;
  journal = [];
  return out;
}

const when = (key: Key) => seen[mark(key)] ?? 0;

/** Zamíchá, ale dopředu dá to, co parta ještě neviděla, a pak to, co viděla nejdávněji. */
export function fresh<T>(list: readonly T[], key: (x: T) => Key): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  const at = new Map(a.map((x) => [x, when(key(x))]));
  return a.sort((x, y) => at.get(x)! - at.get(y)!);
}
export const freshAnime = (list: readonly Anime[]) => fresh(list, (a) => a.id);

/** Tohle už parta viděla (anime podle id, ostatní pod textovým klíčem). */
export function used(...keys: Key[]) {
  seen["#"] = (seen["#"] ?? 0) + 1;
  for (const k of keys) {
    const m = mark(k);
    seen[m] = seen["#"];
    journal.push(m);
  }
}

/** Co si telefon pamatuje z dřívějška (od nejstaršího). Řadí se před všechno z téhle místnosti. */
export function recall(memory: Seen, keys: string[]) {
  keys.forEach((k, i) => {
    const old = Math.round(((i + 1) / keys.length) * 9000) / 10_000; // vždycky pod 1, tedy starší než dnešek
    if ((memory[k] ?? 0) < old) memory[k] = old;
  });
}

/** Vybere n nejčerstvějších a rovnou je označí jako použité. */
export function take<T>(list: readonly T[], n: number, key: (x: T) => Key): T[] {
  const out = fresh(list, key).slice(0, n);
  used(...out.map(key));
  return out;
}
export const wasUsed = (key: Key) => when(key) > 0;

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

/** Slova, která sama o sobě anime neurčují, i když jím v databázi jediné začíná. */
const VAGUE = new Set(["attack", "dragon", "classroom", "summer", "school", "gamers", "master", "little", "another", "princess", "future", "promised", "assassination", "terror", "guilty", "plastic", "domestic", "golden", "spirit"]);

/** Přezdívky, které AniList mezi názvy nemá. Klíč je začátek anglického názvu, klidně připisujte. */
const NICK: Record<string, string[]> = {
  "That Time I Got Reincarnated": ["slime"],
  "Neon Genesis": ["evangelion"],
  "Rascal Does Not Dream of Bunny": ["bunny girl senpai", "bunny girl"],
  "86 ": ["86", "eighty six"],
  "DON'T TOY": ["nagatoro", "miss nagatoro"],
  "Komi ": ["komi", "komi san"],
  "Alya ": ["alya", "alya san"],
  "My Teen Romantic": ["snafu"],
  "Kaiju No": ["kaiju", "kaiju no 8"],
  "JUJUTSU": ["jujutsu"],
  "Solo Leveling": ["solo"],
  "JoJo": ["jojo", "jojos"],
  "Mob Psycho": ["mob"],
  "Howl": ["howl", "howls"],
  "Dr. STONE": ["doctor stone"],
  "Record of Rag": ["ragnarok"],
  "The Ancient Magus": ["magus bride"],
  "Little Witch": ["lwa"],
  "Tengoku": ["heavenly delusion", "tengoku"],
  "High School DxD": ["dxd"],
  "Hunter x": ["hxh"],
};

let shorts: Map<number, string[]> | null = null;
/** Názvy i jejich běžná zkrácení: „Demon Slayer“ místo „Demon Slayer: Kimetsu no Yaiba“. Jen ta, co patří jediné sérii. */
export function aliasesOf(a: Anime): string[] {
  if (!shorts) {
    const owners = new Map<string, Anime[]>();
    const own = new Map<number, Set<string>>();
    for (const x of dataset.anime) {
      const set = new Set<string>();
      for (const t of titlesOf(x)) {
        const w = normalize(t).replace(/^(the|a) /, "").split(" ");
        if (w.length > 1) set.add(w.join(" "));
        const tail = normalize(t.split(/[:：]/)[1] ?? "");
        if (tail.length >= 8 && tail.includes(" ")) set.add(tail);
        for (let n = 1; n < w.length; n++) {
          const p = w.slice(0, n).join(" ");
          if (n === 1 ? p.length >= 5 && !VAGUE.has(p) : p.length >= 7) set.add(p);
        }
      }
      for (const [k, v] of Object.entries(NICK)) if (x.title.startsWith(k)) v.forEach((n) => set.add(n));
      own.set(x.id, set);
      for (const p of [...set, ...titlesOf(x).map(normalize)]) owners.set(p, [...(owners.get(p) ?? []), x]);
    }
    shorts = new Map(
      dataset.anime.map((x) => [x.id, [...titlesOf(x), ...[...own.get(x.id)!].filter((p) => owners.get(p)!.every((o) => isSameFranchise(o, x)))]]),
    );
  }
  return shorts.get(a.id) ?? titlesOf(a);
}

/** Najde anime, které nejlíp odpovídá napsanému textu. */
export function matchText(text: string): { anime: Anime; score: number } | null {
  const q = normalize(text);
  if (q.length < 2) return null;
  let best: { anime: Anime; score: number } | null = null;
  for (const a of dataset.anime) {
    const full = titlesOf(a).length;
    aliasesOf(a).forEach((t, i) => {
      const n = normalize(t);
      // Celý název má přednost před zkrácením, u zkrácení rozhoduje, co je známější.
      const score = (n === q ? 1 : similarity(q, n)) * (i < full ? 1 : 0.97);
      if (!best || score > best.score || (score === best.score && a.popularity > best.anime.popularity)) best = { anime: a, score };
    });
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
