// Televizní soutěže s otázkami z našich dat: Milionář, Riskuj a Máte padáka.
import type { JeopardyView, TowerView, WeakestView } from "../../shared/protocol";
import { take } from "../data";
import { CATEGORIES, question, type Question } from "../questions";
import { advance, clampInt, core, give, here, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule } from "./partykit";

const over = (s: Core) => s.stage === "reveal" || s.stage === "final";

// ---------- Anime milionář (a věž: každé patro těžší) ----------

const LADDER = [50, 100, 150, 200, 300, 400, 550, 700, 900, 1100, 1300, 1600];
const SAFE = [3, 7];

export interface TowerState extends Core {
  kind: "tower";
  seconds: number;
  used: string[];
  q: Question;
  alive: string[];
  won: Record<string, number>;
  answers: Record<string, number>;
  life: Record<string, string[]>; // použité nápovědy
  hidden: Record<string, number[]>;
  crowd: Record<string, true>;
  shield: Record<string, true>;
}

export function startTower(o: Record<string, unknown>, active: string[], now: number): TowerState | { error: string } {
  const floors = clampInt(o.floors, 6, 12, 10);
  const used: string[] = [];
  const s: TowerState = {
    ...core([...active], floors),
    kind: "tower",
    run: 1,
    runs: clampInt(o.runs, 1, 5, 3),
    seconds: clampInt(o.seconds, 15, 60, 30),
    used,
    q: question(0, used),
    alive: [...active],
    won: {},
    answers: {},
    life: {},
    hidden: {},
    crowd: {},
    shield: {},
  };
  setStage(s, "play", s.seconds * 1000, now);
  return s;
}

const money = (s: TowerState, floor: number) => (floor < 0 ? 0 : LADDER[Math.round((floor / Math.max(1, s.total - 1)) * (LADDER.length - 1))]);
const safeFloor = (floor: number) => Math.max(-1, ...SAFE.filter((f) => f < floor));

function towerScore(s: TowerState, now: number) {
  s.lastPoints = {};
  for (const p of [...s.alive]) {
    const ok = s.answers[p] === s.q.correct;
    if (ok && s.index + 1 < s.total) continue;
    s.alive = s.alive.filter((x) => x !== p);
    s.won[p] = ok ? money(s, s.index) : money(s, safeFloor(s.index));
    give(s, p, s.won[p]);
  }
  setStage(s, "reveal", null, now);
}

const towerSettle = (s: TowerState, ctx: PartyCtx) => {
  const wait = s.alive.filter((p) => ctx.active.includes(p));
  if (s.stage === "play" && (!wait.length || wait.every((p) => s.answers[p] !== undefined))) towerScore(s, ctx.now);
};

