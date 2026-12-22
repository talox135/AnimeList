// Mecha posádka: všichni sedí v jednom robotovi a mají na telefonu kousek kokpitu.
// Rozkaz se ukáže tobě, ale ovladač má skoro vždycky někdo jiný, takže se musí křičet.
import { DEFAULT_MECHA, type MechaControl, type MechaEvent, type MechaSettings, type MechaView, type PlayerPoints } from "../../shared/protocol";
import { clampInt, give, shuffle, type ActMsg, type ActResult, type PartyBase, type PartyCtx, type PartyViewCtx } from "./partykit";

const BRIEFING_MS = 9000;
const SYNC_MS = 15000;
const SYNC_HOLD_MS = 2000;

// Názvy jsou v podobě, která zní dobře zakřičená ("Ramenový pohon na čtyři!").
const DIALS = [
  "Ramenový pohon", "Nakama reaktor", "Chakra kompresor", "Kawaii generátor", "Vrhač pocky", "Chladič bento", "Senpai radar", "Decibely výkřiku",
  "Počet flashbacků", "Stupeň dramatu", "Zásobník onigiri", "Vítr ve vlasech", "Lesk v očích", "Matcha motor", "Var v onsenu", "Tlak v katanách",
];
const TOGGLES = [
  "Tsundere štít", "Hvězdný prach", "Kočičí uši", "Dramatické světlo", "Školní uniformy", "Růžové pozadí", "Deštník proti laserům", "Autopilot Senpai",
  "Smutný déšť", "Padající sakury", "Tajný přepínač", "Zpomalený záběr", "Obří kladivo", "Lesknoucí se brýle", "Vnitřní monolog", "Plášť bez větru",
];
const BUTTONS = [
  "Odpal petardy", "Nakrm pilota", "Vytáhni katanu", "Utáhni čelenku", "Nalij ramen", "Zvedni obočí", "Vzpomeň na dětství", "Svolej nakamy", "Hoď kunai", "Uvař rýži",
  "Polechtej motor", "Vypusť páru", "Proveď transformaci", "Udělej pózu", "Zazvoň na zvon", "Zapal lampion", "Otři slzu", "Přivolej draka", "Pohlaď kočku", "Zatni zuby",
];
const MODES: [string, string[]][] = [
  ["Živel meče", ["oheň", "led", "blesk"]],
  ["Nálada pilota", ["klid", "vztek", "pláč"]],
  ["Odstín aury", ["zlatá", "modrá", "rudá"]],
  ["Vývar v nádrži", ["miso", "šóju", "tonkotsu"]],
  ["Hudbu v kokpitu", ["opening", "ending", "ticho"]],
  ["Tvar mechy", ["drak", "tygr", "želva"]],
  ["Účes pilota", ["ježek", "culík", "ofina"]],
  ["Levé rameno", ["vrták", "pila", "vějíř"]],
  ["Počasí", ["bouře", "sníh", "duha"]],
  ["Hlas varování", ["robot", "babička", "mňau"]],
  ["Směr úniku", ["vlevo", "vpravo", "nahoru"]],
  ["Dresink", ["wasabi", "teriyaki", "majo"]],
];
const KAIJU = [
  { look: 0, name: "Mochizilla" },
  { look: 1, name: "Takoyakirath" },
  { look: 2, name: "Karasu-Oni" },
  { look: 3, name: "Kagemushi" },
  { look: 4, name: "Ōmisokagon" },
];
const ATTACKS = ["RAMENOVÝ TAJFUN", "TISÍC PETARD", "VÝBUCH PŘÁTELSTVÍ", "PŮLNOČNÍ DRAK", "POSLEDNÍ OPENING"];

interface Order {
  id: number;
  control: number;
  want: number | boolean | null; // null = stačí zmáčknout
  text: string;
  startedAt: number;
  until: number;
}

interface Control {
  c: MechaControl;
  owner: string;
}

export interface MechaState extends PartyBase {
  kind: "mecha";
  settings: MechaSettings;
  stage: MechaView["stage"];
  wave: number;
  players: string[];
  controls: Control[];
  orders: Record<string, Order>; // hráč, který rozkaz vidí -> rozkaz
  hp: number;
  maxHp: number;
  hull: number;
  synced: boolean;
  deadline: number | null;
  durationMs: number;
  holding: string[];
  fireAt: number | null;
  seq: number;
  event: MechaEvent | null;
  done: PlayerPoints;
  shouted: PlayerPoints;
  waveDone: PlayerPoints;
  won: boolean;
}

export function cleanMechaSettings(i: Partial<MechaSettings> | undefined): MechaSettings {
  return {
    waves: clampInt(i?.waves, 1, 5, DEFAULT_MECHA.waves),
    level: i?.level === "easy" || i?.level === "hard" ? i.level : "normal",
  };
}

