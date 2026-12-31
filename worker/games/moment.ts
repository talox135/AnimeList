// Uhodni moment: každý má tajně jeden slavný moment z anime. Ptáte se na ano/ne a tipujete,
// čí je čí. Koho uhodnou, ten vypadl. Když mají dva stejný, vypadnou jedním tipem oba.
import type { MomentAnswer, MomentCard, MomentView } from "../../shared/protocol";
import { normalize, similarity } from "../../shared/text";
import { aliasesOf, dataset, fresh, getAnime, matchText, namesOf, pool, used } from "../data";
import { MOMENTS, MOMENT_QUESTIONS } from "../moments";
import { clampInt, cleanText, core, give, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule } from "./partykit";

interface Secret extends MomentCard {
  no: number | null; // pořadí v MOMENTS, null = vlastní
}

export interface MomentState extends Core {
  kind: "moment";
  lists: Record<string, string | null>;
  options: Record<string, number[]>; // nabídka k výběru
  shown: Record<string, number[]>; // co už se komu nabídlo
  secret: Record<string, Secret>;
  alive: string[];
  turn: string;
  ideas: string[];
  question: string | null;
  answers: Record<string, MomentAnswer>;
  notes: Record<string, { q: string; a: MomentAnswer }[]>;
  guess: { by: string; target: string; text: string } | null;
  out: Record<string, { by: string }>;
  last: MomentView["last"];
  no: number;
}

const PICK_MS = 90_000;
const ASK_MS = 60_000;
const ANSWER_MS = 35_000;
const GUESS_MS = 60_000;
const JUDGE_MS = 30_000;
const HIT = 300;

export function start(o: Record<string, unknown>, active: string[], now: number, lists: Record<string, string | null>): MomentState | { error: string } {
  if (active.length < 2) return { error: "Na Uhodni moment musíte být aspoň 2." };
  const s: MomentState = {
    ...core(shuffle(active), clampInt(o.laps, 2, 10, 5)),
    kind: "moment",
    run: 1,
    // V malé partě rozhodne jedna trefa, tak se hraje víckrát dokola s novými momenty.
    runs: clampInt(o.runs, 0, 6, 0) || (active.length <= 3 ? 4 : active.length <= 5 ? 3 : active.length <= 7 ? 2 : 1),
    lists,
    options: {},
    shown: {},
    secret: {},
    alive: [],
    turn: "",
    ideas: [],
    question: null,
    answers: {},
    notes: {},
    guess: null,
    out: {},
    last: null,
    no: 0,
  };
  for (const p of s.players) offer(s, p);
  setStage(s, "pick", PICK_MS, now);
  return s;
}

// ---------- Výběr momentu ----------

/** Čtyři momenty z různých anime. Přednostně z těch, která má hráč v listu, ať nedostane spoiler. */
function offer(s: MomentState, pid: string) {
  const inPlay = new Set(pool().map((a) => a.id));
  const list = s.lists[pid];
  const known = (id: number) => {
    const a = getAnime(id)!;
    return list ? a.seenBy.includes(list) : a.popularity > 400_000;
  };
  const all = MOMENTS.map((m, i) => ({ id: m[0], text: m[1], i })).filter((m) => inPlay.has(m.id));
  const before = s.shown[pid] ?? [];
  const order = fresh(all, (m) => `m:${m.text}`);
  // Nejdřív známá anime, která viděl i někdo další, pak aspoň známá, pak cokoli.
  const rank = (m: { id: number; i: number }) => (before.includes(m.i) ? 4 : 0) + (known(m.id) ? (getAnime(m.id)!.seenBy.length >= 2 ? 0 : 1) : 2);
  const picks: typeof all = [];
  for (const m of [...order].sort((a, b) => rank(a) - rank(b))) {
    if (picks.length === 4) break;
    if (!picks.some((x) => x.id === m.id)) picks.push(m);
  }
  s.options[pid] = picks.map((m) => m.i);
  s.shown[pid] = [...before, ...s.options[pid]];
}

