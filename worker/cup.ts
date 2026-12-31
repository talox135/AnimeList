// Turnaj týmů: série her, které vybírá bedna. Los dělá server, takže se na všech zařízeních točí totéž.
// Hry mají každá jiné skóre, proto se do turnaje počítá jen to, kdo hru vyhrál (nebo umístění).
import { CUP_MAX, CUP_POINTS, type CupDraw, type CupScoring, type CupView, type GameKind, type Team } from "../shared/protocol";

interface Side {
  id: string;
  members: string[];
}

export interface CupState {
  games: GameKind[]; // co je v bedně
  total: number; // kolik her se hraje, 0 = bez konce
  scoring: CupScoring;
  no: number; // kolikrát už se točilo
  draw: CupDraw | null;
  /** Právě hraná hra, skóre hráčů před ní a kdo za koho hraje. */
  now: { game: GameKind; base: Record<string, number>; teams: Side[] } | null;
  /** place = pořadí týmu ve hře od nuly. Kdo nic nezískal, tam není. */
  played: { game: GameKind; place: Record<string, number> }[];
}

export const cupDone = (c: CupState) => c.total > 0 && c.played.length >= c.total;
export const cupRunning = (c: CupState | undefined) => !!c && !cupDone(c);

/** Nový turnaj, nebo změna bedny u rozehraného (odehrané hry zůstanou). */
export function cupSet(old: CupState | undefined, m: { games: unknown; total: unknown; scoring?: unknown }, valid: (k: unknown) => boolean): CupState | null {
  const games = [...new Set(Array.isArray(m.games) ? m.games : [])].filter(valid) as GameKind[];
  if (!games.length) return null;
  const n = Math.round(Number(m.total));
  const total = Number.isFinite(n) ? Math.max(0, Math.min(CUP_MAX, n)) : 10;
  const scoring: CupScoring = m.scoring === "place" ? "place" : "win";
  if (old && !cupDone(old)) return { ...old, games, total, scoring, draw: null };
  return { games, total, scoring, no: 0, draw: null, now: null, played: [] };
}

/**
 * Roztočí bednu. `can` = hry, na které je teď dost lidí. Je to čistá náhoda, takže se hra klidně může opakovat.
 * Jen „točit znovu“ nepadne na tu, kterou parta právě odmítla.
 */
export function cupDraw(c: CupState, can: unknown, now: number, random = Math.random): string | null {
  if (cupDone(c)) return "Turnaj už skončil.";
  const ok = Array.isArray(can) ? c.games.filter((g) => can.includes(g)) : c.games;
  if (!ok.length) return "Na žádnou hru z bedny vás teď není dost. Přidej do ní další.";
  const other = c.draw ? ok.filter((g) => g !== c.draw!.game) : ok;
  const pick = other.length ? other : ok;
  c.no++;
  c.draw = { no: c.no, game: pick[Math.floor(random() * pick.length)], at: now };
  return null;
}

/** Začala vylosovaná hra: od teď se počítá, kdo kolik získá. */
export function cupStart(c: CupState, game: GameKind, scores: Record<string, number>, teams: Team[], online: Set<string>) {
  if (c.draw?.game !== game || cupDone(c)) {
    c.now = null;
    return;
  }
  // Kdo je odpojený, nesmí svému týmu kazit průměr.
  const sides = teams.map((t) => {
    const on = t.memberIds.filter((id) => online.has(id));
    return { id: t.id, members: on.length ? on : [...t.memberIds] };
  });
  c.now = { game, base: { ...scores }, teams: sides };
}

/** Hra skončila. Zrušená hra, ve které nikdo nic nezískal, se nepočítá a dá se spustit znovu. */
export function cupFinish(c: CupState, scores: Record<string, number>, finished: boolean) {
  const cur = c.now;
  c.now = null;
  if (!cur) return;
  const gain = (id: string) => (id in scores ? scores[id] - (cur.base[id] ?? 0) : 0);
  if (!finished && Object.keys(scores).every((id) => gain(id) === 0)) return;
  // Hry, kde hraje každý za sebe: počítá se průměr na člena, ať trojice nemá výhodu proti dvojici.
  const sums = cur.teams.map((t) => [t.id, t.members.reduce((n, id) => n + gain(id), 0) / Math.max(1, t.members.length)] as const);
  c.played.push({ game: cur.game, place: places(sums) });
  c.draw = null;
}

/** Pořadí podle zisku. Stejný zisk = stejné místo, další je hned o jedno za ním. Kdo nic nezískal, pořadí nemá. */
export function places(sums: (readonly [string, number])[]): Record<string, number> {
  const steps = [...new Set(sums.map(([, g]) => Math.round(g)).filter((g) => g > 0))].sort((a, b) => b - a);
  return Object.fromEntries(sums.filter(([, g]) => Math.round(g) > 0).map(([id, g]) => [id, steps.indexOf(Math.round(g))]));
}

export function cupView(c: CupState, teamIds: string[]): CupView {
  const byPlace = (p: number | undefined) => (p === undefined ? 0 : CUP_POINTS[Math.min(p, CUP_POINTS.length - 1)]);
  const points = (p: number | undefined) => (c.scoring === "place" ? byPlace(p) : p === 0 ? 1 : 0);
  const last = c.played.at(-1);
  const all = teamIds.map((id) => ({
    teamId: id,
    pts: c.played.reduce((n, p) => n + points(p.place[id]), 0),
    wins: c.played.filter((p) => p.place[id] === 0).length,
    last: points(last?.place[id]),
    // Při shodě bodů rozhoduje, jak si tým vedl v ostatních hrách.
    tie: c.played.reduce((n, p) => n + byPlace(p.place[id]), 0),
  }));
  all.sort((a, b) => b.pts - a.pts || b.wins - a.wins || b.tie - a.tie);
  const same = (a: (typeof all)[0], b: (typeof all)[0]) => a.pts === b.pts && a.wins === b.wins && a.tie === b.tie;
  return {
    games: c.games,
    total: c.total,
    draw: c.draw,
    playing: c.now?.game ?? null,
    done: cupDone(c),
    scoring: c.scoring,
    rows: all.map(({ tie: _, ...r }, i) => ({ ...r, place: all.findIndex((x) => same(x, all[i])) + 1 })),
    played: c.played.map((p) => ({ game: p.game, winners: teamIds.filter((id) => p.place[id] === 0) })),
  };
}
