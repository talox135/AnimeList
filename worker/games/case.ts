// Tajný spis: na nástěnce visí anime a jedno z nich hledáme. Každý má v telefonu
// jiné stopy a spisy k jiným anime, takže se to dá vyřešit jen společným mluvením.
import type { Anime } from "../../shared/anime";
import { CASE_MISTAKES, DEFAULT_CASE, type CaseDossier, type CaseSettings, type CaseView } from "../../shared/protocol";
import { dataset, getAnime, isSameFranchise } from "../data";
import { FORMAT_CZ, GENRES, SOURCE_CZ, shortStudio } from "./krillion";
import { clampInt, give, shuffle, type ActMsg, type ActResult, type PartyBase, type PartyCtx, type PartyViewCtx } from "./partykit";

const MISTAKE_MS = 30_000;

interface Fact {
  text: string;
  pid: string;
  out: number; // kolik anime na nástěnce vyloučí
}

export interface CaseState extends PartyBase {
  kind: "case";
  settings: CaseSettings;
  stage: CaseView["stage"];
  index: number;
  players: string[];
  used: number[];
  board: number[];
  target: number;
  facts: Fact[];
  dossiers: Record<string, string>; // anime -> kdo má spis
  crossed: Record<string, string>; // anime -> kdo škrtl
  wrong: number[];
  picks: Record<string, number>;
  mistakes: number;
  hints: string[];
  deadline: number | null;
  durationMs: number;
  solved: boolean;
  points: number;
}

export function cleanCaseSettings(i: Partial<CaseSettings> | undefined): CaseSettings {
  return {
    rounds: clampInt(i?.rounds, 1, 5, DEFAULT_CASE.rounds),
    board: i?.board === 9 || i?.board === 16 ? i.board : 12,
    seconds: clampInt(i?.seconds, 90, 480, DEFAULT_CASE.seconds),
  };
}

export function startCase(settings: CaseSettings, active: string[], now: number): CaseState | { error: string } {
  if (active.length < 2) return { error: "Na Tajný spis musíte být aspoň 2." };
  const s: CaseState = {
    kind: "case",
    settings,
    stage: "play",
    index: 0,
    players: active,
    used: [],
    board: [],
    target: 0,
    facts: [],
    dossiers: {},
    crossed: {},
    wrong: [],
    picks: {},
    mistakes: 0,
    hints: [],
    deadline: null,
    durationMs: 0,
    solved: false,
    points: 0,
    award: {},
    gameScores: {},
    lastPoints: null,
  };
  begin(s, { now, active });
  return s;
}

// ---------- Stopy ----------

interface Clue {
  kind: string;
  text: string;
  out: number[];
}

const gname = (g: string) => GENRES[g]?.replace(/ \(.*\)$/, "") ?? g;

/** Všechny pravdivé věty o hledaném anime, které na nástěnce něco vyloučí. */
export function cluesFor(t: Anime, board: Anime[]): Clue[] {
  const out: Clue[] = [];
  const add = (kind: string, text: string, ok: (a: Anime) => boolean) => {
    if (!ok(t)) return;
    const gone = board.filter((a) => a.id !== t.id && !ok(a)).map((a) => a.id);
    if (gone.length && gone.length <= Math.ceil(board.length * 0.6)) out.push({ kind, text, out: gone });
  };
  const years = [...new Set(board.map((a) => a.year).filter((y): y is number => !!y))];
  for (const y of years) {
    add("year", `Vyšlo v roce ${y} nebo později.`, (a) => (a.year ?? 0) >= y);
    add("year", `Vyšlo v roce ${y} nebo dřív.`, (a) => (a.year ?? 9999) <= y);
  }
  for (const st of new Set(board.flatMap((a) => a.studios))) {
    add("studio", `Je od studia ${shortStudio(st)}.`, (a) => a.studios.includes(st));
    add("studio", `Není od studia ${shortStudio(st)}.`, (a) => !a.studios.includes(st));
  }
  for (const g of new Set(board.flatMap((a) => a.genres))) {
    add("genre", `V žánrech má „${gname(g)}“.`, (a) => a.genres.includes(g));
    add("nogenre", `V žánrech nemá „${gname(g)}“.`, (a) => !a.genres.includes(g));
  }
  for (const f of new Set(board.map((a) => a.format).filter(Boolean) as string[])) add("format", `Formát: ${FORMAT_CZ[f] ?? f}.`, (a) => a.format === f);
  for (const f of new Set(board.map((a) => a.source).filter(Boolean) as string[])) {
    const cz = SOURCE_CZ[f] ?? "podle jiné předlohy";
    add("source", `Předloha: ${cz}.`, (a) => a.source === f);
    add("source", `Předloha není „${cz}“.`, (a) => a.source !== f);
  }
  for (const n of [12, 13, 24, 26, 50]) {
    add("episodes", `Má víc než ${n} dílů.`, (a) => (a.episodes ?? 0) > n);
    add("episodes", `Má nejvýš ${n} dílů.`, (a) => (a.episodes ?? 999) <= n);
  }
  for (const n of [70, 75, 80, 83, 85]) {
    add("score", `Na AniListu má aspoň ${n} %.`, (a) => (a.score ?? 0) >= n);
    add("score", `Na AniListu má míň než ${n} %.`, (a) => (a.score ?? 0) < n);
  }
  for (const p of dataset.people) {
    add("list", `${p} ho má v listu.`, (a) => a.seenBy.includes(p));
    add("list", `${p} ho v listu nemá.`, (a) => !a.seenBy.includes(p));
  }
  const letters = (a: Anime) => a.title.replace(/[^\p{L}]/gu, "").length;
  for (const n of [10, 14, 18]) {
    add("title", `Název má víc než ${n} písmen.`, (a) => letters(a) > n);
    add("title", `Název má nejvýš ${n} písmen.`, (a) => letters(a) <= n);
  }
  return out;
}

