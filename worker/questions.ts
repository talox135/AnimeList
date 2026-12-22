// Generátor otázek z našich dat. Obtížnost 0 = nejznámější anime, 1 = skoro nikdo.
import type { Anime } from "../shared/anime";
import { dataset, isSameFranchise } from "./data";
import { SOURCE_CZ, shortStudio } from "./games/krillion";
import { shuffle } from "./games/partykit";

export interface Question {
  cat: string;
  text: string;
  options: string[];
  correct: number;
  note: string;
}

const byPop = [...dataset.anime].sort((a, b) => b.popularity - a.popularity);
const rnd = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** Anime kolem dané obtížnosti (0–1). */
function around(level: number): Anime {
  const n = byPop.length;
  const mid = level * (n - 1);
  const spread = 12 + n * 0.08;
  const lo = Math.max(0, Math.round(mid - spread));
  const hi = Math.min(n - 1, Math.round(mid + spread));
  return byPop[lo + Math.floor(Math.random() * (hi - lo + 1))];
}

/** Další anime podobně známá, každé z jiné série. */
function others(a: Anime, n: number, ok: (b: Anime) => boolean = () => true): Anime[] {
  const at = byPop.indexOf(a);
  const near = [...byPop].sort((x, y) => Math.abs(byPop.indexOf(x) - at) - Math.abs(byPop.indexOf(y) - at)).filter((b) => ok(b) && !isSameFranchise(a, b));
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

export const CATEGORIES: Record<string, (level: number) => Question | null> = {
  Postavy: (lv) => {
    const a = around(lv);
    const list = chars(a);
    const c = list[Math.min(list.length - 1, Math.floor(Math.random() * (1 + lv * 6)))];
    return c ? make("Postavy", `Ze kterého anime je ${c.name}?`, a.title, others(a, 3).map((b) => b.title)) : null;
  },
  Hrdinové: (lv) => {
    const a = around(lv);
    const c = chars(a)[0];
    return c ? make("Hrdinové", `Kdo patří do anime ${a.title}?`, c.name, others(a, 3).map((b) => chars(b)[0]?.name ?? "")) : null;
  },
  Písničky: (lv) => {
    const a = around(lv);
    const t = rnd(a.themes.filter((x) => x.song && x.type === "OP"));
    if (!t) return null;
    return make("Písničky", `Které anime má opening „${t.song}“${t.artists.length ? ` (${t.artists[0]})` : ""}?`, a.title, others(a, 3).map((b) => b.title));
  },
  Studia: (lv) => {
    const a = around(lv);
    const st = a.studios[0];
    if (!st) return null;
    const wrong = others(a, 12, (b) => !!b.studios[0] && !a.studios.includes(b.studios[0])).map((b) => shortStudio(b.studios[0]));
    return make("Studia", `Které studio udělalo ${a.title}?`, shortStudio(st), wrong);
  },
  Roky: (lv) => {
    const a = around(lv);
    if (!a.year) return null;
    const gap = lv > 0.6 ? 1 : lv > 0.3 ? 2 : 3;
    const now = new Date().getFullYear();
    const wrong = shuffle([-3, -2, -1, 1, 2, 3].map((k) => a.year! + k * gap)).filter((y) => y <= now);
    return make("Roky", `Ve kterém roce vyšlo ${a.title}?`, String(a.year), wrong.map(String));
  },
  Srovnání: (lv) => {
    const a = around(lv);
    const pool = [a, ...others(a, 3, (b) => !!b.score && !!b.year)];
    if (pool.length < 4 || !a.score || !a.year) return null;
    const kind = rnd(["score", "old", "long"] as const);
    const val = (x: Anime) => (kind === "score" ? x.score! : kind === "old" ? -x.year! : (x.episodes ?? 0));
    const sorted = [...pool].sort((x, y) => val(y) - val(x));
    if (val(sorted[0]) === val(sorted[1])) return null;
    const text = kind === "score" ? "Které má na AniListu nejlepší hodnocení?" : kind === "old" ? "Které vyšlo nejdřív?" : "Které má nejvíc dílů?";
    const show = (x: Anime) => (kind === "score" ? `${x.score} %` : kind === "old" ? String(x.year) : `${x.episodes ?? "?"} dílů`);
    return make("Srovnání", text, sorted[0].title, sorted.slice(1).map((x) => x.title), sorted.map((x) => `${x.title}: ${show(x)}`).join(", "));
  },
  Předlohy: (lv) => {
    const a = around(lv);
    const right = SOURCE_CZ[a.source ?? ""];
    if (!right) return null;
    return make("Předlohy", `Jak vzniklo ${a.title}?`, right, shuffle([...new Set(Object.values(SOURCE_CZ))].slice(0, 7)));
  },
};

/** Otázka dané obtížnosti, případně z dané kategorie. Neopakuje už použité texty. */
export function question(level: number, used: string[], cat?: string): Question {
  const names = Object.keys(CATEGORIES);
  for (let i = 0; i < 200; i++) {
    const q = CATEGORIES[cat ?? rnd(names)](Math.max(0, Math.min(1, level + (i > 40 ? (Math.random() - 0.5) * (i / 100) : 0))));
    if (q && !used.includes(q.text + q.options[q.correct])) {
      used.push(q.text + q.options[q.correct]);
      return q;
    }
  }
  return CATEGORIES.Postavy(0.1) ?? { cat: "Postavy", text: "Kdo je král pirátů?", options: ["Luffy", "Zoro", "Nami", "Sanji"], correct: 0, note: "" };
}
