// Poznej opening / ending.
// Kolo: "ready" (pár vteřin na načtení zvuku) -> "question" (hraje ukázka, odpovídá se) -> "reveal".
// Odpověď: 4 možnosti, nebo psaní názvu (s našeptávačem, porovnání odolné vůči překlepům).
// Bonus: sázka na název písničky (trefa přidá, chyba ubere).
import type { Anime, AnimeTheme } from "../../shared/anime";
import { tierOf } from "../../shared/anime";
import {
  DEFAULT_OPENING,
  type OpeningResult,
  type OpeningSettings,
  type OpeningStage,
  type OpeningView,
  type Tier,
} from "../../shared/protocol";
import { fresh, getAnime, isSameFranchise, matchText, pool as inPlay, used } from "../data";

const READY_MS = 4000; // nejkratší příprava
const READY_MAX = 15_000; // dýl se na pomalé stahování hudby nečeká
const LEAD_MS = 500; // náskok, aby zpráva dorazila všem dřív, než má hudba začít
const BONUS_WIN = 400;
const BONUS_LOSE = 200;

interface Round {
  animeId: number;
  tier: Tier;
  mode: "choice" | "typing";
  themeType: "OP" | "ED";
  slug: string;
  from: string | null; // další řada, ze které opening je
  song: string | null;
  artists: string[];
  audio: string | null;
  video: string | null;
  offset: number;
  options: { id: number; title: string }[] | null;
  correctIndex: number | null;
  bonus: { options: string[]; correct: number } | null;
}

interface Answer {
  by: string;
  leftMs: number;
  label: string;
  verdict: "correct" | "partial" | "wrong";
}

