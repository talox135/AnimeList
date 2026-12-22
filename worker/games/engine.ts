// Společné rozhraní pro všechny hry, ať místnost nemusí znát detaily jednotlivých her.
import { isParty, partyDeadline, partyNext, partyView, type PartyState } from "./party";
import {
  revealAddTime,
  revealAllDone,
  revealAnswer,
  revealDeadline,
  revealNext,
  revealOnDeadline,
  revealPause,
  revealResume,
  revealReveal,
  revealView,
  type RevealState,
} from "./reveal";
import {
  emojiAddTime,
  emojiAllDone,
  emojiAnswer,
  emojiDeadline,
  emojiNext,
  emojiOnDeadline,
  emojiPause,
  emojiResume,
  emojiReveal,
  emojiView,
  type EmojiState,
} from "./emoji";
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
  krillionAccept,
  krillionAddTime,
  krillionAllAnswered,
  krillionAnswer,
  krillionDeadline,
  krillionNext,
  krillionPause,
  krillionResume,
  krillionReveal,
  krillionView,
  type KrillionState,
} from "./krillion";
import {
  animedleAddTime,
  animedleDeadline,
  animedleGuess,
  animedleNext,
  animedlePause,
  animedleResume,
  animedleReveal,
  animedleRoundOver,
  animedleView,
  type AnimedleState,
} from "./animedle";
import {
  whoamiAccept,
  whoamiAddTime,
  whoamiDeadline,
  whoamiGiveUp,
  whoamiGuessed,
  whoamiNext,
  whoamiPause,
  whoamiResume,
  whoamiReveal,
  whoamiRoundOver,
  whoamiView,
  type WhoAmIState,
} from "./whoami";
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

export type GameState = QuizState | OpeningState | WhoAmIState | AnimedleState | KrillionState | EmojiState | RevealState | PartyState;

export interface ViewContext {
  myTeamId: string | null;
  isMaster: boolean;
  masterPlays: boolean;
  isAudioDevice: boolean;
  isScreen: boolean;
  viewerId: string;
  active: string[];
  teamIds: string[];
  nameOf: (playerId: string) => string;
}

export function gameDeadline(g: GameState): number | null {
  if (isParty(g)) return partyDeadline(g);
  if (g.kind === "opening") return openingDeadline(g);
  if (g.kind === "whoami") return whoamiDeadline(g);
  if (g.kind === "animedle") return animedleDeadline(g);
  if (g.kind === "krillion") return krillionDeadline(g);
  if (g.kind === "emoji") return emojiDeadline(g);
  if (g.kind === "reveal") return revealDeadline(g);
  return g.stage === "question" ? g.deadline : null;
}

/** Zavolá se, když vyprší deadline. "reveal" = místnost má odhalit odpověď. */
export function gameOnDeadline(g: GameState, now: number): "reveal" | "changed" | null {
  if (isParty(g)) return null; // řeší místnost přes partyOnDeadline
  if (g.kind === "opening") return openingOnDeadline(g, now);
  if (g.kind === "emoji") return emojiOnDeadline(g, now);
  if (g.kind === "reveal") return revealOnDeadline(g, now);
  if (g.kind === "whoami" || g.kind === "animedle") return g.stage === "playing" && g.deadline !== null && now >= g.deadline ? "reveal" : null;
  if (g.stage === "question" && g.deadline !== null && now >= g.deadline) return "reveal";
  return null;
}

export function gamePause(g: GameState, now: number) {
  if (isParty(g)) return; // řeší místnost přes partyShift
  if (g.kind === "opening") openingPause(g, now);
  else if (g.kind === "whoami") whoamiPause(g, now);
  else if (g.kind === "animedle") animedlePause(g, now);
  else if (g.kind === "krillion") krillionPause(g, now);
  else if (g.kind === "emoji") emojiPause(g, now);
  else if (g.kind === "reveal") revealPause(g, now);
  else quizPause(g, now);
}

export function gameResume(g: GameState, now: number) {
  if (isParty(g)) return; // řeší místnost přes partyShift
  if (g.kind === "opening") openingResume(g, now);
  else if (g.kind === "whoami") whoamiResume(g, now);
  else if (g.kind === "animedle") animedleResume(g, now);
  else if (g.kind === "krillion") krillionResume(g, now);
  else if (g.kind === "emoji") emojiResume(g, now);
  else if (g.kind === "reveal") revealResume(g, now);
  else quizResume(g, now);
}

export function gameAddTime(g: GameState, seconds: number, now: number) {
  if (isParty(g)) return; // řeší místnost přes partyShift
  if (g.kind === "opening") openingAddTime(g, seconds, now);
  else if (g.kind === "whoami") whoamiAddTime(g, seconds, now);
  else if (g.kind === "animedle") animedleAddTime(g, seconds, now);
  else if (g.kind === "krillion") krillionAddTime(g, seconds, now);
  else if (g.kind === "emoji") emojiAddTime(g, seconds, now);
  else if (g.kind === "reveal") revealAddTime(g, seconds, now);
  else quizAddTime(g, seconds, now);
}

export function gameAnswer(g: GameState, teamId: string, playerId: string, msg: Extract<ClientMsg, { t: "game.answer" }>, now: number): boolean {
  if (isParty(g)) return false;
  if (g.kind === "opening") return openingAnswer(g, teamId, playerId, msg, now);
  if (g.kind === "whoami" || g.kind === "animedle") return false;
  if (g.kind === "krillion") return krillionAnswer(g, teamId, playerId, msg, now);
  if (g.kind === "emoji") return emojiAnswer(g, teamId, playerId, msg, now);
  if (g.kind === "reveal") return revealAnswer(g, teamId, playerId, msg, now);
  return quizAnswer(g, teamId, playerId, Number(msg.choice), now);
}

