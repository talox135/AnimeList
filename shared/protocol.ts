// Sdílené typy mezi serverem (Durable Object) a webem.

export type Role = "player" | "screen";
export type Phase = "lobby" | "game" | "ended";
export type TeamSize = 1 | 2 | 3;
export type GameKind = "quiz" | "opening" | "whoami" | "animedle" | "krillion" | "emoji" | "reveal" | "mecha" | "impostor" | "case" | PartyKind;

/** Hry postavené na společné stavebnici (worker/games/partykit.ts). */
export type PartyKind =
  | "forehead" | "taboo" | "password" | "deaf" | "five" // na pódiu je jeden hráč
  | "draw"
  | "same" | "scale"
  | "bomb"
  | "quote" | "truth" | "rank"
  | "tower" | "jeopardy" | "weakest" | "feud" | "wheel"
  | "reverse"
  | "contact"
  | "moment";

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
  rounds: 15,
  types: ["OP"],
  answer: "mix",
  tiers: ["known", "mid", "niche"],
  seconds: 25,
  start: "begin",
  bonus: "known",
  audio: "all",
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
  audioMode: "host" | "all"; // kdo ukázku přehrává
  tier: Tier;
  readyMs: number;
  loading: { done: number; total: number } | null; // příprava: na kolika zařízeních už je hudba stažená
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
  audio: { src: string | null; alt: string | null; offset: number; startAt: number | null; next: { src: string | null; alt: string | null } | null } | null;
  reveal: {
    animeId: number;
    title: string;
    cover: string | null;
    color: string | null;
    year: number | null;
    song: string | null;
    artists: string[];
    slug: string;
    from: string | null; // název další řady, když není z té první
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
  turns: number; // horká židle: tahů na tým, všichni: počet kol (0 = podle počtu týmů)
  fitToGuesser: boolean; // postava z anime, které hádající viděl (podle anime listů)
}

export const DEFAULT_WHOAMI: WhoAmISettings = {
  mode: "hotseat",
  tiers: ["known", "mid"],
  roles: "main",
  seconds: 120,
  turns: 0,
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
  rounds: 5,
  seconds: 300,
  maxGuesses: 12,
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

export const DEFAULT_KRILLION: KrillionSettings = { prompts: 12, seconds: 30 };

export const KRILLION_TIERS = ["Plankton", "Hejno", "Vzácné", "Hlubina", "Jeden z krillionu"] as const;
export const KRILLION_POINTS = [100, 300, 600, 850, 1000] as const;

/** Na co se zadání ptá: podle toho se mění políčko pro odpověď. */
export type KrillionAnswerKind = "anime" | "character" | "studio";

/** Anime, které nemáme v databázi: telefon ho najde na AniListu a serveru pošle fakta. */
export interface AnimeFacts {
  id: number;
  romaji: string;
  english: string | null;
  format: string | null;
  episodes: number | null;
  year: number | null;
  genres: string[];
  tags: string[];
  studios: string[];
  score: number | null;
  popularity: number;
  source: string | null;
}

/** Postava nebo studio nalezené na AniListu. */
export interface LookupHit {
  id: number;
  name: string;
  fav: number;
  media: number[]; // anime, ve kterých postava je
}

export interface KrillionResult {
  teamId: string;
  label: string | null;
  by: string | null;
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
  answer: KrillionAnswerKind;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  myTeamId: string | null;
  myAnswer: { label: string; by: string } | null;
  lookup: string | null; // můj tip, který má můj telefon dohledat na AniListu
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
  rounds: 15,
  seconds: 40,
  composeSeconds: 90,
  tiers: ["known", "mid", "niche"],
};

export const EMOJI_TRIES = 5;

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

export type RevealEffect = "pixel" | "zoom" | "tiles" | "colors";

export interface RevealSettings {
  source: "cover" | "character" | "scene" | "mix"; // obal anime / postava / střídání
  effect: RevealEffect | "mix";
  rounds: number;
  seconds: number;
  tiers: Tier[];
}

export const DEFAULT_REVEAL: RevealSettings = {
  source: "mix",
  effect: "mix",
  rounds: 15,
  seconds: 40,
  tiers: ["known", "mid", "niche"],
};

export const REVEAL_TRIES = 5;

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
  source: "cover" | "character" | "scene";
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

export const DEFAULT_MECHA: MechaSettings = { waves: 5, level: "normal" };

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
  senses: boolean; // jeden neslyší, druhý nevidí, třetí nemluví
}

