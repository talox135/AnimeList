// Animedle: hledá se tajné anime, tipuje se libovolné anime z databáze a u každého
// tipu se ukáže, jak moc se blíží (rok, formát, díly, hodnocení, studio, předloha, žánry).
// Závod: každý tým tipuje sám. Společně: sdílená tabulka tipů, body dostane, kdo trefí.
import type { Anime } from "../../shared/anime";
import { tierOf } from "../../shared/anime";
import {
  DEFAULT_ANIMEDLE,
  type AnimedleCell,
  type AnimedleGuess,
  type AnimedleSettings,
  type AnimedleView,
} from "../../shared/protocol";
import { dataset, getAnime, matchText } from "../data";

const HINT_AT = { cover: 3, character: 5, letters: 7 }; // po kolika neúspěšných tipech
const FIRST_BONUS = 150;

type Status = "playing" | "solved" | "failed";

interface StoredGuess {
  animeId: number;
  by: string;
  teamId: string;
}

export interface AnimedleState {
  kind: "animedle";
  settings: AnimedleSettings;
  teamOrder: string[];
  targets: number[];
  index: number;
  stage: "playing" | "reveal" | "final";
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  guesses: StoredGuess[];
  status: Record<string, Status>;
  solvedOrder: string[];
  coopSolver: string | null;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cleanAnimedleSettings(input: Partial<AnimedleSettings> | undefined): AnimedleSettings {
  const s = { ...DEFAULT_ANIMEDLE, ...(input ?? {}) };
  const tiers = (Array.isArray(s.tiers) ? s.tiers : DEFAULT_ANIMEDLE.tiers).filter((t) => ["known", "mid", "niche"].includes(t));
  return {
    mode: s.mode === "coop" ? "coop" : "race",
    tiers: tiers.length ? tiers : ["known", "mid", "niche"],
    rounds: Math.max(1, Math.min(10, Math.round(Number(s.rounds) || 3))),
    seconds: Math.max(60, Math.min(1200, Math.round(Number(s.seconds) || 300))),
    maxGuesses: Math.max(3, Math.min(30, Math.round(Number(s.maxGuesses) || 10))),
    hints: s.hints !== false,
  };
}

export function startAnimedle(settings: AnimedleSettings, teamIds: string[], now: number): AnimedleState | { error: string } {
  if (!teamIds.length) return { error: "Nejsou žádné týmy." };
  const pool = shuffle(dataset.anime.filter((a) => settings.tiers.includes(tierOf(a.seenBy.length)) && a.year));
  if (!pool.length) return { error: "Pro tohle nastavení nejsou žádná anime." };
  const s: AnimedleState = {
    kind: "animedle",
    settings,
    teamOrder: teamIds,
    targets: pool.slice(0, settings.rounds).map((a) => a.id),
    index: 0,
    stage: "playing",
    durationMs: settings.seconds * 1000,
    deadline: now + settings.seconds * 1000,
    remainingMs: null,
    guesses: [],
    status: Object.fromEntries(teamIds.map((t) => [t, "playing" as Status])),
    solvedOrder: [],
    coopSolver: null,
    lastPoints: null,
    gameScores: {},
  };
  return s;
}

// ---------- Porovnání tipu s hledaným anime ----------

const FORMAT: Record<string, string> = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", ONA: "ONA", OVA: "OVA", SPECIAL: "Special", MUSIC: "Music" };
const SOURCE: Record<string, string> = {
  MANGA: "Manga",
  LIGHT_NOVEL: "Light novel",
  ORIGINAL: "Original",
  NOVEL: "Novel",
  VISUAL_NOVEL: "Visual novel",
  VIDEO_GAME: "Game",
  GAME: "Game",
  WEB_NOVEL: "Web novel",
  WEB_MANGA: "Web manga",
  COMIC: "Comic",
  MULTIMEDIA_PROJECT: "Multimedia",
  OTHER: "Other",
};

function numCell(key: AnimedleCell["key"], label: string, guess: number | null, target: number | null, closeWithin: number, fmt = (n: number) => String(n)): AnimedleCell {
  if (guess === null || target === null) return { key, label, value: guess === null ? "?" : fmt(guess), verdict: "unknown", arrow: null };
  if (guess === target) return { key, label, value: fmt(guess), verdict: "match", arrow: null, lo: guess, hi: guess };
  const close = Math.abs(guess - target) <= closeWithin;
  const up = target > guess;
  // Co z tipu plyne pro hledanou hodnotu (vč. "blízko" = do closeWithin).
  const lo = up ? (close ? guess + 1 : guess + closeWithin + 1) : close ? guess - closeWithin : null;
  const hi = up ? (close ? guess + closeWithin : null) : close ? guess - 1 : guess - closeWithin - 1;
  return { key, label, value: fmt(guess), verdict: close ? "close" : "miss", arrow: up ? "up" : "down", lo, hi };
}

export function compare(g: Anime, t: Anime): AnimedleCell[] {
  const studioHit = g.studios.some((x) => t.studios.includes(x));
  const genreHits = g.genres.filter((x) => t.genres.includes(x));
  const sameGenres = genreHits.length === g.genres.length && g.genres.length === t.genres.length;
  return [
    numCell("year", "Year", g.year, t.year, 2),
    {
      key: "format",
      label: "Format",
      value: g.format ? FORMAT[g.format] ?? g.format : "?",
      verdict: !g.format || !t.format ? "unknown" : g.format === t.format ? "match" : "miss",
      arrow: null,
      raw: g.format ? [FORMAT[g.format] ?? g.format] : [],
    },
    numCell("episodes", "Episodes", g.episodes, t.episodes, Math.max(2, Math.round((t.episodes ?? 0) * 0.25))),
    numCell("score", "Score", g.score, t.score, 3, (n) => `${n}%`),
    {
      key: "studio",
      label: "Studio",
      value: g.studios[0] ?? "?",
      verdict: !g.studios.length || !t.studios.length ? "unknown" : studioHit ? "match" : "miss",
      arrow: null,
      raw: studioHit ? g.studios.filter((x) => t.studios.includes(x)) : g.studios,
    },
    {
      key: "source",
      label: "Source",
      value: g.source ? SOURCE[g.source] ?? g.source.toLowerCase() : "?",
      verdict: !g.source || !t.source ? "unknown" : g.source === t.source ? "match" : "miss",
      arrow: null,
      raw: g.source ? [SOURCE[g.source] ?? g.source.toLowerCase()] : [],
    },
    {
      key: "genres",
      label: "Genres",
      value: g.genres.map((x) => (t.genres.includes(x) ? `✓ ${x}` : x)).join(", ") || "?",
      verdict: sameGenres ? "match" : genreHits.length ? "partial" : "miss",
      arrow: null,
      hits: genreHits,
      misses: g.genres.filter((x) => !t.genres.includes(x)),
    },
  ];
}

// ---------- Průběh ----------

export function animedleDeadline(s: AnimedleState): number | null {
  return s.stage === "playing" ? s.deadline : null;
}

export function animedlePause(s: AnimedleState, now: number) {
  if (s.stage === "playing" && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
  }
}

export function animedleResume(s: AnimedleState, now: number) {
  if (s.stage === "playing" && s.deadline === null) {
    s.deadline = now + (s.remainingMs ?? s.durationMs);
    s.remainingMs = null;
  }
}

export function animedleAddTime(s: AnimedleState, seconds: number, now: number) {
  if (s.stage !== "playing") return;
  const ms = Math.max(1, Math.min(600, seconds)) * 1000;
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

function guessesOf(s: AnimedleState, teamId: string | null): StoredGuess[] {
  if (s.settings.mode === "coop") return s.guesses;
  return s.guesses.filter((g) => g.teamId === teamId);
}

/** Tip. Vrací chybovou hlášku, nebo null, když prošel. */
export function animedleGuess(
  s: AnimedleState,
  teamId: string,
  playerId: string,
  msg: { animeId?: number; text?: string },
): string | null {
  if (s.stage !== "playing" || s.deadline === null) return "Teď se netipuje.";
  if (s.settings.mode === "race" && s.status[teamId] !== "playing") return "Tohle kolo už máš za sebou.";
  if (s.settings.mode === "coop" && s.coopSolver) return "Už je uhodnuto.";
  let anime: Anime | undefined;
  if (msg.animeId !== undefined) anime = getAnime(Number(msg.animeId));
  else if (msg.text) {
    const m = matchText(String(msg.text).slice(0, 120));
    if (m && m.score >= 0.8) anime = m.anime;
  }
  if (!anime) return "Tohle anime v databázi nemáme, vyber ho z nabídky.";
  const mine = guessesOf(s, teamId);
  if (mine.some((g) => g.animeId === anime!.id)) return "Tohle už jste tipovali.";

  s.guesses.push({ animeId: anime.id, by: playerId, teamId });
  const target = s.targets[s.index];
  const count = guessesOf(s, teamId).length;
  if (anime.id === target) {
    if (s.settings.mode === "coop") s.coopSolver = teamId;
    else {
      s.status[teamId] = "solved";
      s.solvedOrder.push(teamId);
    }
  } else if (count >= s.settings.maxGuesses) {
    if (s.settings.mode === "coop") for (const t of s.teamOrder) s.status[t] = "failed";
    else s.status[teamId] = "failed";
  }
  return null;
}

export function animedleRoundOver(s: AnimedleState, activeTeamIds: string[]): boolean {
  if (s.stage !== "playing") return false;
  if (s.settings.mode === "coop") return !!s.coopSolver || s.guesses.length >= s.settings.maxGuesses;
  return activeTeamIds.every((t) => s.status[t] !== "playing");
}

function raceSolvedPoints(guessCount: number): number {
  return Math.max(250, 1100 - 100 * guessCount);
}

export function animedleReveal(s: AnimedleState): Record<string, number> {
  if (s.stage !== "playing") return {};
  const points: Record<string, number> = {};
  if (s.settings.mode === "race") {
    for (const t of s.teamOrder) {
      if (s.status[t] === "solved") {
        points[t] = raceSolvedPoints(guessesOf(s, t).length) + (s.solvedOrder[0] === t ? FIRST_BONUS : 0);
      } else {
        points[t] = 0;
        if (s.status[t] === "playing") s.status[t] = "failed";
      }
    }
  } else {
    for (const t of s.teamOrder) points[t] = s.coopSolver ? (t === s.coopSolver ? 600 : 150) : 0;
    for (const t of s.teamOrder) s.status[t] = s.coopSolver ? "solved" : "failed";
  }
  for (const [t, p] of Object.entries(points)) s.gameScores[t] = (s.gameScores[t] ?? 0) + p;
  s.lastPoints = points;
  s.stage = "reveal";
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

export function animedleNext(s: AnimedleState, now: number) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.targets.length) {
    s.stage = "final";
    return;
  }
  s.index += 1;
  s.stage = "playing";
  s.deadline = now + s.durationMs;
  s.remainingMs = null;
  s.guesses = [];
  s.status = Object.fromEntries(s.teamOrder.map((t) => [t, "playing" as Status]));
  s.solvedOrder = [];
  s.coopSolver = null;
  s.lastPoints = null;
}

// ---------- Pohled ----------

function letters(title: string): string {
  // "Attack on Titan" -> "A_____ o_ T____"
  return title
    .split(" ")
    .map((w) => (w ? w[0] + w.slice(1).replace(/[\p{L}\p{N}]/gu, "_") : w))
    .join(" ");
}

export function animedleView(s: AnimedleState, opts: { myTeamId: string | null; isScreen: boolean; nameOf: (id: string) => string }): AnimedleView {
  const target = getAnime(s.targets[s.index])!;
  const revealed = s.stage !== "playing";
  const visible = opts.isScreen && s.settings.mode === "race" ? [] : guessesOf(s, opts.myTeamId);
  const guesses: AnimedleGuess[] = visible.map((g) => {
    const a = getAnime(g.animeId)!;
    return { animeId: a.id, title: a.title, by: opts.nameOf(g.by), teamId: g.teamId, correct: a.id === target.id, cells: compare(a, target) };
  });

  const wrong = (s.settings.mode === "coop" ? s.guesses : guessesOf(s, opts.myTeamId)).filter((g) => g.animeId !== target.id).length;
  const canHint = s.settings.hints && (opts.myTeamId !== null || (opts.isScreen && s.settings.mode === "coop"));
  const main = target.characters.find((c) => c.role === "MAIN") ?? target.characters[0];
  const nextAt = [HINT_AT.cover, HINT_AT.character, HINT_AT.letters].find((n) => n > wrong) ?? null;

  return {
    kind: "animedle",
    mode: s.settings.mode,
    stage: s.stage,
    index: s.index,
    total: s.targets.length,
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    maxGuesses: s.settings.maxGuesses,
    myTeamId: opts.myTeamId,
    guesses,
    myStatus: opts.myTeamId ? (s.settings.mode === "coop" ? (s.coopSolver ? "solved" : s.status[opts.myTeamId] ?? null) : s.status[opts.myTeamId] ?? null) : null,
    hints: {
      cover: canHint && !revealed && wrong >= HINT_AT.cover ? target.cover : null,
      character: canHint && !revealed && wrong >= HINT_AT.character ? main?.image ?? null : null,
      letters: canHint && !revealed && wrong >= HINT_AT.letters ? letters(target.title) : null,
      next: canHint && !revealed ? nextAt : null,
    },
    progress: s.teamOrder.map((t) => ({ teamId: t, guesses: guessesOf(s, t).length, status: s.status[t] ?? "playing" })),
    reveal: revealed
      ? {
          title: target.title,
          cover: target.cover,
          year: target.year,
          studios: target.studios,
          genres: target.genres,
          solvedBy: s.settings.mode === "coop" ? (s.coopSolver ? [s.coopSolver] : []) : s.solvedOrder,
        }
      : null,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