export interface OpeningState {
  kind: "opening";
  settings: OpeningSettings;
  rounds: Round[];
  index: number;
  stage: OpeningStage;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  questionStartAt: number | null; // kdy začal hrát zvuk (čas serveru, posouvá se o pauzy)
  pausedAt: number | null;
  loaded: string[]; // kdo už má ukázku staženou
  loadedOf: number; // kolik zařízení ji má hrát
  readyFrom: number; // dřív se nezačíná
  go: boolean; // všichni mají staženo, odpočítává se
  answers: Record<string, Answer>;
  bonusAnswers: Record<string, { choice: number | null; by: string }>;
  accepted: Record<string, boolean>;
  breakdown: Record<string, { main: number; bonus: number }> | null;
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

function usableThemes(a: Anime, types: ("OP" | "ED")[]): AnimeTheme[] {
  return a.themes.filter((t) => types.includes(t.type) && !t.nsfw && (t.audio || t.video));
}

export function cleanOpeningSettings(input: Partial<OpeningSettings> | undefined): OpeningSettings {
  const s = { ...DEFAULT_OPENING, ...(input ?? {}) };
  const types = (Array.isArray(s.types) ? s.types : DEFAULT_OPENING.types).filter((t) => t === "OP" || t === "ED");
  const tiers = (Array.isArray(s.tiers) ? s.tiers : DEFAULT_OPENING.tiers).filter((t) => ["known", "mid", "niche"].includes(t));
  return {
    rounds: Math.max(1, Math.min(30, Math.round(Number(s.rounds) || 10))),
    types: types.length ? types : ["OP"],
    answer: ["choice", "typing", "mix"].includes(s.answer) ? s.answer : "mix",
    tiers: tiers.length ? tiers : ["known", "mid", "niche"],
    seconds: Math.max(10, Math.min(90, Math.round(Number(s.seconds) || 25))),
    start: s.start === "random" ? "random" : "begin",
    bonus: ["known", "all", "off"].includes(s.bonus) ? s.bonus : "known",
    audio: s.audio === "host" ? "host" : "all",
  };
}

/** Kolik anime je k dispozici pro dané nastavení (pro lobby a kontrolu). */
export function openingPoolSize(settings: OpeningSettings): number {
  return inPlay().filter((a) => settings.tiers.includes(tierOf(a.seenBy.length)) && usableThemes(a, settings.types).length).length;
}

function pickDistractors(correct: Anime, count: number): Anime[] {
  const out: Anime[] = [];
  for (const a of shuffle(inPlay())) {
    if (out.length >= count) break;
    if (isSameFranchise(a, correct)) continue;
    if (out.some((o) => isSameFranchise(o, a))) continue;
    out.push(a);
  }
  return out;
}

function pickSongDistractors(theme: AnimeTheme, count: number): string[] {
  const songs = new Set<string>();
  const all = shuffle(inPlay().flatMap((a) => a.themes.filter((t) => t.song && t.type === theme.type)));
  for (const t of all) {
    if (songs.size >= count) break;
    const s = t.song!;
    if (s.toLowerCase() === theme.song?.toLowerCase()) continue;
    songs.add(s);
  }
  return [...songs];
}

export function startOpening(settings: OpeningSettings, now: number): OpeningState | { error: string } {
  const pool = fresh(
    inPlay().filter((a) => settings.tiers.includes(tierOf(a.seenBy.length)) && usableThemes(a, settings.types).length),
    (a) => `o${a.id}`,
  );
  if (!pool.length) return { error: "Pro tohle nastavení nejsou žádná anime s openingem." };

  // Když je kol víc než anime, přijdou na řadu další openingy těch, co jich mají víc.
  const picked = pool.slice(0, settings.rounds);
  const left = new Map(pool.map((a) => [a.id, usableThemes(a, settings.types).length - 1]));
  while (picked.length < settings.rounds) {
    const more = pool.filter((a) => left.get(a.id)! > 0).slice(0, settings.rounds - picked.length);
    if (!more.length) break;
    for (const a of more) left.set(a.id, left.get(a.id)! - 1);
    picked.push(...more);
  }
  used(...picked.map((a) => `o${a.id}`));
  const rounds: Round[] = picked.map((a, i) => {
    // Všechny openingy anime mají stejnou šanci a dokud nezazní všechny, žádný se neopakuje.
    const key = (t: AnimeTheme) => `o${a.id}:${t.type}:${t.song ?? t.slug}:${t.from ?? ""}`;
    const theme = fresh(usableThemes(a, settings.types), key)[0];
    used(key(theme));
    const tier = tierOf(a.seenBy.length);
    const mode: "choice" | "typing" = settings.answer === "mix" ? (i % 2 === 0 ? "choice" : "typing") : settings.answer;

    let options: Round["options"] = null;
    let correctIndex: number | null = null;
    if (mode === "choice") {
      const opts = shuffle([a, ...pickDistractors(a, 3)]);
      options = opts.map((o) => ({ id: o.id, title: o.title }));
      correctIndex = opts.findIndex((o) => o.id === a.id);
    }

    let bonus: Round["bonus"] = null;
    const bonusOn = settings.bonus === "all" || (settings.bonus === "known" && tier === "known");
    if (bonusOn && theme.song) {
      const songOpts = shuffle([theme.song, ...pickSongDistractors(theme, 3)]);
      if (songOpts.length >= 3) bonus = { options: songOpts, correct: songOpts.indexOf(theme.song) };
    }

    return {
      animeId: a.id,
      tier,
      mode,
      themeType: theme.type,
      slug: theme.slug,
      from: theme.from ?? null,
      song: theme.song,
      artists: theme.artists,
      audio: theme.audio,
      video: theme.video,
      offset: settings.start === "random" ? Math.round(15 + Math.random() * 35) : 0,
      options,
      correctIndex,
      bonus,
    };
  });

  return {
    kind: "opening",
    settings,
    rounds,
    index: 0,
    stage: "ready",
    durationMs: settings.seconds * 1000,
    deadline: now + READY_MAX,
    remainingMs: null,
    questionStartAt: null,
    pausedAt: null,
    loaded: [],
    loadedOf: 1,
    readyFrom: now + READY_MS,
    go: false,
    answers: {},
    bonusAnswers: {},
    accepted: {},
    breakdown: null,
    lastPoints: null,
    gameScores: {},
  };
}

// ---------- Průběh ----------

export function openingDeadline(s: OpeningState): number | null {
  return s.stage === "ready" || s.stage === "question" ? s.deadline : null;
}

/** Vyprší čas: ready -> question, nebo question -> "reveal" (odhalení udělá místnost). */
export function openingOnDeadline(s: OpeningState, now: number): "reveal" | "changed" | null {
  if (s.deadline === null || now < s.deadline) return null;
  if (s.stage === "ready") {
    s.stage = "question";
    s.questionStartAt = now + LEAD_MS;
    s.deadline = now + LEAD_MS + s.durationMs;
    return "changed";
  }
  if (s.stage === "question") return "reveal";
  return null;
}

export function openingPause(s: OpeningState, now: number) {
  if ((s.stage === "ready" || s.stage === "question") && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
    s.pausedAt = now;
  } else if (s.stage === "reveal") s.pausedAt = now;
}

export function openingResume(s: OpeningState, now: number) {
  if ((s.stage === "ready" || s.stage === "question") && s.deadline === null) {
    s.deadline = now + (s.remainingMs ?? s.durationMs);
    s.remainingMs = null;
  }
  if (s.pausedAt !== null) {
    if (s.questionStartAt !== null) s.questionStartAt += now - s.pausedAt;
    s.readyFrom += now - s.pausedAt;
  }
  s.pausedAt = null;
}

/** Telefon hlásí, že má ukázku staženou (nebo že to vzdal a nemá se na něj čekat). */
export function openingLoaded(s: OpeningState, playerId: string, index: number): boolean {
  if (s.stage !== "ready" || index !== s.index || s.loaded.includes(playerId)) return false;
  s.loaded.push(playerId);
  return true;
}

/** Jakmile mají hudbu všichni, co ji mají hrát, začne odpočet. Nemusí se čekat na nejzazší čas. */
export function openingSettle(s: OpeningState, devices: string[], now: number) {
  if (s.stage !== "ready") return;
  s.loaded ??= [];
  s.loadedOf = devices.length;
  if (s.go || s.deadline === null || !devices.every((id) => s.loaded.includes(id))) return;
  s.go = true;
  s.deadline = Math.min(s.deadline, Math.max(s.readyFrom, now + 1500));
}

/** Pustit ukázku znovu od začátku, všem naráz. */
export function openingReplay(s: OpeningState, now: number) {
  if (s.questionStartAt !== null && s.pausedAt === null) s.questionStartAt = now + LEAD_MS;
}

export function openingAddTime(s: OpeningState, seconds: number, now: number) {
  if (s.stage !== "question") return;
  const ms = Math.max(1, Math.min(120, seconds)) * 1000;
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

function judge(correct: Anime, picked: Anime | undefined): "correct" | "partial" | "wrong" {
  if (!picked) return "wrong";
  if (picked.id === correct.id) return "correct";
  return isSameFranchise(picked, correct) ? "partial" : "wrong";
}

export function openingAnswer(
  s: OpeningState,
  teamId: string,
  playerId: string,
  msg: { choice?: number; animeId?: number; text?: string },
  now: number,
): boolean {
  if (s.stage !== "question" || s.deadline === null || now > s.deadline) return false;
  if (s.answers[teamId]) return false;
  const r = s.rounds[s.index];
  const correct = getAnime(r.animeId)!;
  const leftMs = Math.max(0, s.deadline - now);

  if (r.mode === "choice") {
    const i = Number(msg.choice);
    if (!r.options || !Number.isInteger(i) || i < 0 || i >= r.options.length) return false;
    s.answers[teamId] = { by: playerId, leftMs, label: r.options[i].title, verdict: i === r.correctIndex ? "correct" : "wrong" };
    return true;
  }

  // Psaní: buď vybrané z našeptávače (animeId), nebo volný text.
  if (msg.animeId !== undefined && getAnime(Number(msg.animeId))) {
    const a = getAnime(Number(msg.animeId))!;
    s.answers[teamId] = { by: playerId, leftMs, label: a.title, verdict: judge(correct, a) };
    return true;
  }
  const text = String(msg.text ?? "").trim().slice(0, 120);
  if (!text) return false;
  const m = matchText(text);
  const verdict = m && m.score >= 0.8 ? judge(correct, m.anime) : "wrong";
  s.answers[teamId] = { by: playerId, leftMs, label: text, verdict };
  return true;
}

export function openingBonus(s: OpeningState, teamId: string, playerId: string, choice: number | null, now: number): boolean {
  if (s.stage !== "question" || s.deadline === null || now > s.deadline) return false;
  const r = s.rounds[s.index];
  if (!r.bonus || s.bonusAnswers[teamId]) return false;
  if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= r.bonus.options.length)) return false;
  s.bonusAnswers[teamId] = { choice, by: playerId };
  return true;
}

