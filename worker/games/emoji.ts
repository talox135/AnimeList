import { tierOf, type Anime } from "../../shared/anime";
import { EMOJI_MAX, EMOJI_MIN, splitEmoji } from "../../shared/emoji";
import { DEFAULT_EMOJI, EMOJI_TRIES, type EmojiResult, type EmojiSettings, type EmojiView, type Tier } from "../../shared/protocol";
import emojiData from "../../data/emoji.json";
import { freshAnime as freshest, getAnime, isSameFranchise, matchText, pool as inPlay, used } from "../data";

const REROLLS = 2;
const COMPOSER_POINTS = 150; // autor dostane za každý tým, který uhodl

interface Round {
  source: "ours" | "players";
  animeId: number;
  emoji: string[]; // u "players" prázdné, dokud autor nevymyslí
  composerTeamId: string | null;
  rerolls: number;
  skipped: boolean;
}

interface TeamAnswer {
  correct: boolean;
  label: string | null;
  by: string | null;
  tries: string[];
  ms: number | null;
  points: number;
}

export interface EmojiState {
  kind: "emoji";
  settings: EmojiSettings;
  teamOrder: string[];
  composers: string[]; // pořadí týmů, které vymýšlí
  teamLists: Record<string, string[]>;
  rounds: Round[];
  usedIds: number[];
  index: number;
  stage: "compose" | "question" | "reveal" | "final";
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  shown: number; // kolik emoji je odkrytých
  answers: Record<string, TeamAnswer>;
  results: Record<string, number> | null;
  composerPoints: number;
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

const OURS: Record<string, string[]> = Object.fromEntries(
  Object.entries(emojiData as Record<string, { t: string; e: string } | string>)
    .filter(([k, v]) => k !== "_info" && typeof v === "object")
    .map(([k, v]) => [k, (v as { e: string }).e.split(/\s+/).filter(Boolean)]),
);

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

export function cleanEmojiSettings(input: Partial<EmojiSettings> | undefined): EmojiSettings {
  const i = input ?? {};
  const tiers = (Array.isArray(i.tiers) ? i.tiers : DEFAULT_EMOJI.tiers).filter((t): t is Tier => t === "known" || t === "mid" || t === "niche");
  return {
    mode: i.mode === "ours" || i.mode === "players" || i.mode === "mix" ? i.mode : DEFAULT_EMOJI.mode,
    rounds: clamp(i.rounds, 3, 20, DEFAULT_EMOJI.rounds),
    seconds: clamp(i.seconds, 15, 90, DEFAULT_EMOJI.seconds),
    composeSeconds: clamp(i.composeSeconds, 30, 120, DEFAULT_EMOJI.composeSeconds),
    tiers: tiers.length ? tiers : DEFAULT_EMOJI.tiers,
  };
}

/** Kolik našich sad je k dispozici pro dané obtížnosti (pro nastavení v lobby). */
export function emojiOursCount(tiers: Tier[]): number {
  return Object.keys(OURS).filter((id) => {
    const a = getAnime(Number(id));
    return a && tiers.includes(tierOf(a.seenBy.length));
  }).length;
}

function freshAnime(s: Pick<EmojiState, "usedIds">, a: Anime) {
  return !s.usedIds.some((id) => {
    const b = getAnime(id);
    return b && (b.id === a.id || isSameFranchise(a, b));
  });
}

function pickOurs(s: Pick<EmojiState, "usedIds" | "settings">): Anime | null {
  const pool = shuffle(Object.keys(OURS))
    .map((id) => getAnime(Number(id)))
    .filter((a): a is Anime => !!a && inPlay().includes(a) && s.settings.tiers.includes(tierOf(a.seenBy.length)));
  const next = freshest(pool);
  return next.find((a) => freshAnime(s, a)) ?? next[0] ?? null;
}

/** Anime pro tým, který vymýšlí: ideálně ho má v listu a znají ho i ostatní. */
function pickForComposer(s: Pick<EmojiState, "usedIds" | "settings" | "teamLists">, teamId: string, avoid: number[] = []): Anime | null {
  const lists = s.teamLists[teamId] ?? [];
  const ok = (a: Anime) => !avoid.includes(a.id) && freshAnime(s, a);
  const all = freshest(inPlay());
  const inTier = (a: Anime) => s.settings.tiers.includes(tierOf(a.seenBy.length));
  const theirs = (a: Anime) => !lists.length || a.seenBy.some((p) => lists.includes(p));
  const othersKnow = (a: Anime) => a.seenBy.some((p) => !lists.includes(p)) || a.seenBy.length >= 2;
  return (
    all.find((a) => ok(a) && inTier(a) && theirs(a) && othersKnow(a)) ??
    all.find((a) => ok(a) && theirs(a) && othersKnow(a)) ??
    all.find((a) => ok(a) && a.seenBy.length >= 2) ??
    all.find(ok) ??
    null
  );
}

function buildRound(s: EmojiState, i: number): Round | null {
  const mode = s.settings.mode;
  const wantPlayers = mode === "players" || (mode === "mix" && i % 2 === 1);
  if (wantPlayers && s.composers.length) {
    const composerTeamId = s.composers[Math.floor(i / (mode === "mix" ? 2 : 1)) % s.composers.length];
    const a = pickForComposer(s, composerTeamId);
    if (a) return { source: "players", animeId: a.id, emoji: [], composerTeamId, rerolls: 0, skipped: false };
  }
  const a = pickOurs(s);
  if (!a) return null;
  return { source: "ours", animeId: a.id, emoji: OURS[a.id], composerTeamId: null, rerolls: 0, skipped: false };
}

function beginRound(s: EmojiState, now: number) {
  const r = s.rounds[s.index];
  s.answers = {};
  s.results = null;
  s.composerPoints = 0;
  s.lastPoints = null;
  s.remainingMs = null;
  if (r.source === "players" && !r.emoji.length) {
    s.stage = "compose";
    s.durationMs = s.settings.composeSeconds * 1000;
    s.shown = 0;
  } else {
    s.stage = "question";
    s.durationMs = s.settings.seconds * 1000;
    s.shown = r.source === "ours" ? Math.min(EMOJI_MIN, r.emoji.length) : r.emoji.length;
  }
  s.deadline = now + s.durationMs;
}

export function startEmoji(
  settings: EmojiSettings,
  teamIds: string[],
  teamLists: Record<string, string[]>,
  now: number,
): EmojiState | { error: string } {
  if (!teamIds.length) return { error: "Nejsou žádné týmy." };
  if (settings.mode === "players" && teamIds.length < 2) return { error: "Na vymýšlení emoji potřebujete aspoň 2 týmy." };
  const s: EmojiState = {
    kind: "emoji",
    settings: teamIds.length < 2 && settings.mode === "mix" ? { ...settings, mode: "ours" } : settings,
    teamOrder: teamIds,
    composers: teamIds.length >= 2 ? shuffle(teamIds) : [],
    teamLists,
    rounds: [],
    usedIds: [],
    index: 0,
    stage: "question",
    durationMs: 0,
    deadline: null,
    remainingMs: null,
    shown: 0,
    answers: {},
    results: null,
    composerPoints: 0,
    lastPoints: null,
    gameScores: {},
  };
  for (let i = 0; i < settings.rounds; i++) {
    const r = buildRound(s, i);
    if (!r) break;
    s.rounds.push(r);
    s.usedIds.push(r.animeId);
    used(r.animeId);
  }
  if (!s.rounds.length) return { error: "Pro zvolenou obtížnost nemáme žádné emoji sady." };
  beginRound(s, now);
  return s;
}

// ---------- Čas a postupné odkrývání ----------

/** Kdy se má odkrýt další emoji (jen u našich sad, rozdělí čas na třetiny). */
function nextEmojiAt(s: EmojiState): number | null {
  const r = s.rounds[s.index];
  if (s.stage !== "question" || s.deadline === null || r.source !== "ours" || s.shown >= r.emoji.length) return null;
  const start = s.deadline - s.durationMs;
  const steps = r.emoji.length - EMOJI_MIN + 1; // 5 emoji = 3 úseky
  return start + Math.round((s.durationMs / steps) * (s.shown - EMOJI_MIN + 1));
}

export function emojiDeadline(s: EmojiState): number | null {
  if (s.stage !== "question" && s.stage !== "compose") return null;
  const n = nextEmojiAt(s);
  return n !== null && s.deadline !== null ? Math.min(n, s.deadline) : s.deadline;
}

export function emojiOnDeadline(s: EmojiState, now: number): "reveal" | "changed" | null {
  if (s.deadline === null) return null;
  if (now >= s.deadline) return "reveal";
  let changed = false;
  for (let n = nextEmojiAt(s); n !== null && now >= n; n = nextEmojiAt(s)) {
    s.shown += 1;
    changed = true;
  }
  return changed ? "changed" : null;
}

export function emojiPause(s: EmojiState, now: number) {
  if ((s.stage === "question" || s.stage === "compose") && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
  }
}

export function emojiResume(s: EmojiState, now: number) {
  if ((s.stage === "question" || s.stage === "compose") && s.deadline === null) {
    s.deadline = now + (s.remainingMs ?? s.durationMs);
    s.remainingMs = null;
  }
}

export function emojiAddTime(s: EmojiState, seconds: number, now: number) {
  if (s.stage !== "question" && s.stage !== "compose") return;
  const ms = Math.max(1, Math.min(120, seconds)) * 1000;
  s.durationMs += ms; // začátek kola zůstane, odkrývání emoji se jen roztáhne
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

// ---------- Vymýšlení (hráči) ----------

/** Tým, který vymýšlí, pošle svoje emoji. Vrací chybovou hlášku, nebo null. */
export function emojiCompose(s: EmojiState, teamId: string, text: string, now: number): string | null {
  const r = s.rounds[s.index];
  if (s.stage !== "compose" || r.composerTeamId !== teamId) return "Teď nevymýšlíš.";
  const parts = splitEmoji(String(text ?? "").slice(0, 200));
  if (parts === null) return "Jen emoji, žádná písmena ani čísla.";
  if (parts.length < EMOJI_MIN) return `Dej aspoň ${EMOJI_MIN} emoji.`;
  if (parts.length > EMOJI_MAX) return `Maximálně ${EMOJI_MAX} emoji.`;
  r.emoji = parts;
  s.stage = "question";
  s.durationMs = s.settings.seconds * 1000;
  s.deadline = now + s.durationMs;
  s.remainingMs = null;
  s.shown = parts.length;
  return null;
}

export function emojiReroll(s: EmojiState, teamId: string): boolean {
  const r = s.rounds[s.index];
  if (s.stage !== "compose" || r.composerTeamId !== teamId || r.rerolls >= REROLLS) return false;
  const a = pickForComposer(s, teamId, [r.animeId]);
  if (!a) return false;
  s.usedIds = s.usedIds.filter((id) => id !== r.animeId);
  r.animeId = a.id;
  r.rerolls += 1;
  s.usedIds.push(a.id);
  used(a.id);
  return true;
}

// ---------- Hádání ----------

function guessers(s: EmojiState, activeTeamIds: string[]) {
  const c = s.rounds[s.index].composerTeamId;
  return activeTeamIds.filter((t) => t !== c);
}

/** Tip týmu. Vrací true, když se stav změnil. */
export function emojiAnswer(s: EmojiState, teamId: string, playerId: string, msg: { animeId?: number; text?: string }, now: number): boolean {
  const r = s.rounds[s.index];
  if (s.stage !== "question" || s.deadline === null || now > s.deadline) return false;
  if (teamId === r.composerTeamId) return false;
  const ans = (s.answers[teamId] ??= { correct: false, label: null, by: null, tries: [], ms: null, points: 0 });
  if (ans.correct || ans.tries.length >= EMOJI_TRIES) return false;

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
  const correct = getAnime(r.animeId)!;
  if (picked && (picked.id === correct.id || isSameFranchise(picked, correct))) {
    const left = Math.max(0, s.deadline - now);
    ans.correct = true;
    ans.label = correct.title;
    ans.by = playerId;
    ans.ms = s.durationMs - left;
    ans.points = Math.round(300 + 700 * (left / s.durationMs));
  } else if (!ans.tries.includes(label)) {
    ans.tries.push(label);
  } else return false;
  return true;
}

export function emojiAllDone(s: EmojiState, activeTeamIds: string[]): boolean {
  if (s.stage !== "question") return false;
  const g = guessers(s, activeTeamIds);
  return g.length > 0 && g.every((t) => s.answers[t]?.correct || (s.answers[t]?.tries.length ?? 0) >= EMOJI_TRIES);
}

export function emojiReveal(s: EmojiState): Record<string, number> {
  if (s.stage !== "question" && s.stage !== "compose") return {};
  const r = s.rounds[s.index];
  if (s.stage === "compose") r.skipped = true;
  const points: Record<string, number> = {};
  let guessed = 0;
  for (const t of s.teamOrder) {
    const a = s.answers[t];
    if (a?.correct) {
      points[t] = a.points;
      guessed += 1;
    }
  }
  if (r.composerTeamId && !r.skipped) {
    s.composerPoints = guessed * COMPOSER_POINTS;
    if (s.composerPoints) points[r.composerTeamId] = (points[r.composerTeamId] ?? 0) + s.composerPoints;
  }
  for (const [t, p] of Object.entries(points)) s.gameScores[t] = (s.gameScores[t] ?? 0) + p;
  s.results = points;
  s.lastPoints = points;
  s.stage = "reveal";
  s.shown = r.emoji.length;
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

export function emojiNext(s: EmojiState, now: number) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.rounds.length) {
    s.stage = "final";
    return;
  }
  s.index += 1;
  beginRound(s, now);
}

// ---------- Pohled pro klienta ----------

export function emojiView(s: EmojiState, opts: { myTeamId: string | null; nameOf: (id: string) => string }): EmojiView {
  const r = s.rounds[s.index];
  const anime = getAnime(r.animeId);
  const revealed = s.stage === "reveal" || s.stage === "final";
  const isComposer = !!opts.myTeamId && opts.myTeamId === r.composerTeamId;
  const my = opts.myTeamId ? s.answers[opts.myTeamId] : undefined;
  const results: EmojiResult[] = revealed
    ? s.teamOrder
        .filter((t) => t !== r.composerTeamId)
        .map((t) => {
          const a = s.answers[t];
          return {
            teamId: t,
            correct: !!a?.correct,
            label: a?.label ?? null,
            by: a?.by ? opts.nameOf(a.by) : null,
            tries: a?.tries ?? [],
            ms: a?.ms ?? null,
            points: a?.points ?? 0,
          };
        })
        .sort((x, y) => y.points - x.points)
    : [];
  return {
    kind: "emoji",
    stage: s.stage,
    index: s.index,
    total: s.rounds.length,
    source: r.source,
    composerTeamId: r.composerTeamId,
    compose:
      isComposer && s.stage === "compose" && anime
        ? { title: anime.title, cover: anime.cover, rerollsLeft: REROLLS - r.rerolls }
        : null,
    emoji: s.stage === "compose" ? [] : r.emoji.slice(0, s.shown),
    emojiTotal: r.source === "ours" ? r.emoji.length : r.emoji.length || EMOJI_MAX,
    nextEmojiAt: nextEmojiAt(s),
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    myTeamId: opts.myTeamId,
    mine:
      opts.myTeamId && !isComposer
        ? {
            correct: !!my?.correct,
            tries: my?.tries ?? [],
            triesLeft: EMOJI_TRIES - (my?.tries.length ?? 0),
            points: my?.points ?? 0,
            label: my?.correct ? my.label : null,
          }
        : null,
    guessedTeamIds: Object.keys(s.answers).filter((t) => s.answers[t].correct),
    doneTeamIds: Object.keys(s.answers).filter((t) => s.answers[t].correct || s.answers[t].tries.length >= EMOJI_TRIES),
    reveal:
      revealed && anime
        ? { title: anime.title, cover: anime.cover, skipped: r.skipped, results, composerPoints: s.composerPoints }
        : null,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
