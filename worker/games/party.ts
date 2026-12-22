// Společné hry, kde hrají jednotliví hráči (ne týmy) a hlavně spolu mluví.
// Všechny mají stejné rozhraní, takže místnost nemusí znát jejich detaily.
import type { CaseView, ImpostorView, MechaView, PlayerPoints } from "../../shared/protocol";
import * as mecha from "./mecha";
import * as impostor from "./impostor";
import * as kase from "./case";

export type PartyState = mecha.MechaState | impostor.ImpostorState | kase.CaseState;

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

export function isParty(g: { kind: string } | null | undefined): g is PartyState {
  return !!g && (g.kind === "mecha" || g.kind === "impostor" || g.kind === "case");
}

export function give(s: PartyBase, pid: string, points: number) {
  if (!points) return;
  s.award[pid] = (s.award[pid] ?? 0) + points;
  s.gameScores[pid] = (s.gameScores[pid] ?? 0) + points;
  s.lastPoints ??= {};
  s.lastPoints[pid] = (s.lastPoints[pid] ?? 0) + points;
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
  return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def;
};

export function partyDeadline(g: PartyState): number | null {
  if (g.kind === "mecha") return mecha.deadline(g);
  if (g.kind === "impostor") return impostor.deadline(g);
  return kase.deadline(g);
}

export function partyOnDeadline(g: PartyState, ctx: PartyCtx): boolean {
  if (g.kind === "mecha") return mecha.onDeadline(g, ctx);
  if (g.kind === "impostor") return impostor.onDeadline(g, ctx);
  return kase.onDeadline(g, ctx);
}

/** Po pauze se všechny časy posunou o délku pauzy. */
export function partyShift(g: PartyState, ms: number) {
  if (g.kind === "mecha") mecha.shift(g, ms);
  else if (g.kind === "impostor") impostor.shift(g, ms);
  else kase.shift(g, ms);
}

export function partyAct(g: PartyState, pid: string, msg: ActMsg, ctx: PartyCtx): ActResult {
  if (g.kind === "mecha") return mecha.act(g, pid, msg, ctx);
  if (g.kind === "impostor") return impostor.act(g, pid, msg, ctx);
  return kase.act(g, pid, msg, ctx);
}

/** Master přeskočí, na co se zrovna čeká. */
export function partySkip(g: PartyState, ctx: PartyCtx): boolean {
  if (g.kind === "mecha") return mecha.skip(g, ctx);
  if (g.kind === "impostor") return impostor.skip(g, ctx);
  return kase.skip(g, ctx);
}

export function partyNext(g: PartyState, ctx: PartyCtx) {
  if (g.kind === "mecha") mecha.next(g, ctx);
  else if (g.kind === "impostor") impostor.next(g, ctx);
  else kase.next(g, ctx);
}

/** Někdo se odpojil: třeba už se nemá na koho čekat. */
export function partyPresence(g: PartyState, ctx: PartyCtx) {
  if (g.kind === "impostor") impostor.presence(g, ctx);
  else if (g.kind === "case") kase.presence(g, ctx);
  else mecha.presence(g, ctx);
}

export function partyView(g: PartyState, ctx: PartyViewCtx): MechaView | ImpostorView | CaseView {
  if (g.kind === "mecha") return mecha.view(g, ctx);
  if (g.kind === "impostor") return impostor.view(g, ctx);
  return kase.view(g, ctx);
}