export function openingAllAnswered(s: OpeningState, activeTeamIds: string[]): boolean {
  if (s.stage !== "question" || !activeTeamIds.length) return false;
  const r = s.rounds[s.index];
  return activeTeamIds.every((id) => s.answers[id] && (!r.bonus || s.bonusAnswers[id]));
}

function mainPoints(s: OpeningState, r: Round, a: Answer, accepted: boolean): number {
  const speed = Math.max(0, Math.min(1, a.leftMs / s.durationMs));
  const full = r.mode === "typing" ? Math.round(700 + 500 * speed) : Math.round(500 + 500 * speed);
  if (a.verdict === "correct" || accepted) return full;
  if (a.verdict === "partial") return Math.round(full / 2);
  return 0;
}

export function openingReveal(s: OpeningState): Record<string, number> {
  if (s.stage !== "question") return {};
  const r = s.rounds[s.index];
  const breakdown: Record<string, { main: number; bonus: number }> = {};
  const teams = new Set([...Object.keys(s.answers), ...Object.keys(s.bonusAnswers)]);
  for (const teamId of teams) {
    const a = s.answers[teamId];
    const main = a ? mainPoints(s, r, a, false) : 0;
    const b = s.bonusAnswers[teamId];
    let bonus = 0;
    if (r.bonus && b && b.choice !== null) bonus = b.choice === r.bonus.correct ? BONUS_WIN : -BONUS_LOSE;
    breakdown[teamId] = { main, bonus };
  }
  const points: Record<string, number> = {};
  for (const [teamId, b] of Object.entries(breakdown)) {
    points[teamId] = b.main + b.bonus;
    s.gameScores[teamId] = (s.gameScores[teamId] ?? 0) + points[teamId];
  }
  s.breakdown = breakdown;
  s.lastPoints = points;
  s.accepted = {};
  s.stage = "reveal";
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

/** Master uzná (nebo vezme zpět) odpověď týmu. Vrací změnu bodů. */
export function openingAccept(s: OpeningState, teamId: string): number {
  if (s.stage !== "reveal" || !s.breakdown) return 0;
  const r = s.rounds[s.index];
  const a = s.answers[teamId];
  if (!a || a.verdict === "correct") return 0;
  const was = !!s.accepted[teamId];
  s.accepted[teamId] = !was;
  const before = s.breakdown[teamId]?.main ?? 0;
  const after = mainPoints(s, r, a, !was);
  const delta = after - before;
  s.breakdown[teamId] = { main: after, bonus: s.breakdown[teamId]?.bonus ?? 0 };
  s.lastPoints = { ...(s.lastPoints ?? {}), [teamId]: (s.lastPoints?.[teamId] ?? 0) + delta };
  s.gameScores[teamId] = (s.gameScores[teamId] ?? 0) + delta;
  return delta;
}

export function openingNext(s: OpeningState, now: number) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.rounds.length) {
    s.stage = "final";
    return;
  }
  s.index += 1;
  s.stage = "ready";
  s.deadline = now + READY_MAX;
  s.readyFrom = now + READY_MS;
  s.loaded = [];
  s.go = false;
  s.remainingMs = null;
  s.questionStartAt = null;
  s.pausedAt = null;
  s.answers = {};
  s.bonusAnswers = {};
  s.accepted = {};
  s.breakdown = null;
  s.lastPoints = null;
}