/** Vybere sadu stop, která dohromady nechá jediné anime. Žádná sama moc neprozradí. */
export function pickClues(t: Anime, board: Anime[], want: number): Clue[] | null {
  const all = shuffle(cluesFor(t, board));
  const left = new Set(board.filter((a) => a.id !== t.id).map((a) => a.id));
  const chosen: Clue[] = [];
  const kinds: Record<string, number> = {};
  const target = Math.max(1.4, left.size / Math.max(3, want)); // kolik nových anime má jedna stopa vyloučit
  while (left.size) {
    let best: Clue | null = null;
    let bestScore = Infinity;
    for (const c of all) {
      if (chosen.includes(c)) continue;
      const fresh = c.out.filter((id) => left.has(id)).length;
      if (!fresh) continue;
      const score = Math.abs(fresh - target) + (kinds[c.kind] ?? 0) * 1.6 + c.out.length * 0.12;
      if (score < bestScore) {
        best = c;
        bestScore = score;
      }
    }
    if (!best) return null;
    chosen.push(best);
    kinds[best.kind] = (kinds[best.kind] ?? 0) + 1;
    best.out.forEach((id) => left.delete(id));
  }
  // Ať má každý aspoň jednu stopu: doplníme pravdivé, které už jen potvrzují.
  for (const c of all) {
    if (chosen.length >= want) break;
    if (chosen.includes(c) || (kinds[c.kind] ?? 0) >= 2) continue;
    chosen.push(c);
    kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  }
  return chosen;
}

function begin(s: CaseState, ctx: PartyCtx) {
  if (ctx.active.length >= 2) s.players = [...ctx.active];
  const n = s.players.length;
  const want = n <= 3 ? n * 3 : n <= 5 ? n * 2 : Math.max(n, 7);
  let done: { board: Anime[]; target: Anime; clues: Clue[] } | null = null;
  for (let tries = 0; tries < 40 && !done; tries++) {
    const board: Anime[] = [];
    // Hlavně známější kousky, ale občas i něco niche.
    const deck = shuffle(dataset.anime.filter((a) => a.cover && (a.popularity > 120_000 || a.seenBy.length >= 2)));
    for (const a of deck) {
      if (board.length >= s.settings.board) break;
      if (!board.some((b) => isSameFranchise(a, b))) board.push(a);
    }
    const target = board.find((a) => !s.used.includes(a.id)) ?? board[0];
    const clues = pickClues(target, board, want);
    if (clues && clues.length <= Math.max(want + 2, 10)) done = { board: shuffle(board), target, clues };
  }
  if (!done) throw new Error("case: nepodařilo se poskládat nástěnku");
  s.used.push(done.target.id);
  s.board = done.board.map((a) => a.id);
  s.target = done.target.id;
  const order = shuffle(s.players);
  s.facts = shuffle(done.clues).map((c, i) => ({ text: c.text, pid: order[i % n], out: c.out.length }));
  const order2 = shuffle(s.players);
  s.dossiers = Object.fromEntries(shuffle(s.board).map((id, i) => [String(id), order2[i % n]]));
  s.crossed = {};
  s.wrong = [];
  s.picks = {};
  s.mistakes = 0;
  s.hints = [];
  s.solved = false;
  s.points = 0;
  s.lastPoints = null;
  s.stage = "play";
  s.durationMs = s.settings.seconds * 1000;
  s.deadline = ctx.now + s.durationMs;
}

function finish(s: CaseState, solved: boolean, now: number) {
  s.stage = "reveal";
  s.solved = solved;
  s.lastPoints = {};
  if (solved) {
    const left = Math.max(0, (s.deadline ?? now) - now);
    s.points = Math.max(100, Math.round(250 + 450 * Math.min(1, left / s.durationMs) - s.mistakes * 75 - s.hints.length * 50));
    for (const p of s.players) give(s, p, s.points);
  }
  s.deadline = null;
}

