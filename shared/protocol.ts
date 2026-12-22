// Sdílené typy mezi serverem (Durable Object) a webem.

export type Role = "player" | "screen";
export type Phase = "lobby" | "game" | "ended";
export type TeamSize = 1 | 2 | 3;
export type GameKind = "quiz" | "opening" | "whoami" | "animedle" | "krillion" | "emoji" | "reveal" | "mecha" | "impostor" | "case";

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  role: Role;
  connected: boolean;
  isMaster: boolean;
  score: number;
  teamId: string | null;
  list: string | null; // jméno v anime listech (data/lists), pokud si ho hráč vybral
  wish: GameKind | null; // na jakou hru má hráč v lobby chuť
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

// ---------- Poznej opening ----------

export type Tier = "niche" | "mid" | "known";

export interface OpeningSettings {
  rounds: number; // 5–20
  types: ("OP" | "ED")[];
  answer: "choice" | "typing" | "mix"; // 4 možnosti / psaní / střídání
  tiers: Tier[];
  seconds: number;
  start: "begin" | "random"; // ukázka od začátku, nebo z náhodného místa
  bonus: "known" | "all" | "off"; // sázka na název písničky
  audio: "host" | "all"; // kde hraje zvuk: TV (nebo master) / všechny telefony
}

export const DEFAULT_OPENING: OpeningSettings = {
  rounds: 10,
  types: ["OP"],
  answer: "mix",
  tiers: ["known", "mid", "niche"],
  seconds: 25,
  start: "begin",
  bonus: "known",
  audio: "host",
};

export type OpeningStage = "ready" | "question" | "reveal" | "final";

export interface OpeningResult {
  teamId: string;
  label: string | null; // co tým odpověděl
  by: string | null;
  verdict: "correct" | "partial" | "wrong" | "none";
  accepted: boolean; // master uznal
  points: number;
  bonus: "correct" | "wrong" | "skip" | "none";
  bonusPoints: number;
}

