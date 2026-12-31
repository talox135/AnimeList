// Souboj týmů o nejčastější odpovědi a Kolo štěstí.
import type { Anime } from "../../shared/anime";
import { WHEEL, type FeudView, type WheelView } from "../../shared/protocol";
import { normalize, similarity } from "../../shared/text";
import { aliasesOf, byPopularity, dataset, fresh, isSameFranchise, namesOf, titlesOf, used as markUsed, wasUsed } from "../data";
import { GENRES, TAGS, shortStudio } from "./krillion";
import { advance, clampInt, cleanText, core, give, onTurn, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule } from "./partykit";

// ---------- Rodinný souboj ----------

interface Slot {
  label: string;
  names: string[];
  points: number;
  by: number | null;
}
export interface FeudState extends Core {
  kind: "feud";
  sides: [string[], string[]];
  side: 0 | 1;
  first: 0 | 1;
  at: [number, number];
  text: string;
  board: Slot[];
  used: string[];
  strikes: number;
  pot: number;
  sideScore: [number, number];
  last: FeudView["last"];
}

/** Body rozdělí podle skutečné oblíbenosti tak, aby daly dohromady zhruba 100. */
function slots(rows: { label: string; names: string[]; weight: number }[]): Slot[] {
  const top = rows.slice(0, 6);
  const w = top.map((r) => Math.sqrt(r.weight));
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return top.map((r, i) => ({ label: r.label, names: r.names, points: Math.max(4, Math.round((w[i] / sum) * 100)), by: null }));
}

function survey(used: string[]): { text: string; board: Slot[] } {
  const pop = byPopularity();
  const animeRows = (ok: (a: Anime) => boolean) => {
    const out: Anime[] = [];
    for (const a of pop) if (ok(a) && !out.some((b) => isSameFranchise(a, b))) out.push(a);
    return out.map((a) => ({ label: a.title, names: dataset.anime.filter((b) => isSameFranchise(a, b)).flatMap(aliasesOf), weight: a.popularity }));
  };
  // Zadání jdou od těch, která parta ještě neměla. Postavy i anime se střídají zhruba napůl.
  const people = fresh(pop.slice(0, 60), (a) => `f:Most popular characters from ${a.title}`);
  for (let i = 0; i < 80; i++) {
    let text = "";
    let rows: { label: string; names: string[]; weight: number }[] = [];
    if (Math.random() < 0.55) {
      const a = people[i % people.length];
      text = `Most popular characters from ${a.title}`;
      rows = [...a.characters]
        .sort((x, y) => y.favourites - x.favourites)
        .map((c) => ({ label: c.name, names: namesOf(c), weight: c.favourites }));
    } else {
      const kind = Math.floor(Math.random() * 3);
      if (kind === 0) {
        const st = shuffle([...new Set(pop.slice(0, 80).flatMap((a) => a.studios))])[0];
        text = `Most popular anime by ${shortStudio(st)}`;
        rows = animeRows((a) => a.studios.includes(st));
      } else if (kind === 1) {
        const g = fresh(GENRES, (x) => `f:Most popular ${x} anime`)[i % GENRES.length];
        text = `Most popular ${g} anime`;
        rows = animeRows((a) => a.genres.includes(g));
      } else {
        const all = Object.keys(TAGS);
        const t = fresh(all, (x) => `f:Most popular anime ${TAGS[x]}`)[i % all.length];
        text = `Most popular anime ${TAGS[t]}`;
        rows = animeRows((a) => a.tags.includes(t));
      }
    }
    if (rows.length >= 5 && !used.includes(text) && (i > 40 || !wasUsed(`f:${text}`))) {
      used.push(text);
      markUsed(`f:${text}`);
      return { text, board: slots(rows) };
    }
  }
  return { text: "Most popular anime of all", board: slots(animeRows(() => true)) };
}

export function startFeud(o: Record<string, unknown>, active: string[], now: number): FeudState | { error: string } {
  if (active.length < 2) return { error: "Na souboj musíte být aspoň 2." };
  const p = shuffle(active);
  const half = Math.ceil(p.length / 2);
  const used: string[] = [];
  const s: FeudState = {
    ...core(p, clampInt(o.rounds, 2, 14, 8)),
    kind: "feud",
    sides: [p.slice(0, half), p.slice(half)],
    side: 0,
    first: 0,
    at: [0, 0],
    ...survey(used),
    used,
    strikes: 0,
    pot: 0,
    sideScore: [0, 0],
    last: null,
  };
  setStage(s, "play", 45_000, now);
  return s;
}

function feudTurn(s: FeudState, ctx: { active: string[] }): string {
  const team = s.sides[s.side];
  for (let i = 0; i < team.length; i++) {
    const p = team[(s.at[s.side] + i) % team.length];
    if (ctx.active.includes(p)) return p;
  }
  return team[s.at[s.side] % team.length];
}

