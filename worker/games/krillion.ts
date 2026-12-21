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

interface Prompt {
  kind: string;
  text: string;
  valid: number[]; // platná anime z naší databáze, od nejpopulárnějšího
}

interface Answer {
  by: string;
  label: string;
  animeId: number | null; // null = nenašli jsme v databázi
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

const GENRES: Record<string, string> = {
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

const TAGS: Record<string, string> = {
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

function promptCandidates(): Prompt[] {
  const all = dataset.anime;
  const out: Prompt[] = [];
  const add = (kind: string, text: string, pred: (a: Anime) => boolean) => {
    const valid = all.filter(pred).sort((a, b) => b.popularity - a.popularity);
    if (valid.length >= 4) out.push({ kind, text, valid: valid.map((a) => a.id) });
  };

  const studios = new Map<string, number>();
  for (const a of all) for (const s of a.studios) studios.set(s, (studios.get(s) ?? 0) + 1);
  for (const [s, n] of studios) if (n >= 4) add("studio", `Anime od studia ${s.replace(/^Studio /i, "")}`, (a) => a.studios.includes(s));

  for (const [g, cz] of Object.entries(GENRES)) add("genre", `Anime, které je ${cz}`, (a) => a.genres.includes(g));
  for (const [t, cz] of Object.entries(TAGS)) add("tag", `Anime ${cz}`, (a) => a.tags.includes(t));

  add("year", "Anime, které vyšlo před rokem 2010", (a) => !!a.year && a.year < 2010);
  add("year", "Anime z let 2010–2014", (a) => !!a.year && a.year >= 2010 && a.year <= 2014);
  add("year", "Anime z let 2015–2018", (a) => !!a.year && a.year >= 2015 && a.year <= 2018);
  add("year", "Anime z let 2019–2021", (a) => !!a.year && a.year >= 2019 && a.year <= 2021);
  for (const y of [2022, 2023, 2024]) add("year", `Anime z roku ${y}`, (a) => a.year === y);
  add("year", "Anime z roku 2025 nebo novější", (a) => !!a.year && a.year >= 2025);

  add("format", "Anime film", (a) => a.format === "MOVIE");
  add("format", "Anime, které vyšlo jako ONA (na webu, Netflixu…)", (a) => a.format === "ONA");
  add("episodes", "Anime s víc než 40 díly", (a) => (a.episodes ?? 0) > 40);
  add("episodes", "Anime, které má nejvýš 12 dílů", (a) => !!a.episodes && a.episodes <= 12 && a.format !== "MOVIE");
  add("source", "Anime podle light novely", (a) => a.source === "LIGHT_NOVEL");
  add("source", "Anime bez předlohy (originální)", (a) => a.source === "ORIGINAL");
  add("source", "Anime podle hry nebo visual novely", (a) => a.source === "VIDEO_GAME" || a.source === "VISUAL_NOVEL");
  add("score", "Anime s hodnocením aspoň 85 % na AniListu", (a) => (a.score ?? 0) >= 85);
  add("score", "Anime s hodnocením pod 70 % na AniListu", (a) => !!a.score && a.score < 70);
  for (const p of dataset.people) add("person", `Anime, které má v listu ${p}`, (a) => a.seenBy.includes(p));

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

export function krillionAnswer(s: KrillionState, teamId: string, playerId: string, msg: { animeId?: number; text?: string }, now: number): boolean {
  if (s.stage !== "question" || s.deadline === null || now > s.deadline) return false;
  if (s.answers[teamId]) return false;
  if (msg.animeId !== undefined) {
    const a = getAnime(Number(msg.animeId));
    if (!a) return false;
    s.answers[teamId] = { by: playerId, label: a.title, animeId: a.id };
    return true;
  }
  const text = String(msg.text ?? "").trim().slice(0, 100);
  if (!text) return false;
  const m = matchText(text);
  s.answers[teamId] =
    m && m.score >= 0.8 ? { by: playerId, label: m.anime.title, animeId: m.anime.id } : { by: playerId, label: text, animeId: null };
  return true;
}

export function krillionAllAnswered(s: KrillionState, activeTeamIds: string[]): boolean {
  return s.stage === "question" && activeTeamIds.length > 0 && activeTeamIds.every((t) => s.answers[t]);
}

function baseStatus(s: KrillionState, a: Answer): "valid" | "invalid" | "pending" {
  if (a.animeId === null) return "pending";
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
