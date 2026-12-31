// Jeden hráč na pódiu a balíček karet na čas:
//  forehead: kartu vidí všichni kromě něj a popisují mu ji
//  taboo:    popisuje on, nesmí říct pět zakázaných slov, hlídač ho kontroluje
//  password: popisuje jediným slovem, s každým dalším slovem hodnota karty klesá
//  deaf:     má sluchátka se šumem a z pusy předčítače odezírá rychlé otázky
//  five:     má pár vteřin na pět věcí k tématu
import type { StageView } from "../../shared/protocol";
import { DEAF, TABOO, THINGS } from "../content";
import { topics } from "../decks";
import { byPopularity, fresh, used } from "../data";
import { advance, clampInt, core, give, onTurn, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule, turnCount } from "./partykit";

type Kind = StageView["kind"];
interface Card {
  word: string;
  sub: string | null;
  bad: string[];
  answer: string | null;
}
export interface StageState extends Core {
  kind: Kind;
  seconds: number;
  performer: string;
  helper: string | null;
  deck: Card[];
  no: number;
  clue: number;
  hits: number;
  log: StageView["log"];
}

const PASSWORD_VALUE = [250, 200, 150, 100, 50];
const card = (word: string, sub: string | null = null, bad: string[] = [], answer: string | null = null): Card => ({ word, sub, bad, answer });

/** Zamíchá balíček tak, aby karty, které dnes ještě nebyly, šly první. */
const unseen = (cards: Card[]) => fresh(cards, (c) => `w:${c.word}`);

function deck(kind: Kind): Card[] {
  if (kind === "taboo") return unseen(TABOO.map(([w, bad]) => card(w, null, bad)));
  if (kind === "deaf") return unseen(DEAF.map(([q, a]) => card(q, null, [], a)));
  if (kind === "five") return unseen(topics().map((t) => card(t)));
  const known = byPopularity().slice(0, 90);
  const titles = known.filter((a) => a.title.length <= 26).map((a) => card(a.title, "anime"));
  if (kind === "password") return unseen([...unseen(titles).slice(0, 40), ...THINGS.map(([t]) => card(t))]);
  // Hlavní postavy známých anime, k tomu vedlejší, které má spousta lidí ráda.
  const people = known.slice(0, 75).flatMap((a, i) =>
    a.characters
      .filter((c) => c.role === "MAIN" || c.favourites > 4000)
      .sort((x, y) => y.favourites - x.favourites)
      .slice(0, i < 40 ? 5 : 2)
      .map((c) => card(c.name, a.title)),
  );
  return unseen(people);
}

export function start(kind: Kind, o: Record<string, unknown>, active: string[], now: number): StageState | { error: string } {
  if (active.length < 2) return { error: "Na tuhle hru musíte být aspoň 2." };
  const s: StageState = {
    ...core(shuffle(active), turnCount(o.turns, active.length, kind === "five" ? 18 : 11)),
    kind,
    seconds: clampInt(o.seconds, 10, 180, kind === "five" ? 20 : 60),
    performer: "",
    helper: null,
    deck: deck(kind),
    no: 0,
    clue: 0,
    hits: 0,
    log: [],
  };
  begin(s, { now, active });
  return s;
}

function begin(s: StageState, ctx: PartyCtx) {
  s.performer = onTurn(s, s.index, ctx);
  const h = onTurn(s, s.players.indexOf(s.performer) + 1, ctx);
  s.helper = s.kind === "taboo" || s.kind === "deaf" || s.kind === "five" ? (h === s.performer ? null : h) : null;
  s.hits = 0;
  s.log = [];
  draw(s);
  setStage(s, "ready", null, ctx.now);
}

function draw(s: StageState) {
  if (!s.deck.length) s.deck = deck(s.kind);
  s.deck.shift();
  if (!s.deck.length) s.deck = deck(s.kind);
  used(`w:${s.deck[0].word}`);
  s.no += 1;
  s.clue = 0;
}

const value = (s: StageState) => (s.kind === "password" ? PASSWORD_VALUE[s.clue] : s.kind === "forehead" ? 120 : s.kind === "deaf" ? 120 : s.kind === "five" ? 60 : 100);