export function gameBonus(g: GameState, teamId: string, playerId: string, choice: number | null, now: number): boolean {
  if (g.kind === "opening") return openingBonus(g, teamId, playerId, choice, now);
  return false;
}

export function gameAllAnswered(g: GameState, activeTeamIds: string[]): boolean {
  if (isParty(g)) return false;
  if (g.kind === "opening") return openingAllAnswered(g, activeTeamIds);
  if (g.kind === "whoami") return whoamiRoundOver(g, activeTeamIds);
  if (g.kind === "animedle") return animedleRoundOver(g, activeTeamIds);
  if (g.kind === "krillion") return krillionAllAnswered(g, activeTeamIds);
  if (g.kind === "emoji") return emojiAllDone(g, activeTeamIds);
  if (g.kind === "reveal") return revealAllDone(g, activeTeamIds);
  return quizAllAnswered(g, activeTeamIds);
}

export function gameCanReveal(g: GameState): boolean {
  if (isParty(g)) return false;
  return g.stage === "question" || ((g.kind === "whoami" || g.kind === "animedle") && g.stage === "playing") || (g.kind === "emoji" && g.stage === "compose") || (g.kind === "reveal" && g.stage === "ready");
}

/** Animedle: tip. Vrací chybovou hlášku, nebo null. */
export function gameGuessAnime(g: GameState, teamId: string, playerId: string, msg: { animeId?: number; text?: string }): string | null {
  return g.kind === "animedle" ? animedleGuess(g, teamId, playerId, msg) : "Tahle hra tipy nebere.";
}

/** Kdo jsem?: někdo uhodl. */
export function gameGuessed(g: GameState, actor: { teamId: string | null; isMaster: boolean }, target: string | undefined, now: number): boolean {
  return g.kind === "whoami" ? whoamiGuessed(g, actor, target, now) : false;
}

/** Kdo jsem?: tým to vzdal. */
export function gameGiveUp(g: GameState, actor: { teamId: string | null; isMaster: boolean }, target: string | undefined): boolean {
  return g.kind === "whoami" ? whoamiGiveUp(g, actor, target) : false;
}

export function gameReveal(g: GameState): Record<string, number> {
  if (isParty(g)) return {};
  if (g.kind === "opening") return openingReveal(g);
  if (g.kind === "whoami") return whoamiReveal(g);
  if (g.kind === "animedle") return animedleReveal(g);
  if (g.kind === "krillion") return krillionReveal(g);
  if (g.kind === "emoji") return emojiReveal(g);
  if (g.kind === "reveal") return revealReveal(g);
  return quizReveal(g);
}

/** Uznání / neuznání masterem. Vrací změny bodů podle týmů. */
export function gameAccept(g: GameState, teamId: string): Record<string, number> {
  if (g.kind === "opening") {
    const d = openingAccept(g, teamId);
    return d ? { [teamId]: d } : {};
  }
  if (g.kind === "whoami") return whoamiAccept(g, teamId);
  if (g.kind === "krillion") return krillionAccept(g, teamId);
  return {};
}

export function gameReplay(g: GameState) {
  if (g.kind === "opening") g.replay += 1;
}

export function gameNext(g: GameState, now: number) {
  if (isParty(g)) return partyNext(g, { now, active: [] });
  if (g.kind === "opening") openingNext(g, now);
  else if (g.kind === "whoami") whoamiNext(g, now);
  else if (g.kind === "animedle") animedleNext(g, now);
  else if (g.kind === "krillion") krillionNext(g, now);
  else if (g.kind === "emoji") emojiNext(g, now);
  else if (g.kind === "reveal") revealNext(g, now);
  else quizNext(g, now);
}

export function gameView(g: GameState, ctx: ViewContext): GameView {
  if (isParty(g)) return partyView(g, { viewerId: ctx.viewerId, isScreen: ctx.isScreen, active: ctx.active, now: Date.now() });
  if (g.kind === "opening") {
    return openingView(g, { myTeamId: ctx.myTeamId, isAudioDevice: ctx.isAudioDevice, nameOf: ctx.nameOf, teamIds: ctx.teamIds });
  }
  if (g.kind === "whoami") return whoamiView(g, { myTeamId: ctx.myTeamId, isScreen: ctx.isScreen });
  if (g.kind === "animedle") return animedleView(g, { myTeamId: ctx.myTeamId, isScreen: ctx.isScreen, nameOf: ctx.nameOf });
  if (g.kind === "krillion") return krillionView(g, { myTeamId: ctx.myTeamId, nameOf: ctx.nameOf });
  if (g.kind === "emoji") return emojiView(g, { myTeamId: ctx.myTeamId, nameOf: ctx.nameOf });
  if (g.kind === "reveal") return revealView(g, { myTeamId: ctx.myTeamId, nameOf: ctx.nameOf });
  return quizView(g, { myTeamId: ctx.myTeamId, showCorrect: ctx.isMaster && !ctx.masterPlays, nameOf: ctx.nameOf });
}

export function gameAudioMode(g: GameState): "host" | "all" | null {
  return g.kind === "opening" ? g.settings.audio : null;
}