function feudEnd(s: FeudState, winner: 0 | 1, now: number) {
  s.lastPoints = {};
  s.sideScore[winner] += s.pot;
  for (const p of s.sides[winner]) give(s, p, s.pot * 5);
  setStage(s, "reveal", null, now);
}

function feudMiss(s: FeudState, ctx: PartyCtx) {
  if (s.stage === "steal") return feudEnd(s, s.first, ctx.now);
  s.strikes += 1;
  if (s.strikes >= 3) {
    s.side = s.side === 0 ? 1 : 0;
    setStage(s, "steal", 55_000, ctx.now);
  } else setStage(s, "play", 45_000, ctx.now);
}

export const feud: PartyModule<FeudState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    return feud.skip(s, ctx);
  },
  act(s, pid, m, ctx) {
    if (m.a !== "say" || (s.stage !== "play" && s.stage !== "steal")) return false;
    // Při kradení může odpovědět kdokoli z týmu, jinak jen ten na řadě.
    if (s.stage === "steal" ? !s.sides[s.side].includes(pid) : pid !== feudTurn(s, ctx)) return false;
    const text = cleanText(m.v);
    const q = normalize(text);
    if (!q) return false;
    let best: { i: number; v: number } | null = null;
    s.board.forEach((b, i) => {
      for (const n of b.names) {
        const v = normalize(n) === q ? 1 : similarity(n, text);
        if (v >= 0.8 && (!best || v > best.v)) best = { i, v };
      }
    });
    const hit = best as { i: number; v: number } | null;
    if (hit && s.board[hit.i].by !== null) return "Tohle už na tabuli je.";
    s.last = { pid, text, ok: !!hit };
    s.at[s.side] += 1;
    if (!hit) {
      feudMiss(s, ctx);
      return true;
    }
    s.board[hit.i].by = s.side;
    s.pot += s.board[hit.i].points;
    if (s.stage === "steal") feudEnd(s, s.side, ctx.now);
    else if (s.board.every((b) => b.by !== null)) feudEnd(s, s.side, ctx.now);
    else setStage(s, "play", 45_000, ctx.now);
    return true;
  },
  skip(s, ctx) {
    if (s.stage !== "play" && s.stage !== "steal") return false;
    s.last = null;
    s.at[s.side] += 1;
    feudMiss(s, ctx);
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal") return;
    const old = s.players;
    if (!advance(s, ctx, 2)) return;
    for (const p of s.players) if (!old.includes(p)) (s.sides[0].length <= s.sides[1].length ? s.sides[0] : s.sides[1]).push(p);
    s.players = [...s.sides[0], ...s.sides[1]];
    Object.assign(s, survey(s.used));
    s.first = s.first === 0 ? 1 : 0;
    s.side = s.first;
    s.strikes = 0;
    s.pot = 0;
    s.last = null;
    setStage(s, "play", 45_000, ctx.now);
  },
  view(s, ctx): FeudView {
    const all = s.stage === "reveal" || s.stage === "final";
    return {
      ...viewBase<"feud", FeudView["stage"]>(s, ctx),
      text: s.text,
      board: s.board.map((b) => (all || b.by !== null ? { label: b.label, points: b.points, by: b.by } : null)),
      sides: s.sides,
      side: s.side,
      turn: feudTurn(s, ctx),
      strikes: s.strikes,
      pot: s.pot,
      sideScore: s.sideScore,
      last: s.last,
    };
  },
};

// ---------- Kolo štěstí ----------

const SPIN_MS = 4200;
export interface WheelState extends Core {
  kind: "wheel";
  puzzles: { text: string; alts: string[]; hint: string }[];
  used: string[];
  at: number;
  spin: WheelView["spin"];
  value: number;
  money: Record<string, number>;
  said: string | null;
}

const plain = (ch: string) => ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const isLetter = (ch: string) => /[A-Z]/.test(plain(ch));

export function startWheel(o: Record<string, unknown>, active: string[], now: number): WheelState | { error: string } {
  if (active.length < 2) return { error: "Na Kolo štěstí musíte být aspoň 2." };
  const pop = byPopularity().slice(0, 80);
  const titles = pop.filter((a) => a.title.length >= 7 && a.title.length <= 34).map((a) => ({ text: a.title, alts: titlesOf(a), hint: "Anime title" }));
  const people = pop.slice(0, 70).flatMap((a) =>
    [...a.characters]
      .sort((x, y) => y.favourites - x.favourites)
      .slice(0, 4)
      .filter((c) => c.name.length >= 6)
      .map((c) => ({ text: c.name, alts: namesOf(c), hint: `Character from ${a.title}` })),
  );
  const s: WheelState = {
    ...core(shuffle(active), clampInt(o.rounds, 1, 12, 6)),
    kind: "wheel",
    puzzles: shuffle([...fresh(titles, (p) => `p:${p.text}`).slice(0, 9), ...fresh(people, (p) => `p:${p.text}`).slice(0, 5)]),
    used: [],
    at: 0,
    spin: null,
    value: 0,
    money: Object.fromEntries(active.map((p) => [p, 0])),
    said: null,
  };
  markUsed(`p:${puzzleOf(s).text}`);
  setStage(s, "spin", 45_000, now);
  return s;
}