export const tower: PartyModule<TowerState> = {
  onDeadline(s, ctx) {
    if (s.stage !== "play" || s.deadline === null || ctx.now < s.deadline) return false;
    towerScore(s, ctx.now);
    return true;
  },
  act(s, pid, m, ctx) {
    if (s.stage !== "play" || !s.players.includes(pid) || s.answers[pid] !== undefined) return false;
    const live = s.alive.includes(pid);
    if (m.a === "answer") {
      const v = clampInt(m.v, 0, 3, 0);
      if (s.hidden[pid]?.includes(v)) return false;
      if (live && s.shield[pid] && v !== s.q.correct) {
        // Druhý pokus: špatná možnost zmizí a hraje se dál.
        delete s.shield[pid];
        s.hidden[pid] = [...(s.hidden[pid] ?? []), v];
        return true;
      }
      s.answers[pid] = v;
      towerSettle(s, ctx);
      return true;
    }
    if (!live) return false;
    if (m.a === "leave") {
      if (s.index === 0) return "Hned na začátku? Zkus aspoň jednu.";
      s.alive = s.alive.filter((p) => p !== pid);
      s.won[pid] = money(s, s.index - 1);
      give(s, pid, s.won[pid]);
      s.lastPoints = null;
      towerSettle(s, ctx);
      return true;
    }
    if (m.a === "life") {
      const id = String(m.id);
      const used = (s.life[pid] ??= []);
      if (used.includes(id) || !["half", "crowd", "shield"].includes(id)) return false;
      if (id === "half") s.hidden[pid] = shuffle([0, 1, 2, 3].filter((i) => i !== s.q.correct && !s.hidden[pid]?.includes(i))).slice(0, 2);
      if (id === "crowd") s.crowd[pid] = true;
      if (id === "shield") s.shield[pid] = true;
      used.push(id);
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage !== "play") return false;
    towerScore(s, ctx.now);
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal") return;
    // Všichni spadli, nebo jsou nahoře: výtah jede znovu i pro ty, co vypadli hned na první otázce.
    if (!s.alive.length || s.index + 1 >= s.total) {
      s.lastPoints = null;
      if ((s.run ?? 1) >= (s.runs ?? 1)) return setStage(s, "final", null, ctx.now);
      s.run = (s.run ?? 1) + 1;
      s.index = 0;
      if (ctx.active.length) s.players = [...s.players.filter((p) => ctx.active.includes(p)), ...ctx.active.filter((p) => !s.players.includes(p))];
      s.alive = [...s.players];
      s.won = {};
      s.life = {};
      s.q = question(0, s.used);
      s.answers = {};
      s.hidden = {};
      s.crowd = {};
      s.shield = {};
      return setStage(s, "play", s.seconds * 1000, ctx.now);
    }
    const keep = s.players;
    if (!advance(s, ctx, 1)) return;
    s.players = keep; // do rozjetého výtahu se nenastupuje
    s.q = question(s.index / Math.max(1, s.total - 1), s.used);
    s.answers = {};
    s.hidden = {};
    s.crowd = {};
    s.shield = {};
    setStage(s, "play", s.seconds * 1000, ctx.now);
  },
  presence: towerSettle,
  view(s, ctx): TowerView {
    const done = over(s);
    const counts = [0, 1, 2, 3].map((i) => Object.entries(s.answers).filter(([p, v]) => v === i && p !== ctx.viewerId).length);
    return {
      ...viewBase<"tower", TowerView["stage"]>(s, ctx),
      cat: s.q.cat,
      text: s.q.text,
      options: s.q.options,
      ladder: Array.from({ length: s.total }, (_, i) => money(s, i)),
      safe: SAFE.filter((f) => f < s.total),
      alive: s.alive,
      won: s.won,
      hidden: s.hidden[ctx.viewerId] ?? [],
      crowd: s.crowd[ctx.viewerId] ? counts : null,
      used: s.life[ctx.viewerId] ?? [],
      shield: !!s.shield[ctx.viewerId],
      mine: s.answers[ctx.viewerId] ?? null,
      doneIds: Object.keys(s.answers),
      correct: done ? s.q.correct : null,
      answers: done ? s.answers : null,
      note: done ? s.q.note || null : null,
    };
  },
};

// ---------- Riskuj ----------

export interface JeopardyState extends Core {
  kind: "jeopardy";
  cats: string[];
  taken: string[];
  used: string[];
  chooser: string;
  cell: string | null;
  q: Question | null;
  buzzer: string | null;
  out: string[];
  picked: number | null;
}
const VALUES = [100, 200, 300, 400];

export function startJeopardy(o: Record<string, unknown>, active: string[], now: number): JeopardyState | { error: string } {
  if (active.length < 2) return { error: "Na Riskuj musíte být aspoň 2." };
  const cats = take(Object.keys(CATEGORIES), clampInt(o.cats, 3, 6, 5), (c) => `g:${c}`);
  const s: JeopardyState = {
    ...core([...active], cats.length * VALUES.length),
    kind: "jeopardy",
    cats,
    taken: [],
    used: [],
    chooser: shuffle(active)[0],
    cell: null,
    q: null,
    buzzer: null,
    out: [],
    picked: null,
  };
  setStage(s, "pick", 40_000, now);
  return s;
}

const cellValue = (s: JeopardyState) => VALUES[Number(s.cell?.split(":")[1] ?? 0)];

