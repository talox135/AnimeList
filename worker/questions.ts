// Generátor otázek z našich dat. Obtížnost 0 = nejznámější anime, 1 = skoro nikdo.
import type { Anime, AnimeCharacter } from "../shared/anime";
import { byPopularity, dataset, isSameFranchise, used as markUsed, wasUsed } from "./data";
import { SOURCES, shortStudio } from "./games/krillion";
import { shuffle } from "./games/partykit";

export interface Question {
  cat: string;
  text: string;
  options: string[];
  correct: number;
  note: string;
}

const rnd = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** Anime kolem dané obtížnosti (0–1). */
function around(level: number): Anime {
  const byPop = byPopularity();
  const n = byPop.length;
  const mid = level * (n - 1);
  const spread = 12 + n * 0.08;
  const lo = Math.max(0, Math.round(mid - spread));
  const hi = Math.min(n - 1, Math.round(mid + spread));
  return byPop[lo + Math.floor(Math.random() * (hi - lo + 1))];
}

/** Další anime podobně známá, každé z jiné série. */
function others(a: Anime, n: number, ok: (b: Anime) => boolean = () => true): Anime[] {
  const byPop = byPopularity();
  const at = byPop.indexOf(a);
  const near = byPop
    .map((b, i) => [b, Math.abs(i - at)] as const)
    .sort((x, y) => x[1] - y[1])
    .map((x) => x[0])
    .filter((b) => ok(b) && !isSameFranchise(a, b));
  const out: Anime[] = [];
  for (const b of shuffle(near.slice(0, 40)).concat(near.slice(40))) {
    if (out.length >= n) break;
    if (!out.some((x) => isSameFranchise(x, b))) out.push(b);
  }
  return out;
}

const make = (cat: string, text: string, right: string, wrong: string[], note = ""): Question | null => {
  const w = [...new Set(wrong)].filter((x) => x && x !== right).slice(0, 3);
  if (w.length < 3) return null;
  const options = shuffle([right, ...w]);
  return { cat, text, options, correct: options.indexOf(right), note };
};

const chars = (a: Anime) => a.characters.filter((c) => c.role !== "BACKGROUND").sort((x, y) => y.favourites - x.favourites);

// „Yuki“ je v datech pětkrát. V otázce, odkud postava je, má krátké jméno jen ta nejznámější.
const owner = new Map<string, AnimeCharacter>();
for (const a of dataset.anime)
  for (const c of a.characters) {
    const o = owner.get(c.name);
    if (!o || o.favourites < c.favourites) owner.set(c.name, c);
  }
const clearName = (c: AnimeCharacter) => (owner.get(c.name)?.id === c.id ? c.name : c.full);

export const CATEGORIES: Record<string, (level: number) => Question | null> = {
  Characters: (lv) => {
    const a = around(lv);
    const list = chars(a);
    const c = list[Math.min(list.length - 1, Math.floor(Math.random() * (1 + lv * 6)))];
    return c ? make("Characters", `Which anime is ${clearName(c)} from?`, a.title, others(a, 3).map((b) => b.title)) : null;
  },
  Cast: (lv) => {
    const a = around(lv);
    const c = chars(a)[0];
    return c ? make("Cast", `Who is a character in ${a.title}?`, clearName(c), others(a, 3).map((b) => (chars(b)[0] ? clearName(chars(b)[0]) : ""))) : null;
  },
  Openings: (lv) => {
    const a = around(lv);
    const t = rnd(a.themes.filter((x) => x.song && x.type === "OP"));
    if (!t) return null;
    return make("Openings", `Which anime has the opening “${t.song}”${t.artists.length ? ` by ${t.artists[0]}` : ""}?`, a.title, others(a, 3).map((b) => b.title));
  },
  Studios: (lv) => {
    const a = around(lv);
    const st = a.studios[0];
    if (!st) return null;
    const wrong = others(a, 12, (b) => !!b.studios[0] && !a.studios.includes(b.studios[0])).map((b) => shortStudio(b.studios[0]));
    return make("Studios", `Which studio made ${a.title}?`, shortStudio(st), wrong);
  },
  Years: (lv) => {
    const a = around(lv);
    if (!a.year) return null;
    const gap = lv > 0.6 ? 1 : lv > 0.3 ? 2 : 3;
    const now = new Date().getFullYear();
    const wrong = shuffle([-3, -2, -1, 1, 2, 3].map((k) => a.year! + k * gap)).filter((y) => y <= now);
    return make("Years", `When did ${a.title} come out?`, String(a.year), wrong.map(String));
  },
  Compare: (lv) => {
    const a = around(lv);
    const pool = [a, ...others(a, 3, (b) => !!b.score && !!b.year)];
    if (pool.length < 4 || !a.score || !a.year) return null;
    const kind = rnd(["score", "old", "long"] as const);
    const val = (x: Anime) => (kind === "score" ? x.score! : kind === "old" ? -x.year! : (x.episodes ?? 0));
    const sorted = [...pool].sort((x, y) => val(y) - val(x));
    if (val(sorted[0]) === val(sorted[1])) return null;
    const text = kind === "score" ? "Which one is rated highest on AniList?" : kind === "old" ? "Which one came out first?" : "Which one has the most episodes?";
    const show = (x: Anime) => (kind === "score" ? `${x.score}%` : kind === "old" ? String(x.year) : `${x.episodes ?? "?"} ep.`);
    return make("Compare", text, sorted[0].title, sorted.slice(1).map((x) => x.title), sorted.map((x) => `${x.title}: ${show(x)}`).join(", "));
  },
  Sources: (lv) => {
    const a = around(lv);
    const right = SOURCES[a.source ?? ""];
    if (!right) return null;
    return make("Sources", `What is ${a.title} based on?`, right, shuffle([...new Set(Object.values(SOURCES))].slice(0, 7)));
  },
};

/** Otázka dané obtížnosti, případně z dané kategorie. Neopakuje už použité texty. */
export function question(level: number, used: string[], cat?: string): Question {
  const names = Object.keys(CATEGORIES);
  for (let i = 0; i < 200; i++) {
    const q = CATEGORIES[cat ?? rnd(names)](Math.max(0, Math.min(1, level + (i > 40 ? (Math.random() - 0.5) * (i / 100) : 0))));
    const key = q ? q.text + q.options[q.correct] : "";
    if (q && !used.includes(key) && (i > 60 || !wasUsed(`q:${key}`))) {
      used.push(key);
      markUsed(`q:${key}`);
      return q;
    }
  }
  return CATEGORIES.Characters(0.1) ?? { cat: "Characters", text: "Who wants to be King of the Pirates?", options: ["Luffy", "Zoro", "Nami", "Sanji"], correct: 0, note: "" };
}