export const DEFAULT_IMPOSTOR: ImpostorSettings = {
  rounds: 5,
  subject: "anime",
  mode: "blank",
  hint: true,
  clueRounds: 2,
  discuss: 90,
  senses: false,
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
  senses: Record<string, "deaf" | "blind" | "mute">; // hendikepy v tomhle kole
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

export const DEFAULT_CASE: CaseSettings = { rounds: 5, board: 12, seconds: 300 };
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

// ---------- Hry ze společné stavebnice ----------

export interface PartyViewBase<K extends string, St extends string> {
  kind: K;
  stage: St;
  index: number;
  total: number;
  deadline: number | null;
  durationMs: number;
  run: number; // kolikátá jízda z runs
  runs: number;
  inGame: boolean;
  lastPoints: PlayerPoints | null;
  gameScores: PlayerPoints;
}

/** Jeden na pódiu, ostatní hádají (nebo naopak). */
export interface StageView extends PartyViewBase<"forehead" | "taboo" | "password" | "deaf" | "five", "ready" | "play" | "reveal" | "final"> {
  performer: string;
  helper: string | null; // hlídač, předčítač nebo rozhodčí
  role: "performer" | "helper" | "crowd";
  no: number; // číslo karty, ať se dvě klepnutí nepočítají dvakrát
  card: { word: string; sub: string | null; bad: string[]; answer: string | null } | null;
  value: number; // kolik je karta zrovna za bodů
  hits: number;
  log: { word: string; ok: boolean; pid: string | null }[];
}

export interface Stroke {
  c: number; // barva
  w: number; // tloušťka
  p: number[]; // x, y, x, y… v rozsahu 0–1000
}

export interface DrawView extends PartyViewBase<"draw", "pick" | "play" | "reveal" | "final"> {
  drawer: string;
  choices: string[] | null; // vidí jen kreslíř
  word: string | null; // kreslíř, nebo všichni po odhalení
  mask: string; // tajenka pro ostatní
  guessed: string[];
  chat: { pid: string; text: string }[];
}

export interface SameView extends PartyViewBase<"same", "play" | "reveal" | "final"> {
  mode: "same" | "different";
  topic: string;
  mine: string | null;
  doneIds: string[];
  groups: { label: string; pids: string[]; points: number }[] | null;
}

export interface ScaleView extends PartyViewBase<"scale", "clue" | "play" | "reveal" | "final"> {
  speaker: string;
  low: string;
  high: string;
  target: number | null;
  clue: string | null;
  mine: number | null;
  doneIds: string[];
  guesses: Record<string, number> | null;
}

export interface BombView extends PartyViewBase<"bomb", "play" | "reveal" | "final"> {
  topic: string;
  holder: string | null;
  lives: Record<string, number>;
  order: string[];
  passes: number;
  blame: string[]; // kdo tvrdí, že poslední odpověď neplatí
  blameNeed: number;
  lastPasser: string | null;
}

export interface TriviaView extends PartyViewBase<"quote" | "truth" | "rank", "play" | "reveal" | "final"> {
  text: string;
  sub: string | null;
  image: string | null;
  options: string[] | null; // null = tipuje se číslo
  max: number;
  mine: number | null;
  doneIds: string[];
  answers: Record<string, number> | null;
  correct: number | null;
  note: string | null;
}

export interface TowerView extends PartyViewBase<"tower", "play" | "reveal" | "final"> {
  cat: string;
  text: string;
  options: string[];
  ladder: number[];
  safe: number[]; // patra, ze kterých se už nespadne níž
  alive: string[];
  won: Record<string, number>; // kdo už skončil a s kolika body
  hidden: number[]; // možnosti škrtnuté padesátkou (moje)
  crowd: number[] | null; // jak odpověděli ostatní (moje nápověda)
  used: string[]; // moje použité nápovědy
  shield: boolean; // mám zapnutý druhý pokus
  mine: number | null;
  doneIds: string[];
  correct: number | null;
  answers: Record<string, number> | null;
  note: string | null;
}

export interface JeopardyView extends PartyViewBase<"jeopardy", "pick" | "buzz" | "answer" | "reveal" | "final"> {
  cats: string[];
  values: number[];
  taken: string[]; // "kategorie:řádek"
  chooser: string;
  cell: string | null;
  text: string | null;
  options: string[] | null; // ukážou se, až se někdo přihlásí
  buzzer: string | null;
  out: string[]; // kdo už u téhle otázky odpověděl špatně
  correct: number | null;
  picked: number | null;
}

export interface WeakestView extends PartyViewBase<"weakest", "play" | "vote" | "reveal" | "final"> {
  duel: boolean;
  alive: string[];
  turn: string | null;
  text: string | null;
  options: string[] | null;
  chain: number; // kolik správných odpovědí v řadě
  steps: number[];
  bank: number;
  roundBank: number;
  lastAnswer: { pid: string; ok: boolean; right: string } | null;
  votedIds: string[];
  myVote: string | null;
  votes: Record<string, string> | null;
  outId: string | null;
  duelScore: Record<string, number>;
}

export interface FeudView extends PartyViewBase<"feud", "play" | "steal" | "reveal" | "final"> {
  text: string;
  board: ({ label: string; points: number; by: number | null } | null)[]; // null = ještě skryté
  sides: [string[], string[]];
  side: 0 | 1;
  turn: string;
  strikes: number;
  pot: number;
  sideScore: [number, number];
  last: { pid: string; text: string; ok: boolean } | null;
}

export interface WheelView extends PartyViewBase<"wheel", "spin" | "letter" | "reveal" | "final"> {
  hint: string;
  puzzle: string; // neodkrytá písmena jako _
  used: string[];
  turn: string;
  spin: { n: number; seg: number; at: number } | null;
  value: number;
  money: Record<string, number>;
  said: string | null; // co se právě stalo
}

export interface ReverseView extends PartyViewBase<"reverse", "record" | "play" | "reveal" | "final"> {
  performer: string;
  tape: boolean; // nahrávka je na serveru, klient si o ni může říct
  playAt: number | null; // čas serveru, kdy ji mají všichni naráz pustit
  everyone: boolean; // sama se pustí všem (jinak jen na TV nebo u mastera)
  phrase: string | null;
  options: string[] | null;
  writing: boolean; // tipuje se psaním
  blanks: number[] | null; // délky slov jako nápověda při psaní
  mine: string | null;
  doneIds: string[];
  tries: Record<string, string> | null; // poslední špatné pokusy (jen při odhalení)
  answers: Record<string, string> | null;
}

export interface ContactView extends PartyViewBase<"contact", "play" | "reveal" | "final"> {
  thinker: string;
  word: string | null;
  prefix: string;
  length: number;
  clue: { by: string; with: string | null; at: number | null; word: string | null } | null;
  log: { text: string; good: boolean }[];
}

export type MomentAnswer = "yes" | "no" | "dunno";
export interface MomentCard {
  text: string;
  anime: string | null;
  cover: string | null;
}

export interface MomentView extends PartyViewBase<"moment", "pick" | "ask" | "answer" | "guess" | "judge" | "reveal" | "final"> {
  players: string[];
  alive: string[];
  my: MomentCard | null;
  options: ({ i: number } & MomentCard)[] | null; // nabídka, dokud nemám vybráno
  readyIds: string[]; // kdo už má vybráno
  turn: string | null;
  ideas: string[]; // návrhy otázek pro hráče na tahu
  question: string | null;
  answers: Record<string, MomentAnswer>;
  notes: Record<string, { q: string; a: MomentAnswer }[]>; // co kdo dřív odpověděl
  guess: { by: string; target: string; text: string } | null;
  cards: Record<string, MomentCard>; // odhalené momenty (kdo vypadl, vidí všechny)
  out: Record<string, { by: string }>;
  last: { no: number; ok: boolean; by: string; ids: string[]; text: string } | null;
}

export type PartyView =
  | StageView
  | DrawView
  | SameView
  | ScaleView
  | BombView
  | TriviaView
  | TowerView
  | JeopardyView
  | WeakestView
  | FeudView
  | WheelView
  | ReverseView
  | ContactView
  | MomentView;

export const WHEEL = [100, 300, 0, 200, 500, 150, -1, 400, 100, 250, 800, 200, -1, 350, 150, 600]; // 0 = bankrot, -1 = další hráč

export type GameView =
  | PartyView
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
  /** Nastavení her ze stavebnice, viz src/games.tsx. */
  party?: Record<string, string | number | boolean>;
}

