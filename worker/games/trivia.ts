// Rychlé kvízy, kde odpovídají všichni naráz: hlášky, pravda/lež a tipování místa v žebříčku.
import type { TriviaView } from "../../shared/protocol";
import { QUOTES, TRUTHS } from "../content";
import { byPopularity, pool, take } from "../data";
import { truths } from "../questions";
import { advance, clampInt, core, give, here, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule } from "./partykit";

type Kind = TriviaView["kind"];
interface Q {
  text: string;
  sub: string | null;
  image: string | null;
  options: string[] | null;
  correct: number;
  note: string;
}
export interface TriviaState extends Core {
  kind: Kind;
  seconds: number;
  qs: Q[];
  max: number;
  answers: Record<string, { v: number; left: number }>;
}

function build(kind: Kind, n: number): Q[] {
  if (kind === "quote")
    return take(QUOTES, n, (q) => `t:${q[0]}`)
      .map(([a, right, wrong, from]) => {
        const options = shuffle([right, ...wrong]);
        return { text: a, sub: "Jak ta hláška končí?", image: null, options, correct: options.indexOf(right), note: from };
      });
  if (kind === "truth")
    // Napůl ručně psaná tvrzení, napůl dopočítaná z dat.
    return shuffle([...take(TRUTHS, Math.ceil(n / 2), (q) => `t:${q[0]}`), ...truths(Math.floor(n / 2))])
      .map(([t, ok, note]) => ({ text: t, sub: null, image: null, options: ["Pravda", "Lež"], correct: ok ? 0 : 1, note }));
  const by = Math.random() < 0.5;
  const ranked = { pop: byPopularity(), score: pool().sort((a, b) => (b.score ?? 0) - (a.score ?? 0)) };
  return take(ranked.pop.slice(0, 110), n, (a) => a.id)
    .map((a, i) => {
      const pop = i % 2 === (by ? 0 : 1);
      const place = (pop ? ranked.pop : ranked.score).indexOf(a) + 1;
      return {
        text: a.title,
        sub: pop ? `Kolikáté je v popularitě mezi našimi ${ranked.pop.length} anime?` : `Kolikáté je v hodnocení mezi našimi ${ranked.pop.length} anime?`,
        image: a.cover,
        options: null,
        correct: place,
        note: pop ? `${place}. místo podle popularity na AniListu` : `${place}. místo, na AniListu má ${a.score ?? "?"} %`,
      };
    });
}

export function start(kind: Kind, o: Record<string, unknown>, active: string[], now: number): TriviaState | { error: string } {
  const qs = build(kind, clampInt(o.rounds, 3, 30, 15));
  const s: TriviaState = { ...core([...active], qs.length), kind, seconds: clampInt(o.seconds, 8, 60, kind === "rank" ? 25 : 15), qs, max: pool().length, answers: {} };
  setStage(s, "play", s.seconds * 1000, now);
  return s;
}

function score(s: TriviaState, now: number) {
  const q = s.qs[s.index];
  s.lastPoints = {};
  for (const [p, a] of Object.entries(s.answers)) {
    if (q.options) give(s, p, a.v === q.correct ? Math.round(300 + 400 * a.left) : 0);
    else {
      const d = Math.abs(a.v - q.correct);
      give(s, p, d === 0 ? 1000 : Math.max(0, Math.round((600 - d * 14) / 10) * 10));
    }
  }
  setStage(s, "reveal", null, now);
}

const settle = (s: TriviaState, ctx: PartyCtx) => {
  const h = here(s, ctx);
  if (s.stage === "play" && h.length && h.every((p) => s.answers[p])) score(s, ctx.now);
};

export const mod: PartyModule<TriviaState> = {
  onDeadline(s, ctx) {
    if (s.stage !== "play" || s.deadline === null || ctx.now < s.deadline) return false;
    score(s, ctx.now);
    return true;
  },
  act(s, pid, m, ctx) {
    if (m.a !== "answer" || s.stage !== "play" || !s.players.includes(pid) || s.answers[pid]) return false;
    const q = s.qs[s.index];
    s.answers[pid] = { v: q.options ? clampInt(m.v, 0, q.options.length - 1, 0) : clampInt(m.v, 1, s.max, 1), left: Math.max(0, Math.min(1, ((s.deadline ?? ctx.now) - ctx.now) / s.durationMs)) };
    settle(s, ctx);
    return true;
  },
  skip(s, ctx) {
    if (s.stage !== "play") return false;
    score(s, ctx.now);
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal" || !advance(s, ctx, 1)) return;
    s.answers = {};
    setStage(s, "play", s.seconds * 1000, ctx.now);
  },
  presence: settle,
  view(s, ctx): TriviaView {
    const q = s.qs[s.index];
    const over = s.stage !== "play";
    return {
      ...viewBase<Kind, TriviaView["stage"]>(s, ctx),
      text: q.text,
      sub: q.sub,
      image: q.image,
      options: q.options,
      max: s.max,
      mine: s.answers[ctx.viewerId]?.v ?? null,
      doneIds: Object.keys(s.answers),
      answers: over ? Object.fromEntries(Object.entries(s.answers).map(([p, a]) => [p, a.v])) : null,
      correct: over ? q.correct : null,
      note: over ? q.note : null,
    };
  },
};
