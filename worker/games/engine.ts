// Společné rozhraní pro všechny hry, ať místnost nemusí znát detaily jednotlivých her.
import type { ClientMsg, GameView } from "../../shared/protocol";
import {
  openingAccept,
  openingAddTime,
  openingAllAnswered,
  openingAnswer,
  openingBonus,
  openingDeadline,
  openingNext,
  openingOnDeadline,
  openingPause,
  openingResume,
  openingReveal,
  openingView,
  type OpeningState,
} from "./opening";
import {
  quizAddTime,
  quizAllAnswered,
  quizAnswer,
  quizNext,
  quizPause,
  quizResume,
  quizReveal,
  quizView,
  type QuizState,
} from "./quiz";

export type GameState = QuizState | OpeningState;

export interface ViewContext {
  myTeamId: string | null;
  isMaster: boolean;
  masterPlays: boolean;
  isAudioDevice: boolean;
  teamIds: string[];
  nameOf: (playerId: string) => string;
}

export function gameDeadline(g: GameState): number | null {
  if (g.kind === "opening") return openingDeadline(g);
  return g.stage === "question" ? g.deadline : null;
}

/** Zavolá se, když vyprší deadline. "reveal" = místnost má odhalit odpověď. */
export function gameOnDeadline(g: GameState, now: number): "reveal" | "changed" | null {
  if (g.kind === "opening") return openingOnDeadline(g, now);
  if (g.stage === "question" && g.deadline !== null && now >= g.deadline) return "reveal";
  return null;
}

export function gamePause(g: GameState, now: number) {
  if (g.kind === "opening") openingPause(g, now);
  else quizPause(g, now);
}

export function gameResume(g: GameState, now: number) {
  if (g.kind === "opening") openingResume(g, now);
  else quizResume(g, now);
}

export function gameAddTime(g: GameState, seconds: number, now: number) {
  if (g.kind === "opening") openingAddTime(g, seconds, now);
  else quizAddTime(g, seconds, now);
}

export function gameAnswer(g: GameState, teamId: string, playerId: string, msg: Extract<ClientMsg, { t: "game.answer" }>, now: number): boolean {
  if (g.kind === "opening") return openingAnswer(g, teamId, playerId, msg, now);
  return quizAnswer(g, teamId, playerId, Number(msg.choice), now);
}

export function gameBonus(g: GameState, teamId: string, playerId: string, choice: number | null, now: number): boolean {
  if (g.kind === "opening") return openingBonus(g, teamId, playerId, choice, now);
  return false;
}

export function gameAllAnswered(g: GameState, activeTeamIds: string[]): boolean {
  if (g.kind === "opening") return openingAllAnswered(g, activeTeamIds);
  return quizAllAnswered(g, activeTeamIds);
}

export function gameCanReveal(g: GameState): boolean {
  return g.stage === "question";
}

export function gameReveal(g: GameState): Record<string, number> {
  if (g.kind === "opening") return openingReveal(g);
  return quizReveal(g);
}

/** Uznání odpovědi masterem. Vrací změnu bodů týmu. */
export function gameAccept(g: GameState, teamId: string): number {
  if (g.kind === "opening") return openingAccept(g, teamId);
  return 0;
}

export function gameReplay(g: GameState) {
  if (g.kind === "opening") g.replay += 1;
}

export function gameNext(g: GameState, now: number) {
  if (g.kind === "opening") openingNext(g, now);
  else quizNext(g, now);
}

export function gameView(g: GameState, ctx: ViewContext): GameView {
  if (g.kind === "opening") {
    return openingView(g, { myTeamId: ctx.myTeamId, isAudioDevice: ctx.isAudioDevice, nameOf: ctx.nameOf, teamIds: ctx.teamIds });
  }
  return quizView(g, { myTeamId: ctx.myTeamId, showCorrect: ctx.isMaster && !ctx.masterPlays, nameOf: ctx.nameOf });
}

export function gameAudioMode(g: GameState): "host" | "all" | null {
  return g.kind === "opening" ? g.settings.audio : null;
}
