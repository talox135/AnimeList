// Jedna místnost = jeden Durable Object. Drží celý stav hry, WebSocket spojení
// všech hráčů a sám se smaže, když všichni odejdou.
import { DurableObject } from "cloudflare:workers";
import {
  TAPE_MAX,
  APP_V,
  AVATARS,
  MAX_PLAYERS,
  REACTIONS,
  type ClientMsg,
  type GameKind,
  type PauseInfo,
  type Phase,
  type PublicPlayer,
  type Role,
  type RoomView,
  type ServerMsg,
  type Standing,
  type Team,
  type TeamSize,
} from "../shared/protocol";
import { moveToTeam, normalizeTeams, shuffleTeams, type TeamsInput } from "./teams";
import { startQuiz } from "./games/quiz";
import { cleanOpeningSettings, openingLoaded, openingSettle, startOpening } from "./games/opening";
import { cleanWhoAmISettings, startWhoAmI } from "./games/whoami";
import { cleanAnimedleSettings, startAnimedle } from "./games/animedle";
import { cleanKrillionSettings, startKrillion } from "./games/krillion";
import { cleanEmojiSettings, emojiCompose, emojiReroll, startEmoji } from "./games/emoji";
import { cleanRevealSettings, startReveal } from "./games/reveal";
import { isParty, isPartyKind, partyAct, partyNext, partyOnDeadline, partyPresence, partyShift, partySkip, partyStart, type PartyCtx } from "./games/party";
import { ink } from "./games/draw";
import { takeTape } from "./games/voices";
import { cupDraw, cupFinish, cupRunning, cupSet, cupStart, cupView, type CupState } from "./cup";
import { DEFAULT_OFF, dataset, drain, enter, getAnime, recall, type Seen } from "./data";
import {
  gameAccept,
  gameAddTime,
  gameAllAnswered,
  gameAnswer,
  gameAudioMode,
  gameBonus,
  gameCanReveal,
  gameDeadline,
  gameGiveUp,
  gameGuessAnime,
  gameGuessed,
  gameNext,
  gameOnDeadline,
  gamePause,
  gameReplay,
  gameResume,
  gameReveal,
  gameView,
  type GameState,
} from "./games/engine";

/** Jak dlouho klienti ukazují titulní kartu hry (viz src/components/Splash.tsx). */
const TITLE_MS = 2800;
/** Kolik anime musí zůstat ve hře, aby hry měly z čeho brát. */
const MIN_POOL = 40;
/** Kolik věcí si místnost (a každý telefon) pamatuje, aby se neopakovaly. */
const MEMORY_MAX = 4000;
const OLD_PAGE: ServerMsg = { t: "error", code: "old", message: "Obnov si stránku, máš starou verzi a losování neuvidíš." };
/** Hry mimo stavebnici. */
const SOLO_KINDS = ["quiz", "opening", "whoami", "animedle", "krillion", "emoji", "reveal"];

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  CLEANUP_MS?: string; // jak dlouho počkat, než se prázdná místnost smaže
  CLAIM_MS?: string; // po jak dlouhé nepřítomnosti mastera může roli převzít někdo jiný
  TTL_MS?: string; // maximální životnost místnosti
}

interface Player {
  id: string;
  token: string;
  name: string;
  avatar: string;
  role: Role;
  score: number;
  joinedAt: number;
  list?: string | null;
  wish?: GameKind | null;
  sound?: boolean; // jen obrazovka: už na ni někdo klepl, takže smí hrát
}

interface RoomState {
  code: string;
  createdAt: number;
  phase: Phase;
  masterId: string | null;
  masterAwaySince: number | null;
  masterPlays: boolean;
  players: Record<string, Player>;
  teamSize: TeamSize;
  teams: Team[];
  paused: PauseInfo | null;
  game: GameState | null;
  emptySince: number | null;
  cup?: CupState;
  off?: number[]; // anime vyřazená masterem (chybí = výchozí super niche)
}

interface Attachment {
  playerId: string | null;
  old?: boolean; // telefon má načtenou starou verzi stránky
}

function token(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function cleanName(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 20);
}

function cleanAvatar(raw: unknown): string {
  const a = String(raw ?? "");
  return AVATARS.includes(a) ? a : AVATARS[Math.floor(Math.random() * AVATARS.length)];
}

export class Room extends DurableObject<Env> {
  private state: RoomState | null = null;
  private seen: Seen = {}; // co parta už viděla (ve vlastním řádku, ať se neukládá s každou změnou)
  private lastReact = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ensureTable();
    this.state = this.load();
    // Klient posílá "ping" každých pár sekund. Odpovídá runtime sám, aniž by budil objekt.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---------- Úložiště ----------

  private ensureTable() {
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  }

  private load(): RoomState | null {
    const rows = this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'state'").toArray();
    const seen = this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'seen'").toArray()[0]?.v;
    if (seen) this.seen = JSON.parse(seen);
    return rows.length ? (JSON.parse(rows[0].v) as RoomState) : null;
  }