/** Zjednodušený seznam anime pro našeptávač a nastavení (GET /api/anime). */
export interface AnimeIndex {
  people: string[];
  off: number[]; // výchozí vyřazená (super niche)
  anime: { id: number; title: string; alts: string[]; tier: Tier; op: number; ed: number; cover: string | null; pop: number; seenBy: string[] }[];
}

/** Verze stránky. Zvednout, když starý klient něco důležitého neumí ukázat (server mu pak řekne, ať se obnoví). */
export const APP_V = 2;

// ---------- Turnaj ----------

/** „win“ = bod dostane jen tým, který hru vyhrál. „place“ = body za umístění. */
export type CupScoring = "win" | "place";
/** Body za 1., 2., 3.… místo při bodování podle umístění. */
export const CUP_POINTS = [5, 3, 2, 1];
export const CUP_MAX = 30;

/** Vylosovaná hra. `at` = kdy se bedna začala točit (čas serveru), podle něj se točí všude stejně. */
export interface CupDraw {
  no: number;
  game: GameKind;
  at: number;
}

export interface CupView {
  games: GameKind[];
  total: number; // 0 = bez konce
  draw: CupDraw | null;
  playing: GameKind | null;
  done: boolean;
  scoring: CupScoring;
  /** Týmy od prvního. `place` je stejné, když mají stejně bodů i umístění. */
  rows: { teamId: string; pts: number; wins: number; last: number; place: number }[];
  played: { game: GameKind; winners: string[] }[]; // ID týmů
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
  off: number[] | null; // vyřazená anime (vidí jen master)
  offSet: boolean; // master si výběr v téhle místnosti už upravil
  tvSound: boolean; // je připojená obrazovka, která opravdu smí hrát zvuk
  players: PublicPlayer[];
  teamSize: TeamSize;
  teams: Team[];
  paused: PauseInfo | null;
  game: GameView | null;
  cup: CupView | null;
}