function openCell(s: JeopardyState, cell: string, now: number) {
  const [c, r] = cell.split(":").map(Number);
  s.cell = cell;
  s.taken.push(cell);
  s.q = question([0.05, 0.25, 0.5, 0.75][r], s.used, s.cats[c]);
  s.buzzer = null;
  s.out = [];
  s.picked = null;
  s.lastPoints = {};
  setStage(s, "buzz", 30_000, now);
}

function miss(s: JeopardyState, ctx: PartyCtx) {
  give(s, s.buzzer!, -Math.round(cellValue(s) / 2));
  s.out.push(s.buzzer!);
  s.buzzer = null;
  if (here(s, ctx).every((p) => s.out.includes(p))) setStage(s, "reveal", null, ctx.now);
  else setStage(s, "buzz", 20_000, ctx.now);
}

const freeCells = (s: JeopardyState) => s.cats.flatMap((_, c) => VALUES.map((_, r) => `${c}:${r}`)).filter((x) => !s.taken.includes(x));

export const jeopardy: PartyModule<JeopardyState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    return jeopardy.skip(s, ctx);
  },
  act(s, pid, m, ctx) {
    if (!s.players.includes(pid)) return false;
    if (m.a === "pick") {
      const cell = String(m.id);
      if (s.stage !== "pick" || (pid !== s.chooser && !m.isMaster) || !freeCells(s).includes(cell)) return false;
      openCell(s, cell, ctx.now);
      return true;
    }
    if (m.a === "buzz") {
      if (s.stage !== "buzz" || s.out.includes(pid)) return false;
      s.buzzer = pid;
      setStage(s, "answer", 25_000, ctx.now);
      return true;
    }
    if (m.a === "answer") {
      if (s.stage !== "answer" || pid !== s.buzzer || !s.q) return false;
      s.picked = clampInt(m.v, 0, 3, 0);
      if (s.picked === s.q.correct) {
        give(s, pid, cellValue(s));
        s.chooser = pid;
        setStage(s, "reveal", null, ctx.now);
      } else miss(s, ctx);
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage === "pick") openCell(s, shuffle(freeCells(s))[0], ctx.now);
    else if (s.stage === "buzz") setStage(s, "reveal", null, ctx.now);
    else if (s.stage === "answer") miss(s, ctx);
    else return false;
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal" || !advance(s, ctx, 2)) return;
    if (!s.players.includes(s.chooser) || !ctx.active.includes(s.chooser)) s.chooser = here(s, ctx)[0] ?? s.players[0];
    s.cell = null;
    s.q = null;
    setStage(s, "pick", 40_000, ctx.now);
  },
  presence(s, ctx) {
    if (s.stage === "pick" && !ctx.active.includes(s.chooser)) s.chooser = here(s, ctx)[0] ?? s.chooser;
    if (s.stage === "answer" && s.buzzer && !ctx.active.includes(s.buzzer)) miss(s, ctx);
  },
  view(s, ctx): JeopardyView {
    return {
      ...viewBase<"jeopardy", JeopardyView["stage"]>(s, ctx),
      cats: s.cats,
      values: VALUES,
      taken: s.taken,
      chooser: s.chooser,
      cell: s.cell,
      text: s.q?.text ?? null,
      options: s.q && (s.stage === "answer" || s.stage === "reveal" || s.out.length > 0) ? s.q.options : null,
      buzzer: s.buzzer,
      out: s.out,
      correct: s.stage === "reveal" ? (s.q?.correct ?? null) : null,
      picked: s.picked,
    };
  },
};

// ---------- Máte padáka (nejslabší, máte padáka) ----------

export interface WeakestState extends Core {
  kind: "weakest";
  roundMs: number;
  alive: string[];
  at: number;
  used: string[];
  q: Question | null;
  chain: number;
  bank: number;
  roundBank: number;
  roundEnd: number;
  right: Record<string, number>;
  asked: Record<string, number>;
  last: WeakestView["lastAnswer"];
  votes: Record<string, string>;
  outId: string | null;
  duel: boolean;
  duelScore: Record<string, number>;
  duelAsked: number;
}
const STEPS = [0, 50, 100, 200, 350, 500];
const TURN_MS = 20_000;