const puzzleOf = (s: WheelState) => s.puzzles[s.index % s.puzzles.length];

function wheelPass(s: WheelState, ctx: PartyCtx, said: string) {
  s.said = said;
  s.at = s.players.indexOf(onTurn(s, s.at, ctx)) + 1;
  s.spin = null;
  setStage(s, "spin", 45_000, ctx.now);
}

function wheelWin(s: WheelState, pid: string, now: number) {
  s.lastPoints = {};
  give(s, pid, Math.max(300, Math.min(1800, s.money[pid] ?? 0)));
  s.said = null;
  setStage(s, "reveal", null, now);
}

export const wheel: PartyModule<WheelState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    // Kolo dotočilo na bankrot nebo „další hráč“.
    if (s.stage === "letter" && s.value <= 0) {
      const p = onTurn(s, s.at, ctx);
      if (s.value === 0) s.money[p] = 0;
      wheelPass(s, ctx, s.value === 0 ? "bankrot" : "ztrácí tah");
      return true;
    }
    if (s.stage !== "spin" && s.stage !== "letter") return false;
    wheelPass(s, ctx, "nestíhá");
    return true;
  },
  act(s, pid, m, ctx) {
    if (pid !== onTurn(s, s.at, ctx) || (s.stage !== "spin" && s.stage !== "letter")) return false;
    if (m.a === "spin") {
      if (s.stage !== "spin") return false;
      const seg = Math.floor(Math.random() * WHEEL.length);
      s.spin = { n: (s.spin?.n ?? 0) + 1 + s.at * 100 + s.index * 10_000, seg, at: ctx.now };
      s.value = WHEEL[seg];
      s.said = null;
      setStage(s, "letter", s.value > 0 ? SPIN_MS + 45_000 : SPIN_MS, ctx.now);
      return true;
    }
    if (m.a === "letter") {
      const l = plain(String(m.v ?? "")).slice(0, 1);
      if (s.stage !== "letter" || s.value <= 0 || !/[A-Z]/.test(l) || s.used.includes(l) || !s.spin || ctx.now < s.spin.at + SPIN_MS - 400) return false;
      s.used.push(l);
      const n = [...puzzleOf(s).text].filter((ch) => plain(ch) === l).length;
      if (!n) wheelPass(s, ctx, `${l} tam není`);
      else {
        s.money[pid] = (s.money[pid] ?? 0) + n * s.value;
        s.said = `${n}× ${l}`;
        if ([...puzzleOf(s).text].every((ch) => !isLetter(ch) || s.used.includes(plain(ch)))) wheelWin(s, pid, ctx.now);
        else setStage(s, "spin", 45_000, ctx.now);
      }
      return true;
    }
    if (m.a === "solve") {
      if (s.stage !== "spin") return false;
      const t = cleanText(m.v, 80);
      const p = puzzleOf(s);
      if (!normalize(t)) return false;
      if ([p.text, ...p.alts].some((x) => normalize(x) === normalize(t) || similarity(x, t) >= 0.88)) wheelWin(s, pid, ctx.now);
      else wheelPass(s, ctx, `„${t}“ to není`);
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    // Master ukáže tajenku, bod nedostane nikdo.
    if (s.stage !== "spin" && s.stage !== "letter") return false;
    s.lastPoints = {};
    s.said = null;
    setStage(s, "reveal", null, ctx.now);
    return true;
  },
  next(s, ctx) {
    if (s.stage !== "reveal" || !advance(s, ctx, 2)) return;
    s.used = [];
    s.at = s.index;
    markUsed(`p:${puzzleOf(s).text}`);
    s.spin = null;
    s.money = Object.fromEntries(s.players.map((p) => [p, 0]));
    s.said = null;
    setStage(s, "spin", 45_000, ctx.now);
  },
  view(s, ctx): WheelView {
    const p = puzzleOf(s);
    const all = s.stage === "reveal" || s.stage === "final";
    return {
      ...viewBase<"wheel", WheelView["stage"]>(s, ctx),
      hint: p.hint,
      puzzle: [...p.text].map((ch) => (all || !isLetter(ch) || s.used.includes(plain(ch)) ? ch : "_")).join(""),
      used: s.used,
      turn: onTurn(s, s.at, ctx),
      spin: s.spin,
      value: s.value,
      money: s.money,
      said: s.said,
    };
  },
};
