// Shoda a škála: hry o tom, jak dobře se navzájem znáte.
import type { SameView, ScaleView } from "../../shared/protocol";
import { normalize, similarity } from "../../shared/text";
import { SCALES } from "../content";
import { fresh, take, used } from "../data";
import { sameTopics } from "../decks";
import { advance, clampInt, cleanText, core, give, here, onTurn, oneOf, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule, turnCount } from "./partykit";

// ---------- Řekni to samé / hlavně ne stejně ----------

export interface SameState extends Core {
  kind: "same";
  seconds: number;
  setting: "same" | "different" | "mix";
  topics: string[];
  answers: Record<string, string>;
  groups: SameView["groups"];
}

const modeOf = (s: SameState): SameView["mode"] => (s.setting === "mix" ? (s.index % 2 ? "different" : "same") : s.setting);

export function startSame(o: Record<string, unknown>, active: string[], now: number): SameState | { error: string } {
  if (active.length < 2) return { error: "Na shodu musíte být aspoň 2." };
  const s: SameState = {
    ...core([...active], clampInt(o.rounds, 3, 25, 12)),
    kind: "same",
    seconds: clampInt(o.seconds, 10, 60, 25),
    setting: oneOf(o.mode, ["same", "different", "mix"] as const, "mix"),
    topics: take(sameTopics(), clampInt(o.rounds, 3, 25, 12), (t) => `s:${t}`),
    answers: {},
    groups: null,
  };
  setStage(s, "play", s.seconds * 1000, now);
  return s;
}

function scoreSame(s: SameState, now: number) {
  const groups: { label: string; pids: string[]; points: number }[] = [];
  for (const p of s.players) {
    const a = s.answers[p];
    if (!a) continue;
    const g = groups.find((x) => normalize(x.label) === normalize(a) || similarity(x.label, a) >= 0.8);
    if (g) g.pids.push(p);
    else groups.push({ label: a, pids: [p], points: 0 });
  }
  s.lastPoints = {};
  for (const g of groups) {
    const n = g.pids.length;
    g.points = modeOf(s) === "same" ? (n > 1 ? Math.min(800, 100 + n * 100) : 0) : n === 1 ? 400 : 0;
    for (const p of g.pids) give(s, p, g.points);
  }
  s.groups = groups.sort((a, b) => b.pids.length - a.pids.length);
  setStage(s, "reveal", null, now);
}

const settleSame = (s: SameState, ctx: PartyCtx) => {
  const h = here(s, ctx);
  if (s.stage === "play" && h.length && h.every((p) => s.answers[p])) scoreSame(s, ctx.now);
};

export const same: PartyModule<SameState> = {
  onDeadline(s, ctx) {
    if (s.stage !== "play" || s.deadline === null || ctx.now < s.deadline) return false;
    scoreSame(s, ctx.now);
    return true;
  },
  act(s, pid, m, ctx) {
    if (m.a !== "say" || s.stage !== "play" || !s.players.includes(pid)) return false;
    const t = cleanText(m.v, 40);
    if (!normalize(t)) return "Napiš aspoň jedno slovo.";
    s.answers[pid] = t;
    settleSame(s, ctx);
    return true;
  },
  skip(s, ctx) {
    if (s.stage !== "play") return false;
    scoreSame(s, ctx.now);
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal" || !advance(s, ctx, 2)) return;
    s.answers = {};
    s.groups = null;
    setStage(s, "play", s.seconds * 1000, ctx.now);
  },
  presence: settleSame,
  view(s, ctx): SameView {
    return {
      ...viewBase<"same", SameView["stage"]>(s, ctx),
      mode: modeOf(s),
      topic: s.topics[s.index % s.topics.length],
      mine: s.answers[ctx.viewerId] ?? null,
      doneIds: Object.keys(s.answers),
      groups: s.stage === "play" ? null : s.groups,
    };
  },
};

// ---------- Na stejné vlně (škála 1–10) ----------

export interface ScaleState extends Core {
  kind: "scale";
  seconds: number;
  scales: [string, string][];
  speaker: string;
  target: number;
  clue: string | null;
  guesses: Record<string, number>;
}

export function startScale(o: Record<string, unknown>, active: string[], now: number): ScaleState | { error: string } {
  if (active.length < 2) return { error: "Na stejnou vlnu musíte být aspoň 2." };
  const s: ScaleState = {
    ...core(shuffle(active), turnCount(o.turns, active.length)),
    kind: "scale",
    seconds: clampInt(o.seconds, 15, 120, 45),
    scales: fresh(SCALES, (x) => `l:${x[0]}`),
    speaker: "",
    target: 5,
    clue: null,
    guesses: {},
  };
  beginScale(s, { now, active });
  return s;
}

function beginScale(s: ScaleState, ctx: PartyCtx) {
  s.speaker = onTurn(s, s.index, ctx);
  s.target = 1 + Math.floor(Math.random() * 10);
  s.clue = null;
  s.guesses = {};
  used(`l:${s.scales[s.index % s.scales.length][0]}`);
  setStage(s, "clue", 90_000, ctx.now);
}

function scoreScale(s: ScaleState, now: number) {
  s.lastPoints = {};
  const pts = Object.entries(s.guesses).map(([p, g]) => {
    const d = Math.abs(g - s.target);
    const v: number = d === 0 ? 500 : d === 1 ? 300 : d === 2 ? 120 : 0;
    give(s, p, v);
    return v;
  });
  if (pts.length) give(s, s.speaker, Math.round(pts.reduce((a, b) => a + b, 0) / pts.length / 10) * 10);
  setStage(s, "reveal", null, now);
}

const settleScale = (s: ScaleState, ctx: PartyCtx) => {
  const h = here(s, ctx).filter((p) => p !== s.speaker);
  if (s.stage === "play" && h.length && h.every((p) => s.guesses[p])) scoreScale(s, ctx.now);
};

export const scale: PartyModule<ScaleState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    return scale.skip(s, ctx);
  },
  act(s, pid, m, ctx) {
    if (m.a === "clue") {
      if (s.stage !== "clue" || pid !== s.speaker) return false;
      s.clue = cleanText(m.v, 50) || null;
      setStage(s, "play", s.seconds * 1000, ctx.now);
      return true;
    }
    if (m.a === "guess") {
      if (s.stage !== "play" || pid === s.speaker || !s.players.includes(pid)) return false;
      s.guesses[pid] = clampInt(m.v, 1, 10, 5);
      settleScale(s, ctx);
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage === "clue") setStage(s, "play", s.seconds * 1000, ctx.now);
    else if (s.stage === "play") scoreScale(s, ctx.now);
    else return false;
    return true;
  },
  next(s, ctx) {
    if (s.stage === "reveal" && advance(s, ctx, 2)) beginScale(s, ctx);
  },
  presence: settleScale,
  view(s, ctx): ScaleView {
    const over = s.stage === "reveal" || s.stage === "final";
    const [low, high] = s.scales[s.index % s.scales.length];
    return {
      ...viewBase<"scale", ScaleView["stage"]>(s, ctx),
      speaker: s.speaker,
      low,
      high,
      target: over || ctx.viewerId === s.speaker ? s.target : null,
      clue: s.clue,
      mine: s.guesses[ctx.viewerId] ?? null,
      doneIds: Object.keys(s.guesses),
      guesses: over ? s.guesses : null,
    };
  },
};