function finish(s: StageState, now: number) {
  if (s.kind === "five" && s.hits >= 5) give(s, s.performer, 200);
  setStage(s, "reveal", null, now);
  s.lastPoints ??= {};
}

/** Kdo smí kartu odklepnout. */
function judge(s: StageState, pid: string, master: boolean): boolean {
  if (master && pid !== s.performer) return true;
  if (s.kind === "forehead") return pid !== s.performer;
  if (s.kind === "deaf" || s.kind === "five") return pid === s.helper;
  return pid === s.performer;
}

export const mod: PartyModule<StageState> = {
  onDeadline(s, ctx) {
    if (s.stage !== "play" || s.deadline === null || ctx.now < s.deadline) return false;
    finish(s, ctx.now);
    return true;
  },
  act(s, pid, m, ctx) {
    if (m.a === "go") {
      if (s.stage !== "ready" || (pid !== s.performer && !m.isMaster)) return false;
      s.lastPoints = {};
      // Na čele: pár vteřin na zvednutí telefonu.
      setStage(s, "play", s.seconds * 1000 + (s.kind === "forehead" ? 3000 : 0), ctx.now);
      return true;
    }
    if (s.stage !== "play" || Number(m.v) !== s.no) return false;
    const c = s.deck[0];
    if (m.a === "hit") {
      if (!judge(s, pid, m.isMaster)) return false;
      if (s.kind === "five") {
        s.hits += 1;
        s.no += 1;
        give(s, s.performer, value(s));
        if (s.hits >= 5) finish(s, ctx.now);
        return true;
      }
      const who = s.kind === "taboo" || s.kind === "password" ? String(m.id ?? "") : null;
      if (who !== null && (!s.players.includes(who) || who === s.performer)) return false;
      const v = value(s);
      give(s, s.performer, v);
      if (who) give(s, who, v);
      if (s.kind === "deaf" && s.helper) give(s, s.helper, 40);
      s.hits += 1;
      s.log.push({ word: c.word, ok: true, pid: who });
      draw(s);
      return true;
    }
    if (m.a === "pass") {
      if (!judge(s, pid, m.isMaster) || s.kind === "five") return false;
      s.log.push({ word: c.word, ok: false, pid: null });
      draw(s);
      return true;
    }
    if (m.a === "foul") {
      if (s.kind !== "taboo" || (pid !== s.helper && !m.isMaster) || pid === s.performer) return false;
      give(s, s.performer, -50);
      if (s.helper) give(s, s.helper, 30);
      s.log.push({ word: c.word, ok: false, pid: s.helper });
      draw(s);
      return true;
    }
    if (m.a === "clue") {
      if (s.kind !== "password" || pid !== s.performer) return false;
      if (s.clue + 1 >= PASSWORD_VALUE.length) {
        s.log.push({ word: c.word, ok: false, pid: null });
        draw(s);
      } else {
        s.clue += 1;
        s.no += 1;
      }
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage !== "play" && s.stage !== "ready") return false;
    finish(s, ctx.now);
    return true;
  },
  next(s, ctx) {
    if (s.stage === "reveal" && advance(s, ctx, 2)) begin(s, ctx);
  },
  view(s, ctx): StageView {
    const role = ctx.viewerId === s.performer ? "performer" : ctx.viewerId === s.helper ? "helper" : "crowd";
    const c = s.deck[0];
    // TV je vidět i z pódia, takže na ní karta být smí jen tam, kde ji performer zná.
    const sees =
      s.stage === "play" &&
      (s.kind === "forehead"
        ? !ctx.isScreen // na čele má telefon každý hráč, on se jen nekouká
        : s.kind === "deaf"
          ? role !== "performer" && !ctx.isScreen
          : s.kind === "five"
            ? true
            : role !== "crowd");
    return {
      ...viewBase<Kind, StageView["stage"]>(s, ctx),
      performer: s.performer,
      helper: s.helper,
      role,
      no: s.no,
      card: sees ? { word: c.word, sub: c.sub, bad: c.bad, answer: c.answer } : null,
      value: value(s),
      hits: s.hits,
      log: s.stage === "reveal" || s.stage === "final" ? s.log : s.log.slice(-1),
    };
  },
};
