// Bomba: řekni nahlas něco k tématu a podej bombu dál. Nikdo neví, kdy bouchne.
import type { BombView } from "../../shared/protocol";
import { fresh, used } from "../data";
import { topics } from "../decks";
import { clampInt, core, give, here, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule } from "./partykit";

export interface BombState extends Core {
  kind: "bomb";
  topics: string[];
  holder: string | null;
  lives: Record<string, number>;
  passes: number;
  blame: string[];
  lastPasser: string | null;
  outOrder: string[];
}

const alive = (s: BombState, ctx?: PartyCtx) => s.players.filter((p) => s.lives[p] > 0 && (!ctx || ctx.active.includes(p)));

export function start(o: Record<string, unknown>, active: string[], now: number): BombState | { error: string } {
  if (active.length < 2) return { error: "Na bombu musíte být aspoň 2." };
  const n = clampInt(o.lives, 1, 3, 2);
  const s: BombState = {
    ...core(shuffle(active), 99),
    kind: "bomb",
    topics: fresh(topics(), (t) => `w:${t}`),
    holder: null,
    lives: Object.fromEntries(active.map((p) => [p, n])),
    passes: 0,
    blame: [],
    lastPasser: null,
    outOrder: [],
  };
  light(s, s.players[0], now);
  return s;
}

function light(s: BombState, holder: string, now: number) {
  s.holder = holder;
  s.passes = 0;
  s.blame = [];
  s.lastPasser = null;
  used(`w:${s.topics[s.index % s.topics.length]}`);
  // Doutnák je tajný, klientům se čas neposílá.
  setStage(s, "play", 18_000 + Math.floor(Math.random() * 32_000), now);
}

function after(s: BombState, pid: string, ctx: PartyCtx): string {
  const a = alive(s, ctx);
  if (!a.length) return pid;
  const at = s.players.indexOf(pid);
  for (let i = 1; i <= s.players.length; i++) {
    const p = s.players[(at + i) % s.players.length];
    if (a.includes(p)) return p;
  }
  return pid;
}

function boom(s: BombState, ctx: PartyCtx) {
  const p = s.holder!;
  s.lives[p] = Math.max(0, s.lives[p] - 1);
  s.lastPoints = {};
  if (s.lives[p] === 0) s.outOrder.push(p);
  for (const x of alive(s)) if (x !== p) give(s, x, 60);
  setStage(s, "reveal", null, ctx.now);
}

const need = (s: BombState, active: string[]) => Math.max(1, Math.ceil(s.players.filter((p) => active.includes(p) && p !== s.lastPasser).length / 2));

export const mod: PartyModule<BombState> = {
  onDeadline(s, ctx) {
    if (s.stage !== "play" || s.deadline === null || ctx.now < s.deadline) return false;
    boom(s, ctx);
    return true;
  },
  act(s, pid, m, ctx) {
    if (s.stage !== "play") return false;
    if (m.a === "pass") {
      if (pid !== s.holder) return false;
      s.lastPasser = pid;
      s.holder = after(s, pid, ctx);
      s.passes += 1;
      s.blame = [];
      return true;
    }
    if (m.a === "blame") {
      if (!s.lastPasser || pid === s.lastPasser || !s.players.includes(pid) || s.blame.includes(pid)) return false;
      s.blame.push(pid);
      if (m.isMaster || s.blame.length >= need(s, ctx.active)) {
        s.holder = s.lastPasser;
        s.lastPasser = null;
        s.blame = [];
      }
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage !== "play") return false;
    boom(s, ctx);
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal") return;
    const left = alive(s);
    if (left.length <= 1) {
      s.lastPoints = {};
      const rank = [...s.outOrder, ...left].reverse();
      [600, 350, 200].forEach((v, i) => rank[i] && give(s, rank[i], v));
      s.lastPoints = null;
      setStage(s, "final", null, ctx.now);
      return;
    }
    s.index += 1;
    s.lastPoints = null;
    const from = s.holder!;
    light(s, s.lives[from] > 0 && ctx.active.includes(from) ? from : after(s, from, ctx), ctx.now);
  },
  presence(s, ctx) {
    if (s.stage === "play" && s.holder && !ctx.active.includes(s.holder) && here(s, ctx).length) s.holder = after(s, s.holder, ctx);
  },
  view(s, ctx): BombView {
    return {
      ...viewBase<"bomb", BombView["stage"]>(s, ctx),
      deadline: null,
      durationMs: 0,
      topic: s.topics[s.index % s.topics.length],
      holder: s.holder,
      lives: s.lives,
      order: s.players,
      passes: s.passes,
      blame: s.blame,
      blameNeed: need(s, ctx.active),
      lastPasser: s.lastPasser,
    };
  },
};
