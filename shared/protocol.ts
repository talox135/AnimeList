// Sdílené typy mezi serverem (Durable Object) a webem.

export type Role = "player" | "screen";
export type Phase = "lobby" | "game" | "ended";
export type TeamSize = 1 | 2 | 3;
export type GameKind = "quiz";

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  role: Role;
  connected: boolean;
  isMaster: boolean;
  score: number;
  teamId: string | null;
}

export interface Team {
  id: string;
  name: string;
  color: string;
  memberIds: string[];
  locked: boolean;
}

export interface PauseInfo {
  reason: "master_left" | "manual";
  since: number;
}

export interface Standing {
  name: string;
  avatar: string;
  score: number;
}

// ---------- Hry ----------

export interface QuizSettings {
  count: number; // počet otázek
  seconds: number; // čas na otázku
}

export type QuizStage = "question" | "reveal" | "final";

export interface QuizView {
  kind: "quiz";
  stage: QuizStage;
  index: number;
  total: number;
  prompt: string;
  options: string[];
  durationMs: number;
  deadline: number | null; // čas serveru, kdy otázka končí (null = pauza / neběží)
  remainingMs: number | null; // zbývající čas během pauzy
  answeredTeamIds: string[];
  myTeamId: string | null;
  myAnswer: number | null;
  myAnswerBy: string | null;
  correct: number | null; // jen při odhalení (nebo pro mastera, který nehraje)
  counts: number[] | null; // jen při odhalení
  lastPoints: Record<string, number> | null; // body za poslední otázku podle týmu
  gameScores: Record<string, number>; // body v této hře podle týmu
}

export type GameView = QuizView;

export interface GameStartSettings {
  game: GameKind;
  quiz?: QuizSettings;
}

// ---------- Stav místnosti, jak ho vidí jeden konkrétní klient ----------

export interface RoomView {
  code: string;
  phase: Phase;
  serverNow: number;
  me: { id: string; role: Role; name: string; avatar: string; isMaster: boolean } | null;
  masterId: string | null;
  masterConnected: boolean;
  masterAwaySince: number | null;
  claimAfterMs: number;
  masterPlays: boolean;
  players: PublicPlayer[];
  teamSize: TeamSize;
  teams: Team[];
  paused: PauseInfo | null;
  game: GameView | null;
}

// ---------- Zprávy klient -> server ----------

export type ClientMsg =
  | { t: "hello"; token?: string; name?: string; avatar?: string; asScreen?: boolean }
  | { t: "profile"; name?: string; avatar?: string }
  | { t: "kick"; playerId: string }
  | { t: "transferMaster"; playerId: string }
  | { t: "claimMaster" }
  | { t: "setMasterPlays"; value: boolean }
  | { t: "teams.size"; size: TeamSize }
  | { t: "teams.shuffle" }
  | { t: "teams.move"; playerId: string; teamId: string | "new" }
  | { t: "teams.lock"; teamId: string; locked: boolean }
  | { t: "teams.rename"; teamId: string; name: string }
  | { t: "game.start"; settings: GameStartSettings }
  | { t: "game.answer"; choice: number }
  | { t: "game.reveal" }
  | { t: "game.next" }
  | { t: "game.addTime"; seconds: number }
  | { t: "game.stop" }
  | { t: "pause" }
  | { t: "resume" }
  | { t: "resetScores" }
  | { t: "endRoom" };

// ---------- Zprávy server -> klient ----------

export type ServerMsg =
  | { t: "welcome"; token: string; playerId: string }
  | { t: "state"; view: RoomView }
  | { t: "error"; code: string; message: string; fatal?: boolean }
  | { t: "kicked" }
  | { t: "ended"; standings: Standing[] };

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"; // bez I, L, O (pletou se)
export const CODE_RE = /^[A-Z]{4}$/;
export const MAX_PLAYERS = 16;
export const AVATARS = [
  "🦊", "🐉", "🍥", "🍙", "⚔️", "🌸", "👹", "🦁", "🐼", "🐸",
  "🍜", "🔥", "⚡", "🌙", "🎴", "🥷", "🐙", "🍡", "👺", "🦈",
];
