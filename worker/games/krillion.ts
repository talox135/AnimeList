// Anime Krillion (podle krillion.io): zadání typu "anime od studia MAPPA", platí jakákoli
// správná odpověď a čím méně známé anime, tím víc bodů. Twist z Puffer Party: když stejnou
// odpověď napíše víc týmů, všem spadne o stupeň. Anime mimo naši databázi posoudí master.
import type { Anime } from "../../shared/anime";
import {
  DEFAULT_KRILLION,
  KRILLION_POINTS,
  type KrillionResult,
  type KrillionSettings,
  type KrillionView,
} from "../../shared/protocol";
import { normalize } from "../../shared/text";
import { dataset, getAnime, matchText } from "../data";

/** Podmínka zadání. Ukládá se do stavu (JSON), takže žádné funkce, jen data. */
type Rule =
  | { t: "studio"; v: string }
  | { t: "genre"; v: string }
  | { t: "tag"; v: string }
  | { t: "year"; min?: number; max?: number }
  | { t: "format"; v: string }
  | { t: "episodes"; gt?: number; le?: number }
  | { t: "source"; v: string[] }
  | { t: "score"; ge?: number; lt?: number }
  | { t: "person"; v: string };

interface Prompt {
  kind: string;
  text: string;
  rule?: Rule;
  valid: number[]; // platná anime z naší databáze, od nejpopulárnějšího
}

interface Answer {
  by: string;
  label: string;
  animeId: number | null; // null = nenašli jsme v databázi
  contested?: boolean; // hráč trvá na odpovědi, kterou databáze odmítla, rozhodne master
}

interface Reject {
  by: string;
  label: string;
  animeId: number;
  reason: string;
}