function cardOf(i: number): Secret {
  const [id, text] = MOMENTS[i];
  const a = getAnime(id)!;
  return { text, anime: a.title, cover: a.cover, no: i };
}

function choose(s: MomentState, pid: string, i: number) {
  s.secret[pid] = cardOf(i);
  used(`m:${MOMENTS[i][1]}`);
}

function begin(s: MomentState, ctx: PartyCtx) {
  s.players = s.players.filter((p) => ctx.active.includes(p) || s.secret[p]);
  for (const p of s.players) if (!s.secret[p]) choose(s, p, s.options[p][0]);
  s.alive = [...s.players];
  s.turn = s.players[s.players.length - 1];
  s.index = -1; // první nextTurn začne první kolo
  nextTurn(s, ctx);
}

// ---------- Tahy ----------

const living = (s: MomentState, ctx: { active: string[] }) => s.alive.filter((p) => ctx.active.includes(p));

function nextTurn(s: MomentState, ctx: PartyCtx) {
  s.guess = null;
  s.question = null;
  s.answers = {};
  if (living(s, ctx).length < 2) return finish(s, ctx.now);
  const n = s.players.length;
  const at = s.players.indexOf(s.turn);
  for (let k = 1; k <= n; k++) {
    const p = s.players[(at + k) % n];
    if (at + k === n) {
      // Všichni byli na řadě, začíná další kolo.
      if (s.index + 1 >= s.total) return finish(s, ctx.now);
      s.index += 1;
    }
    if (!s.alive.includes(p) || !ctx.active.includes(p)) continue;
    s.turn = p;
    const asked = new Set((Object.values(s.notes)[0] ?? []).map((x) => x.q));
    s.ideas = fresh(MOMENT_QUESTIONS.filter((q) => !asked.has(q)), (q) => `mq:${q}`).slice(0, 6);
    setStage(s, "ask", ASK_MS, ctx.now);
    return;
  }
  finish(s, ctx.now);
}

const waiting = (s: MomentState, ctx: { active: string[] }) => living(s, ctx).filter((p) => p !== s.turn && !s.answers[p]);

function toGuess(s: MomentState, ctx: PartyCtx) {
  if (s.question)
    for (const p of s.alive) if (p !== s.turn && s.answers[p]) (s.notes[p] ??= []).push({ q: s.question, a: s.answers[p] });
  setStage(s, "guess", GUESS_MS, ctx.now);
}

function finish(s: MomentState, now: number) {
  s.guess = null;
  // Kdo zůstal utajený, bere bonus. Poslední přeživší sám bere celý.
  s.lastPoints = {};
  const left = s.alive.filter((p) => s.secret[p]);
  for (const p of left) give(s, p, left.length === 1 ? 600 : 300);
  s.lastPoints = { ...s.gameScores }; // na konci se ukazuje, kolik kdo nasbíral za celou hru
  s.index = Math.max(0, s.index);
  setStage(s, "reveal", null, now);
}

// ---------- Tipy ----------

let owners: Map<string, Set<number>> | null = null;
/** Mluví tip o postavách nebo anime odjinud? Pak ho hra sama neuzná a nechá rozhodnout hráče. */
function elsewhere(words: string[], id: number): boolean {
  if (!owners) {
    owners = new Map();
    const add = (w: string, a: number) => {
      if (w.length >= 4) (owners!.get(w) ?? owners!.set(w, new Set()).get(w)!).add(a);
    };
    for (const a of dataset.anime) {
      for (const c of a.characters) add(normalize(c.name), a.id);
      for (const t of aliasesOf(a)) add(normalize(t), a.id);
    }
  }
  const said = words.map((w) => owners!.get(w) ?? owners!.get(w.replace(/s$/, ""))).filter((x) => !!x);
  return said.length > 0 && !said.some((x) => x.has(id));
}

