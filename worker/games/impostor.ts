// Impostor: všichni vidí stejné tajemství, jen impostor ne. Po jednom říkáte nahlas
// jedno slovo, pak se hádáte a tajně hlasujete, kdo blafuje.
import type { Anime, AnimeCharacter } from "../../shared/anime";
import { DEFAULT_IMPOSTOR, type ImpostorSettings, type ImpostorView, type SecretCard } from "../../shared/protocol";
import { dataset, fresh, freshAnime, isSameFranchise, pool as inPlay, used as markUsed } from "../data";
import { clampInt, give, shuffle, type ActMsg, type ActResult, type PartyBase, type PartyCtx, type PartyViewCtx } from "./partykit";

const SECRET_MS = 45_000;
const CLUE_MS = 45_000;
const VOTE_MS = 60_000;
const GUESS_MS = 60_000;

interface Topic extends SecretCard {
  hint: string;
  options: string[]; // z čeho impostor nakonec hádá
}

export interface ImpostorState extends PartyBase {
  kind: "impostor";
  settings: ImpostorSettings;
  stage: ImpostorView["stage"];
  index: number;
  players: string[];
  subject: "anime" | "character";
  impostors: string[];
  used: number[];
  topic: Topic;
  twin: SecretCard | null;
  order: string[];
  turn: number;
  clueRound: number;
  ready: string[];
  votes: Record<string, string>;
  ejected: string | null;
  guessed: { label: string; correct: boolean } | null;
  deadline: number | null;
  durationMs: number;
  lists: Record<string, string | null>;
  senses: ImpostorView["senses"];
}

export function cleanImpostorSettings(i: Partial<ImpostorSettings> | undefined): ImpostorSettings {
  const d = DEFAULT_IMPOSTOR;
  return {
    rounds: clampInt(i?.rounds, 1, 10, d.rounds),
    subject: i?.subject === "character" || i?.subject === "mix" ? i.subject : "anime",
    mode: i?.mode === "twin" ? "twin" : "blank",
    hint: i?.hint === undefined ? d.hint : !!i.hint,
    clueRounds: i?.clueRounds === 1 ? 1 : 2,
    discuss: clampInt(i?.discuss, 30, 240, d.discuss),
    senses: !!i?.senses,
  };
}

export function startImpostor(settings: ImpostorSettings, active: string[], lists: Record<string, string | null>, now: number): ImpostorState | { error: string } {
  if (active.length < 3) return { error: "Na Impostora musíte být aspoň 3." };
  const s: ImpostorState = {
    kind: "impostor",
    settings,
    stage: "secret",
    index: 0,
    players: active,
    subject: "anime",
    impostors: [],
    used: [],
    topic: { title: "", sub: null, image: null, hint: "", options: [] },
    twin: null,
    order: [],
    turn: 0,
    clueRound: 0,
    ready: [],
    votes: {},
    ejected: null,
    guessed: null,
    deadline: null,
    durationMs: 0,
    lists,
    senses: {},
    award: {},
    gameScores: {},
    lastPoints: null,
  };
  begin(s, { now, active });
  return s;
}

/** Anime, které zná co nejvíc lidí u stolu (podle listů), jinak hodně populární. */
function pool(s: ImpostorState): Anime[] {
  const at = new Set(s.players.map((p) => s.lists[p]).filter(Boolean) as string[]);
  const known = (a: Anime) => (at.size >= 2 ? a.seenBy.filter((x) => at.has(x)).length / at.size : a.seenBy.length / Math.max(1, dataset.people.length));
  const good = inPlay().filter((a) => a.popularity > 250_000 && known(a) >= 0.5);
  // Málo anime by znamenalo pořád ty samé obrázky, tak se radši vezmou i ta hodně slavná.
  const famous = inPlay().filter((a) => a.popularity > 250_000);
  return good.length >= 45 ? good : [...new Set([...good, ...famous])];
}

/** Jedna z nejznámějších postav, přednostně ta, která ještě nebyla. */
const mainChar = (a: Anime): AnimeCharacter | undefined => fresh(topChars(a).slice(0, 3).filter((c, i, l) => !i || c.favourites > l[0].favourites * 0.25), (c) => `c${c.id}`)[0];
const topChars = (a: Anime): AnimeCharacter[] =>
  a.characters.filter((c) => c.image && !c.image.includes("default")).sort((x, y) => Number(y.role === "MAIN") - Number(x.role === "MAIN") || y.favourites - x.favourites);

const card = (a: Anime, subject: "anime" | "character"): SecretCard => {
  if (subject === "character") {
    const c = mainChar(a)!;
    return { title: c.name, sub: a.title, image: c.image };
  }
  return { title: a.title, sub: null, image: a.cover };
};

const overlap = (a: Anime, b: Anime) => a.genres.filter((g) => b.genres.includes(g)).length * 2 + a.tags.filter((t) => b.tags.includes(t)).length;

