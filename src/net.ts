// Připojení k místnosti přes WebSocket s automatickým obnovením spojení.
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_V, type ClientMsg, type RoomView, type ServerMsg, type Standing } from "../shared/protocol";
import { fx, sfx } from "./fx";
import { store } from "./storage";

export interface HelloInfo {
  name?: string;
  avatar?: string;
  asScreen: boolean;
}

/** Tahy štětcem z hry Kreslení, chodí mimo stav místnosti. */
export type InkMsg = Extract<ServerMsg, { t: "ink" }>;
const inkListeners = new Set<(m: InkMsg) => void>();
export function onInk(f: (m: InkMsg) => void) {
  inkListeners.add(f);
  return () => void inkListeners.delete(f);
}

/** Nahrávka z Pozpátku, taky mimo stav místnosti. Poslední si pamatujeme, ať jde pustit znovu. */
export type TapeMsg = Extract<ServerMsg, { t: "tape" }>;
const tapeListeners = new Set<(m: TapeMsg) => void>();
export function onTape(f: (m: TapeMsg) => void) {
  tapeListeners.add(f);
  return () => void tapeListeners.delete(f);
}

export type ConnStatus = "connecting" | "open" | "reconnecting";

export interface RoomConn {
  status: ConnStatus;
  view: RoomView | null;
  fatal: { code: string; message: string } | null;
  ended: Standing[] | null;
  kicked: boolean;
  replaced: boolean;
  toast: string | null;
  send: (msg: ClientMsg) => void;
  now: () => number; // čas serveru
  retryHere: () => void;
}

const PING_EVERY = 12_000;
const PONG_TIMEOUT = 7_000;

export function useRoom(code: string, hello: HelloInfo | null): RoomConn {
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [view, setView] = useState<RoomView | null>(null);
  const [fatal, setFatal] = useState<RoomConn["fatal"]>(null);
  const [ended, setEnded] = useState<Standing[] | null>(null);
  const [kicked, setKicked] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const viewRef = useRef<RoomView | null>(null);
  const offsetRef = useRef(0);
  const helloRef = useRef(hello);
  helloRef.current = hello;
  const toastTimer = useRef<number | undefined>(undefined);

  const enabled = hello !== null;

  useEffect(() => {
    if (!enabled) return;
    const asScreen = helloRef.current?.asScreen ?? false;
    let stopped = false;
    let attempt = 0;
    let recalled = false;
    let retryTimer: number | undefined;
    let pingTimer: number | undefined;
    let pongTimer: number | undefined;

    const stop = () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      window.clearInterval(pingTimer);
      window.clearTimeout(pongTimer);
    };

    const connect = () => {
      if (stopped) return;
      window.clearTimeout(retryTimer);
      window.clearInterval(pingTimer);
      window.clearTimeout(pongTimer);
      setStatus(attempt === 0 && !wsRef.current ? "connecting" : "reconnecting");
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${location.host}/api/rooms/${code}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const h = helloRef.current;
        let token = store.getToken(code, asScreen);
        if (!token) {
          token = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, "0")).join("");
          store.setToken(code, token, asScreen);
        }
        const msg: ClientMsg = { t: "hello", token, name: h?.name, avatar: h?.avatar, asScreen, v: APP_V };
        ws.send(JSON.stringify(msg));
        pingTimer = window.setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send("ping");
          window.clearTimeout(pongTimer);
          pongTimer = window.setTimeout(() => ws.close(), PONG_TIMEOUT);
        }, PING_EVERY);
      };

      ws.onmessage = (e) => {
        if (e.data === "pong") {
          window.clearTimeout(pongTimer);
          return;
        }
        let msg: ServerMsg;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        switch (msg.t) {
          case "welcome":
            attempt = 0;
            store.setToken(code, msg.token, asScreen);
            // Jednou za připojení stránky: co už jsem někdy viděl, ať to hry nechají na konec.
            if (!asScreen && !recalled) {
              recalled = true;
              const k = store.memory();
              if (k.length) ws.send(JSON.stringify({ t: "memory", k } satisfies ClientMsg));
            }
            break;
          case "seen":
            store.remember(msg.k);
            break;
          case "forget":
            store.forget();
            break;
          case "state":
            attempt = 0;
            offsetRef.current = msg.view.serverNow - Date.now();
            viewRef.current = msg.view;
            setView(msg.view);
            setStatus("open");
            break;
          case "error":
            if (msg.fatal) {
              stop();
              if (msg.code === "unknown_token" || msg.code === "room_not_found") store.clearToken(code, asScreen);
              setFatal({ code: msg.code, message: msg.message });
            } else {
              setToast(msg.message);
              window.clearTimeout(toastTimer.current);
              toastTimer.current = window.setTimeout(() => setToast(null), 3000);
            }
            break;
          case "fx": {
            const p = viewRef.current?.players.find((x) => x.id === msg.pid);
            fx({ t: "react", e: msg.e, name: p?.name, avatar: p?.avatar });
            sfx("pop", true);
            break;
          }
          case "ink":
            inkListeners.forEach((f) => f(msg));
            break;
          case "tape":
            tapeListeners.forEach((f) => f(msg));
            break;
          case "kicked":
            stop();
            store.clearToken(code, asScreen);
            setKicked(true);
            break;
          case "ended":
            stop();
            store.clearToken(code, asScreen);
            setEnded(msg.standings);
            break;
        }
      };

      ws.onclose = (e) => {
        window.clearInterval(pingTimer);
        window.clearTimeout(pongTimer);
        if (wsRef.current !== ws || stopped) return;
        if (e.code === 4005) {
          // Stejný hráč se připojil z jiného okna – tady přestaneme, ať se okna nepřetahují.
          stop();
          setReplaced(true);
          return;
        }
        if ([4000, 4001, 4002, 4003, 4004, 4006].includes(e.code)) return; // řeší zprávy výše
        setStatus("reconnecting");
        const delay = Math.min(5000, 400 * 2 ** attempt);
        attempt++;
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    const wake = () => {
      if (stopped || document.visibilityState !== "visible") return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        attempt = 0;
        connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        // Po probuzení telefonu ověříme, že spojení opravdu žije.
        ws.send("ping");
        window.clearTimeout(pongTimer);
        pongTimer = window.setTimeout(() => ws.close(), 3000);
      }
    };

    connect();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
  }, [code, enabled, generation]);

  const send = useCallback((msg: ClientMsg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  const now = useCallback(() => Date.now() + offsetRef.current, []);

  const retryHere = useCallback(() => {
    setReplaced(false);
    setGeneration((g) => g + 1);
  }, []);

  return { status, view, fatal, ended, kicked, replaced, toast, send, now, retryHere };
}

/** Udrží displej rozsvícený, dokud je hra otevřená (kde to prohlížeč umí). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const l = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
        if (cancelled) void l.release();
        else lock = l;
      } catch {
        /* uživatel nepovolil / nepodporováno */
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") void request();
    };
    void request();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

/** Překreslí komponentu několikrát za vteřinu (pro odpočty). */
export function useTicker(active: boolean, ms = 200) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick((t) => t + 1), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
}