/** Pozná hra sama, že tip sedí? Když ne, rozhodne ten, komu tip patří. */
export function matches(guess: string, m: Secret): boolean {
  const g = normalize(guess);
  if (!g) return false;
  if (similarity(g, normalize(m.text)) >= 0.92) return true; // „Levi vs. the Beast Titan“ a „the Female Titan“ si jsou hodně podobné
  const words = g.split(" ");
  const has = (w: string) => words.some((x) => x === w || (w.length >= 5 && x.length >= 4 && similarity(x, w) >= 0.78));
  if (m.no === null) {
    const own = normalize(m.text).split(" ").filter((w) => w.length > 3);
    return own.length >= 2 && own.every(has);
  }
  const [id, , keys] = MOMENTS[m.no];
  if (elsewhere(words, id)) return false;
  const a = getAnime(id)!;
  let about: boolean | null = null;
  const names = () =>
    (about ??= [...aliasesOf(a), ...a.characters.flatMap(namesOf)].some((n) => {
      const parts = normalize(n).split(" ");
      return parts.join("").length >= 3 && parts.every((w) => words.includes(w));
    }));
  return keys.some((k) => {
    const vague = k.startsWith("~");
    return normalize(k.replace("~", "")).split(" ").every(has) && (!vague || names());
  });
}

const sameSecret = (a: Secret, b: Secret) => (a.no !== null && b.no !== null ? a.no === b.no : matches(a.text, b) || matches(b.text, a));

function hit(s: MomentState, ctx: PartyCtx) {
  const { by, target, text } = s.guess!;
  const goal = s.secret[target];
  const ids = s.alive.filter((p) => p !== by && (p === target || sameSecret(s.secret[p], goal)));
  s.lastPoints = {};
  for (const p of ids) {
    s.out[p] = { by };
    give(s, by, HIT);
  }
  s.alive = s.alive.filter((p) => !ids.includes(p));
  s.last = { no: ++s.no, ok: true, by, ids, text };
  s.guess = null;
  if (living(s, ctx).length < 2) return finish(s, ctx.now);
  // Trefa znamená, že můžeš hned tipovat dál.
  setStage(s, "guess", GUESS_MS, ctx.now);
}

function miss(s: MomentState, ctx: PartyCtx) {
  const { by, target, text } = s.guess!;
  s.last = { no: ++s.no, ok: false, by, ids: [target], text };
  nextTurn(s, ctx);
}

/** Jen název anime je málo, moment musí být konkrétní. */
const onlyAnime = (text: string) => {
  const g = normalize(text);
  return dataset.anime.some((a) => aliasesOf(a).some((t) => normalize(t) === g));
};

