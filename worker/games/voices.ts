// Hry pusou: hlášky pozpátku a Kontakt.
import type { ContactView, ReverseView } from "../../shared/protocol";
import { normalize, similarity } from "../../shared/text";
import { CONTACT_WORDS, PHRASES } from "../content";
import { fresh, used } from "../data";
import { advance, clampInt, cleanText, core, give, here, onTurn, setStage, shuffle, viewBase, type Core, type PartyCtx, type PartyModule } from "./partykit";

// ---------- Pozpátku (nahrávku rozesílá místnost zprávou "tape", mimo stav) ----------

export interface ReverseState extends Core {
  kind: "reverse";
  deck: [string, ...string[]][];
  writing: boolean; // tipuje se psaním, bez možností
  tries: Record<string, string>; // poslední špatný pokus při psaní
  performer: string;
  phrase: string;
  options: string[];
  answers: Record<string, string>;
  tape: boolean; // nahrávka tohohle kola už je na serveru
  playAt: number | null; // kdy se má všem naráz pustit
  everyone: boolean;
}

const CUE_MS = 1500;

export function startReverse(o: Record<string, unknown>, active: string[], now: number): ReverseState | { error: string } {
  if (active.length < 2) return { error: "Na Pozpátku musíte být aspoň 2." };
  const s: ReverseState = { ...core(shuffle(active), active.length * clampInt(o.turns, 1, 3, 1)), kind: "reverse", deck: fresh(PHRASES, (p) => `r:${p[0]}`), writing: o.guess === "write", tries: {}, performer: "", phrase: "", options: [], answers: {}, tape: false, playAt: null, everyone: o.sound !== "host" };
  beginReverse(s, { now, active });
  return s;
}

function beginReverse(s: ReverseState, ctx: PartyCtx) {
  s.performer = onTurn(s, s.index, ctx);
  const [phrase, ...alike] = s.deck[s.index % s.deck.length];
  s.phrase = phrase;
  used(`r:${phrase}`);
  // Možnosti znějí skoro stejně, jinak by stačilo poznat první slabiku.
  s.options = s.writing ? [] : shuffle([phrase, ...alike]);
  s.tries = {};
  s.answers = {};
  s.tape = false;
  s.playAt = null;
  setStage(s, "record", 150_000, ctx.now);
}

function scoreReverse(s: ReverseState, now: number) {
  s.lastPoints = {};
  for (const [p, a] of Object.entries(s.answers)) {
    if (a !== s.phrase) continue;
    give(s, p, s.writing ? 500 : 300);
    give(s, s.performer, 150);
  }
  setStage(s, "reveal", null, now);
}

const settleReverse = (s: ReverseState, ctx: PartyCtx) => {
  const h = here(s, ctx).filter((p) => p !== s.performer);
  if (s.stage === "play" && h.length && h.every((p) => s.answers[p])) scoreReverse(s, ctx.now);
};

/** Jak moc napsaný tip zní jako hláška. Přepis japonštiny si každý píše jinak (ohajo, ohayou). */
function heard(a: string, b: string): number {
  const ear = (x: string) =>
    normalize(x)
      .replace(/ou|oo/g, "o")
      .replace(/uu/g, "u")
      .replace(/ph/g, "f")
      .replace(/tsu/g, "cu")
      .replace(/c(?=[aouk])|q/g, "k")
      .replace(/ch|sh/g, (m) => (m === "ch" ? "c" : "s"))
      .replace(/w/g, "v")
      .replace(/j/g, "y")
      .replace(/(.)\1/g, "$1")
      .replace(/ /g, "");
  return ear(a) === ear(b) ? 1 : similarity(ear(a), ear(b));
}

/** Uloží si, že nahrávka dorazila. Posílat ji smí jen ten, kdo je na řadě. */
export function takeTape(s: ReverseState, pid: string): boolean {
  if (s.stage !== "record" || pid !== s.performer) return false;
  s.tape = true;
  return true;
}