function begin(s: ImpostorState, ctx: PartyCtx) {
  if (ctx.active.length >= 3) s.players = [...ctx.active];
  const n = s.players.length;
  s.subject = s.settings.subject === "mix" ? (Math.random() < 0.5 ? "anime" : "character") : s.settings.subject;
  const all = freshAnime(pool(s)).filter((a) => s.subject === "anime" || mainChar(a));
  const a = all.find((x) => !s.used.includes(x.id)) ?? all[0];
  s.used.push(a.id);
  markUsed(a.id);
  const similar = all.filter((b) => !isSameFranchise(a, b)).sort((x, y) => overlap(a, y) - overlap(a, x));
  const label = (x: Anime) => card(x, s.subject).title;
  // Nápověda je jen vodítko: žánr, aby impostor nebyl úplně ztracený.
  const g = a.genres.slice(0, 2);
  s.topic = {
    ...card(a, s.subject),
    hint: s.subject === "character" ? `Character, ${g.join(" / ")} anime` : `${g.join(" / ")} anime`,
    options: shuffle([label(a), ...similar.slice(0, 5).map(label)]),
  };
  s.twin = s.settings.mode === "twin" && similar.length ? card(similar[Math.floor(Math.random() * Math.min(3, similar.length))], s.subject) : null;
  const count = n >= 7 ? 2 : 1;
  // Čistá náhoda v každém kole, bez paměti. Jakékoli střídání se dá ve třech prokouknout.
  s.impostors = shuffle(s.players).slice(0, count);
  s.order = shuffle(s.players);
  // Začínat bez karty je těžké, takže to impostora potká jen občas. Nikdy to ale nesmí být
  // vyloučené, jinak by první na řadě byl jistě čistý.
  if (s.settings.mode === "blank" && s.impostors.includes(s.order[0]) && Math.random() < 0.5) {
    const i = s.order.findIndex((p) => !s.impostors.includes(p));
    [s.order[0], s.order[i]] = [s.order[i], s.order[0]];
  }
  const [deaf, blind, mute] = shuffle(s.players);
  s.senses = s.settings.senses ? { [deaf]: "deaf", [blind]: "blind", [mute]: "mute" } : {};
  s.turn = 0;
  s.clueRound = 0;
  s.votes = {};
  s.ejected = null;
  s.guessed = null;
  s.lastPoints = null;
  setStage(s, "secret", SECRET_MS, ctx.now);
}

function setStage(s: ImpostorState, stage: ImpostorState["stage"], ms: number | null, now: number) {
  s.stage = stage;
  s.ready = [];
  s.durationMs = ms ?? 0;
  s.deadline = ms === null ? null : now + ms;
}

const present = (s: ImpostorState, ctx: PartyCtx) => s.players.filter((p) => ctx.active.includes(p));

function startClues(s: ImpostorState, ctx: PartyCtx) {
  setStage(s, "clues", CLUE_MS, ctx.now);
  skipAbsent(s, ctx);
}

/** Přeskočí odpojené hráče. Když nikdo nezbývá, jde se na debatu. */
function skipAbsent(s: ImpostorState, ctx: PartyCtx) {
  while (s.stage === "clues" && !ctx.active.includes(s.order[s.turn])) if (!stepTurn(s, ctx)) return;
}

function stepTurn(s: ImpostorState, ctx: PartyCtx): boolean {
  s.turn += 1;
  if (s.turn >= s.order.length) {
    s.turn = 0;
    s.clueRound += 1;
    if (s.clueRound >= s.settings.clueRounds) {
      s.clueRound = s.settings.clueRounds - 1;
      setStage(s, "discuss", s.settings.discuss * 1000, ctx.now);
      return false;
    }
  }
  s.durationMs = CLUE_MS;
  s.deadline = ctx.now + CLUE_MS;
  return true;
}