export interface OpeningView {
  kind: "opening";
  stage: OpeningStage;
  index: number;
  total: number;
  mode: "choice" | "typing";
  themeType: "OP" | "ED";
  tier: Tier;
  readyMs: number;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  options: string[] | null; // názvy anime (jen v režimu 4 možností)
  bonus: { options: string[]; win: number; lose: number } | null;
  answeredTeamIds: string[];
  myTeamId: string | null;
  myAnswer: { label: string; by: string } | null;
  myBonus: number | "skip" | null;
  // Jen pro zařízení, které pouští zvuk:
  audio: { src: string | null; alt: string | null; offset: number; startAt: number | null; replay: number } | null;
  reveal: {
    animeId: number;
    title: string;
    cover: string | null;
    color: string | null;
    year: number | null;
    song: string | null;
    artists: string[];
    slug: string;
    seenBy: string[];
    correctIndex: number | null;
    bonusCorrect: number | null;
    results: OpeningResult[];
  } | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

// ---------- Kdo jsem? ----------

export interface WhoAmISettings {
  mode: "hotseat" | "all"; // horká židle / všichni najednou
  tiers: Tier[];
  roles: "main" | "any"; // jen hlavní postavy / i vedlejší
  seconds: number; // čas na tah (horká židle) nebo na celé kolo (všichni)
  turns: number; // horká židle: tahů na tým, všichni: počet kol
  fitToGuesser: boolean; // postava z anime, které hádající viděl (podle anime listů)
}

export const DEFAULT_WHOAMI: WhoAmISettings = {
  mode: "hotseat",
  tiers: ["known", "mid"],
  roles: "main",
  seconds: 120,
  turns: 1,
  fitToGuesser: true,
};

export interface WhoAmICharacter {
  name: string;
  native: string | null;
  alt: string[];
  image: string;
  anime: string;
  animeCover: string | null;
}

export type WhoAmIStatus = "playing" | "guessed" | "gaveup";

export interface WhoAmICard {
  teamId: string;
  character: WhoAmICharacter | null; // null = tohle zařízení postavu vidět nesmí
  status: WhoAmIStatus;
  accepted: boolean | null; // jen při odhalení: uznáno?
  points: number | null; // jen při odhalení
  order: number | null; // pořadí uhodnutí (všichni najednou)
}

export interface WhoAmIView {
  kind: "whoami";
  mode: "hotseat" | "all";
  stage: "playing" | "reveal" | "final";
  index: number;
  total: number;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  guessingTeamId: string | null; // horká židle: kdo hádá
  myTeamId: string | null;
  cards: WhoAmICard[];
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

// ---------- Animedle ----------

export interface AnimedleSettings {
  mode: "race" | "coop"; // závod týmů / všichni společně
  tiers: Tier[];
  rounds: number;
  seconds: number;
  maxGuesses: number;
  hints: boolean;
}

export const DEFAULT_ANIMEDLE: AnimedleSettings = {
  mode: "race",
  tiers: ["known", "mid", "niche"],
  rounds: 3,
  seconds: 300,
  maxGuesses: 10,
  hints: true,
};

export type AnimedleVerdict = "match" | "close" | "partial" | "miss" | "unknown";

export interface AnimedleCell {
  key: "year" | "format" | "episodes" | "score" | "studio" | "source" | "genres";
  label: string;
  value: string;
  verdict: AnimedleVerdict;
  arrow: "up" | "down" | null; // hledané anime má hodnotu vyšší / nižší
  // Pro souhrn "Co zatím víš":
  lo?: number | null; // čísla: hledaná hodnota je aspoň tolik
  hi?: number | null; // ... a nejvýš tolik
  raw?: string[]; // formát / studio / předloha: hodnoty tipu
  hits?: string[]; // žánry, které hledané anime má
  misses?: string[]; // žánry, které nemá
}

export interface AnimedleGuess {
  animeId: number;
  title: string;
  by: string; // jméno hráče
  teamId: string;
  correct: boolean;
  cells: AnimedleCell[];
}

export interface AnimedleView {
  kind: "animedle";
  mode: "race" | "coop";
  stage: "playing" | "reveal" | "final";
  index: number;
  total: number;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  maxGuesses: number;
  myTeamId: string | null;
  guesses: AnimedleGuess[]; // závod: moje (tým), společně: všechny
  myStatus: "playing" | "solved" | "failed" | null;
  hints: { cover: string | null; character: string | null; letters: string | null; next: number | null };
  progress: { teamId: string; guesses: number; status: "playing" | "solved" | "failed" }[];
  reveal: { title: string; cover: string | null; year: number | null; studios: string[]; genres: string[]; solvedBy: string[] } | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

// ---------- Anime Krillion ----------

export interface KrillionSettings {
  prompts: number; // počet zadání
  seconds: number;
}

export const DEFAULT_KRILLION: KrillionSettings = { prompts: 7, seconds: 25 };

export const KRILLION_TIERS = ["Plankton", "Hejno", "Vzácné", "Hlubina", "Jeden z krillionu"] as const;
export const KRILLION_POINTS = [100, 300, 600, 850, 1000] as const;

export interface KrillionResult {
  teamId: string;
  label: string | null;
  by: string | null;
  status: "valid" | "invalid" | "pending" | "none"; // pending = anime mimo naši databázi, rozhodne master
  overridden: boolean;
  contested: boolean; // databáze odpověď odmítla, ale tým na ní trval
  tier: number | null; // index do KRILLION_TIERS
  dupes: number; // kolik dalších týmů dalo stejnou odpověď
  points: number;
}

export interface KrillionView {
  kind: "krillion";
  stage: "question" | "reveal" | "final";
  index: number;
  total: number;
  prompt: string;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  myTeamId: string | null;
  myAnswer: { label: string; by: string } | null;
  answeredTeamIds: string[];
  /** Odmítnuté pokusy mého týmu v aktuálním zadání (poslední je nejnovější). */
  myRejects: { label: string; animeId: number; reason: string; by: string }[];
  reveal: {
    results: KrillionResult[];
    krillion: string | null; // ta nejvzácnější platná odpověď z naší databáze
    common: string[]; // nejběžnější odpovědi (plankton)
    validCount: number;
  } | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

// ---------- Emoji kvíz ----------

export interface EmojiSettings {
  mode: "ours" | "players" | "mix"; // naše sady / vymýšlíte vy / střídání
  rounds: number; // 5–20
  seconds: number; // čas na hádání
  composeSeconds: number; // čas na vymyšlení emoji
  tiers: Tier[];
}

export const DEFAULT_EMOJI: EmojiSettings = {
  mode: "mix",
  rounds: 10,
  seconds: 30,
  composeSeconds: 60,
  tiers: ["known", "mid", "niche"],
};

export const EMOJI_TRIES = 3;

export interface EmojiResult {
  teamId: string;
  correct: boolean;
  label: string | null; // uhodnutý název
  by: string | null;
  tries: string[]; // špatné tipy
  ms: number | null; // za jak dlouho uhodli
  points: number;
}

export interface EmojiView {
  kind: "emoji";
  stage: "compose" | "question" | "reveal" | "final";
  index: number;
  total: number;
  source: "ours" | "players";
  composerTeamId: string | null;
  /** Jen pro tým, který vymýšlí: jaké anime má popsat. */
  compose: { title: string; cover: string | null; rerollsLeft: number } | null;
  emoji: string[]; // zatím odkrytá emoji
  emojiTotal: number;
  nextEmojiAt: number | null;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  myTeamId: string | null;
  mine: { correct: boolean; tries: string[]; triesLeft: number; points: number; label: string | null } | null;
  guessedTeamIds: string[]; // kdo už uhodl (bez odpovědi)
  doneTeamIds: string[]; // kdo už nehádá (uhodl nebo došly pokusy)
  reveal: {
    title: string;
    cover: string | null;
    skipped: boolean; // autor nestihl vymyslet
    results: EmojiResult[];
    composerPoints: number;
  } | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

// ---------- Odhalovačka ----------

export type RevealEffect = "pixel" | "zoom" | "tiles";

export interface RevealSettings {
  source: "cover" | "character" | "mix"; // obal anime / postava / střídání
  effect: RevealEffect | "mix";
  rounds: number;
  seconds: number;
  tiers: Tier[];
}

export const DEFAULT_REVEAL: RevealSettings = {
  source: "mix",
  effect: "mix",
  rounds: 10,
  seconds: 30,
  tiers: ["known", "mid", "niche"],
};

export const REVEAL_TRIES = 3;

export interface RevealResult {
  teamId: string;
  correct: boolean;
  by: string | null;
  tries: string[];
  ms: number | null;
  points: number;
}

export interface RevealView {
  kind: "reveal";
  stage: "ready" | "question" | "reveal" | "final";
  index: number;
  total: number;
  source: "cover" | "character";
  effect: RevealEffect;
  seed: number;
  image: string; // obrázek z AniListu (adresa obsahuje jen číslo, ne název)
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  myTeamId: string | null;
  mine: { correct: boolean; tries: string[]; triesLeft: number; points: number; label: string | null } | null;
  guessedTeamIds: string[];
  reveal: { title: string; character: string | null; cover: string | null; results: RevealResult[] } | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

// ---------- Společné hry (hrají jednotliví hráči, ne týmy) ----------

/** Body hráčů: klíčem je ID hráče. */
export type PlayerPoints = Record<string, number>;

// ---------- Mecha posádka ----------

export interface MechaSettings {
  waves: number; // 3–5
  level: "easy" | "normal" | "hard";
}

export const DEFAULT_MECHA: MechaSettings = { waves: 3, level: "normal" };

export type MechaControl =
  | { id: number; type: "button"; name: string }
  | { id: number; type: "toggle"; name: string; value: boolean }
  | { id: number; type: "dial"; name: string; value: number } // 0–5
  | { id: number; type: "mode"; name: string; value: number; options: string[] };

export interface MechaEvent {
  n: number; // pořadové číslo, ať klient pozná novou událost
  type: "hit" | "miss" | "wrong" | "sync_ok" | "sync_fail";
  pid: string | null; // kdo to způsobil
  text: string;
}

export interface MechaRow {
  pid: string;
  done: number; // kolik cizích i vlastních rozkazů splnil na svém panelu
  shouted: number; // kolik jeho rozkazů posádka splnila
  points: number;
}

export interface MechaView {
  kind: "mecha";
  stage: "briefing" | "fight" | "sync" | "clear" | "lost" | "final";
  wave: number; // od 0
  waves: number;
  kaiju: { look: number; name: string; hp: number; maxHp: number };
  hull: number; // 0–100
  deadline: number | null; // odpočet (briefing, společný úder)
  durationMs: number;
  inGame: boolean;
  controls: MechaControl[]; // jen můj panel
  order: { id: number; text: string; startedAt: number; until: number } | null; // rozkaz, který mám vykřiknout
  sync: { attack: string; holding: string[]; need: string[]; fireAt: number | null } | null;
  event: MechaEvent | null;
  rows: MechaRow[]; // po vlně a na konci
  won: boolean;
  lastPoints: PlayerPoints | null;
  gameScores: PlayerPoints;
}

// ---------- Impostor ----------

export interface ImpostorSettings {
  rounds: number; // 1–6
  subject: "anime" | "character" | "mix";
  mode: "blank" | "twin"; // impostor ví, že je impostor / dostane jiné tajemství a neví to
  hint: boolean; // impostor (blank) dostane nápovědu
  clueRounds: 1 | 2;
  discuss: number; // vteřin na debatu
}

export const DEFAULT_IMPOSTOR: ImpostorSettings = {
  rounds: 3,
  subject: "anime",
  mode: "blank",
  hint: true,
  clueRounds: 2,
  discuss: 90,
};

export interface SecretCard {
  title: string;
  sub: string | null;
  image: string | null;
}

export interface ImpostorView {
  kind: "impostor";
  stage: "secret" | "clues" | "discuss" | "vote" | "guess" | "reveal" | "final";
  index: number;
  total: number;
  subject: "anime" | "character";
  mode: "blank" | "twin";
  impostorCount: number;
  deadline: number | null;
  durationMs: number;
  inGame: boolean;
  /** Moje tajemství. role je null, když ji hráč nemá znát (režim twin). */
  my: { role: "impostor" | "crew" | null; card: SecretCard | null; hint: string | null } | null;
  order: string[]; // pořadí hráčů
  readyIds: string[];
  clueRound: number; // od 0
  clueRounds: number;
  speakerId: string | null;
  votedIds: string[];
  myVote: string | null;
  guess: { impostorId: string; options: string[] | null } | null; // možnosti vidí jen impostor
  reveal: {
    impostorIds: string[];
    card: SecretCard;
    twin: SecretCard | null;
    ejectedId: string | null;
    votes: Record<string, string>; // kdo -> koho
    guessed: { label: string; correct: boolean } | null;
    crewWins: boolean;
  } | null;
  lastPoints: PlayerPoints | null;
  gameScores: PlayerPoints;
}

// ---------- Tajný spis ----------

export interface CaseSettings {
  rounds: number; // 1–5
  board: 9 | 12 | 16;
  seconds: number;
}

export const DEFAULT_CASE: CaseSettings = { rounds: 3, board: 12, seconds: 240 };
export const CASE_MISTAKES = 3;

export interface CaseDossier {
  id: number;
  year: number | null;
  studio: string;
  format: string;
  episodes: number | null;
  source: string;
  score: number | null;
  genres: string;
  lists: string;
}

export interface CaseView {
  kind: "case";
  stage: "play" | "reveal" | "final";
  index: number;
  total: number;
  deadline: number | null;
  durationMs: number;
  inGame: boolean;
  board: { id: number; title: string; cover: string | null; crossedBy: string | null; wrong: boolean }[];
  myFacts: string[];
  publicFacts: string[]; // nápovědy, které uvolnil master
  factsTotal: number;
  dossiers: CaseDossier[]; // spisy, které mám v ruce já
  picks: Record<string, number>; // kdo na co ukazuje
  need: string[]; // kdo se musí shodnout
  mistakes: number;
  reveal: { targetId: number; solved: boolean; facts: { text: string; pid: string; out: number }[]; points: number } | null;
  lastPoints: PlayerPoints | null;
  gameScores: PlayerPoints;
}

export type GameView =
  | QuizView
  | OpeningView
  | WhoAmIView
  | AnimedleView
  | KrillionView
  | EmojiView
  | RevealView
  | MechaView
  | ImpostorView
  | CaseView;

export interface GameStartSettings {
  game: GameKind;
  quiz?: QuizSettings;
  opening?: Partial<OpeningSettings>;
  whoami?: Partial<WhoAmISettings>;
  animedle?: Partial<AnimedleSettings>;
  krillion?: Partial<KrillionSettings>;
  emoji?: Partial<EmojiSettings>;
  reveal?: Partial<RevealSettings>;
  mecha?: Partial<MechaSettings>;
  impostor?: Partial<ImpostorSettings>;
  case?: Partial<CaseSettings>;
}

/** Zjednodušený seznam anime pro našeptávač a nastavení (GET /api/anime). */
export interface AnimeIndex {
  people: string[];
  anime: { id: number; title: string; alts: string[]; tier: Tier; op: number; ed: number }[];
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
  | { t: "profile"; name?: string; avatar?: string; list?: string | null }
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
  | { t: "game.answer"; choice?: number; animeId?: number; text?: string; force?: boolean }
  | { t: "game.emoji"; emoji: string }
  | { t: "game.reroll" }
  | { t: "act"; a: string; id?: string | number; v?: string | number | boolean | null }
  | { t: "wish"; game: GameKind | null }
  | { t: "react"; e: string }
  | { t: "game.bonus"; choice: number | null }
  | { t: "game.accept"; teamId: string }
  | { t: "game.replay" }
  | { t: "game.guessed"; teamId?: string }
  | { t: "game.giveup"; teamId?: string }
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
  | { t: "fx"; pid: string; e: string }
  | { t: "kicked" }
  | { t: "ended"; standings: Standing[] };

/** Reakce, které jde kdykoli poslat všem na obrazovku. */
export const REACTIONS = ["😂", "🔥", "😱", "💀", "❤️", "👏"];

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"; // bez I, L, O (pletou se)
export const CODE_RE = /^[A-Z]{4}$/;
export const MAX_PLAYERS = 16;
export const AVATARS = [
  "🦊", "🐉", "🍥", "🍙", "⚔️", "🌸", "👹", "🦁", "🐼", "🐸",
  "🍜", "🔥", "⚡", "🌙", "🎴", "🐺", "🐙", "🍡", "👺", "🦈",
];
