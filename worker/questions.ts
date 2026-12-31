// Generátor otázek z našich dat. Obtížnost 0 = nejznámější anime, 1 = skoro nikdo.
import type { Anime, AnimeCharacter } from "../shared/anime";
import emoji from "../data/emoji.json";
import { normalize } from "../shared/text";
import { byPopularity, dataset, fresh, isSameFranchise, used as markUsed, wasUsed } from "./data";
import { SOURCES, TAGS, shortStudio } from "./games/krillion";
import { shuffle } from "./games/partykit";

export interface Question {
  cat: string;
  text: string;
  options: string[];
  correct: number;
  note: string;
}

const rnd = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

let subjects: number[] = []; // o kterých anime je právě skládaná otázka

/** Anime kolem dané obtížnosti (0–1), přednostně to, na které se dlouho neptalo. */
function around(level: number, ok: (a: Anime) => boolean = () => true): Anime | null {
  const byPop = byPopularity();
  const n = byPop.length;
  const mid = level * (n - 1);
  const spread = 14 + n * 0.12;
  const near = byPop.slice(Math.max(0, Math.round(mid - spread)), Math.round(mid + spread) + 1).filter(ok);
  const a = rnd(fresh(near, (x) => `qa:${x.id}`).slice(0, 4)) ?? null;
  if (a) subjects = [a.id];
  return a;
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

type Template = (level: number) => Question | null;
const titles = (l: Anime[]) => l.map((a) => a.title);
const ops = (a: Anime) => a.themes.filter((t) => t.song && t.type === "OP");
/** Žánry a štítky, které lidi poznají i bez vysvětlování. */
const traits = (a: Anime) => [...a.genres, ...a.tags.filter((t) => TAGS[t])];
const EMOJI = emoji as unknown as Record<string, { t: string; e: string }>;

/** Každá kategorie má víc druhů otázek, ať se neptá pořád stejně. */
export const CATEGORIES: Record<string, Template[]> = {
  Characters: [
    (lv) => {
      const a = around(lv);
      const list = a ? chars(a) : [];
      const c = list[Math.min(list.length - 1, Math.floor(Math.random() * (2 + lv * 6)))];
      return a && c ? make("Characters", `Which anime is ${clearName(c)} from?`, a.title, titles(others(a, 3))) : null;
    },
    (lv) => {
      const a = around(lv, (x) => chars(x).length >= 6);
      if (!a) return null;
      const [b] = others(a, 1, (x) => chars(x).length > 0);
      const odd = b && chars(b)[0];
      return odd ? make("Characters", `Who is NOT from ${a.title}?`, clearName(odd), shuffle(chars(a).slice(0, 7)).map(clearName), `${clearName(odd)} is from ${b.title}`) : null;
    },
    (lv) => {
      const a = around(lv, (x) => chars(x).length >= 2);
      if (!a) return null;
      const [c, d] = shuffle(chars(a).slice(0, 4));
      return make("Characters", `Who is from the same anime as ${clearName(c)}?`, clearName(d), others(a, 3, (x) => chars(x).length > 0).map((b) => clearName(chars(b)[0])), a.title);
    },
  ],
  Cast: [
    (lv) => {
      const a = around(lv, (x) => chars(x).length > 0);
      if (!a) return null;
      const c = rnd(chars(a).slice(0, 3));
      return make("Cast", `Who is a character in ${a.title}?`, clearName(c), others(a, 3, (x) => chars(x).length > 0).map((b) => clearName(rnd(chars(b).slice(0, 2)))));
    },
    (lv) => {
      const a = around(lv, (x) => chars(x).length >= 4);
      if (!a) return null;
      const [x, y, z] = shuffle(chars(a).slice(0, 5)).map((c) => c.name);
      return make("Cast", `${x}, ${y} and ${z}. Which anime is it?`, a.title, titles(others(a, 3)));
    },
  ],
  Openings: [
    (lv) => {
      const a = around(lv, (x) => ops(x).length > 0);
      if (!a) return null;
      const t = rnd(ops(a));
      return make("Openings", `Which anime has the opening “${t.song}”${t.artists.length ? ` by ${t.artists[0]}` : ""}?`, a.title, titles(others(a, 3)));
    },
    (lv) => {
      const a = around(lv, (x) => ops(x).length > 0);
      if (!a) return null;
      const t = rnd(ops(a));
      return make("Openings", `Which song is an opening of ${a.title}?`, t.song!, others(a, 3, (x) => ops(x).length > 0).map((b) => rnd(ops(b)).song!));
    },
    (lv) => {
      const a = around(lv, (x) => ops(x).some((t) => t.artists.length));
      if (!a) return null;
      const t = rnd(ops(a).filter((x) => x.artists.length));
      const wrong = others(a, 8, (x) => ops(x).some((o) => o.artists.length)).map((b) => rnd(ops(b).filter((o) => o.artists.length)).artists[0]);
      return make("Openings", `Who performs “${t.song}”, an opening of ${a.title}?`, t.artists[0], wrong.filter((w) => !t.artists.includes(w)));
    },
  ],
  Studios: [
    (lv) => {
      const a = around(lv, (x) => !!x.studios[0]);
      if (!a) return null;
      const wrong = others(a, 12, (b) => !!b.studios[0] && !a.studios.includes(b.studios[0])).map((b) => shortStudio(b.studios[0]));
      return make("Studios", `Which studio made ${a.title}?`, shortStudio(a.studios[0]), wrong);
    },
    (lv) => {
      const a = around(lv, (x) => !!x.studios[0]);
      if (!a) return null;
      return make("Studios", `Which one is by ${shortStudio(a.studios[0])}?`, a.title, titles(others(a, 3, (b) => !b.studios.includes(a.studios[0]))));
    },
  ],
  Years: [
    (lv) => {
      const a = around(lv, (x) => !!x.year);
      if (!a) return null;
      const gap = lv > 0.6 ? 1 : lv > 0.3 ? 2 : 3;
      const now = new Date().getFullYear();
      const wrong = shuffle([-3, -2, -1, 1, 2, 3].map((k) => a.year! + k * gap)).filter((y) => y <= now);
      return make("Years", `When did ${a.title} come out?`, String(a.year), wrong.map(String));
    },
    (lv) => {
      const a = around(lv, (x) => !!x.year);
      if (!a) return null;
      const far = others(a, 3, (b) => !!b.year && Math.abs(b.year - a.year!) >= 2);
      return make("Years", `Which one came out in ${a.year}?`, a.title, titles(far), far.map((b) => `${b.title}: ${b.year}`).join(", "));
    },
  ],
  Compare: (
    [
      ["score", "Which one is rated highest on AniList?"],
      ["low", "Which one is rated lowest on AniList?"],
      ["old", "Which one came out first?"],
      ["new", "Which one is the newest?"],
      ["long", "Which one has the most episodes in its first season?"],
      ["pop", "Which one do the most people on AniList have on their list?"],
    ] as const
  ).map(([kind, text]) => (lv: number) => {
    const a = around(lv, (x) => !!x.score && !!x.year);
    if (!a) return null;
    const list = [a, ...others(a, 3, (b) => !!b.score && !!b.year)];
    if (list.length < 4) return null;
    const val = (x: Anime) => (kind === "score" ? x.score! : kind === "low" ? -x.score! : kind === "old" ? -x.year! : kind === "new" ? x.year! : kind === "pop" ? x.popularity : (x.episodes ?? 0));
    const sorted = [...list].sort((x, y) => val(y) - val(x));
    if (val(sorted[0]) === val(sorted[1])) return null;
    const show = (x: Anime) => (kind === "score" || kind === "low" ? `${x.score}%` : kind === "old" || kind === "new" ? String(x.year) : kind === "pop" ? `${Math.round(x.popularity / 1000)}k` : `${x.episodes ?? "?"} ep.`);
    return make("Compare", text, sorted[0].title, sorted.slice(1).map((x) => x.title), sorted.map((x) => `${x.title}: ${show(x)}`).join(", "));
  }),
  Sources: [
    (lv) => {
      const a = around(lv, (x) => !!SOURCES[x.source ?? ""]);
      return a ? make("Sources", `What is ${a.title} based on?`, SOURCES[a.source!], shuffle([...new Set(Object.values(SOURCES))].slice(0, 7))) : null;
    },
    (lv) => {
      const a = around(lv, (x) => !!SOURCES[x.source ?? ""] && x.source !== "MANGA");
      if (!a) return null;
      const right = SOURCES[a.source!];
      return make("Sources", right.startsWith("Original") ? "Which one is an anime original?" : `Which one is based on this: ${right.toLowerCase()}?`, a.title, titles(others(a, 3, (b) => !!b.source && SOURCES[b.source] !== right)));
    },
  ],
  Vibes: [
    (lv) => {
      const a = around(lv, (x) => traits(x).length >= 4);
      if (!a) return null;
      const t = shuffle(traits(a)).slice(0, 4);
      return make("Vibes", `${t.join(", ")}. Which anime is it?`, a.title, titles(others(a, 3, (b) => t.filter((x) => traits(b).includes(x)).length <= 2)));
    },
    (lv) => {
      const g = rnd(["Action", "Comedy", "Romance", "Fantasy", "Horror", "Sci-Fi", "Sports", "Mystery", "Supernatural", "Drama"]);
      const a = around(lv, (x) => !x.genres.includes(g));
      return a ? make("Vibes", `Which one is NOT listed as ${g} on AniList?`, a.title, titles(others(a, 3, (b) => b.genres.includes(g))), `${a.title}: ${a.genres.join(", ")}`) : null;
    },
    (lv) => {
      const a = around(lv, (x) => x.tags.some((t) => TAGS[t]));
      if (!a) return null;
      const t = rnd(a.tags.filter((x) => TAGS[x]));
      return make("Vibes", `Which one is an anime ${TAGS[t]}?`, a.title, titles(others(a, 3, (b) => !b.tags.includes(t))));
    },
  ],
  "Our lists": [
    (lv) => {
      const a = around(Math.max(0.3, lv), (x) => x.seenBy.length === 1 && dataset.people.length >= 4);
      return a ? make("Our lists", `Who is the only one of you with ${a.title} on their list?`, a.seenBy[0], shuffle(dataset.people.filter((p) => p !== a.seenBy[0]))) : null;
    },
    (lv) => {
      const a = around(lv, (x) => dataset.people.length - x.seenBy.length === 1 && dataset.people.length >= 4);
      if (!a) return null;
      const p = dataset.people.find((x) => !a.seenBy.includes(x))!;
      return make("Our lists", `Who is the only one of you missing ${a.title}?`, p, shuffle(a.seenBy));
    },
    (lv) => {
      const p = rnd(dataset.people);
      const a = around(lv, (x) => x.seenBy.includes(p));
      return a ? make("Our lists", `Which one is on ${p}'s list?`, a.title, titles(others(a, 3, (b) => !b.seenBy.includes(p)))) : null;
    },
  ],
  "In Japanese": [
    (lv) => {
      const a = around(lv, foreign);
      return a ? make("In Japanese", `What do we know “${a.romaji}” as?`, a.title, titles(others(a, 3))) : null;
    },
    (lv) => {
      const a = around(lv, foreign);
      return a ? make("In Japanese", `What is the Japanese title of ${a.title}?`, a.romaji, others(a, 3, foreign).map((b) => b.romaji)) : null;
    },
  ],
  Emoji: [
    (lv) => {
      const a = around(lv, (x) => !!EMOJI[x.id]?.e);
      return a ? make("Emoji", `${EMOJI[a.id].e.replace(/ /g, "")} Which anime is it?`, a.title, titles(others(a, 3))) : null;
    },
  ],
};

/** Japonský název, ze kterého ten anglický není na první pohled poznat. */
function foreign(a: Anime): boolean {
  const words = new Set(normalize(a.title).split(" "));
  return a.romaji.length <= 60 && !normalize(a.romaji).split(" ").some((w) => w.length > 2 && words.has(w));
}

/** Otázka dané obtížnosti, případně z dané kategorie. Neopakuje, co už parta viděla. */
export function question(level: number, used: string[], cat?: string): Question {
  for (let i = 0; i < 260; i++) {
    // Kategorie i druhy otázek se střídají: vždycky se bere z těch, co nebyly nejdýl.
    const name = cat && i < 200 ? cat : rnd(fresh(Object.keys(CATEGORIES), (c) => `qc:${c}`).slice(0, 4));
    const list = CATEGORIES[name];
    const [no, build] = rnd(fresh(list.map((t, n) => [n, t] as const), ([n]) => `qt:${name}${n}`).slice(0, i > 30 ? list.length : Math.ceil(list.length / 2)));
    subjects = [];
    const q = build(Math.max(0, Math.min(1, level + (i > 40 ? (Math.random() - 0.5) * (i / 100) : 0))));
    if (!q) continue;
    const key = q.text + q.options[q.correct];
    if (used.includes(key) || (i < 120 && wasUsed(`q:${key}`))) continue;
    // Stejně položená otázka („Which one is NOT listed as Fantasy…“) v jedné hře podruhé působí jako opakování.
    if (i < 160 && used.includes(q.text)) continue;
    used.push(key, q.text);
    markUsed(`q:${key}`, `qc:${name}`, `qt:${name}${no}`, ...subjects.map((id) => `qa:${id}`));
    return q;
  }
  return { cat: "Characters", text: "Who wants to be King of the Pirates?", options: ["Luffy", "Zoro", "Nami", "Sanji"], correct: 0, note: "" };
}

/** Tvrzení dopočítané z dat: [text, platí?, vysvětlení]. Je jich skoro nekonečno, takže se neopakují. */
export function truths(n: number): [string, boolean, string][] {
  const out: [string, boolean, string][] = [];
  const kinds: ((yes: boolean) => [string, boolean, string] | null)[] = [
    (yes) => {
      const a = around(0.2, (x) => chars(x).length > 0);
      if (!a) return null;
      const [b] = others(a, 1, (x) => chars(x).length > 0);
      const c = rnd(chars(yes ? a : b).slice(0, 3));
      return [`${clearName(c)} is a character from ${a.title}.`, yes, yes ? "" : `${clearName(c)} is from ${b.title}.`];
    },
    (yes) => {
      const a = around(0.25, (x) => !!x.year);
      if (!a) return null;
      const [b] = others(a, 1, (x) => !!x.year && Math.abs(x.year - a.year!) >= 2);
      if (!b) return null;
      const [first, second] = a.year! < b.year! === yes ? [a, b] : [b, a];
      return [`${first.title} came out before ${second.title}.`, yes, `${a.title}: ${a.year}, ${b.title}: ${b.year}.`];
    },
    (yes) => {
      const a = around(0.2, (x) => !!x.studios[0]);
      if (!a) return null;
      const [b] = others(a, 1, (x) => !!x.studios[0] && !a.studios.includes(x.studios[0]));
      return b ? [`${a.title} was made by ${shortStudio((yes ? a : b).studios[0])}.`, yes, `It is by ${shortStudio(a.studios[0])}.`] : null;
    },
    (yes) => {
      const a = around(0.2, (x) => !!x.score);
      if (!a) return null;
      const [b] = others(a, 1, (x) => !!x.score && Math.abs(x.score - a.score!) >= 5);
      if (!b) return null;
      const [hi, lo] = a.score! > b.score! === yes ? [a, b] : [b, a];
      return [`${hi.title} has a better score on AniList than ${lo.title}.`, yes, `${a.title}: ${a.score}%, ${b.title}: ${b.score}%.`];
    },
    (yes) => {
      const a = around(0.15, (x) => ops(x).length > 0);
      if (!a) return null;
      const [b] = others(a, 1, (x) => ops(x).length > 0);
      const t = rnd(ops(yes ? a : b));
      return [`“${t.song}” is an opening of ${a.title}.`, yes, yes ? (t.artists.length ? `By ${t.artists[0]}.` : "") : `It is an opening of ${b.title}.`];
    },
    (yes) => {
      const p = rnd(dataset.people);
      const a = around(0.35, (x) => x.seenBy.includes(p) === yes);
      return a ? [`${p} has ${a.title} on their list.`, yes, `On the list of: ${a.seenBy.join(", ")}.`] : null;
    },
  ];
  for (let i = 0; i < n * 12 && out.length < n; i++) {
    const t = kinds[out.length % kinds.length](Math.random() < 0.5);
    if (!t || wasUsed(`t:${t[0]}`)) continue;
    markUsed(`t:${t[0]}`, ...subjects.map((id) => `qa:${id}`));
    out.push(t);
  }
  return out;
}
