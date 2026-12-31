// Stavebnice společných her: typy, body, časovač a společná část pohledu.
import type { PartyViewBase, PlayerPoints } from "../../shared/protocol";

export interface PartyBase {
  /** Body čekající na připsání do celkového pořadí večera (vyzvedne si je místnost). */
  award: PlayerPoints;
  gameScores: PlayerPoints;
  lastPoints: PlayerPoints | null;
}

export interface PartyCtx {
  now: number;
  /** Připojení hráči, kteří teď hrají. */
  active: string[];
}

export interface PartyViewCtx {
  viewerId: string;
  isScreen: boolean;
  active: string[];
  now: number;
}

export interface ActMsg {
  a: string;
  id?: string | number;
  v?: string | number | boolean | null;
  isMaster: boolean;
}

/** true = stav se změnil, text = chyba pro hráče, false = nic. */
export type ActResult = boolean | string;

/** Společný stav všech novějších her. */
export interface Core extends PartyBase {
  stage: string;
  index: number;
  total: number;
  players: string[];
  deadline: number | null;
  durationMs: number;
  /** Hry, které samy skončí brzy, se hrají víckrát dokola: kolikátá je to jízda a kolik jich bude. */
  run?: number;
  runs?: number;
}

/** Co musí umět každá společná hra. */
export interface PartyModule<S> {
  deadline?(s: S): number | null;
  onDeadline(s: S, ctx: PartyCtx): boolean;
  shift?(s: S, ms: number): void;
  act(s: S, pid: string, m: ActMsg, ctx: PartyCtx): ActResult;
  skip(s: S, ctx: PartyCtx): boolean;
  next(s: S, ctx: PartyCtx): void;
  presence?(s: S, ctx: PartyCtx): void;
  view(s: S, ctx: PartyViewCtx): unknown;
}

export function core(players: string[], total: number): Core {
  return { stage: "play", index: 0, total, players, deadline: null, durationMs: 0, award: {}, gameScores: {}, lastPoints: null };
}

export function give(s: PartyBase, pid: string, points: number) {
  if (!points) return;
  s.award[pid] = (s.award[pid] ?? 0) + points;
  s.gameScores[pid] = (s.gameScores[pid] ?? 0) + points;
  s.lastPoints ??= {};
  s.lastPoints[pid] = (s.lastPoints[pid] ?? 0) + points;
}

export function setStage(s: Core, stage: string, ms: number | null, now: number) {
  s.stage = stage;
  s.durationMs = ms ?? 0;
  s.deadline = ms === null ? null : now + ms;
}

/** Posun na další kolo. Vrací false, když hra skončila. */
export function advance(s: Core, ctx: PartyCtx, min: number): boolean {
  if (s.index + 1 >= s.total) {
    setStage(s, "final", null, ctx.now);
    s.lastPoints = null;
    return false;
  }
  s.index += 1;
  s.lastPoints = null;
  if (ctx.active.length >= min) {
    // Kdo přišel, přidá se na konec, pořadí ostatních zůstane.
    s.players = [...s.players.filter((p) => ctx.active.includes(p)), ...ctx.active.filter((p) => !s.players.includes(p))];
  }
  return true;
}

export const here = (s: Core, ctx: { active: string[] }) => s.players.filter((p) => ctx.active.includes(p));

/** Hráč na řadě od dané pozice, přeskočí odpojené. */
export function onTurn(s: Core, at: number, ctx: { active: string[] }): string {
  const n = s.players.length;
  for (let i = 0; i < n; i++) {
    const p = s.players[(at + i) % n];
    if (ctx.active.includes(p)) return p;
  }
  return s.players[at % n];
}

export function viewBase<K extends string, St extends string>(s: Core & { kind: K }, ctx: PartyViewCtx): PartyViewBase<K, St> {
  return {
    kind: s.kind,
    stage: s.stage as St,
    index: s.index,
    total: s.total,
    deadline: s.deadline,
    durationMs: s.durationMs,
    run: s.run ?? 1,
    runs: s.runs ?? 1,
    inGame: s.players.includes(ctx.viewerId),
    lastPoints: s.lastPoints,
    gameScores: s.gameScores,
  };
}

export function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const clampInt = (n: unknown, lo: number, hi: number, def: number) => {
  const x = Number(n);
  return n !== null && n !== undefined && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def;
};

/**
 * Kolik tahů má hra, kde se hráči střídají po jednom. Bez volby (0) podle počtu lidí,
 * ať ve třech neskončí po třech tazích a v deseti netrvá hodinu.
 */
export function turnCount(turns: unknown, players: number, goal = 11): number {
  return players * (clampInt(turns, 0, 8, 0) || Math.max(1, Math.round(goal / Math.max(1, players))));
}

export const oneOf = <T extends string>(v: unknown, opts: readonly T[], def: T): T => (opts.includes(v as T) ? (v as T) : def);

export const cleanText = (v: unknown, max = 60) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
