// Kdo jsem?
// Horká židle: jeden tým hádá, ostatní vidí postavu a odpovídají ano/ne. Hádající klepne "Uhodli jsme".
// Všichni najednou: každý tým má svou postavu, vidí postavy ostatních, jen svoji ne.
//   Že někdo uhodl, potvrdí ostatní klepnutím pod jeho postavou.
import type { Anime, AnimeCharacter } from "../../shared/anime";
import { tierOf } from "../../shared/anime";
import {
  DEFAULT_WHOAMI,
  type WhoAmICard,
  type WhoAmICharacter,
  type WhoAmISettings,
  type WhoAmIStatus,
  type WhoAmIView,
} from "../../shared/protocol";
import { fresh, freshAnime, pool as inPlay, used } from "../data";

const HELPER_POINTS = 100; // horká židle: ostatní za úspěšné napovídání
const FIRST_BONUS = 200; // všichni najednou: kdo uhodne první

interface Pick {
  animeId: number;
  char: WhoAmICharacter;
}

interface Slot {
  teamId: string;
  pick: Pick;
  status: WhoAmIStatus;
  leftMs: number; // kolik času zbývalo při uhodnutí
  order: number | null;
  revoked: boolean; // master neuznal
}

export interface WhoAmIState {
  kind: "whoami";
  settings: WhoAmISettings;
  teamOrder: string[]; // týmy na začátku hry
  teamLists: Record<string, string[]>; // tým -> jména v anime listech jeho členů
  index: number;
  total: number;
  stage: "playing" | "reveal" | "final";
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  slots: Slot[]; // horká židle: 1 slot, všichni: slot pro každý tým
  usedChars: number[];
  usedAnime: number[];
  breakdown: Record<string, number> | null;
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

export function cleanWhoAmISettings(input: Partial<WhoAmISettings> | undefined): WhoAmISettings {
  const s = { ...DEFAULT_WHOAMI, ...(input ?? {}) };
  const tiers = (Array.isArray(s.tiers) ? s.tiers : DEFAULT_WHOAMI.tiers).filter((t) => ["known", "mid", "niche"].includes(t));
  return {
    mode: s.mode === "all" ? "all" : "hotseat",
    tiers: tiers.length ? tiers : ["known", "mid"],
    roles: s.roles === "any" ? "any" : "main",
    seconds: Math.max(30, Math.min(900, Math.round(Number(s.seconds) || 120))),
    turns: Math.max(0, Math.min(10, Math.round(Number(s.turns) || 0))),
    fitToGuesser: s.fitToGuesser !== false,
  };
}

function candidates(a: Anime, roles: "main" | "any"): AnimeCharacter[] {
  const main = a.characters.filter((c) => c.role === "MAIN");
  if (roles === "main") return main;
  const support = a.characters
    .filter((c) => c.role === "SUPPORTING")
    .sort((x, y) => y.favourites - x.favourites)
    .slice(0, 5);
  return [...main, ...support];
}

function toPick(a: Anime, c: AnimeCharacter): Pick {
  return {
    animeId: a.id,
    char: { name: c.name, native: c.native, alt: c.full === c.name ? [] : [c.full], image: c.image, anime: a.title, animeCover: a.cover },
  };
}

/** Vybere postavu. Když víme, kdo hádá, a chce se to, bere jen anime, které hádající viděl. */
function pickCharacter(s: WhoAmIState, guesserLists: string[], avoidAnime: number[]): Pick | null {
  const base = inPlay().filter(
    (a) => s.settings.tiers.includes(tierOf(a.seenBy.length)) && candidates(a, s.settings.roles).length,
  );
  const fitted =
    s.settings.fitToGuesser && guesserLists.length ? base.filter((a) => a.seenBy.some((p) => guesserLists.includes(p))) : [];
  const pools = [fitted, base, inPlay().filter((a) => candidates(a, "any").length)];
  for (const pool of pools) {
    for (const strict of [true, false]) {
      const options = pool.filter((a) => !avoidAnime.includes(a.id) && (!strict || !s.usedAnime.includes(a.id)));
      for (const a of freshAnime(options)) {
        const chars = candidates(a, s.settings.roles).filter((c) => !s.usedChars.includes(c.id));
        if (!chars.length) continue;
        // Oblíbenější postavy mají větší šanci (jsou známější).
        const top = [...chars].sort((x, y) => y.favourites - x.favourites).slice(0, 4);
        const c = fresh(top, (x) => `c${x.id}`)[0];
        s.usedChars.push(c.id);
        s.usedAnime.push(a.id);
        used(a.id, `c${c.id}`);
        return toPick(a, c);
      }
    }
  }
  return null;
}

function startRound(s: WhoAmIState, now: number): boolean {
  s.slots = [];
  if (s.settings.mode === "hotseat") {
    const teamId = s.teamOrder[s.index % s.teamOrder.length];
    const pick = pickCharacter(s, s.teamLists[teamId] ?? [], []);
    if (!pick) return false;
    s.slots.push({ teamId, pick, status: "playing", leftMs: 0, order: null, revoked: false });
  } else {
    const avoid: number[] = [];
    for (const teamId of shuffle(s.teamOrder)) {
      const pick = pickCharacter(s, s.teamLists[teamId] ?? [], avoid);
      if (!pick) return false;
      avoid.push(pick.animeId);
      s.slots.push({ teamId, pick, status: "playing", leftMs: 0, order: null, revoked: false });
    }
    s.slots.sort((a, b) => s.teamOrder.indexOf(a.teamId) - s.teamOrder.indexOf(b.teamId));
  }
  s.stage = "playing";
  s.deadline = now + s.durationMs;
  s.remainingMs = null;
  s.breakdown = null;
  s.lastPoints = null;
  return true;
}

export function startWhoAmI(
  settings: WhoAmISettings,
  teamIds: string[],
  teamLists: Record<string, string[]>,
  now: number,
): WhoAmIState | { error: string } {
  if (!teamIds.length) return { error: "Nejsou žádné týmy." };
  if (settings.mode === "all" && teamIds.length < 2) return { error: "Na režim všichni najednou jsou potřeba aspoň 2 týmy." };
  const s: WhoAmIState = {
    kind: "whoami",
    settings,
    teamOrder: settings.mode === "hotseat" ? shuffle(teamIds) : teamIds,
    teamLists,
    index: 0,
    total: settings.mode === "hotseat" ? teamIds.length * (settings.turns || Math.max(1, Math.round(9 / teamIds.length))) : settings.turns || 5,
    stage: "playing",
    durationMs: settings.seconds * 1000,
    deadline: null,
    remainingMs: null,
    slots: [],
    usedChars: [],
    usedAnime: [],
    breakdown: null,
    lastPoints: null,
    gameScores: {},
  };
  if (!startRound(s, now)) return { error: "Pro tohle nastavení nejsou žádné postavy." };
  return s;
}

// ---------- Průběh ----------

export function whoamiDeadline(s: WhoAmIState): number | null {
  return s.stage === "playing" ? s.deadline : null;
}

export function whoamiPause(s: WhoAmIState, now: number) {
  if (s.stage === "playing" && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
  }
}

export function whoamiResume(s: WhoAmIState, now: number) {
  if (s.stage === "playing" && s.deadline === null) {
    s.deadline = now + (s.remainingMs ?? s.durationMs);
    s.remainingMs = null;
  }
}

export function whoamiAddTime(s: WhoAmIState, seconds: number, now: number) {
  if (s.stage !== "playing") return;
  const ms = Math.max(1, Math.min(300, seconds)) * 1000;
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

/**
 * Uhodnutí.
 * Horká židle: hádající tým (nebo master) klepne "Uhodli jsme".
 * Všichni: potvrzuje někdo jiný než daný tým (nebo master).
 */
export function whoamiGuessed(
  s: WhoAmIState,
  actor: { teamId: string | null; isMaster: boolean },
  target: string | undefined,
  now: number,
): boolean {
  if (s.stage !== "playing" || s.deadline === null) return false;
  let slot: Slot | undefined;
  if (s.settings.mode === "hotseat") {
    slot = s.slots[0];
    if (!actor.isMaster && actor.teamId !== slot.teamId) return false;
  } else {
    slot = s.slots.find((x) => x.teamId === target);
    if (!slot || (!actor.isMaster && (actor.teamId === null || actor.teamId === slot.teamId))) return false;
  }
  if (slot.status !== "playing") return false;
  slot.status = "guessed";
  slot.leftMs = Math.max(0, s.deadline - now);
  slot.order = s.slots.filter((x) => x.status === "guessed").length;
  return true;
}

export function whoamiGiveUp(s: WhoAmIState, actor: { teamId: string | null; isMaster: boolean }, target: string | undefined): boolean {
  if (s.stage !== "playing") return false;
  const teamId = target ?? actor.teamId;
  const slot = s.settings.mode === "hotseat" ? s.slots[0] : s.slots.find((x) => x.teamId === teamId);
  if (!slot || slot.status !== "playing") return false;
  if (!actor.isMaster && actor.teamId !== slot.teamId) return false;
  slot.status = "gaveup";
  return true;
}

export function whoamiRoundOver(s: WhoAmIState, activeTeamIds: string[]): boolean {
  if (s.stage !== "playing") return false;
  if (s.settings.mode === "hotseat") return s.slots[0].status !== "playing";
  return s.slots.filter((x) => activeTeamIds.includes(x.teamId)).every((x) => x.status !== "playing");
}

function slotPoints(s: WhoAmIState, slot: Slot): number {
  if (slot.status !== "guessed" || slot.revoked) return 0;
  const speed = Math.max(0, Math.min(1, slot.leftMs / s.durationMs));
  let p = Math.round((300 + 700 * speed) / 10) * 10;
  if (s.settings.mode === "all" && slot.order === 1) p += FIRST_BONUS;
  return p;
}

function computeBreakdown(s: WhoAmIState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const slot of s.slots) out[slot.teamId] = (out[slot.teamId] ?? 0) + slotPoints(s, slot);
  if (s.settings.mode === "hotseat") {
    const slot = s.slots[0];
    if (slot.status === "guessed" && !slot.revoked) {
      for (const t of s.teamOrder) if (t !== slot.teamId) out[t] = (out[t] ?? 0) + HELPER_POINTS;
    }
  }
  return out;
}

export function whoamiReveal(s: WhoAmIState): Record<string, number> {
  if (s.stage !== "playing") return {};
  const points = computeBreakdown(s);
  for (const [t, p] of Object.entries(points)) s.gameScores[t] = (s.gameScores[t] ?? 0) + p;
  s.breakdown = points;
  s.lastPoints = points;
  s.stage = "reveal";
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

/** Master uzná / neuzná uhodnutí týmu. Vrací změny bodů podle týmů. */
export function whoamiAccept(s: WhoAmIState, teamId: string): Record<string, number> {
  if (s.stage !== "reveal" || !s.breakdown) return {};
  const slot = s.slots.find((x) => x.teamId === teamId);
  if (!slot) return {};
  if (slot.status === "guessed") slot.revoked = !slot.revoked;
  else {
    // Master uzná i tým, který se vzdal nebo nestihl (třeba to řekl nahlas těsně před koncem).
    slot.status = "guessed";
    slot.leftMs = 0;
    slot.order = slot.order ?? s.slots.filter((x) => x.status === "guessed").length;
    slot.revoked = false;
  }
  const before = s.breakdown;
  const after = computeBreakdown(s);
  const delta: Record<string, number> = {};
  for (const t of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[t] ?? 0) - (before[t] ?? 0);
    if (d) {
      delta[t] = d;
      s.gameScores[t] = (s.gameScores[t] ?? 0) + d;
    }
  }
  s.breakdown = after;
  s.lastPoints = after;
  return delta;
}

export function whoamiNext(s: WhoAmIState, now: number) {
  if (s.stage !== "reveal") return;
  if (s.index + 1 >= s.total) {
    s.stage = "final";
    return;
  }
  s.index += 1;
  if (!startRound(s, now)) s.stage = "final";
}

// ---------- Pohled ----------

export function whoamiView(
  s: WhoAmIState,
  opts: { myTeamId: string | null; isScreen: boolean },
): WhoAmIView {
  const revealed = s.stage !== "playing";
  const cards: WhoAmICard[] = s.slots.map((slot) => {
    // Postavu nikdy nevidí její tým (dokud se neodhalí) a TV (dívají se na ni všichni).
    const hidden = !revealed && (opts.isScreen || slot.teamId === opts.myTeamId);
    return {
      teamId: slot.teamId,
      character: hidden ? null : slot.pick.char,
      status: slot.status,
      accepted: revealed ? slot.status === "guessed" && !slot.revoked : null,
      points: revealed ? (s.breakdown?.[slot.teamId] ?? 0) : null,
      order: slot.order,
    };
  });
  return {
    kind: "whoami",
    mode: s.settings.mode,
    stage: s.stage,
    index: s.index,
    total: s.total,
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    guessingTeamId: s.settings.mode === "hotseat" ? s.slots[0]?.teamId ?? null : null,
    myTeamId: opts.myTeamId,
    cards,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