export function startMecha(settings: MechaSettings, active: string[], now: number): MechaState | { error: string } {
  if (active.length < 2) return { error: "Do mechy musí nastoupit aspoň 2 hráči." };
  const s: MechaState = {
    kind: "mecha",
    settings,
    stage: "briefing",
    wave: 0,
    players: active,
    controls: [],
    orders: {},
    hp: 1,
    maxHp: 1,
    hull: 100,
    synced: false,
    deadline: null,
    durationMs: BRIEFING_MS,
    holding: [],
    fireAt: null,
    seq: 0,
    event: null,
    done: {},
    shouted: {},
    waveDone: {},
    won: false,
    award: {},
    gameScores: {},
    lastPoints: null,
  };
  briefing(s, { now, active });
  return s;
}

/** Rozdá ovladače: každá vlna má nový kokpit. */
function dealControls(s: MechaState) {
  const per = s.players.length <= 3 ? 4 : s.wave >= 2 ? 4 : 3;
  const dials = shuffle(DIALS);
  const toggles = shuffle(TOGGLES);
  const buttons = shuffle(BUTTONS);
  const modes = shuffle(MODES);
  const kinds = shuffle(["dial", "toggle", "button", "mode"] as const);
  s.controls = [];
  let id = 1;
  let k = 0;
  for (let round = 0; round < per; round++) {
    for (const owner of s.players) {
      for (let tries = 0; tries < 4; tries++) {
        const kind = kinds[k++ % 4];
        let c: MechaControl | null = null;
        if (kind === "dial" && dials.length) c = { id, type: "dial", name: dials.pop()!, value: Math.floor(Math.random() * 6) };
        else if (kind === "toggle" && toggles.length) c = { id, type: "toggle", name: toggles.pop()!, value: Math.random() < 0.5 };
        else if (kind === "button" && buttons.length) c = { id, type: "button", name: buttons.pop()! };
        else if (kind === "mode" && modes.length) {
          const [name, options] = modes.pop()!;
          c = { id, type: "mode", name, value: Math.floor(Math.random() * options.length), options };
        }
        if (c) {
          s.controls.push({ c, owner });
          id++;
          break;
        }
      }
    }
    k++; // ať jeden hráč nemá pořád stejný typ
  }
}

function briefing(s: MechaState, ctx: PartyCtx) {
  s.stage = "briefing";
  // Kdo se mezitím připojil, nastupuje s další vlnou.
  s.players = ctx.active.length >= 2 ? [...ctx.active] : s.players;
  s.durationMs = s.wave === 0 ? BRIEFING_MS + 3000 : BRIEFING_MS;
  s.deadline = ctx.now + s.durationMs;
  s.orders = {};
  s.holding = [];
  s.fireAt = null;
  s.synced = false;
  s.waveDone = {};
  s.lastPoints = null;
  s.event = null;
  const n = s.players.length;
  const lv = s.settings.level === "easy" ? 0.8 : s.settings.level === "hard" ? 1.2 : 1;
  s.maxHp = Math.max(8, Math.round(n * (5.5 + s.wave) * lv));
  s.hp = s.maxHp;
  dealControls(s);
}

const orderMs = (s: MechaState) => {
  const base = s.settings.level === "easy" ? 17000 : s.settings.level === "hard" ? 11500 : 14000;
  return Math.max(6500, base - s.wave * 1200 + (s.players.length >= 7 ? 1500 : 0));
};

const missDamage = (s: MechaState) => 100 / (s.players.length * (s.settings.level === "easy" ? 3.2 : s.settings.level === "hard" ? 1.9 : 2.5));

function event(s: MechaState, type: MechaEvent["type"], pid: string | null, text: string) {
  s.event = { n: ++s.seq, type, pid, text };
}

function newOrder(s: MechaState, pid: string, ctx: PartyCtx) {
  const busy = new Set(Object.values(s.orders).map((o) => o.control));
  const free = s.controls.filter((x) => !busy.has(x.c.id) && ctx.active.includes(x.owner));
  if (!free.length) {
    delete s.orders[pid];
    return;
  }
  const others = free.filter((x) => x.owner !== pid);
  const pool = others.length && Math.random() < 0.85 ? others : free;
  const { c } = pool[Math.floor(Math.random() * pool.length)];
  let want: Order["want"] = null;
  let text = c.name;
  if (c.type === "toggle") {
    want = !c.value;
    text = `${c.name}: ${want ? "ZAPNOUT" : "VYPNOUT"}`;
  } else if (c.type === "dial") {
    const opts = [0, 1, 2, 3, 4, 5].filter((v) => v !== c.value);
    want = opts[Math.floor(Math.random() * opts.length)];
    text = `${c.name} na ${want}`;
  } else if (c.type === "mode") {
    const opts = c.options.map((_, i) => i).filter((v) => v !== c.value);
    want = opts[Math.floor(Math.random() * opts.length)];
    text = `${c.name}: ${c.options[want].toUpperCase()}`;
  }
  s.orders[pid] = { id: ++s.seq, control: c.id, want, text, startedAt: ctx.now, until: ctx.now + orderMs(s) };
}