export interface KrillionState {
  kind: "krillion";
  settings: KrillionSettings;
  teamOrder: string[];
  prompts: Prompt[];
  index: number;
  stage: "question" | "reveal" | "final";
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  answers: Record<string, Answer>;
  overrides: Record<string, boolean>; // master: tým -> platí / neplatí
  rejects?: Record<string, Reject[]>; // odmítnuté pokusy v aktuálním zadání (vidí jen svůj tým)
  results: Record<string, { points: number; tier: number | null; dupes: number }> | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cleanKrillionSettings(input: Partial<KrillionSettings> | undefined): KrillionSettings {
  const s = { ...DEFAULT_KRILLION, ...(input ?? {}) };
  return {
    prompts: Math.max(3, Math.min(15, Math.round(Number(s.prompts) || 7))),
    seconds: Math.max(10, Math.min(90, Math.round(Number(s.seconds) || 25))),
  };
}

// ---------- Zadání vygenerovaná z našich dat ----------

/** Žánry z AniListu, které jdou použít v zadání. */
export const GENRES: string[] = ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror", "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller", "Ecchi", "Mecha"];

/** Štítek z AniListu -> pokračování věty „Anime …“. */
export const TAGS: Record<string, string> = {
  School: "set in a school",
  Swordplay: "with sword fights",
  Demons: "with demons",
  Revenge: "about revenge",
  Survival: "about survival",
  Military: "with the military",
  Isekai: "with isekai (another world)",
  Guns: "with guns",
  Dystopian: "set in a dystopia",
  "Post-Apocalyptic": "set after the apocalypse",
  "Video Games": "about video games",
  Gods: "with gods",
  Detective: "with a detective",
  Assassins: "with assassins",
  "Death Game": "with a death game",
  Vampire: "with vampires",
  Kaiju: "with kaiju",
  Aliens: "with aliens",
  Robots: "with robots",
  "Female Harem": "with a harem",
  "Love Triangle": "with a love triangle",
  Tsundere: "with a tsundere",
  Kuudere: "with a kuudere",
  Yandere: "with a yandere",
  Orphan: "where the main character is an orphan",
  "Anti-Hero": "with an anti-hero",
  Gore: "with a lot of gore",
  "Super Power": "with superpowers",
  Magic: "with magic",
  "Female Protagonist": "with a female main character",
  Curses: "with curses",
  Mythology: "with mythology",
  Travel: "about traveling",
  Bullying: "with bullying",
  War: "about war",
  Crime: "about crime",
  "Battle Royale": "with a battle royale",
  "Otaku Culture": "about otaku culture",
  Teacher: "where a teacher matters",
  "Body Horror": "with body horror",
  "Found Family": "about found family",
  Politics: "with politics",
  Medieval: "set in medieval times",
  "Time Manipulation": "with time manipulation",
  "Time Skip": "with a time skip",
  Pirates: "with pirates",
  Ninja: "with ninjas",
  Samurai: "with samurai",
  Zombie: "with zombies",
  Idol: "about idols",
  Cooking: "about cooking",
};

export const shortStudio = (st: string) => st.replace(/^Studio /i, "");

function fits(r: Rule, a: Anime): boolean {
  switch (r.t) {
    case "studio":
      return a.studios.includes(r.v);
    case "genre":
      return a.genres.includes(r.v);
    case "tag":
      return a.tags.includes(r.v);
    case "year":
      return !!a.year && (r.min === undefined || a.year >= r.min) && (r.max === undefined || a.year <= r.max);
    case "format":
      return a.format === r.v;
    case "episodes":
      if (r.gt !== undefined) return (a.episodes ?? 0) > r.gt;
      return !!a.episodes && a.episodes <= (r.le ?? 0) && a.format !== "MOVIE";
    case "source":
      return !!a.source && r.v.includes(a.source);
    case "score":
      if (r.ge !== undefined) return (a.score ?? 0) >= r.ge;
      return !!a.score && a.score < (r.lt ?? 0);
    case "person":
      return a.seenBy.includes(r.v);
  }
}

export const FORMATS: Record<string, string> = {
  TV: "TV series",
  TV_SHORT: "TV short",
  MOVIE: "Movie",
  ONA: "ONA (web release)",
  OVA: "OVA",
  SPECIAL: "Special",
  MUSIC: "Music video",
};

export const SOURCES: Record<string, string> = {
  MANGA: "Manga",
  LIGHT_NOVEL: "Light novel",
  NOVEL: "Novel",
  WEB_NOVEL: "Web novel",
  VISUAL_NOVEL: "Visual novel",
  VIDEO_GAME: "Video game",
  GAME: "Video game",
  ORIGINAL: "Original (no source)",
  DOUJINSHI: "Doujinshi",
  COMIC: "Comic",
  LIVE_ACTION: "Live action",
  MULTIMEDIA_PROJECT: "Multimedia project",
  PICTURE_BOOK: "Picture book",
};

export function dilu(n: number) {
  if (n === 1) return "1 díl";
  if (n >= 2 && n <= 4) return `${n} díly`;
  return `${n} dílů`;
}

/** Lidsky čitelný důvod, proč anime nesplňuje zadání (podle dat z AniListu). */
function whyNot(r: Rule | undefined, a: Anime): string {
  const n = a.title;
  if (!r) return `${n} sem podle naší databáze nepatří.`;
  switch (r.t) {
    case "studio":
      return a.studios.length
        ? `${n} je od studia ${a.studios.map(shortStudio).join(" a ")}, ne od ${shortStudio(r.v)}.`
        : `U ${n} AniList neuvádí studio ${shortStudio(r.v)}.`;
    case "genre":
      return `${n} nemá na AniListu žánr ${r.v}.${a.genres.length ? ` Má: ${a.genres.slice(0, 4).join(", ")}.` : ""}`;
    case "tag":
      return `${n} nemá na AniListu štítek ${r.v}.`;
    case "year":
      return a.year ? `${n} vyšlo v roce ${a.year}.` : `U ${n} neznáme rok vydání.`;
    case "format":
      return `${n} nemá formát ${FORMATS[r.v] ?? r.v}, ale ${FORMATS[a.format ?? ""] ?? a.format ?? "jiný"}.`;
    case "episodes":
      if (a.format === "MOVIE") return `${n} je film, ne seriál.`;
      return a.episodes ? `${n} má ${dilu(a.episodes)}.` : `U ${n} neznáme počet dílů.`;
    case "source":
      return `${n} má jinou předlohu: ${SOURCES[a.source ?? ""] ?? "neznámá"}.`;
    case "score":
      return a.score ? `${n} má na AniListu ${a.score} %.` : `${n} nemá na AniListu hodnocení.`;
    case "person":
      return `${r.v} nemá ${n} v listu.`;
  }
}

function promptCandidates(): Prompt[] {
  const all = dataset.anime;
  const out: Prompt[] = [];
  const add = (text: string, rule: Rule) => {
    const valid = all.filter((a) => fits(rule, a)).sort((a, b) => b.popularity - a.popularity);
    if (valid.length >= 4) out.push({ kind: rule.t === "format" || rule.t === "episodes" ? "format" : rule.t, text, rule, valid: valid.map((a) => a.id) });
  };

  const studios = new Map<string, number>();
  for (const a of all) for (const st of a.studios) studios.set(st, (studios.get(st) ?? 0) + 1);
  for (const [st, n] of studios) if (n >= 4) add(`Anime by ${shortStudio(st)}`, { t: "studio", v: st });

  for (const g of GENRES) add(`${g} anime`, { t: "genre", v: g });
  for (const [t, text] of Object.entries(TAGS)) add(`Anime ${text}`, { t: "tag", v: t });

  add("Anime released before 2010", { t: "year", max: 2009 });
  add("Anime from 2010–2014", { t: "year", min: 2010, max: 2014 });
  add("Anime from 2015–2018", { t: "year", min: 2015, max: 2018 });
  add("Anime from 2019–2021", { t: "year", min: 2019, max: 2021 });
  for (const y of [2022, 2023, 2024]) add(`Anime from ${y}`, { t: "year", min: y, max: y });
  add("Anime from 2025 or newer", { t: "year", min: 2025 });

  add("Anime movie", { t: "format", v: "MOVIE" });
  add("Anime released as an ONA (web, Netflix…)", { t: "format", v: "ONA" });
  add("Anime with more than 40 episodes", { t: "episodes", gt: 40 });
  add("Anime with 12 episodes or fewer", { t: "episodes", le: 12 });
  add("Anime based on a light novel", { t: "source", v: ["LIGHT_NOVEL"] });
  add("Original anime (no source material)", { t: "source", v: ["ORIGINAL"] });
  add("Anime based on a game or visual novel", { t: "source", v: ["VIDEO_GAME", "VISUAL_NOVEL"] });
  add("Anime rated 85% or more on AniList", { t: "score", ge: 85 });
  add("Anime rated under 70% on AniList", { t: "score", lt: 70 });
  for (const p of dataset.people) add(`Anime on ${p}'s list`, { t: "person", v: p });

  return out;
}

function pickPrompts(count: number): Prompt[] {
  const cands = shuffle(promptCandidates());
  const perKind: Record<string, number> = {};
  const limit: Record<string, number> = { tag: 2, genre: 1, studio: 2, year: 1, person: 1 };
  const out: Prompt[] = [];
  for (const c of cands) {
    if (out.length >= count) break;
    if ((perKind[c.kind] ?? 0) >= (limit[c.kind] ?? 1)) continue;
    perKind[c.kind] = (perKind[c.kind] ?? 0) + 1;
    out.push(c);
  }
  // Když by kategorií nebylo dost, doplníme cokoli.
  for (const c of cands) {
    if (out.length >= count) break;
    if (!out.includes(c)) out.push(c);
  }
  return shuffle(out);
}

export function startKrillion(settings: KrillionSettings, teamIds: string[], now: number): KrillionState | { error: string } {
  if (!teamIds.length) return { error: "Nejsou žádné týmy." };
  const prompts = pickPrompts(settings.prompts);
  if (!prompts.length) return { error: "Z dat se nepodařilo vymyslet zadání." };
  return {
    kind: "krillion",
    settings,
    teamOrder: teamIds,
    prompts,
    index: 0,
    stage: "question",
    durationMs: settings.seconds * 1000,
    deadline: now + settings.seconds * 1000,
    remainingMs: null,
    answers: {},
    overrides: {},
    results: null,
    lastPoints: null,
    gameScores: {},
  };
}

// ---------- Průběh ----------

export function krillionDeadline(s: KrillionState): number | null {
  return s.stage === "question" ? s.deadline : null;
}

export function krillionPause(s: KrillionState, now: number) {
  if (s.stage === "question" && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
  }
}

export function krillionResume(s: KrillionState, now: number) {
  if (s.stage === "question" && s.deadline === null) {
    s.deadline = now + (s.remainingMs ?? s.durationMs);
    s.remainingMs = null;
  }
}

export function krillionAddTime(s: KrillionState, seconds: number, now: number) {
  if (s.stage !== "question") return;
  const ms = Math.max(1, Math.min(120, seconds)) * 1000;
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

/**
 * Odpověď týmu. Anime z naší databáze, které zadání nesplňuje, se rovnou odmítne
 * i s důvodem a tým může zkusit jiné (nebo na odpovědi trvat, pak rozhodne master).
 * Vrací true, když se stav změnil (přijatá odpověď nebo odmítnutí).
 */
export function krillionAnswer(
  s: KrillionState,
  teamId: string,
  playerId: string,
  msg: { animeId?: number; text?: string; force?: boolean },
  now: number,
): boolean {
  if (s.stage !== "question" || s.deadline === null || now > s.deadline) return false;
  if (s.answers[teamId]) return false;
  let anime: Anime | null = null;
  let label = "";
  if (msg.animeId !== undefined) {
    anime = getAnime(Number(msg.animeId)) ?? null;
    if (!anime) return false;
  } else {
    label = String(msg.text ?? "").trim().slice(0, 100);
    if (!label) return false;
    const m = matchText(label);
    if (m && m.score >= 0.8) anime = m.anime;
  }
  if (!anime) {
    s.answers[teamId] = { by: playerId, label, animeId: null };
    return true;
  }
  const p = s.prompts[s.index];
  if (p.valid.includes(anime.id)) {
    s.answers[teamId] = { by: playerId, label: anime.title, animeId: anime.id };
    return true;
  }
  if (msg.force) {
    s.answers[teamId] = { by: playerId, label: anime.title, animeId: anime.id, contested: true };
    return true;
  }
  s.rejects ??= {};
  const list = (s.rejects[teamId] ??= []);
  if (!list.some((r) => r.animeId === anime.id)) list.push({ by: playerId, label: anime.title, animeId: anime.id, reason: whyNot(p.rule, anime) });
  else list.push(list.splice(list.findIndex((r) => r.animeId === anime.id), 1)[0]); // znovu stejné: posuneme ho na konec
  return true;
}

export function krillionAllAnswered(s: KrillionState, activeTeamIds: string[]): boolean {
  return s.stage === "question" && activeTeamIds.length > 0 && activeTeamIds.every((t) => s.answers[t]);
}

function baseStatus(s: KrillionState, a: Answer): "valid" | "invalid" | "pending" {
  if (a.animeId === null || a.contested) return "pending";
  return s.prompts[s.index].valid.includes(a.animeId) ? "valid" : "invalid";
}

function isValid(s: KrillionState, teamId: string): boolean {
  const a = s.answers[teamId];
  if (!a) return false;
  const o = s.overrides[teamId];
  if (o !== undefined) return o;
  return baseStatus(s, a) === "valid";
}

/** Vzácnost odpovědi 0–4 podle toho, jak populární je mezi platnými anime pro tohle zadání. */
function rarity(s: KrillionState, a: Answer): number {
  const valid = s.prompts[s.index].valid;
  if (a.animeId === null || !valid.includes(a.animeId)) return 3; // mimo databázi / uznané masterem = hlubina
  if (a.animeId === valid[valid.length - 1]) return 4; // ta jediná "jedna z krillionu"
  const p = valid.indexOf(a.animeId) / Math.max(1, valid.length - 1);
  if (p < 0.2) return 0;
  if (p < 0.45) return 1;
  if (p < 0.7) return 2;
  if (p < 0.9) return 3;
  return 4;
}

const answerKey = (a: Answer) => (a.animeId !== null ? `id:${a.animeId}` : `t:${normalize(a.label)}`);

function computeResults(s: KrillionState): Record<string, { points: number; tier: number | null; dupes: number }> {
  const valid = s.teamOrder.filter((t) => isValid(s, t));
  const groups = new Map<string, number>();
  for (const t of valid) groups.set(answerKey(s.answers[t]), (groups.get(answerKey(s.answers[t])) ?? 0) + 1);
  const out: Record<string, { points: number; tier: number | null; dupes: number }> = {};
  for (const t of s.teamOrder) {
    const a = s.answers[t];
    if (!a || !isValid(s, t)) {
      out[t] = { points: 0, tier: null, dupes: 0 };
      continue;
    }
    const dupes = (groups.get(answerKey(a)) ?? 1) - 1;
    const tier = Math.max(0, rarity(s, a) - dupes);
    out[t] = { points: KRILLION_POINTS[tier], tier, dupes };
  }
  return out;
}

export function krillionReveal(s: KrillionState): Record<string, number> {
  if (s.stage !== "question") return {};
  s.overrides = {};
  s.results = computeResults(s);
  const points: Record<string, number> = {};
  for (const [t, r] of Object.entries(s.results)) {
    points[t] = r.points;
    s.gameScores[t] = (s.gameScores[t] ?? 0) + r.points;
  }
  s.lastPoints = points;
  s.stage = "reveal";
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

/** Master přepne, jestli odpověď týmu platí. Přepočítá body všem (kvůli duplicitám). */
export function krillionAccept(s: KrillionState, teamId: string): Record<string, number> {
  if (s.stage !== "reveal" || !s.results || !s.answers[teamId]) return {};
  s.overrides[teamId] = !isValid(s, teamId);
  const before = s.results;
  const after = computeResults(s);
  const delta: Record<string, number> = {};
  for (const t of s.teamOrder) {
    const d = (after[t]?.points ?? 0) - (before[t]?.points ?? 0);
    if (d) {
      delta[t] = d;
      s.gameScores[t] = (s.gameScores[t] ?? 0) + d;
    }
  }
  s.results = after;
  s.lastPoints = Object.fromEntries(Object.entries(after).map(([t, r]) => [t, r.points]));
  return delta;
}

export function krillionNext(s: KrillionState, now: number) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.prompts.length) {
    s.stage = "final";
    return;
  }
  s.index += 1;
  s.stage = "question";
  s.deadline = now + s.durationMs;
  s.remainingMs = null;
  s.answers = {};
  s.overrides = {};
  s.results = null;
  s.lastPoints = null;
  s.rejects = {};
}

export function krillionView(s: KrillionState, opts: { myTeamId: string | null; nameOf: (id: string) => string }): KrillionView {
  const p = s.prompts[s.index];
  const revealed = s.stage !== "question";
  const mine = opts.myTeamId ? s.answers[opts.myTeamId] : undefined;
  const results: KrillionResult[] = revealed
    ? s.teamOrder.map((t) => {
        const a = s.answers[t];
        const r = s.results?.[t];
        const status = !a ? "none" : s.overrides[t] !== undefined ? (s.overrides[t] ? "valid" : "invalid") : baseStatus(s, a);
        return {
          teamId: t,
          label: a?.label ?? null,
          by: a ? opts.nameOf(a.by) : null,
          status,
          overridden: s.overrides[t] !== undefined,
          contested: !!a?.contested,
          tier: r?.tier ?? null,
          dupes: r?.dupes ?? 0,
          points: r?.points ?? 0,
        };
      })
    : [];
  return {
    kind: "krillion",
    stage: s.stage,
    index: s.index,
    total: s.prompts.length,
    prompt: p.text,
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    myTeamId: opts.myTeamId,
    myAnswer: mine ? { label: mine.label, by: opts.nameOf(mine.by) } : null,
    answeredTeamIds: Object.keys(s.answers),
    myRejects:
      opts.myTeamId && s.stage === "question"
        ? (s.rejects?.[opts.myTeamId] ?? []).map((r) => ({ label: r.label, animeId: r.animeId, reason: r.reason, by: opts.nameOf(r.by) }))
        : [],
    reveal: revealed
      ? {
          results,
          krillion: getAnime(p.valid[p.valid.length - 1])?.title ?? null,
          common: p.valid.slice(0, 3).map((id) => getAnime(id)?.title ?? "?"),
          validCount: p.valid.length,
        }
      : null,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
