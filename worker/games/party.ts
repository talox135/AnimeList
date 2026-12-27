// Rejstřík společných her: hrají je jednotliví hráči (ne týmy) a hlavně u nich mluví.
// Nová hra = modul s rozhraním PartyModule a řádek ve STARTERS a MODULES.
import type { GameKind, GameView } from "../../shared/protocol";
import type { ActMsg, ActResult, PartyBase, PartyCtx, PartyModule, PartyViewCtx } from "./partykit";
import * as mecha from "./mecha";
import * as impostor from "./impostor";
import * as kase from "./case";
import * as stage from "./stage";
import * as draw from "./draw";
import * as match from "./match";
import * as bomb from "./bomb";
import * as trivia from "./trivia";
import * as shows from "./shows";
import * as boards from "./boards";
import * as voices from "./voices";
import * as moment from "./moment";

export type { PartyCtx } from "./partykit";

export type PartyState = PartyBase & { deadline: number | null; stage: string } & (
    | mecha.MechaState
    | impostor.ImpostorState
    | kase.CaseState
    | stage.StageState
    | draw.DrawState
    | match.SameState
    | match.ScaleState
    | bomb.BombState
    | trivia.TriviaState
    | shows.TowerState
    | shows.JeopardyState
    | shows.WeakestState
    | boards.FeudState
    | boards.WheelState
    | voices.ReverseState
    | voices.ContactState
    | moment.MomentState
  );

type Opts = Record<string, unknown>;
type Lists = Record<string, string | null>;
type Starter = (o: Opts, active: string[], now: number, lists: Lists) => PartyState | { error: string };

const STARTERS: Partial<Record<GameKind, Starter>> = {
  mecha: (o, a, n) => mecha.startMecha(mecha.cleanMechaSettings(o), a, n),
  impostor: (o, a, n, l) => impostor.startImpostor(impostor.cleanImpostorSettings(o), a, l, n),
  case: (o, a, n) => kase.startCase(kase.cleanCaseSettings(o as never), a, n),
  forehead: (o, a, n) => stage.start("forehead", o, a, n),
  taboo: (o, a, n) => stage.start("taboo", o, a, n),
  password: (o, a, n) => stage.start("password", o, a, n),
  deaf: (o, a, n) => stage.start("deaf", o, a, n),
  five: (o, a, n) => stage.start("five", o, a, n),
  draw: draw.start,
  same: match.startSame,
  scale: match.startScale,
  bomb: bomb.start,
  quote: (o, a, n) => trivia.start("quote", o, a, n),
  truth: (o, a, n) => trivia.start("truth", o, a, n),
  rank: (o, a, n) => trivia.start("rank", o, a, n),
  tower: shows.startTower,
  jeopardy: shows.startJeopardy,
  weakest: shows.startWeakest,
  feud: boards.startFeud,
  wheel: boards.startWheel,
  reverse: voices.startReverse,
  contact: voices.startContact,
  moment: moment.start,
};

const MODULES: Partial<Record<GameKind, unknown>> = {
  mecha,
  impostor,
  case: kase,
  forehead: stage.mod,
  taboo: stage.mod,
  password: stage.mod,
  deaf: stage.mod,
  five: stage.mod,
  draw: draw.mod,
  same: match.same,
  scale: match.scale,
  bomb: bomb.mod,
  quote: trivia.mod,
  truth: trivia.mod,
  rank: trivia.mod,
  tower: shows.tower,
  jeopardy: shows.jeopardy,
  weakest: shows.weakest,
  feud: boards.feud,
  wheel: boards.wheel,
  reverse: voices.reverse,
  contact: voices.contact,
  moment: moment.mod,
};
const mod = (g: PartyState) => MODULES[g.kind] as PartyModule<PartyState>;

export const isPartyKind = (k: unknown): k is GameKind => typeof k === "string" && Object.hasOwn(STARTERS, k);

export function isParty(g: { kind: string } | null | undefined): g is PartyState {
  return !!g && isPartyKind(g.kind);
}

export function partyStart(kind: GameKind, opts: Opts | undefined, active: string[], now: number, lists: Lists) {
  if (!active.length) return { error: "Nikdo nehraje." };
  return STARTERS[kind]!(opts ?? {}, active, now, lists);
}

export function partyDeadline(g: PartyState): number | null {
  const m = mod(g);
  return m.deadline ? m.deadline(g) : g.deadline;
}

export const partyOnDeadline = (g: PartyState, ctx: PartyCtx): boolean => mod(g).onDeadline(g, ctx);

/** Po pauze se všechny časy posunou o délku pauzy. */
export function partyShift(g: PartyState, ms: number) {
  const m = mod(g);
  if (m.shift) m.shift(g, ms);
  else if (g.deadline !== null) g.deadline += ms;
}

export const partyAct = (g: PartyState, pid: string, msg: ActMsg, ctx: PartyCtx): ActResult => mod(g).act(g, pid, msg, ctx);

/** Master přeskočí, na co se zrovna čeká. */
export const partySkip = (g: PartyState, ctx: PartyCtx): boolean => mod(g).skip(g, ctx);

export const partyNext = (g: PartyState, ctx: PartyCtx) => mod(g).next(g, ctx);

/** Někdo se odpojil nebo vrátil: třeba už se nemá na koho čekat. */
export const partyPresence = (g: PartyState, ctx: PartyCtx) => mod(g).presence?.(g, ctx);

export const partyView = (g: PartyState, ctx: PartyViewCtx) => mod(g).view(g, ctx) as GameView;