// ---------- Zprávy klient -> server ----------

export type ClientMsg =
  | { t: "hello"; token?: string; name?: string; avatar?: string; asScreen?: boolean; v?: number }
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
  | { t: "cup.set"; games: GameKind[]; total: number; scoring?: CupScoring }
  | { t: "cup.draw"; can: GameKind[] } // can = na co je teď dost lidí
  | { t: "cup.cancel" }
  | { t: "cup.end" }
  | { t: "game.answer"; choice?: number; animeId?: number; text?: string; facts?: AnimeFacts; found?: LookupHit[] | null; down?: boolean }
  | { t: "memory"; k: string[] } // otisky toho, co telefon už někdy viděl (od nejstaršího)
  | { t: "forget" }
  | { t: "game.loaded"; index: number }
  | { t: "game.audio"; mode: "host" | "all" }
  | { t: "pool"; off: number[] | null }
  | { t: "game.emoji"; emoji: string }
  | { t: "game.reroll" }
  | { t: "act"; a: string; id?: string | number; v?: string | number | boolean | null }
  | { t: "wish"; game: GameKind | null }
  | { t: "react"; e: string }
  | { t: "ink"; s?: Stroke; end?: boolean; op?: "undo" | "clear" | "all" }
  | { t: "sound"; ok: boolean } // obrazovka: prohlížeč (ne)dovolil přehrávat zvuk
  | { t: "tape"; d?: string } // nahrávka z Pozpátku (base64), bez d = pošli mi ji znovu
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
  | { t: "seen"; k: string[] } // tohle si zapamatuj, ať se to příště neopakuje
  | { t: "forget" }
  | { t: "welcome"; token: string; playerId: string }
  | { t: "state"; view: RoomView }
  | { t: "error"; code: string; message: string; fatal?: boolean }
  | { t: "fx"; pid: string; e: string }
  | { t: "ink"; s?: Stroke; join?: boolean; all?: Stroke[] }
  | { t: "tape"; n: number; d: string } // n = kolo, ke kterému nahrávka patří
  | { t: "kicked" }
  | { t: "ended"; standings: Standing[] };

/** Nahrávka v Pozpátku: mono, 16 kHz, µ-law (1 bajt na vzorek), nejvýš 6 s. */
export const TAPE_RATE = 16_000;
export const TAPE_MAX = Math.ceil((TAPE_RATE * 6 * 4) / 3) + 8;

/** Reakce, které jde kdykoli poslat všem na obrazovku. */
export const REACTIONS = ["😂", "🔥", "😱", "💀", "❤️", "👏"];

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"; // bez I, L, O (pletou se)
export const CODE_RE = /^[A-Z]{4}$/;
export const MAX_PLAYERS = 16;
export const AVATARS = [
  "🦊", "🐉", "🍥", "🍙", "⚔️", "🌸", "👹", "🦁", "🐼", "🐸",
  "🍜", "🔥", "⚡", "🌙", "🎴", "🐺", "🐙", "🍡", "👺", "🦈",
];
