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

export const GENRES: Record<string, string> = {
  Action: "akční",
  Adventure: "dobrodružné",
  Comedy: "komedie",
  Drama: "drama",
  Fantasy: "fantasy",
  Horror: "horor",
  Mystery: "mysteriózní",
  Psychological: "psychologické",
  Romance: "romantické",
  "Sci-Fi": "sci-fi",
  "Slice of Life": "slice of life (ze života)",
  Sports: "sportovní",
  Supernatural: "s nadpřirozenem",
  Thriller: "thriller",
  Ecchi: "ecchi",
  Mecha: "s mechy",
};

export const TAGS: Record<string, string> = {
  School: "které se odehrává ve škole",
  Swordplay: "kde se bojuje meči",
  Demons: "s démony",
  Revenge: "o pomstě",
  Survival: "o boji o přežití",
  Military: "s armádou",
  Isekai: "isekai (přenesení do jiného světa)",
  Guns: "se střelnými zbraněmi",
  Dystopian: "z dystopie",
  "Post-Apocalyptic": "z postapokalyptického světa",
  "Video Games": "o videohrách",
  Gods: "s bohy",
  Detective: "s detektivem",
  Assassins: "se zabijáky",
  "Death Game": "se smrtící hrou",
  Vampire: "s upíry",
  Kaiju: "s obřími monstry (kaiju)",
  Aliens: "s mimozemšťany",
  Robots: "s roboty",
  "Female Harem": "s harémem",
  "Love Triangle": "s milostným trojúhelníkem",
  Tsundere: "s tsundere postavou",
  Kuudere: "s kuudere postavou",
  Yandere: "s yandere postavou",
  Orphan: "kde je hlavní postava sirotek",
  "Anti-Hero": "s antihrdinou",
  Gore: "kde teče hodně krve",
  "Super Power": "se superschopnostmi",
  Magic: "s magií",
  "Female Protagonist": "s hlavní hrdinkou",
  Curses: "s kletbami",
  Mythology: "s mytologií",
  Travel: "o cestování",
  Bullying: "se šikanou",
  War: "o válce",
  Crime: "o zločinu",
  "Battle Royale": "typu battle royale",
  "Otaku Culture": "o otaku kultuře",
  Teacher: "kde je důležitý učitel",
  "Body Horror": "s body hororem",
  "Found Family": "o nalezené rodině",
  Politics: "s politikou",
  Medieval: "ve středověku",
  "Time Manipulation": "s manipulací času",
  "Time Skip": "s časovým skokem",
  Pirates: "s piráty",
  Ninja: "s ninji",
  Samurai: "se samuraji",
  Zombie: "se zombie",
  Idol: "o idolech",
  Cooking: "o vaření",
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

export const FORMAT_CZ: Record<string, string> = {
  TV: "seriál",
  TV_SHORT: "krátký seriál",
  MOVIE: "film",
  ONA: "ONA (vyšlo na webu)",
  OVA: "OVA",
  SPECIAL: "speciál",
  MUSIC: "hudební klip",
};

export const SOURCE_CZ: Record<string, string> = {
  MANGA: "podle mangy",
  LIGHT_NOVEL: "podle light novely",
  NOVEL: "podle románu",
  WEB_NOVEL: "podle web novely",
  VISUAL_NOVEL: "podle visual novely",
  VIDEO_GAME: "podle hry",
  GAME: "podle hry",
  ORIGINAL: "originální, bez předlohy",
  DOUJINSHI: "podle doujinshi",
  COMIC: "podle komiksu",
  LIVE_ACTION: "podle hraného filmu",
  MULTIMEDIA_PROJECT: "z multimediálního projektu",
  PICTURE_BOOK: "podle obrázkové knížky",
};

export function dilu(n: number) {
  if (n === 1) return "1 díl";
  if (n >= 2 && n <= 4) return `${n} díly`;
  return `${n} dílů`;
}

const czGenres = (a: Anime) =>
  a.genres
    .slice(0, 4)
    .map((g) => GENRES[g]?.replace(/ \(.*\)$/, "") ?? g)
    .join(", ");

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
      return `${n} podle AniListu není ${GENRES[r.v]?.replace(/ \(.*\)$/, "") ?? r.v}.${a.genres.length ? ` Žánry má: ${czGenres(a)}.` : ""}`;
    case "tag":
      return `Podle AniListu ${n} není anime ${TAGS[r.v] ?? r.v}.`;
    case "year":
      return a.year ? `${n} vyšlo v roce ${a.year}.` : `U ${n} neznáme rok vydání.`;
    case "format":
      return `${n} není ${FORMAT_CZ[r.v] ?? r.v}, je to ${FORMAT_CZ[a.format ?? ""] ?? a.format ?? "něco jiného"}.`;
    case "episodes":
      if (a.format === "MOVIE") return `${n} je film, ne seriál.`;
      return a.episodes ? `${n} má ${dilu(a.episodes)}.` : `U ${n} neznáme počet dílů.`;
    case "source":
      return `${n} je ${SOURCE_CZ[a.source ?? ""] ?? "podle jiné předlohy"}.`;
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
  for (const [st, n] of studios) if (n >= 4) add(`Anime od studia ${shortStudio(st)}`, { t: "studio", v: st });

  for (const [g, cz] of Object.entries(GENRES)) add(`Anime, které je ${cz}`, { t: "genre", v: g });
  for (const [t, cz] of Object.entries(TAGS)) add(`Anime ${cz}`, { t: "tag", v: t });

  add("Anime, které vyšlo před rokem 2010", { t: "year", max: 2009 });
  add("Anime z let 2010–2014", { t: "year", min: 2010, max: 2014 });
  add("Anime z let 2015–2018", { t: "year", min: 2015, max: 2018 });
  add("Anime z let 2019–2021", { t: "year", min: 2019, max: 2021 });
  for (const y of [2022, 2023, 2024]) add(`Anime z roku ${y}`, { t: "year", min: y, max: y });
  add("Anime z roku 2025 nebo novější", { t: "year", min: 2025 });

  add("Anime film", { t: "format", v: "MOVIE" });
  add("Anime, které vyšlo jako ONA (na webu, Netflixu…)", { t: "format", v: "ONA" });
  add("Anime s víc než 40 díly", { t: "episodes", gt: 40 });
  add("Anime, které má nejvýš 12 dílů", { t: "episodes", le: 12 });
  add("Anime podle light novely", { t: "source", v: ["LIGHT_NOVEL"] });
  add("Anime bez předlohy (originální)", { t: "source", v: ["ORIGINAL"] });
  add("Anime podle hry nebo visual novely", { t: "source", v: ["VIDEO_GAME", "VISUAL_NOVEL"] });
  add("Anime s hodnocením aspoň 85 % na AniListu", { t: "score", ge: 85 });
  add("Anime s hodnocením pod 70 % na AniListu", { t: "score", lt: 70 });
  for (const p of dataset.people) add(`Anime, které má v listu ${p}`, { t: "person", v: p });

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