function startFight(s: MechaState, ctx: PartyCtx) {
  s.stage = "fight";
  s.deadline = null;
  s.orders = {};
  s.fireAt = null;
  s.holding = [];
  for (const pid of s.players) if (ctx.active.includes(pid)) newOrder(s, pid, ctx);
}

function startSync(s: MechaState, ctx: PartyCtx) {
  s.stage = "sync";
  s.synced = true;
  s.orders = {};
  s.holding = [];
  s.fireAt = null;
  s.durationMs = SYNC_MS;
  s.deadline = ctx.now + SYNC_MS;
}

function hurt(s: MechaState, dmg: number) {
  s.hull = Math.max(0, s.hull - dmg);
  if (s.hull <= 0.01) {
    s.hull = 0;
    s.stage = "lost";
    s.orders = {};
    s.deadline = null;
    s.fireAt = null;
    payPersonal(s);
  }
}

function payPersonal(s: MechaState) {
  s.lastPoints = {};
  for (const pid of s.players) give(s, pid, Math.min(300, (s.waveDone[pid] ?? 0) * 15));
}

function strike(s: MechaState, dmg: number, ctx: PartyCtx) {
  s.hp = Math.max(0, s.hp - dmg);
  if (s.hp <= 0) {
    s.stage = "clear";
    s.orders = {};
    s.deadline = null;
    s.fireAt = null;
    s.hull = Math.min(100, s.hull + 35);
    payPersonal(s);
    for (const pid of s.players) give(s, pid, 150);
    if (s.wave + 1 >= s.settings.waves) {
      s.won = true;
      for (const pid of s.players) give(s, pid, 300);
    }
    return;
  }
  if (!s.synced && s.hp <= s.maxHp / 2) startSync(s, ctx);
}

export function deadline(s: MechaState): number | null {
  if (s.stage === "briefing") return s.deadline;
  if (s.stage === "sync") return s.fireAt !== null ? Math.min(s.fireAt, s.deadline ?? s.fireAt) : s.deadline;
  if (s.stage === "fight") {
    const t = Object.values(s.orders).map((o) => o.until);
    return t.length ? Math.min(...t) : null;
  }
  return null;
}

export function onDeadline(s: MechaState, ctx: PartyCtx): boolean {
  if (s.stage === "briefing") {
    if (s.deadline === null || ctx.now < s.deadline) return false;
    startFight(s, ctx);
    return true;
  }
  if (s.stage === "sync") {
    if (s.fireAt !== null && ctx.now >= s.fireAt) {
      const dmg = Math.ceil(s.maxHp * 0.25);
      event(s, "sync_ok", null, ATTACKS[s.wave % ATTACKS.length]);
      strike(s, dmg, ctx);
      if ((s.stage as string) === "sync") startFight(s, ctx);
      return true;
    }
    if (s.deadline !== null && ctx.now >= s.deadline) {
      event(s, "sync_fail", null, "Společný úder se nepovedl");
      hurt(s, 18);
      if ((s.stage as string) === "sync") startFight(s, ctx);
      return true;
    }
    return false;
  }
  if (s.stage !== "fight") return false;
  let changed = false;
  for (const [pid, o] of Object.entries(s.orders)) {
    if (ctx.now < o.until) continue;
    changed = true;
    const owner = s.controls.find((x) => x.c.id === o.control)?.owner;
    const fair = ctx.active.includes(pid) && !!owner && ctx.active.includes(owner);
    delete s.orders[pid];
    if (fair) {
      event(s, "miss", pid, o.text);
      hurt(s, missDamage(s));
      if ((s.stage as string) !== "fight") return true;
    }
    if (ctx.active.includes(pid)) newOrder(s, pid, ctx);
  }
  return changed;
}

export function shift(s: MechaState, ms: number) {
  if (s.deadline !== null) s.deadline += ms;
  if (s.fireAt !== null) s.fireAt += ms;
  for (const o of Object.values(s.orders)) {
    o.startedAt += ms;
    o.until += ms;
  }
}