export const mod: PartyModule<MomentState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    return mod.skip(s, ctx);
  },
  act(s, pid, m, ctx) {
    if (!s.players.includes(pid)) return false;
    if (s.stage === "pick") {
      if (s.secret[pid]) return false;
      if (m.a === "more") {
        if ((s.shown[pid]?.length ?? 0) >= 20) return "Víc návrhů už nemám. Vyber, nebo napiš vlastní.";
        offer(s, pid);
        return true;
      }
      if (m.a === "pick") {
        const i = Number(m.id);
        if (!s.options[pid]?.includes(i)) return false;
        choose(s, pid, i);
      } else if (m.a === "own") {
        const text = cleanText(m.v, 60);
        const from = cleanText(m.id, 60);
        if (normalize(text).length < 3) return "Napiš, co je to za moment.";
        const a = from ? matchText(from) : null;
        const known = a && a.score >= 0.8 ? a.anime : null;
        s.secret[pid] = { text, anime: known?.title ?? (from || null), cover: known?.cover ?? null, no: null };
      } else return false;
      if (s.players.filter((p) => ctx.active.includes(p)).every((p) => s.secret[p])) begin(s, ctx);
      return true;
    }
    if (m.a === "ask" && s.stage === "ask" && pid === s.turn) {
      s.question = cleanText(m.v, 80) || "🗣️ Otázka nahlas";
      if (MOMENT_QUESTIONS.includes(s.question)) used(`mq:${s.question}`);
      s.answers = {};
      s.last = null;
      setStage(s, "answer", ANSWER_MS, ctx.now);
      return true;
    }
    if (m.a === "answer" && s.stage === "answer" && pid !== s.turn && s.alive.includes(pid)) {
      if (m.v !== "yes" && m.v !== "no" && m.v !== "dunno") return false;
      s.answers[pid] = m.v;
      if (!waiting(s, ctx).length) toGuess(s, ctx);
      return true;
    }
    if (pid === s.turn && (s.stage === "guess" || s.stage === "ask") && m.a === "guess") {
      const target = String(m.id);
      if (target === pid || !s.alive.includes(target)) return "Vyber, čí moment tipuješ.";
      const text = cleanText(m.v, 80);
      if (normalize(text).length < 2) return "Napiš, co je to za moment.";
      if (onlyAnime(text)) return "Název anime nestačí. Který moment?";
      s.guess = { by: pid, target, text };
      if (matches(text, s.secret[target])) hit(s, ctx);
      else if (!ctx.active.includes(target)) miss(s, ctx);
      else setStage(s, "judge", JUDGE_MS, ctx.now);
      return true;
    }
    if (m.a === "pass" && s.stage === "guess" && pid === s.turn) {
      nextTurn(s, ctx);
      return true;
    }
    if (m.a === "judge" && s.stage === "judge" && pid === s.guess?.target) {
      if (m.v === "yes") hit(s, ctx);
      else miss(s, ctx);
      return true;
    }
    return false;
  },
  /** Master nebo čas posune hru o krok dál, nikdy se nezasekne. */
  skip(s, ctx) {
    if (s.stage === "pick") begin(s, ctx);
    else if (s.stage === "ask") nextTurn(s, ctx);
    else if (s.stage === "answer") toGuess(s, ctx);
    else if (s.stage === "guess") nextTurn(s, ctx);
    else if (s.stage === "judge") miss(s, ctx);
    else return false;
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal") return;
    s.lastPoints = null;
    if ((s.run ?? 1) >= (s.runs ?? 1) || ctx.active.length < 2) return setStage(s, "final", null, ctx.now);
    s.run = (s.run ?? 1) + 1;
    s.index = 0;
    s.players = shuffle(ctx.active);
    Object.assign(s, { options: {}, secret: {}, alive: [], turn: "", ideas: [], question: null, answers: {}, notes: {}, guess: null, out: {}, last: null });
    for (const p of s.players) offer(s, p);
    setStage(s, "pick", PICK_MS, ctx.now);
  },
  presence(s, ctx) {
    const here = s.players.filter((p) => ctx.active.includes(p));
    if (s.stage === "pick" && here.length >= 2 && here.every((p) => s.secret[p])) begin(s, ctx);
    else if (s.stage === "answer" && !waiting(s, ctx).length) toGuess(s, ctx);
  },
  view(s, ctx): MomentView {
    const me = ctx.viewerId;
    const show = (p: string): MomentCard => ({ text: s.secret[p].text, anime: s.secret[p].anime, cover: s.secret[p].cover });
    const over = s.stage === "reveal" || s.stage === "final";
    // Kdo vypadl, vidí všechno. Ostatní jen svůj moment a momenty těch, co už vypadli.
    const all = over || !!s.out[me];
    const picking = s.stage === "pick";
    return {
      ...viewBase<"moment", MomentView["stage"]>(s, ctx),
      index: Math.max(0, s.index),
      players: s.players,
      alive: picking ? s.players : s.alive,
      my: s.secret[me] ? show(me) : null,
      options: picking && !s.secret[me] ? (s.options[me]?.map((i) => {
        const { text, anime, cover } = cardOf(i);
        return { i, text, anime, cover };
      }) ?? null) : null,
      readyIds: picking ? Object.keys(s.secret) : [],
      turn: picking ? null : s.turn,
      ideas: s.stage === "ask" && me === s.turn ? s.ideas : [],
      question: s.question,
      answers: s.answers,
      notes: s.notes,
      guess: s.guess,
      cards: Object.fromEntries(s.players.filter((p) => s.secret[p] && !picking && (all || s.out[p])).map((p) => [p, show(p)])),
      out: s.out,
      last: s.last,
    };
  },
};