  private save() {
    if (!this.state) return;
    this.remember();
    this.ensureTable();
    this.ctx.storage.sql.exec(
      "INSERT INTO kv (k, v) VALUES ('state', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
      JSON.stringify(this.state),
    );
  }

  /** Poslední nahrávka z Pozpátku. S parametrem ji uloží. */
  private tape(d?: string): string | null {
    if (d !== undefined) this.ctx.storage.sql.exec("INSERT INTO kv (k, v) VALUES ('tape', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", d);
    return d ?? this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'tape'").toArray()[0]?.v ?? null;
  }

  /** Řekne hrám, co je ve hře a co už dnes bylo. Volat před vším, co může hru posunout. */
  private enter() {
    const s = this.state;
    if (!s) return;
    enter(s.off ?? DEFAULT_OFF, this.seen);
  }

  /** Co hry právě ukázaly, si zapamatuje místnost i telefony hráčů. Díky nim to ví i příští místnost. */
  private remember() {
    const k = drain();
    if (!k.length) return;
    this.saveSeen();
    for (const w of this.openSockets()) {
      const a = w.deserializeAttachment() as Attachment | null;
      if (a?.playerId && this.state?.players[a.playerId]?.role === "player") this.sendTo(w, { t: "seen", k });
    }
  }

  private saveSeen() {
    const all = Object.entries(this.seen);
    if (all.length > MEMORY_MAX + 500) {
      const counter = this.seen["#"] ?? 0;
      this.seen = Object.fromEntries(all.sort((a, b) => b[1] - a[1]).slice(0, MEMORY_MAX));
      this.seen["#"] = counter;
    }
    this.ensureTable();
    this.ctx.storage.sql.exec("INSERT INTO kv (k, v) VALUES ('seen', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(this.seen));
  }

  private get cleanupMs() {
    return Number(this.env.CLEANUP_MS ?? 15 * 60_000);
  }
  private get claimMs() {
    return Number(this.env.CLAIM_MS ?? 60_000);
  }
  private get ttlMs() {
    return Number(this.env.TTL_MS ?? 24 * 3600_000);
  }

  // ---------- RPC z Workeru ----------

  async create(code: string, name: string, avatar: string): Promise<{ ok: true; token: string; playerId: string } | { ok: false }> {
    if (this.state && this.state.phase !== "ended") return { ok: false };
    const now = Date.now();
    const master: Player = {
      id: crypto.randomUUID().slice(0, 8),
      token: token(),
      name: cleanName(name) || "Master",
      avatar: cleanAvatar(avatar),
      role: "player",
      score: 0,
      joinedAt: now,
    };
    this.state = {
      code,
      createdAt: now,
      phase: "lobby",
      masterId: master.id,
      masterAwaySince: now, // dokud se nepřipojí přes WebSocket
      masterPlays: true,
      players: { [master.id]: master },
      teamSize: 1,
      teams: [],
      paused: null,
      game: null,
      emptySince: now,
    };
    this.refreshTeams();
    this.save();
    await this.scheduleAlarm();
    return { ok: true, token: master.token, playerId: master.id };
  }

  async exists(): Promise<boolean> {
    return !!this.state && this.state.phase !== "ended";
  }

  // ---------- WebSockety ----------

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies Attachment);
    if (!this.state || this.state.phase === "ended") {
      this.sendTo(server, { t: "error", code: "room_not_found", message: "Místnost neexistuje nebo už skončila.", fatal: true });
      server.close(4004, "room_not_found");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    // Velká smí být jen nahrávka z Pozpátku.
    if (typeof raw !== "string" || raw.length > (raw.startsWith('{"t":"tape"') ? TAPE_MAX + 100 : raw.startsWith('{"t":"memory"') ? 60_000 : 4096)) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!this.state || this.state.phase === "ended") {
      this.sendTo(ws, { t: "error", code: "room_not_found", message: "Místnost neexistuje nebo už skončila.", fatal: true });
      ws.close(4004, "room_not_found");
      return;
    }
    const att = (ws.deserializeAttachment() as Attachment | null) ?? { playerId: null };