function checkSync(s: MechaState, ctx: PartyCtx) {
  const need = s.players.filter((p) => ctx.active.includes(p));
  const all = need.length > 0 && need.every((p) => s.holding.includes(p));
  if (all && s.fireAt === null) s.fireAt = ctx.now + SYNC_HOLD_MS;
  else if (!all) s.fireAt = null;
}

export function act(s: MechaState, pid: string, m: ActMsg, ctx: PartyCtx): ActResult {
  if (m.a === "retry") {
    if (!m.isMaster || s.stage !== "lost") return false;
    s.hull = 100;
    briefing(s, ctx);
    return true;
  }
  if (!s.players.includes(pid)) return false;
  if (m.a === "hold") {
    if (s.stage !== "sync") return false;
    const on = !!m.v;
    if (on === s.holding.includes(pid)) return false;
    s.holding = on ? [...s.holding, pid] : s.holding.filter((p) => p !== pid);
    checkSync(s, ctx);
    return true;
  }
  if (m.a !== "use" || s.stage !== "fight") return false;
  const ctl = s.controls.find((x) => x.c.id === Number(m.id) && x.owner === pid);
  if (!ctl) return false;
  const c = ctl.c;
  if (c.type === "toggle") c.value = !!m.v;
  else if (c.type === "dial") c.value = clampInt(m.v, 0, 5, c.value);
  else if (c.type === "mode") c.value = clampInt(m.v, 0, c.options.length - 1, c.value);
  const hit = Object.entries(s.orders).find(([, o]) => o.control === c.id && (o.want === null || (c.type !== "button" && o.want === c.value)));
  if (hit) {
    const [reader, o] = hit;
    delete s.orders[reader];
    s.done[pid] = (s.done[pid] ?? 0) + 1;
    s.waveDone[pid] = (s.waveDone[pid] ?? 0) + 1;
    s.shouted[reader] = (s.shouted[reader] ?? 0) + 1;
    event(s, "hit", pid, o.text);
    strike(s, 1, ctx);
    if ((s.stage as string) === "fight" && ctx.active.includes(reader)) newOrder(s, reader, ctx);
  } else {
    event(s, "wrong", pid, c.name);
    hurt(s, missDamage(s) * 0.25);
  }
  return true;
}

export function skip(s: MechaState, ctx: PartyCtx): boolean {
  if (s.stage === "briefing") {
    startFight(s, ctx);
    return true;
  }
  return false;
}

export function next(s: MechaState, ctx: PartyCtx) {
  if (s.stage === "clear" && !s.won) {
    s.wave += 1;
    briefing(s, ctx);
  } else if (s.stage === "clear" || s.stage === "lost") {
    s.stage = "final";
    s.lastPoints = null;
  }
}

export function presence(s: MechaState, ctx: PartyCtx) {
  if (s.stage === "sync") {
    s.holding = s.holding.filter((p) => ctx.active.includes(p));
    checkSync(s, ctx);
  }
  if (s.stage === "fight") {
    // Kdo se vrátil, dostane nový rozkaz.
    for (const pid of s.players) if (ctx.active.includes(pid) && !s.orders[pid]) newOrder(s, pid, ctx);
  }
}

export function view(s: MechaState, ctx: PartyViewCtx): MechaView {
  const me = s.players.includes(ctx.viewerId);
  const o = me ? s.orders[ctx.viewerId] : undefined;
  const k = KAIJU[s.settings.waves === 1 ? 0 : s.wave + 1 === s.settings.waves ? 4 : s.wave % 4];
  const over = s.stage === "clear" || s.stage === "lost" || s.stage === "final";
  return {
    kind: "mecha",
    stage: s.stage,
    wave: s.wave,
    waves: s.settings.waves,
    kaiju: { ...k, hp: s.hp, maxHp: s.maxHp },
    hull: Math.round(s.hull),
    deadline: s.deadline,
    durationMs: s.durationMs,
    inGame: me,
    controls: me ? s.controls.filter((x) => x.owner === ctx.viewerId).map((x) => x.c) : [],
    order: o ? { id: o.id, text: o.text, startedAt: o.startedAt, until: o.until } : null,
    sync:
      s.stage === "sync"
        ? { attack: ATTACKS[s.wave % ATTACKS.length], holding: s.holding, need: s.players.filter((p) => ctx.active.includes(p)), fireAt: s.fireAt }
        : null,
    event: s.event,
    rows: over
      ? s.players
          .map((pid) => ({ pid, done: s.done[pid] ?? 0, shouted: s.shouted[pid] ?? 0, points: s.gameScores[pid] ?? 0 }))
          .sort((a, b) => b.points - a.points || b.done - a.done)
      : [],
    won: s.won,
    lastPoints: s.lastPoints,
    gameScores: s.gameScores,
  };
}