function tally(s: ImpostorState, ctx: PartyCtx) {
  const counts: Record<string, number> = {};
  for (const v of Object.values(s.votes)) counts[v] = (counts[v] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  s.ejected = top.length && (top.length === 1 || top[0][1] > top[1][1]) ? top[0][0] : null;
  if (s.ejected && s.impostors.includes(s.ejected) && ctx.active.includes(s.ejected)) setStage(s, "guess", GUESS_MS, ctx.now);
  else finish(s);
}

function finish(s: ImpostorState) {
  s.stage = "reveal";
  s.deadline = null;
  s.lastPoints = {};
  const caught = !!s.ejected && s.impostors.includes(s.ejected);
  for (const p of s.players) {
    if (s.impostors.includes(p)) {
      if (!caught) give(s, p, 700);
      else if (s.guessed?.correct) give(s, p, 400);
    } else {
      if (s.impostors.includes(s.votes[p])) give(s, p, 200);
      if (caught) give(s, p, s.guessed?.correct ? 100 : 300);
    }
  }
}

/** Posune hru, když už se nemá na koho čekat. */
function settle(s: ImpostorState, ctx: PartyCtx) {
  const here = present(s, ctx);
  if (s.stage === "secret" && here.length && here.every((p) => s.ready.includes(p))) startClues(s, ctx);
  else if (s.stage === "clues") skipAbsent(s, ctx);
  else if (s.stage === "discuss" && here.length && here.every((p) => s.ready.includes(p))) setStage(s, "vote", VOTE_MS, ctx.now);
  else if (s.stage === "vote" && here.length && here.every((p) => s.votes[p])) tally(s, ctx);
}

export function deadline(s: ImpostorState): number | null {
  return s.deadline;
}

export function onDeadline(s: ImpostorState, ctx: PartyCtx): boolean {
  if (s.deadline === null || ctx.now < s.deadline) return false;
  return skip(s, ctx);
}

export function skip(s: ImpostorState, ctx: PartyCtx): boolean {
  if (s.stage === "secret") startClues(s, ctx);
  else if (s.stage === "clues") {
    if (stepTurn(s, ctx)) skipAbsent(s, ctx);
  } else if (s.stage === "discuss") setStage(s, "vote", VOTE_MS, ctx.now);
  else if (s.stage === "vote") tally(s, ctx);
  else if (s.stage === "guess") finish(s);
  else return false;
  return true;
}

export function shift(s: ImpostorState, ms: number) {
  if (s.deadline !== null) s.deadline += ms;
}

export function act(s: ImpostorState, pid: string, m: ActMsg, ctx: PartyCtx): ActResult {
  if (!s.players.includes(pid)) return false;
  if (m.a === "ready") {
    if (s.stage !== "secret" && s.stage !== "discuss") return false;
    if (s.ready.includes(pid)) {
      if (s.stage === "secret") return false;
      s.ready = s.ready.filter((p) => p !== pid);
      return true;
    }
    s.ready.push(pid);
    settle(s, ctx);
    return true;
  }
  if (m.a === "said") {
    if (s.stage !== "clues" || s.order[s.turn] !== pid) return false;
    if (stepTurn(s, ctx)) skipAbsent(s, ctx);
    return true;
  }
  if (m.a === "vote") {
    const target = String(m.id ?? "");
    if (s.stage !== "vote" || !s.players.includes(target)) return false;
    if (target === pid) return "Sám sebe fakt ne.";
    s.votes[pid] = target;
    settle(s, ctx);
    return true;
  }
  if (m.a === "guess") {
    if (s.stage !== "guess" || pid !== s.ejected) return false;
    const label = String(m.v ?? "");
    if (!s.topic.options.includes(label)) return false;
    s.guessed = { label, correct: label === s.topic.title };
    finish(s);
    return true;
  }
  return false;
}

export function next(s: ImpostorState, ctx: PartyCtx) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.settings.rounds) {
    s.stage = "final";
    s.lastPoints = null;
    return;
  }
  s.index += 1;
  begin(s, ctx);
}

export function presence(s: ImpostorState, ctx: PartyCtx) {
  settle(s, ctx);
}

export function view(s: ImpostorState, ctx: PartyViewCtx): ImpostorView {
  const me = s.players.includes(ctx.viewerId);
  const imp = s.impostors.includes(ctx.viewerId);
  const { hint, options, ...secret } = s.topic;
  const over = s.stage === "reveal" || s.stage === "final";
  const caught = !!s.ejected && s.impostors.includes(s.ejected);
  const blank = s.settings.mode === "blank" || !s.twin;
  return {
    kind: "impostor",
    stage: s.stage,
    index: s.index,
    total: s.settings.rounds,
    subject: s.subject,
    mode: s.settings.mode,
    impostorCount: s.impostors.length,
    deadline: s.deadline,
    durationMs: s.durationMs,
    inGame: me,
    my: !me
      ? null
      : blank
        ? { role: imp ? "impostor" : "crew", card: imp ? null : secret, hint: imp && s.settings.hint ? hint : null }
        : { role: null, card: imp ? s.twin : secret, hint: null },
    senses: s.senses,
    order: s.order,
    readyIds: s.ready,
    clueRound: s.clueRound,
    clueRounds: s.settings.clueRounds,
    speakerId: s.stage === "clues" ? s.order[s.turn] : null,
    votedIds: Object.keys(s.votes),
    myVote: s.votes[ctx.viewerId] ?? null,
    guess: s.stage === "guess" && s.ejected ? { impostorId: s.ejected, options: ctx.viewerId === s.ejected ? options : null } : null,
    reveal: over
      ? { impostorIds: s.impostors, card: secret, twin: s.twin, ejectedId: s.ejected, votes: s.votes, guessed: s.guessed, crewWins: caught && !s.guessed?.correct }
      : null,
    lastPoints: s.lastPoints,
    gameScores: s.gameScores,
  };
}
