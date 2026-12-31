// Kreslení: jeden kreslí na telefonu, ostatní to vidí živě a píšou, co to je.
import type { DrawView, Stroke } from "../../shared/protocol";
import { normalize, similarity } from "../../shared/text";
import { THINGS } from "../content";
import { byPopularity, fresh, namesOf, aliasesOf, used as markUsed } from "../data";
import { advance, clampInt, cleanText, core, give, here, onTurn, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule, turnCount } from "./partykit";

interface Word {
  text: string;
  alts: string[];
}
export interface DrawState extends Core {
  kind: "draw";
  seconds: number;
  drawer: string;
  choices: Word[];
  word: Word | null;
  guessed: string[];
  chat: DrawView["chat"];
  strokes: Stroke[];
  used: string[];
  hinted?: boolean;
}

function words(used: string[]): Word[] {
  const known = byPopularity().slice(0, 95);
  const things = THINGS.map(([text, ...alts]) => ({ text, alts }));
  const titles = known.filter((a) => a.title.length <= 30).map((a) => ({ text: a.title, alts: aliasesOf(a) }));
  const people = known.slice(0, 40).flatMap((a) =>
    a.characters
      .filter((c) => c.role === "MAIN")
      .sort((x, y) => y.favourites - x.favourites)
      .slice(0, 1)
      .map((c) => ({ text: c.name, alts: namesOf(c) })),
  );
  const next = (l: Word[]) => {
    const f = fresh(l, (w) => `w:${w.text}`);
    const w = f.find((x) => !used.includes(x.text)) ?? f[0];
    markUsed(`w:${w.text}`);
    return w;
  };
  return [next(things), next(titles), next(people)];
}

export function start(o: Record<string, unknown>, active: string[], now: number): DrawState | { error: string } {
  if (active.length < 2) return { error: "Na kreslení musíte být aspoň 2." };
  const s: DrawState = {
    ...core(shuffle(active), turnCount(o.turns, active.length)),
    kind: "draw",
    seconds: clampInt(o.seconds, 30, 180, 80),
    drawer: "",
    choices: [],
    word: null,
    guessed: [],
    chat: [],
    strokes: [],
    used: [],
  };
  begin(s, { now, active });
  return s;
}

function begin(s: DrawState, ctx: PartyCtx) {
  s.drawer = onTurn(s, s.index, ctx);
  s.choices = words(s.used);
  s.word = null;
  s.guessed = [];
  s.chat = [];
  s.strokes = [];
  setStage(s, "pick", 25_000, ctx.now);
}

function choose(s: DrawState, i: number, now: number) {
  s.word = s.choices[i] ?? s.choices[0];
  s.used.push(s.word.text);
  s.lastPoints = {};
  s.hinted = false;
  setStage(s, "play", s.seconds * 1000, now);
}

function settle(s: DrawState, ctx: PartyCtx) {
  if (s.stage !== "play") return;
  const need = here(s, ctx).filter((p) => p !== s.drawer);
  if (need.length && need.every((p) => s.guessed.includes(p))) setStage(s, "reveal", null, ctx.now);
}

/** Tajenka: po polovině času ukáže první písmena slov. */
function mask(s: DrawState, now: number): string {
  if (!s.word) return "";
  const half = s.stage === "play" && s.deadline !== null && now >= s.deadline - s.durationMs / 2;
  return s.word.text.replace(/\S+/g, (w) => [...w].map((ch, i) => (/[\p{L}\p{N}]/u.test(ch) ? (half && i === 0 ? ch : "_") : ch)).join(""));
}

/** Přidá tah. Vrací false, když hráč zrovna nekreslí. */
export function ink(s: DrawState, pid: string, raw: { s?: Stroke; end?: boolean; op?: string }): { s?: Stroke; join?: boolean; all?: Stroke[] } | null {
  if (raw.op === "all") return { all: s.strokes };
  if (s.stage !== "play" || pid !== s.drawer) return null;
  if (raw.op === "undo") s.strokes.pop();
  else if (raw.op === "clear") s.strokes = [];
  else if (raw.s && Array.isArray(raw.s.p)) {
    const st: Stroke = { c: clampInt(raw.s.c, 0, 7, 0), w: clampInt(raw.s.w, 2, 60, 8), p: raw.s.p.slice(0, 400).map((n) => clampInt(n, 0, 1000, 0)) };
    const total = s.strokes.reduce((n, x) => n + x.p.length, 0);
    if (total > 40_000) return null;
    const join = !raw.end && open.get(s) === true;
    if (join && s.strokes.length) s.strokes[s.strokes.length - 1].p.push(...st.p);
    else s.strokes.push(st);
    open.set(s, true);
    return { s: st, join };
  } else if (raw.end) {
    open.set(s, false);
    return {};
  } else return null;
  open.set(s, false);
  return { all: s.strokes };
}
/** Drží kreslíř zrovna prst na plátně? (Nemusí přežít restart, jen se začne nový tah.) */
const open = new WeakMap<DrawState, boolean>();

export const mod: PartyModule<DrawState> = {
  // V polovině času se všem rozešle tajenka s prvními písmeny.
  deadline: (s) => (s.stage === "play" && !s.hinted && s.deadline !== null ? s.deadline - s.durationMs / 2 : s.deadline),
  onDeadline(s, ctx) {
    if (s.stage === "play" && !s.hinted && s.deadline !== null && ctx.now >= s.deadline - s.durationMs / 2) {
      s.hinted = true;
      return true;
    }
    if (s.deadline === null || ctx.now < s.deadline) return false;
    if (s.stage === "pick") choose(s, 0, ctx.now);
    else if (s.stage === "play") setStage(s, "reveal", null, ctx.now);
    else return false;
    return true;
  },
  act(s, pid, m, ctx) {
    if (m.a === "pick") {
      if (s.stage !== "pick" || pid !== s.drawer) return false;
      choose(s, clampInt(m.id, 0, 2, 0), ctx.now);
      return true;
    }
    if (m.a === "guess") {
      if (s.stage !== "play" || pid === s.drawer || !s.players.includes(pid) || s.guessed.includes(pid) || !s.word) return false;
      const text = cleanText(m.v);
      const q = normalize(text);
      if (!q) return false;
      const ok = [s.word.text, ...s.word.alts].some((w) => normalize(w) === q || (q.length >= 4 && similarity(w, text) >= 0.82));
      if (ok) {
        const left = Math.max(0, (s.deadline ?? ctx.now) - ctx.now) / s.durationMs;
        give(s, pid, Math.round(200 + 500 * left) + (s.guessed.length === 0 ? 100 : 0));
        give(s, s.drawer, 120);
        s.guessed.push(pid);
        settle(s, ctx);
      } else s.chat = [...s.chat.slice(-11), { pid, text }];
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage === "pick") choose(s, 0, ctx.now);
    else if (s.stage === "play") setStage(s, "reveal", null, ctx.now);
    else return false;
    return true;
  },
  next(s, ctx) {
    if (s.stage === "reveal" && advance(s, ctx, 2)) begin(s, ctx);
  },
  presence(s, ctx) {
    settle(s, ctx);
  },
  view(s, ctx): DrawView {
    const mine = ctx.viewerId === s.drawer;
    const over = s.stage === "reveal" || s.stage === "final";
    return {
      ...viewBase<"draw", DrawView["stage"]>(s, ctx),
      drawer: s.drawer,
      choices: mine && s.stage === "pick" ? s.choices.map((w) => w.text) : null,
      word: s.word && (mine || over) ? s.word.text : null,
      mask: mask(s, ctx.now),
      guessed: s.guessed,
      chat: s.chat,
    };
  },
};