    if (msg.t === "hello") {
      await this.onHello(ws, msg);
      return;
    }
    const player = att.playerId ? this.state.players[att.playerId] : undefined;
    if (!player) {
      this.sendTo(ws, { t: "error", code: "not_joined", message: "Nejdřív se připoj do místnosti." });
      return;
    }
    await this.onAction(player, msg, ws);
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, "bye");
      else ws.close();
    } catch {
      /* už zavřeno */
    }
    await this.onDisconnect(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.onDisconnect(ws);
  }

  /** Anime listy členů každého týmu (podle výběru „Můj anime list“). */
  private teamLists(): Record<string, string[]> {
    const s = this.state!;
    const out: Record<string, string[]> = {};
    for (const t of s.teams) out[t.id] = t.memberIds.map((id) => s.players[id]?.list).filter((x): x is string => !!x);
    return out;
  }

  // ---------- Alarm: konec kola, úklid, životnost ----------

  async alarm() {
    const s = this.state;
    if (!s) return;
    this.enter();
    const now = Date.now();
    if (now >= s.createdAt + this.ttlMs) {
      await this.destroy();
      return;
    }
    if (s.emptySince !== null && this.openSockets().length === 0 && now >= s.emptySince + this.cleanupMs) {
      await this.destroy();
      return;
    }
    if (isParty(s.game) && !s.paused) {
      if (partyOnDeadline(s.game, this.partyCtx(now))) {
        this.payAward();
        this.save();
        this.broadcast();
      }
    } else if (s.game && !s.paused) {
      const res = gameOnDeadline(s.game, now);
      if (res === "reveal") this.reveal();
      if (res) {
        this.save();
        this.broadcast();
      }
    }
    await this.scheduleAlarm();
  }

  private async scheduleAlarm() {
    const s = this.state;
    if (!s) return;
    const times = [s.createdAt + this.ttlMs];
    if (s.emptySince !== null) times.push(s.emptySince + this.cleanupMs);
    if (s.game && !s.paused) {
      const d = gameDeadline(s.game);
      if (d !== null) times.push(d);
    }
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 50, Math.min(...times)));
  }

  // ---------- Logika připojení ----------

  private openSockets(exclude?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => w !== exclude && w.readyState === WebSocket.OPEN);
  }

  private connectedIds(exclude?: WebSocket): Set<string> {
    const ids = new Set<string>();
    for (const w of this.openSockets(exclude)) {
      const a = w.deserializeAttachment() as Attachment | null;
      if (a?.playerId) ids.add(a.playerId);
    }
    return ids;
  }

  private async onHello(ws: WebSocket, msg: Extract<ClientMsg, { t: "hello" }>) {
    this.enter();
    const s = this.state!;
    const now = Date.now();
    let player: Player | undefined;

    // Klient si token generuje sám už při prvním připojení, takže opakované
    // připojení (i před odpovědí serveru) nikdy nevytvoří dvojníka.
    const given = typeof msg.token === "string" && /^[A-Za-z0-9-]{16,100}$/.test(msg.token) ? msg.token : null;
    if (given) {
      player = Object.values(s.players).find((p) => p.token === given);
      if (!player && !msg.name && !msg.asScreen) {
        this.sendTo(ws, { t: "error", code: "unknown_token", message: "Tohle zařízení v místnosti neznám, připoj se znovu.", fatal: true });
        ws.close(4001, "unknown_token");
        return;
      }
    }

    if (!player) {
      const playerCount = Object.values(s.players).filter((p) => p.role === "player").length;
      if (msg.asScreen) {
        player = { id: crypto.randomUUID().slice(0, 8), token: given ?? token(), name: "Obrazovka", avatar: "📺", role: "screen", score: 0, joinedAt: now };
      } else {
        if (playerCount >= MAX_PLAYERS) {
          this.sendTo(ws, { t: "error", code: "full", message: "Místnost je plná.", fatal: true });
          ws.close(4002, "full");
          return;
        }
        let name = cleanName(msg.name);
        if (!name) {
          this.sendTo(ws, { t: "error", code: "bad_name", message: "Zadej přezdívku.", fatal: true });
          ws.close(4003, "bad_name");
          return;
        }
        const taken = new Set(Object.values(s.players).map((p) => p.name.toLowerCase()));
        if (taken.has(name.toLowerCase())) {
          let i = 2;
          while (taken.has(`${name} ${i}`.toLowerCase())) i++;
          name = `${name} ${i}`;
        }
        player = { id: crypto.randomUUID().slice(0, 8), token: given ?? token(), name, avatar: this.freeAvatar(cleanAvatar(msg.avatar)), role: "player", score: 0, joinedAt: now };
      }
      s.players[player.id] = player;
    }

    // Starší spojení stejného hráče (např. po obnovení stránky) zavřeme.
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const a = other.deserializeAttachment() as Attachment | null;
      if (a?.playerId === player.id) {
        try {
          other.close(4005, "replaced");
        } catch {
          /* nic */
        }
      }
    }

    const old = !(Number(msg.v) >= APP_V);
    ws.serializeAttachment({ playerId: player.id, old } satisfies Attachment);
    if (player.role === "screen") player.sound = false;
    s.emptySince = null;
    if (player.id === s.masterId) s.masterAwaySince = null;
    this.refreshTeams();
    this.presence();
    this.save();
    this.sendTo(ws, { t: "welcome", token: player.token, playerId: player.id });
    this.broadcast();
    if (old) this.sendTo(ws, OLD_PAGE);
    await this.scheduleAlarm();
  }

  private async onDisconnect(ws: WebSocket) {
    const s = this.state;
    if (!s || s.phase === "ended") return;
    this.enter();
    const a = ws.deserializeAttachment() as Attachment | null;
    const connected = this.connectedIds(ws);
    const now = Date.now();

    if (a?.playerId && a.playerId === s.masterId && !connected.has(a.playerId)) {
      s.masterAwaySince = now;
      if (s.phase === "game" && !s.paused) this.pause("master_left");
    }
    if (this.openSockets(ws).length === 0) s.emptySince = now;
    this.presence(ws);
    this.settleAudio(ws);
    this.save();
    this.broadcast(ws);
    await this.scheduleAlarm();
  }

  // ---------- Akce hráčů ----------

  private async onAction(player: Player, msg: ClientMsg, ws: WebSocket) {
    this.enter();
    const s = this.state!;
    const now = Date.now();
    const isMaster = player.id === s.masterId;
    const masterOnly = () => {
      if (!isMaster) this.sendTo(ws, { t: "error", code: "not_master", message: "Tohle může jen master." });
      return isMaster;
    };

    switch (msg.t) {
      case "profile": {
        if (player.role !== "player") return;
        const name = cleanName(msg.name);
        if (name) player.name = name;
        if (msg.avatar) player.avatar = cleanAvatar(msg.avatar);
        if (msg.list !== undefined) player.list = msg.list && dataset.people.includes(msg.list) ? msg.list : null;
        this.refreshTeams();
        break;
      }
      case "kick": {
        if (!masterOnly()) return;
        const target = s.players[msg.playerId];
        if (!target || target.id === s.masterId) return;
        for (const w of this.ctx.getWebSockets()) {
          const a = w.deserializeAttachment() as Attachment | null;
          if (a?.playerId === target.id) {
            this.sendTo(w, { t: "kicked" });
            try {
              w.close(4006, "kicked");
            } catch {
              /* nic */
            }
          }
        }
        delete s.players[target.id];
        this.refreshTeams();
        break;
      }
      case "transferMaster": {
        if (!masterOnly()) return;
        const target = s.players[msg.playerId];
        if (!target || target.role !== "player") return;
        s.masterId = target.id;
        s.masterAwaySince = this.connectedIds().has(target.id) ? null : now;
        this.refreshTeams();
        break;
      }
      case "claimMaster": {
        if (player.role !== "player" || isMaster) return;
        const masterOnline = s.masterId ? this.connectedIds().has(s.masterId) : false;
        const awayLongEnough = s.masterAwaySince !== null && now - s.masterAwaySince >= this.claimMs;
        if (masterOnline || !(awayLongEnough || !s.masterId)) {
          this.sendTo(ws, { t: "error", code: "cannot_claim", message: "Mastera zatím převzít nejde." });
          return;
        }
        s.masterId = player.id;
        s.masterAwaySince = null;
        this.refreshTeams();
        break;
      }
      case "setMasterPlays": {
        if (!masterOnly() || s.phase !== "lobby") return;
        s.masterPlays = !!msg.value;
        this.refreshTeams();
        break;
      }
      case "teams.size": {
        if (!masterOnly() || s.phase !== "lobby") return;
        if (this.cupLocksTeams(ws)) return;
        if (![1, 2, 3].includes(msg.size)) return;
        s.teamSize = msg.size;
        s.teams = shuffleTeams({ ...this.teamsInput(), teams: [] });
        break;
      }
      case "teams.shuffle": {
        if (!masterOnly() || s.phase !== "lobby") return;
        if (this.cupLocksTeams(ws)) return;
        s.teams = shuffleTeams(this.teamsInput());
        break;
      }
      case "teams.move": {
        if (!masterOnly() || s.phase !== "lobby") return;
        if (!s.players[msg.playerId]) return;
        s.teams = moveToTeam(this.teamsInput(), msg.playerId, msg.teamId);
        break;
      }
      case "teams.lock": {
        if (!masterOnly() || s.phase !== "lobby") return;
        const t = s.teams.find((x) => x.id === msg.teamId);
        if (t && s.teamSize > 1) t.locked = !!msg.locked;
        break;
      }
      case "teams.rename": {
        if (!masterOnly()) return;
        const t = s.teams.find((x) => x.id === msg.teamId);
        const name = cleanName(msg.name);
        if (t && name && s.teamSize > 1) t.name = name;
        break;
      }
      case "game.start": {
        if (!masterOnly() || s.phase !== "lobby") return;
        if (msg.settings?.game === "quiz") {
          const q = msg.settings.quiz ?? { count: 5, seconds: 20 };
          s.game = startQuiz({ count: Number(q.count) || 5, seconds: Number(q.seconds) || 20 }, now);
        } else if (msg.settings?.game === "opening") {
          const started = startOpening(cleanOpeningSettings(msg.settings.opening), now);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else if (msg.settings?.game === "reveal") {
          const started = startReveal(cleanRevealSettings(msg.settings.reveal), s.teams.map((t) => t.id), now);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else if (msg.settings?.game === "emoji") {
          const started = startEmoji(cleanEmojiSettings(msg.settings.emoji), s.teams.map((t) => t.id), this.teamLists(), now);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else if (msg.settings?.game === "krillion") {
          const started = startKrillion(cleanKrillionSettings(msg.settings.krillion), s.teams.map((t) => t.id), now);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else if (msg.settings?.game === "animedle") {
          const started = startAnimedle(cleanAnimedleSettings(msg.settings.animedle), s.teams.map((t) => t.id), now);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else if (msg.settings?.game === "whoami") {
          const teamLists: Record<string, string[]> = {};
          for (const t of s.teams) {
            teamLists[t.id] = t.memberIds.map((id) => s.players[id]?.list).filter((x): x is string => !!x);
          }
          const started = startWhoAmI(cleanWhoAmISettings(msg.settings.whoami), s.teams.map((t) => t.id), teamLists, now);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else if (isPartyKind(msg.settings?.game)) {
          const kind = msg.settings.game;
          const active = this.partyCtx(now).active;
          const lists = Object.fromEntries(active.map((id) => [id, s.players[id]?.list ?? null]));
          const opts = msg.settings.party ?? (kind === "mecha" ? msg.settings.mecha : kind === "impostor" ? msg.settings.impostor : msg.settings.case);
          const started = partyStart(kind, opts as Record<string, unknown> | undefined, active, now, lists);
          if ("error" in started) {
            this.sendTo(ws, { t: "error", code: "game_error", message: started.error });
            return;
          }
          s.game = started;
        } else return;
        for (const p of Object.values(s.players)) if (p.wish === msg.settings.game) p.wish = null;
        // Na telefonech teď pár vteřin běží titulní karta, tak ať hráčům neubírá čas.
        if (isParty(s.game)) partyShift(s.game, TITLE_MS);
        else if ("deadline" in s.game && s.game.deadline) s.game.deadline += TITLE_MS;
        if (s.game.kind === "opening") s.game.readyFrom += TITLE_MS;
        if (s.cup) cupStart(s.cup, s.game.kind, this.scores(), s.teams, this.connectedIds());
        s.phase = "game";
        s.paused = null;
        break;
      }
      case "cup.set": {
        if (!masterOnly() || s.phase !== "lobby") return;
        const cup = cupSet(s.cup, msg, (k) => typeof k === "string" && (SOLO_KINDS.includes(k) || isPartyKind(k)));
        if (!cup) {
          this.sendTo(ws, { t: "error", code: "cup", message: "V bedně musí být aspoň jedna hra." });
          return;
        }
        s.cup = cup;
        break;
      }
      case "cup.draw": {
        if (!masterOnly() || s.phase !== "lobby" || !s.cup) return;
        // Dvojí klepnutí během točení nesmí roztočit bednu znovu.
        if (s.cup.draw && now - s.cup.draw.at < 3000) return;
        const err = cupDraw(s.cup, msg.can, now);
        if (err) {
          this.sendTo(ws, { t: "error", code: "cup", message: err });
          return;
        }
        // Stará verze stránky bednu ukázat neumí, tak ať to ten člověk aspoň ví.
        for (const w of this.openSockets()) if ((w.deserializeAttachment() as Attachment | null)?.old) this.sendTo(w, OLD_PAGE);
        break;
      }
      case "cup.cancel": {
        if (!masterOnly() || !s.cup?.draw || s.phase !== "lobby") return;
        s.cup.draw = null;
        break;
      }
      case "cup.end": {
        if (!masterOnly() || s.phase !== "lobby") return;
        s.cup = undefined;
        break;
      }
      case "act": {
        const g = s.game;
        if (!isParty(g) || s.paused || player.role !== "player") return;
        const res = partyAct(g, player.id, { a: String(msg.a), id: msg.id, v: msg.v, isMaster }, this.partyCtx(now));
        if (typeof res === "string") {
          this.sendTo(ws, { t: "error", code: "bad_act", message: res });
          return;
        }
        if (!res) return;
        this.payAward();
        break;
      }
      case "wish": {
        if (player.role !== "player" || s.phase !== "lobby") return;
        player.wish = msg.game && typeof msg.game === "string" && player.wish !== msg.game ? (String(msg.game).slice(0, 20) as GameKind) : null;
        break;
      }
      case "ink": {
        // Tahy štětcem chodí mimo stav místnosti, ať se při každém pohybu neposílá všechno.
        const g = s.game;
        if (g?.kind !== "draw" || s.paused) return;
        const out = ink(g, player.id, msg);
        if (!out) return;
        if (msg.op === "all") this.sendTo(ws, { t: "ink", ...out });
        else if (!msg.end) for (const w of this.openSockets()) if (w !== ws || out.all) this.sendTo(w, { t: "ink", ...out });
        if (msg.end || msg.op) this.save();
        return;
      }
      case "sound": {
        if (player.role !== "screen" || player.sound === !!msg.ok) return;
        player.sound = !!msg.ok;
        break;
      }
      case "tape": {
        // Nahrávka je moc velká na stav místnosti, má vlastní řádek a posílá se jen jednou.
        const g = s.game;
        if (g?.kind !== "reverse") return;
        if (msg.d === undefined) {
          const d = g.tape ? this.tape() : null;
          if (d) this.sendTo(ws, { t: "tape", n: g.index, d });
          return;
        }
        if (s.paused || typeof msg.d !== "string" || msg.d.length > TAPE_MAX || !/^[A-Za-z0-9+/]+=*$/.test(msg.d) || !takeTape(g, player.id)) return;
        this.tape(msg.d);
        for (const w of this.openSockets()) this.sendTo(w, { t: "tape", n: g.index, d: msg.d });
        break;
      }
      case "react": {
        // Reakce se nikam neukládá, jen proletí všem přes obrazovku.
        if (player.role !== "player" || !REACTIONS.includes(msg.e)) return;
        const last = this.lastReact.get(player.id) ?? 0;
        if (now - last < 180) return;
        this.lastReact.set(player.id, now);
        for (const w of this.openSockets()) this.sendTo(w, { t: "fx", pid: player.id, e: msg.e });
        return;
      }
      case "game.answer": {
        const g = s.game;
        if (!g || s.paused || player.role !== "player") return;
        const teamId = this.teamOf(player.id);
        if (!teamId) return;
        if (g.kind === "animedle") {
          const err = gameGuessAnime(g, teamId, player.id, msg);
          if (err) {
            this.sendTo(ws, { t: "error", code: "bad_guess", message: err });
            return;
          }
        } else if (!gameAnswer(g, teamId, player.id, msg, now)) return;
        if (gameAllAnswered(g, this.activeTeamIds())) this.reveal();
        break;
      }
      case "game.emoji":
      case "game.reroll": {
        const g = s.game;
        if (!g || g.kind !== "emoji" || s.paused || player.role !== "player") return;
        const teamId = this.teamOf(player.id);
        if (!teamId) return;
        if (msg.t === "game.reroll") {
          if (!emojiReroll(g, teamId)) return;
        } else {
          const err = emojiCompose(g, teamId, msg.emoji, now);
          if (err) {
            this.sendTo(ws, { t: "error", code: "bad_emoji", message: err });
            return;
          }
        }
        break;
      }
      case "game.bonus": {
        const g = s.game;
        if (!g || s.paused || player.role !== "player") return;
        const teamId = this.teamOf(player.id);
        if (!teamId) return;
        const choice = msg.choice === null ? null : Number(msg.choice);
        if (!gameBonus(g, teamId, player.id, choice, now)) return;
        if (gameAllAnswered(g, this.activeTeamIds())) this.reveal();
        break;
      }
      case "game.accept": {
        if (!masterOnly() || !s.game) return;
        const deltas = gameAccept(s.game, msg.teamId);
        if (!Object.keys(deltas).length) return;
        for (const [teamId, delta] of Object.entries(deltas)) {
          const team = s.teams.find((t) => t.id === teamId);
          for (const id of team?.memberIds ?? []) {
            const pl = s.players[id];
            if (pl) pl.score += delta;
          }
        }
        break;
      }
      case "game.guessed":
      case "game.giveup": {
        const g = s.game;
        if (!g || s.paused) return;
        const actor = { teamId: this.teamOf(player.id), isMaster };
        const ok = msg.t === "game.guessed" ? gameGuessed(g, actor, msg.teamId, now) : gameGiveUp(g, actor, msg.teamId);
        if (!ok) return;
        if (gameAllAnswered(g, this.activeTeamIds())) this.reveal();
        break;
      }
      case "game.loaded": {
        const g = s.game;
        if (g?.kind !== "opening" || !openingLoaded(g, player.id, Number(msg.index))) return;
        break;
      }
      case "memory": {
        // Co si telefon pamatuje z minula. Sčítá se od všech, takže nevadí, že někdo minule chyběl.
        if (!Array.isArray(msg.k)) return;
        recall(this.seen, msg.k.filter((x): x is string => typeof x === "string" && /^[a-z0-9]{1,8}$/.test(x)).slice(-MEMORY_MAX));
        this.saveSeen();
        return;
      }
      case "forget": {
        if (!masterOnly()) return;
        this.seen = {};
        this.saveSeen();
        for (const w of this.openSockets()) this.sendTo(w, { t: "forget" });
        return;
      }
      case "game.audio": {
        if (!masterOnly() || s.game?.kind !== "opening") return;
        s.game.settings.audio = msg.mode === "host" ? "host" : "all";
        break;
      }
      case "pool": {
        if (!masterOnly() || s.phase !== "lobby") return;
        const off = Array.isArray(msg.off) ? [...new Set(msg.off.map(Number))].filter((id) => getAnime(id)) : null;
        if (off && dataset.anime.length - off.length < MIN_POOL) {
          this.sendTo(ws, { t: "error", code: "pool", message: `Ve hře musí zůstat aspoň ${MIN_POOL} anime.` });
          return;
        }
        s.off = off ?? undefined;
        break;
      }
      case "game.replay": {
        if (!masterOnly() || !s.game) return;
        gameReplay(s.game, now);
        break;
      }
      case "game.reveal": {
        if (!masterOnly() || !s.game) return;
        if (isParty(s.game)) {
          if (s.paused || !partySkip(s.game, this.partyCtx(now))) return;
          this.payAward();
        } else this.reveal();
        break;
      }
      case "game.next": {
        if (!masterOnly() || !s.game) return;
        if (s.game.stage === "final") {
          if (s.cup) cupFinish(s.cup, this.scores(), true);
          s.game = null;
          s.phase = "lobby";
          s.paused = null;
          this.refreshTeams();
        } else if (isParty(s.game)) {
          partyNext(s.game, this.partyCtx(now));
        } else {
          gameNext(s.game, now);
        }
        break;
      }
      case "game.addTime": {
        if (!masterOnly() || !s.game) return;
        if (isParty(s.game)) {
          if (s.game.kind === "mecha") return;
          partyShift(s.game, Math.max(1, Math.min(120, Number(msg.seconds) || 10)) * 1000);
        } else gameAddTime(s.game, Number(msg.seconds) || 10, now);
        break;
      }
      case "game.stop": {
        if (!masterOnly() || !s.game) return;
        if (s.cup) cupFinish(s.cup, this.scores(), s.game.stage === "final");
        s.game = null;
        s.phase = "lobby";
        s.paused = null;
        this.refreshTeams();
        break;
      }
      case "pause": {
        if (!masterOnly() || s.phase !== "game" || s.paused) return;
        this.pause("manual");
        break;
      }
      case "resume": {
        if (!masterOnly() || !s.paused) return;
        if (isParty(s.game)) partyShift(s.game, now - s.paused.since);
        else if (s.game) gameResume(s.game, now);
        s.paused = null;
        break;
      }
      case "resetScores": {
        if (!masterOnly() || s.phase !== "lobby") return;
        for (const p of Object.values(s.players)) p.score = 0;
        break;
      }
      case "endRoom": {
        if (!masterOnly()) return;
        await this.destroy();
        return;
      }
      default:
        return;
    }
    this.settleAudio();
    this.save();
    this.broadcast();
    await this.scheduleAlarm();
  }

  // ---------- Pomocné ----------

  private pause(reason: PauseInfo["reason"]) {
    const s = this.state!;
    s.paused = { reason, since: Date.now() };
    if (s.game) gamePause(s.game, Date.now());
  }

  /** Avatar slouží v hrách jako podpis, tak ať ho nemají dva lidi stejný. */
  private freeAvatar(want: string): string {
    const taken = new Set(Object.values(this.state!.players).filter((p) => p.role === "player").map((p) => p.avatar));
    if (!taken.has(want)) return want;
    const free = AVATARS.filter((a) => !taken.has(a));
    return free.length ? free[Math.floor(Math.random() * free.length)] : want;
  }

  /** Kdo je připojený a hraje (pro společné hry). */
  private partyCtx(now: number, exclude?: WebSocket): PartyCtx {
    const online = this.connectedIds(exclude);
    return { now, active: this.participantIds().filter((id) => online.has(id)) };
  }

  /** Obrazovka, na kterou nikdo neklepl, je němá. Pak hraje radši telefon mastera. */
  private tvSound(connected: Set<string>): boolean {
    return Object.values(this.state!.players).some((p) => p.role === "screen" && p.sound && connected.has(p.id));
  }

  private playsAudio(p: Player, tvSound: boolean): boolean {
    const s = this.state!;
    const mode = s.game ? gameAudioMode(s.game) : null;
    if (mode === "host") return tvSound ? p.role === "screen" : p.id === s.masterId;
    return mode === "all";
  }

  /** Opening začne, až mají hudbu staženou všechna připojená zařízení, která ji mají hrát. */
  private settleAudio(exclude?: WebSocket) {
    const s = this.state!;
    if (s.game?.kind !== "opening" || s.paused) return;
    const connected = this.connectedIds(exclude);
    const tv = this.tvSound(connected);
    openingSettle(s.game, Object.values(s.players).filter((p) => connected.has(p.id) && this.playsAudio(p, tv)).map((p) => p.id), Date.now());
  }

  /** Připíše hráčům body, které jim společná hra právě dala. */
  private payAward() {
    const s = this.state!;
    if (!isParty(s.game)) return;
    for (const [id, p] of Object.entries(s.game.award)) if (s.players[id]) s.players[id].score += p;
    s.game.award = {};
  }

  /** Někdo přišel nebo odešel: hra už třeba nemá na koho čekat. */
  private presence(exclude?: WebSocket) {
    const s = this.state!;
    if (!isParty(s.game) || s.paused) return;
    partyPresence(s.game, this.partyCtx(Date.now(), exclude));
    this.payAward();
  }

  private reveal() {
    const s = this.state!;
    if (!s.game || !gameCanReveal(s.game)) return;
    const points = gameReveal(s.game);
    for (const [teamId, p] of Object.entries(points)) {
      const team = s.teams.find((t) => t.id === teamId);
      for (const id of team?.memberIds ?? []) {
        const pl = s.players[id];
        if (pl) pl.score += p;
      }
    }
  }

  private participantIds(): string[] {
    const s = this.state!;
    return Object.values(s.players)
      .filter((p) => p.role === "player" && (s.masterPlays || p.id !== s.masterId))
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => p.id);
  }

  private teamsInput(): TeamsInput {
    const s = this.state!;
    const names: Record<string, string> = {};
    for (const p of Object.values(s.players)) names[p.id] = p.name;
    return { participantIds: this.participantIds(), names, size: s.teamSize, teams: s.teams };
  }

  private refreshTeams() {
    const s = this.state!;
    s.teams = normalizeTeams(this.teamsInput());
  }

  private teamOf(playerId: string): string | null {
    return this.state!.teams.find((t) => t.memberIds.includes(playerId))?.id ?? null;
  }

  /** Týmy, které mají aspoň jednoho připojeného člena (na ty se čeká s odpovědí). */
  private activeTeamIds(): string[] {
    const connected = this.connectedIds();
    return this.state!.teams.filter((t) => t.memberIds.some((id) => connected.has(id))).map((t) => t.id);
  }

  /** Body turnaje patří týmům, takže se během něj nesmí rozházet. Přesunout jednoho člověka jde. */
  private cupLocksTeams(ws: WebSocket): boolean {
    if (!cupRunning(this.state?.cup)) return false;
    this.sendTo(ws, { t: "error", code: "cup", message: "Během turnaje se týmy nemíchají. Jde jen přesunout jednoho hráče." });
    return true;
  }

  private scores(): Record<string, number> {
    return Object.fromEntries(Object.values(this.state!.players).filter((p) => p.role === "player").map((p) => [p.id, p.score]));
  }

  private standings(): Standing[] {
    return Object.values(this.state?.players ?? {})
      .filter((p) => p.role === "player")
      .sort((a, b) => b.score - a.score)
      .map((p) => ({ name: p.name, avatar: p.avatar, score: p.score }));
  }

  private async destroy() {
    const standings = this.standings();
    if (this.state) this.state.phase = "ended";
    for (const w of this.ctx.getWebSockets()) {
      this.sendTo(w, { t: "ended", standings });
      try {
        w.close(4000, "ended");
      } catch {
        /* nic */
      }
    }
    this.state = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private sendTo(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* spojení už neexistuje */
    }
  }

  private broadcast(exclude?: WebSocket) {
    const connected = this.connectedIds(exclude);
    for (const w of this.openSockets(exclude)) {
      const a = w.deserializeAttachment() as Attachment | null;
      if (!a?.playerId) continue;
      this.sendTo(w, { t: "state", view: this.viewFor(a.playerId, connected) });
    }
  }

  private viewFor(viewerId: string, connected: Set<string>): RoomView {
    const s = this.state!;
    const viewer = s.players[viewerId];
    const isMaster = viewerId === s.masterId;
    const teamIdOf = new Map<string, string>();
    for (const t of s.teams) for (const id of t.memberIds) teamIdOf.set(id, t.id);

    const players: PublicPlayer[] = Object.values(s.players)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        role: p.role,
        connected: connected.has(p.id),
        isMaster: p.id === s.masterId,
        score: p.score,
        teamId: teamIdOf.get(p.id) ?? null,
        list: p.list ?? null,
        wish: p.wish ?? null,
      }));

    const nameOf = (id: string) => s.players[id]?.name ?? "?";
    const tvSound = this.tvSound(connected);
    const isAudioDevice = !!viewer && this.playsAudio(viewer, tvSound);
    const game = s.game
      ? gameView(s.game, {
          myTeamId: viewer?.role === "player" ? teamIdOf.get(viewerId) ?? null : null,
          isMaster,
          masterPlays: s.masterPlays,
          isAudioDevice,
          isScreen: viewer?.role === "screen",
          viewerId,
          active: this.participantIds().filter((id) => connected.has(id)),
          teamIds: s.teams.map((t) => t.id),
          nameOf,
        })
      : null;

    return {
      code: s.code,
      phase: s.phase,
      serverNow: Date.now(),
      me: viewer ? { id: viewer.id, role: viewer.role, name: viewer.name, avatar: viewer.avatar, isMaster } : null,
      masterId: s.masterId,
      masterConnected: !!s.masterId && connected.has(s.masterId),
      masterAwaySince: s.masterAwaySince,
      claimAfterMs: this.claimMs,
      masterPlays: s.masterPlays,
      off: isMaster ? s.off ?? DEFAULT_OFF : null,
      offSet: !!s.off,
      tvSound,
      players,
      teamSize: s.teamSize,
      teams: s.teams,
      paused: s.paused,
      game,
      cup: s.cup ? cupView(s.cup, s.teams.map((t) => t.id)) : null,
    };
  }
}