// ---------- Pohled pro jednotlivé hráče ----------

export function openingView(
  s: OpeningState,
  opts: {
    myTeamId: string | null;
    isAudioDevice: boolean;
    nameOf: (playerId: string) => string;
    teamIds: string[];
  },
): OpeningView {
  const r = s.rounds[s.index];
  const next = s.rounds[s.index + 1]; // ať si ho telefony stáhnou s předstihem
  const anime = getAnime(r.animeId)!;
  const revealed = s.stage === "reveal" || s.stage === "final";
  const mine = opts.myTeamId ? s.answers[opts.myTeamId] : undefined;
  const myBonus = opts.myTeamId ? s.bonusAnswers[opts.myTeamId] : undefined;

  const results: OpeningResult[] = revealed
    ? opts.teamIds.map((teamId) => {
        const a = s.answers[teamId];
        const b = s.bonusAnswers[teamId];
        return {
          teamId,
          label: a?.label ?? null,
          by: a ? opts.nameOf(a.by) : null,
          verdict: a ? a.verdict : "none",
          accepted: !!s.accepted[teamId],
          points: s.breakdown?.[teamId]?.main ?? 0,
          bonus: !r.bonus || !b ? "none" : b.choice === null ? "skip" : b.choice === r.bonus.correct ? "correct" : "wrong",
          bonusPoints: s.breakdown?.[teamId]?.bonus ?? 0,
        };
      })
    : [];

  return {
    kind: "opening",
    stage: s.stage,
    index: s.index,
    total: s.rounds.length,
    mode: r.mode,
    themeType: r.themeType,
    tier: r.tier,
    audioMode: s.settings.audio,
    readyMs: READY_MS,
    loading: s.stage === "ready" && !s.go ? { done: Math.min(s.loaded.length, s.loadedOf), total: s.loadedOf } : null,
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    options: r.options ? r.options.map((o) => o.title) : null,
    bonus: r.bonus ? { options: r.bonus.options, win: BONUS_WIN, lose: BONUS_LOSE } : null,
    answeredTeamIds: Object.keys(s.answers),
    myTeamId: opts.myTeamId,
    myAnswer: mine ? { label: mine.label, by: opts.nameOf(mine.by) } : null,
    myBonus: myBonus ? (myBonus.choice === null ? "skip" : myBonus.choice) : null,
    audio:
      opts.isAudioDevice && s.stage !== "final"
        ? { src: r.audio, alt: r.video, offset: r.offset, startAt: s.questionStartAt, next: next ? { src: next.audio, alt: next.video } : null }
        : null,
    reveal: revealed
      ? {
          animeId: anime.id,
          title: anime.title,
          cover: anime.cover,
          color: anime.color,
          year: anime.year,
          song: r.song,
          artists: r.artists,
          slug: r.slug,
          from: r.from ?? null,
          seenBy: anime.seenBy,
          correctIndex: r.correctIndex,
          bonusCorrect: r.bonus ? r.bonus.correct : null,
          results,
        }
      : null,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