export const reverse: PartyModule<ReverseState> = {
  onDeadline(s, ctx) {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    return reverse.skip(s, ctx);
  },
  act(s, pid, m, ctx) {
    if (m.a === "ready") {
      if (s.stage !== "record" || pid !== s.performer) return false;
      s.playAt = s.tape ? ctx.now + CUE_MS : null;
      setStage(s, "play", 100_000, ctx.now);
      return true;
    }
    if (m.a === "replay") {
      // Pustit znovu všem naráz. Chvíli po sobě to nejde, ať se to nepřekřikuje.
      if (s.stage !== "play" || !s.tape || (pid !== s.performer && !m.isMaster) || ctx.now < (s.playAt ?? 0) + 1500) return false;
      s.playAt = ctx.now + 700;
      return true;
    }
    if (m.a === "answer") {
      const v = String(m.v);
      if (s.stage !== "play" || pid === s.performer || !s.players.includes(pid)) return false;
      if (s.writing) {
        if (s.answers[pid]) return false;
        const text = cleanText(v, 60);
        if (m.id === "giveup") s.answers[pid] = "Vzdáno";
        else if (!normalize(text)) return false;
        else {
          const like = heard(text, s.phrase);
          if (like < 0.7) {
            s.tries[pid] = text;
            return like >= 0.45 ? "Skoro! Zkus to ještě jednou." : "Tohle to nebylo, zkus to znovu.";
          }
          s.answers[pid] = s.phrase;
        }
        settleReverse(s, ctx);
        return true;
      }
      if (!s.options.includes(v)) return false;
      s.answers[pid] = v;
      settleReverse(s, ctx);
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    // Nikdo nic nenahrál, takže není co hádat.
    if (s.stage === "record" || s.stage === "play") scoreReverse(s, ctx.now);
    else return false;
    return true;
  },
  next(s, ctx) {
    if (s.stage === "reveal" && advance(s, ctx, 2)) beginReverse(s, ctx);
  },
  presence: settleReverse,
  view(s, ctx): ReverseView {
    const all = s.stage === "reveal" || s.stage === "final";
    return {
      ...viewBase<"reverse", ReverseView["stage"]>(s, ctx),
      performer: s.performer,
      phrase: all || ctx.viewerId === s.performer ? s.phrase : null,
      options: s.stage === "record" || s.writing ? null : s.options,
      writing: !!s.writing,
      blanks: s.writing && s.stage === "play" ? s.phrase.split(" ").map((w) => w.length) : null,
      tries: all ? (s.tries ?? {}) : null,
      tape: s.tape,
      playAt: s.stage === "play" ? s.playAt : null,
      everyone: s.everyone,
      mine: s.answers[ctx.viewerId] ?? null,
      doneIds: Object.keys(s.answers),
      answers: all ? s.answers : null,
    };
  },
};

// ---------- Kontakt ----------

export interface ContactState extends Core {
  kind: "contact";
  minutes: number;
  deck: string[];
  thinker: string;
  word: string;
  shown: number;
  clue: { by: string; word: string; with: string | null; second: string | null; at: number | null } | null;
  log: ContactView["log"];
}
const COUNT_MS = 3500;

export function startContact(o: Record<string, unknown>, active: string[], now: number): ContactState | { error: string } {
  if (active.length < 3) return { error: "Na Kontakt musíte být aspoň 3." };
  const s: ContactState = {
    ...core(shuffle(active), clampInt(o.rounds, 1, 8, Math.min(4, active.length))),
    kind: "contact",
    minutes: clampInt(o.minutes, 2, 8, 4),
    deck: fresh(CONTACT_WORDS, (w) => `x:${w}`),
    thinker: "",
    word: "",
    shown: 1,
    clue: null,
    log: [],
  };
  beginContact(s, { now, active });
  return s;
}

function beginContact(s: ContactState, ctx: PartyCtx) {
  s.thinker = onTurn(s, s.index, ctx);
  s.word = s.deck[s.index % s.deck.length];
  used(`x:${s.word}`);
  s.shown = 1;
  s.clue = null;
  s.log = [];
  s.lastPoints = {};
  setStage(s, "play", s.minutes * 60_000, ctx.now);
}

const same = (a: string, b: string) => normalize(a) === normalize(b) || (normalize(a).length >= 4 && similarity(a, b) >= 0.84);
const prefix = (s: ContactState) => [...s.word].slice(0, s.shown).join("");
const note = (s: ContactState, text: string, good: boolean) => {
  s.log = [...s.log.slice(-5), { text, good }];
};

function resolve(s: ContactState, ctx: PartyCtx) {
  const c = s.clue!;
  s.clue = null;
  if (!c.second || !same(c.word, c.second)) return note(s, `Kontakt nevyšel: „${c.word}“ a „${c.second ?? "nic"}“`, false);
  give(s, c.by, 150);
  give(s, c.with!, 150);
  if (same(c.word, s.word)) {
    give(s, c.by, 250);
    give(s, c.with!, 250);
    return setStage(s, "reveal", null, ctx.now);
  }
  s.shown += 1;
  note(s, `Kontakt! „${c.word}“ odkrývá další písmeno`, true);
  if (s.shown >= [...s.word].length) setStage(s, "reveal", null, ctx.now);
}

export const contact: PartyModule<ContactState> = {
  deadline: (s) => (s.stage !== "play" ? null : s.clue?.at ? Math.min(s.clue.at, s.deadline ?? s.clue.at) : s.deadline),
  shift(s, ms) {
    if (s.deadline !== null) s.deadline += ms;
    if (s.clue?.at) s.clue.at += ms;
  },
  onDeadline(s, ctx) {
    if (s.stage !== "play") return false;
    if (s.clue?.at && ctx.now >= s.clue.at) {
      resolve(s, ctx);
      return true;
    }
    if (s.deadline === null || ctx.now < s.deadline) return false;
    give(s, s.thinker, 500);
    setStage(s, "reveal", null, ctx.now);
    return true;
  },
  act(s, pid, m, ctx) {
    if (s.stage !== "play" || !s.players.includes(pid)) return false;
    const w = cleanText(m.v, 30);
    const starts = () => normalize(w).startsWith(normalize(prefix(s)));
    if (m.a === "clue") {
      if (pid === s.thinker || s.clue) return false;
      if (!normalize(w)) return false;
      if (!starts()) return `Slovo musí začínat na „${prefix(s)}“.`;
      s.clue = { by: pid, word: w, with: null, second: null, at: null };
      return true;
    }
    if (m.a === "cancel") {
      if (!s.clue || s.clue.at || (pid !== s.clue.by && !m.isMaster)) return false;
      s.clue = null;
      return true;
    }
    if (m.a === "contact") {
      if (!s.clue || s.clue.at || pid === s.thinker || pid === s.clue.by) return false;
      if (!starts()) return `Slovo musí začínat na „${prefix(s)}“.`;
      s.clue.with = pid;
      s.clue.second = w;
      s.clue.at = ctx.now + COUNT_MS;
      return true;
    }
    if (m.a === "break") {
      if (!s.clue || pid !== s.thinker || !normalize(w)) return false;
      if (!same(w, s.clue.word)) return "Tohle to nebylo.";
      note(s, `Myslitel to prokoukl: „${s.clue.word}“`, false);
      give(s, s.thinker, 80);
      s.clue = null;
      return true;
    }
    return false;
  },
  skip(s, ctx) {
    if (s.stage !== "play") return false;
    setStage(s, "reveal", null, ctx.now);
    return true;
  },
  next(s, ctx) {
    if (s.stage === "reveal" && advance(s, ctx, 3)) beginContact(s, ctx);
  },
  presence(s, ctx) {
    if (s.clue && (!ctx.active.includes(s.clue.by) || (s.clue.with && !ctx.active.includes(s.clue.with)))) s.clue = null;
  },
  view(s, ctx): ContactView {
    const all = s.stage === "reveal" || s.stage === "final";
    return {
      ...viewBase<"contact", ContactView["stage"]>(s, ctx),
      thinker: s.thinker,
      word: all || ctx.viewerId === s.thinker ? s.word : null,
      prefix: prefix(s),
      length: [...s.word].length,
      clue: s.clue ? { by: s.clue.by, with: s.clue.with, at: s.clue.at, word: ctx.viewerId === s.clue.by ? s.clue.word : null } : null,
      log: s.log,
    };
  },
};