export function startWeakest(o: Record<string, unknown>, active: string[], now: number): WeakestState | { error: string } {
  if (active.length < 3) return { error: "Na Máte padáka musíte být aspoň 3." };
  const s: WeakestState = {
    ...core(shuffle(active), active.length - 1),
    kind: "weakest",
    run: 1,
    // Ve třech je po dvou kolech finále, tak se hraje víckrát.
    runs: clampInt(o.runs, 0, 5, 0) || (active.length <= 4 ? 3 : active.length <= 6 ? 2 : 1),
    roundMs: clampInt(o.seconds, 45, 180, 100) * 1000,
    alive: [],
    at: 0,
    used: [],
    q: null,
    chain: 0,
    bank: 0,
    roundBank: 0,
    roundEnd: 0,
    right: {},
    asked: {},
    last: null,
    votes: {},
    outId: null,
    duel: false,
    duelScore: {},
    duelAsked: 0,
  };
  s.alive = [...s.players];
  weakRound(s, now);
  return s;
}

function weakRound(s: WeakestState, now: number) {
  s.chain = 0;
  s.roundBank = 0;
  s.right = {};
  s.asked = {};
  s.last = null;
  s.votes = {};
  s.outId = null;
  s.duel = s.alive.length <= 2;
  s.duelAsked = 0;
  s.duelScore = Object.fromEntries(s.alive.map((p) => [p, 0]));
  s.at = 0;
  s.roundEnd = now + s.roundMs;
  weakAsk(s, now);
}

function weakAsk(s: WeakestState, now: number) {
  s.q = question(s.duel ? 0.35 : Math.min(0.5, s.index * 0.09), s.used);
  // V kole vidí hráč čas na otázku, celé kolo hlídá roundEnd.
  setStage(s, "play", s.duel ? TURN_MS + 4000 : Math.max(500, Math.min(TURN_MS, s.roundEnd - now)), now);
}

const turnOf = (s: WeakestState) => s.alive[s.at % s.alive.length];

function weakAnswer(s: WeakestState, ok: boolean, ctx: PartyCtx) {
  const p = turnOf(s);
  s.last = { pid: p, ok, right: s.q!.options[s.q!.correct] };
  s.asked[p] = (s.asked[p] ?? 0) + 1;
  if (ok) s.right[p] = (s.right[p] ?? 0) + 1;
  s.at += 1;
  if (s.duel) {
    if (ok) s.duelScore[p] += 1;
    s.duelAsked += 1;
    const [a, b] = s.alive;
    // Tři otázky každý, při shodě se jede dál po dvojicích, nejvýš do 20 otázek.
    if (s.duelAsked % 2 === 0 && ((s.duelAsked >= 6 && s.duelScore[a] !== s.duelScore[b]) || s.duelAsked >= 20)) return duelEnd(s, ctx.now);
    weakAsk(s, ctx.now);
    return;
  }
  if (ok) {
    s.chain = Math.min(STEPS.length - 1, s.chain + 1);
    if (s.chain === STEPS.length - 1) {
      s.roundBank += STEPS[s.chain];
      s.chain = 0;
    }
  } else s.chain = 0;
  if (ctx.now >= s.roundEnd - 300) weakVote(s, ctx.now);
  else weakAsk(s, ctx.now);
}

/** Konec duelu. Při nerozhodném stavu rozhodne los. */
function duelEnd(s: WeakestState, now: number) {
  const [win, out] = shuffle([...s.alive]).sort((a, b) => s.duelScore[b] - s.duelScore[a]);
  s.outId = out ?? null;
  s.lastPoints = {};
  give(s, win, Math.max(400, s.bank));
  if (out) give(s, out, 200);
  s.q = null;
  setStage(s, "reveal", null, now);
}

function weakVote(s: WeakestState, now: number) {
  s.bank += s.roundBank;
  s.q = null;
  setStage(s, "vote", 45_000, now);
}

