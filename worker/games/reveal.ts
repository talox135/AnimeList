import { tierOf, type Anime } from "../../shared/anime";
import {
  DEFAULT_REVEAL,
  REVEAL_TRIES,
  type RevealEffect,
  type RevealResult,
  type RevealSettings,
  type RevealView,
  type Tier,
} from "../../shared/protocol";
import { fresh, freshAnime, getAnime, isSameFranchise, matchText, pool as inPlay, used as markUsed } from "../data";

const READY_MS = 3500; // odpočet 3-2-1, mezitím se obrázek načte
const EFFECTS: RevealEffect[] = ["pixel", "zoom", "tiles", "colors"];

interface Round {
  animeId: number;
  source: "cover" | "character" | "scene";
  effect: RevealEffect;
  url: string;
  character: string | null;
  seed: number;
}

interface TeamAnswer {
  correct: boolean;
  by: string | null;
  tries: string[];
  ms: number | null;
  points: number;
}

export interface RevealState {
  kind: "reveal";
  settings: RevealSettings;
  teamOrder: string[];
  rounds: Round[];
  index: number;
  stage: "ready" | "question" | "reveal" | "final";
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  answers: Record<string, TeamAnswer>;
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

const clamp = (n: unknown, lo: number, hi: number, def: number) => {
  const x = Number(n);
  return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def;
};

export function cleanRevealSettings(input: Partial<RevealSettings> | undefined): RevealSettings {
  const i = input ?? {};
  const tiers = (Array.isArray(i.tiers) ? i.tiers : DEFAULT_REVEAL.tiers).filter((t): t is Tier => t === "known" || t === "mid" || t === "niche");
  return {
    source: i.source === "cover" || i.source === "character" || i.source === "scene" || i.source === "mix" ? i.source : DEFAULT_REVEAL.source,
    effect: i.effect === "mix" || EFFECTS.includes(i.effect as RevealEffect) ? (i.effect as RevealSettings["effect"]) : DEFAULT_REVEAL.effect,
    rounds: clamp(i.rounds, 3, 20, DEFAULT_REVEAL.rounds),
    seconds: clamp(i.seconds, 15, 90, DEFAULT_REVEAL.seconds),
    tiers: tiers.length ? tiers : DEFAULT_REVEAL.tiers,
  };
}

const hasRealImage = (url: string | null | undefined) => !!url && !/\/default\.(jpg|png)$/i.test(url);

function pickCharacter(a: Anime) {
  const withImg = a.characters.filter((c) => hasRealImage(c.image));
  const main = withImg.filter((c) => c.role === "MAIN");
  const pool = (main.length ? main : withImg).sort((x, y) => y.favourites - x.favourites).slice(0, 5);
  return fresh(pool, (c) => `c${c.id}`)[0] ?? null;
}

/** Plakát nebo scéna: vlastní, nebo z další řady či filmu. Přednost má obrázek, který ještě nebyl. */
function pickImage(a: Anime, kind: "cover" | "banner"): string | null {
  const urls = [...new Set([a[kind], ...(a.pics ?? []).map((p) => p[kind])])].filter((u): u is string => hasRealImage(u));
  return fresh(urls, (u) => `u:${u}`)[0] ?? null;
}

export function startReveal(settings: RevealSettings, teamIds: string[], now: number): RevealState | { error: string } {
  if (!teamIds.length) return { error: "Nejsou žádné týmy." };
  const pool = freshAnime(inPlay().filter((a) => settings.tiers.includes(tierOf(a.seenBy.length))));
  const rounds: Round[] = [];
  const used: Anime[] = [];
  for (const a of pool) {
    if (rounds.length >= settings.rounds) break;
    if (used.some((b) => isSameFranchise(a, b))) continue;
    const i = rounds.length;
    let source: Round["source"] = settings.source === "mix" ? (["cover", "character", "scene"] as const)[i % 3] : settings.source;
    const ch = source === "character" ? pickCharacter(a) : null;
    if (source === "character" && !ch) source = "cover";
    let url = source === "character" ? ch!.image : source === "scene" ? pickImage(a, "banner") : null;
    if (!url) {
      source = "cover";
      url = pickImage(a, "cover");
    }
    if (!hasRealImage(url)) continue;
    const effect = settings.effect === "mix" ? EFFECTS[i % EFFECTS.length] : settings.effect;
    rounds.push({ animeId: a.id, source, effect, url: url!, character: ch?.name ?? null, seed: Math.floor(Math.random() * 1e9) });
    used.push(a);
    markUsed(a.id, `u:${url}`, ...(source === "character" && ch ? [`c${ch.id}`] : []));
  }
  if (!rounds.length) return { error: "Pro zvolenou obtížnost nemáme obrázky." };
  if (settings.effect === "mix") {
    // efekty v náhodném pořadí, ale rovnoměrně
    const fx = shuffle(rounds.map((r) => r.effect));
    rounds.forEach((r, i) => (r.effect = fx[i]));
  }
  const s: RevealState = {
    kind: "reveal",
    settings,
    teamOrder: teamIds,
    rounds,
    index: 0,
    stage: "ready",
    durationMs: READY_MS,
    deadline: now + READY_MS,
    remainingMs: null,
    answers: {},
    lastPoints: null,
    gameScores: {},
  };
  return s;
}

// ---------- Čas ----------

export function revealDeadline(s: RevealState): number | null {
  return s.stage === "ready" || s.stage === "question" ? s.deadline : null;
}

export function revealOnDeadline(s: RevealState, now: number): "reveal" | "changed" | null {
  if (s.deadline === null || now < s.deadline) return null;
  if (s.stage === "ready") {
    s.stage = "question";
    s.durationMs = s.settings.seconds * 1000;
    s.deadline = now + s.durationMs;
    return "changed";
  }
  return s.stage === "question" ? "reveal" : null;
}

export function revealPause(s: RevealState, now: number) {
  if ((s.stage === "ready" || s.stage === "question") && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
  }
}

export function revealResume(s: RevealState, now: number) {
  if ((s.stage === "ready" || s.stage === "question") && s.deadline === null) {
    s.deadline = now + (s.remainingMs ?? s.durationMs);
    s.remainingMs = null;
  }
}

export function revealAddTime(s: RevealState, seconds: number, now: number) {
  if (s.stage !== "question") return;
  const ms = Math.max(1, Math.min(120, seconds)) * 1000;
  // Přidaný čas odkrývání nezrychlí ani nevrátí: prodlouží se celé kolo.
  s.durationMs += ms;
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

// ---------- Hádání ----------

export function revealAnswer(s: RevealState, teamId: string, playerId: string, msg: { animeId?: number; text?: string }, now: number): boolean {
  if (s.stage !== "question" || s.deadline === null || now > s.deadline) return false;
  const ans = (s.answers[teamId] ??= { correct: false, by: null, tries: [], ms: null, points: 0 });
  if (ans.correct || ans.tries.length >= REVEAL_TRIES) return false;
  let picked: Anime | undefined;
  let label = "";
  if (msg.animeId !== undefined) {
    picked = getAnime(Number(msg.animeId));
    if (!picked) return false;
    label = picked.title;
  } else {
    label = String(msg.text ?? "").trim().slice(0, 100);
    if (!label) return false;
    const m = matchText(label);
    if (m && m.score >= 0.8) {
      picked = m.anime;
      label = m.anime.title;
    }
  }
  const correct = getAnime(s.rounds[s.index].animeId)!;
  if (picked && (picked.id === correct.id || isSameFranchise(picked, correct))) {
    const left = Math.max(0, s.deadline - now);
    ans.correct = true;
    ans.by = playerId;
    ans.ms = s.durationMs - left;
    ans.points = Math.round(200 + 800 * (left / s.durationMs));
  } else if (!ans.tries.includes(label)) {
    ans.tries.push(label);
  } else return false;
  return true;
}

export function revealAllDone(s: RevealState, activeTeamIds: string[]): boolean {
  if (s.stage !== "question") return false;
  return activeTeamIds.length > 0 && activeTeamIds.every((t) => s.answers[t]?.correct || (s.answers[t]?.tries.length ?? 0) >= REVEAL_TRIES);
}

export function revealReveal(s: RevealState): Record<string, number> {
  if (s.stage !== "question" && s.stage !== "ready") return {};
  const points: Record<string, number> = {};
  for (const t of s.teamOrder) {
    const a = s.answers[t];
    if (a?.correct) {
      points[t] = a.points;
      s.gameScores[t] = (s.gameScores[t] ?? 0) + a.points;
    }
  }
  s.lastPoints = points;
  s.stage = "reveal";
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

export function revealNext(s: RevealState, now: number) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.rounds.length) {
    s.stage = "final";
    return;
  }
  s.index += 1;
  s.stage = "ready";
  s.answers = {};
  s.lastPoints = null;
  s.durationMs = READY_MS;
  s.deadline = now + READY_MS;
  s.remainingMs = null;
}

// ---------- Pohled ----------

export function revealView(s: RevealState, opts: { myTeamId: string | null; nameOf: (id: string) => string}): RevealView {
  const r = s.rounds[s.index];
  const anime = getAnime(r.animeId);
  const revealed = s.stage === "reveal" || s.stage === "final";
  const my = opts.myTeamId ? s.answers[opts.myTeamId] : undefined;
  const results: RevealResult[] = revealed
    ? s.teamOrder
        .map((t) => {
          const a = s.answers[t];
          return { teamId: t, correct: !!a?.correct, by: a?.by ? opts.nameOf(a.by) : null, tries: a?.tries ?? [], ms: a?.ms ?? null, points: a?.points ?? 0 };
        })
        .sort((x, y) => y.points - x.points)
    : [];
  return {
    kind: "reveal",
    stage: s.stage,
    index: s.index,
    total: s.rounds.length,
    source: r.source,
    effect: r.effect,
    seed: r.seed,
    // AniList obrázky serverům Cloudflare nevydá (403), telefony si je proto načtou samy.
    image: r.url,
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    myTeamId: opts.myTeamId,
    mine: opts.myTeamId
      ? {
          correct: !!my?.correct,
          tries: my?.tries ?? [],
          triesLeft: REVEAL_TRIES - (my?.tries.length ?? 0),
          points: my?.points ?? 0,
          label: my?.correct ? (anime?.title ?? null) : null,
        }
      : null,
    guessedTeamIds: Object.keys(s.answers).filter((t) => s.answers[t].correct),
    reveal: revealed && anime ? { title: anime.title, character: r.character, cover: anime.cover, results } : null,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