const needed = (s: CaseState, active: string[]) => s.players.filter((p) => active.includes(p));

function checkPicks(s: CaseState, ctx: PartyCtx) {
  if (s.stage !== "play") return;
  const need = needed(s, ctx.active);
  if (!need.length) return;
  const id = s.picks[need[0]];
  if (id === undefined || !need.every((p) => s.picks[p] === id)) return;
  if (id === s.target) return finish(s, true, ctx.now);
  s.mistakes += 1;
  s.wrong.push(id);
  s.picks = {};
  if (s.deadline !== null) s.deadline -= MISTAKE_MS;
  if (s.mistakes >= CASE_MISTAKES || (s.deadline !== null && s.deadline <= ctx.now)) finish(s, false, ctx.now);
}

export const deadline = (s: CaseState): number | null => (s.stage === "play" ? s.deadline : null);

export function onDeadline(s: CaseState, ctx: PartyCtx): boolean {
  if (s.stage !== "play" || s.deadline === null || ctx.now < s.deadline) return false;
  finish(s, false, ctx.now);
  return true;
}

export function shift(s: CaseState, ms: number) {
  if (s.deadline !== null) s.deadline += ms;
}

export function act(s: CaseState, pid: string, m: ActMsg, ctx: PartyCtx): ActResult {
  if (s.stage !== "play") return false;
  if (m.a === "hint") {
    if (!m.isMaster) return false;
    const f = shuffle(s.facts.filter((x) => !s.hints.includes(x.text))).sort((a, b) => b.out - a.out)[0];
    if (!f) return "Všechny stopy už jsou venku.";
    s.hints.push(f.text);
    return true;
  }
  if (!s.players.includes(pid)) return false;
  const id = Number(m.id);
  if (m.a === "cross") {
    if (!s.board.includes(id) || s.wrong.includes(id)) return false;
    if (s.crossed[id]) delete s.crossed[id];
    else s.crossed[id] = pid;
    return true;
  }
  if (m.a === "pick") {
    if (m.id === undefined || m.id === null || s.picks[pid] === id) {
      if (s.picks[pid] === undefined) return false;
      delete s.picks[pid];
      return true;
    }
    if (!s.board.includes(id) || s.wrong.includes(id)) return false;
    s.picks[pid] = id;
    checkPicks(s, ctx);
    return true;
  }
  return false;
}

export function skip(s: CaseState, ctx: PartyCtx): boolean {
  if (s.stage !== "play") return false;
  finish(s, false, ctx.now);
  return true;
}

export function next(s: CaseState, ctx: PartyCtx) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.settings.rounds) {
    s.stage = "final";
    s.lastPoints = null;
    return;
  }
  s.index += 1;
  begin(s, ctx);
}

export function presence(s: CaseState, ctx: PartyCtx) {
  for (const p of Object.keys(s.picks)) if (!ctx.active.includes(p)) delete s.picks[p];
  checkPicks(s, ctx);
}

function dossier(a: Anime): CaseDossier {
  return {
    id: a.id,
    year: a.year ?? null,
    studio: a.studios.map(shortStudio).join(", ") || "neuvedeno",
    format: FORMAT_CZ[a.format ?? ""] ?? a.format ?? "?",
    episodes: a.episodes ?? null,
    source: SOURCE_CZ[a.source ?? ""] ?? "podle jiné předlohy",
    score: a.score ?? null,
    genres: a.genres.map(gname).join(", "),
    lists: a.seenBy.join(", ") || "nikdo",
  };
}

export function view(s: CaseState, ctx: PartyViewCtx): CaseView {
  const me = s.players.includes(ctx.viewerId);
  const here = needed(s, ctx.active);
  // Když někomu umře telefon, jeho stopy a spisy dočasně uvidí někdo jiný.
  const holder = (pid: string) => (here.includes(pid) || !here.length ? pid : here[s.players.indexOf(pid) % here.length]);
  const over = s.stage !== "play";
  return {
    kind: "case",
    stage: s.stage,
    index: s.index,
    total: s.settings.rounds,
    deadline: s.deadline,
    durationMs: s.durationMs,
    inGame: me,
    board: s.board.map((id) => {
      const a = getAnime(id)!;
      return { id, title: a.title, cover: a.cover, crossedBy: s.crossed[id] ?? null, wrong: s.wrong.includes(id) };
    }),
    myFacts: me ? s.facts.filter((f) => holder(f.pid) === ctx.viewerId).map((f) => f.text) : [],
    publicFacts: s.hints,
    factsTotal: s.facts.length,
    dossiers: me ? s.board.filter((id) => holder(s.dossiers[id]) === ctx.viewerId).map((id) => dossier(getAnime(id)!)) : [],
    picks: s.picks,
    need: here,
    mistakes: s.mistakes,
    reveal: over ? { targetId: s.target, solved: s.solved, facts: s.facts, points: s.points } : null,
    lastPoints: s.lastPoints,
    gameScores: s.gameScores,
  };
}