function weakTally(s: WeakestState, ctx: PartyCtx) {
  const n: Record<string, number> = {};
  for (const v of Object.values(s.votes)) n[v] = (n[v] ?? 0) + 1;
  const acc = (p: string) => (s.right[p] ?? 0) / Math.max(1, s.asked[p] ?? 0);
  // Nejvíc hlasů, při shodě ten s horší úspěšností.
  const out = [...s.alive].sort((a, b) => (n[b] ?? 0) - (n[a] ?? 0) || acc(a) - acc(b))[0];
  s.outId = out;
  s.lastPoints = {};
  for (const p of s.alive) if (p !== out) give(s, p, 80);
  setStage(s, "reveal", null, ctx.now);
}

const weakSettle = (s: WeakestState, ctx: PartyCtx) => {
  if (s.stage === "vote") {
    const h = s.alive.filter((p) => ctx.active.includes(p));
    if (h.length && h.every((p) => s.votes[p])) weakTally(s, ctx);
  }
  if (s.stage === "play" && !ctx.active.includes(turnOf(s)) && ctx.active.some((p) => s.alive.includes(p))) weakAnswer(s, false, ctx);
};

export const weakest: PartyModule<WeakestState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    if (s.stage === "play") weakAnswer(s, false, ctx);
    else if (s.stage === "vote") weakTally(s, ctx);
    else return false;
    return true;
  },
  shift(s, ms) {
    if (s.deadline !== null) s.deadline += ms;
    s.roundEnd += ms;
  },
  act(s, pid, m, ctx) {
    if (!s.alive.includes(pid)) return false;
    if (m.a === "answer") {
      if (s.stage !== "play" || pid !== turnOf(s) || !s.q) return false;
      weakAnswer(s, clampInt(m.v, 0, 3, 0) === s.q.correct, ctx);
      return true;
    }
    if (m.a === "bank") {
      if (s.stage !== "play" || s.duel || pid !== turnOf(s) || !s.chain) return false;
      s.roundBank += STEPS[s.chain];
      s.chain = 0;
      return true;
    }
    if (m.a === "vote") {
      const t = String(m.id);
      if (s.stage !== "vote" || !s.alive.includes(t)) return false;
      if (t === pid) return "Sám sebe fakt ne.";
      s.votes[pid] = t;
      weakSettle(s, ctx);
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage === "play") {
      if (s.duel) duelEnd(s, ctx.now);
      else weakVote(s, ctx.now);
    } else if (s.stage === "vote") weakTally(s, ctx);
    else return false;
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal") return;
    s.lastPoints = null;
    if (s.duel) {
      if ((s.run ?? 1) >= (s.runs ?? 1) || ctx.active.length < 3) return setStage(s, "final", null, ctx.now);
      s.run = (s.run ?? 1) + 1;
      s.players = [...s.players.filter((p) => ctx.active.includes(p)), ...ctx.active.filter((p) => !s.players.includes(p))];
      s.alive = [...s.players];
      s.total = s.players.length - 1;
      s.index = 0;
      s.bank = 0;
      return weakRound(s, ctx.now);
    }
    s.alive = s.alive.filter((p) => p !== s.outId);
    s.index += 1;
    weakRound(s, ctx.now);
  },
  presence: weakSettle,
  view(s, ctx): WeakestView {
    return {
      ...viewBase<"weakest", WeakestView["stage"]>(s, ctx),
      duel: s.duel,
      alive: s.alive,
      turn: s.stage === "play" ? turnOf(s) : null,
      text: s.q?.text ?? null,
      options: s.q?.options ?? null,
      chain: s.chain,
      steps: STEPS.slice(1),
      bank: s.bank,
      roundBank: s.roundBank,
      lastAnswer: s.last,
      votedIds: Object.keys(s.votes),
      myVote: s.votes[ctx.viewerId] ?? null,
      votes: over(s) ? s.votes : null,
      outId: over(s) ? s.outId : null,
      duelScore: s.duelScore,
    };
  },
};
