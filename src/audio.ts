// Přehrávání ukázek openingů. Jeden skrytý <video> prvek na celou aplikaci:
// telefony (hlavně iPhone) dovolí přehrávat zvuk až po klepnutí, takže prvek
// "odemkneme" při prvním doteku a pak už ho jen přepínáme na další ukázky.
import { useEffect, useRef, useState } from "react";
import type { ClientMsg, OpeningView } from "../shared/protocol";
import { song } from "./songs";

const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

let el: HTMLVideoElement | null = null;
let unlocked = false;
const listeners = new Set<() => void>();

function media(): HTMLVideoElement {
  if (!el) {
    el = document.createElement("video");
    el.setAttribute("playsinline", "");
    el.playsInline = true;
    el.preload = "auto";
    el.style.position = "fixed";
    el.style.width = "1px";
    el.style.height = "1px";
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
    document.body.appendChild(el);
  }
  return el;
}

export function isAudioUnlocked() {
  return unlocked;
}
export function onAudioUnlock(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

let want = false; // ukázka má zrovna hrát, takže ji odemčení nesmí zastavit
let tapped = false; // zkouška už běží

/** Zavolat z klepnutí (gesta). Odemkne přehrávání zvuku na celý zbytek večera. */
export function unlockAudio() {
  if (unlocked || tapped) return;
  const m = media();
  if (!m.src) m.src = SILENT;
  tapped = true;
  m.play()
    .then(() => {
      if (!want) m.pause();
      unlocked = true;
      listeners.forEach((f) => f());
    })
    .catch(() => {})
    .finally(() => (tapped = false));
}

if (typeof document !== "undefined") {
  // Na dotyku se za klepnutí počítá až zvednutí prstu, proto nestačí jen pointerdown.
  const events = ["pointerdown", "pointerup", "click", "keydown"];
  const onGesture = () => {
    if (unlocked) events.forEach((e) => document.removeEventListener(e, onGesture, true));
    else unlockAudio();
  };
  events.forEach((e) => document.addEventListener(e, onGesture, true));
}

/** Ztlumení ukázek jen na tomhle zařízení (třeba když vedle hraje druhý mobil). */
export function setSongMuted(v: boolean) {
  media().muted = v;
  listeners.forEach((f) => f());
}
export const isSongMuted = () => !!el?.muted;

export interface AudioStatus {
  blocked: boolean; // prohlížeč nedovolil spustit zvuk – je potřeba klepnout
  playing: boolean;
  failed: boolean; // ukázku se nepodařilo načíst
}

const LATE_S = 0.15; // o kolik se smí přehrávání rozejít s ostatními, než se srovná

/**
 * Řídí přehrávání podle stavu hry. Ukázku stáhne celou předem, nahlásí serveru, že ji má,
 * a pustí ji přesně v čase startAt (čas serveru), takže hraje všem naráz.
 */
export function useOpeningAudio(g: OpeningView | null, paused: boolean, now: () => number, send?: (m: ClientMsg) => void): AudioStatus & { retry: () => void } {
  const audio = g?.audio ?? null;
  const [status, setStatus] = useState<AudioStatus>({ blocked: false, playing: false, failed: false });
  const [ready, setReady] = useState(""); // která ukázka je v přehrávači připravená
  const key = audio ? `${g!.index}|${audio.src}|${audio.alt}` : "";
  const offset = useRef(0);
  const [, force] = useState(0);

  useEffect(() => {
    const f = () => force((x) => x + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);

  // Nová ukázka: stáhnout, dát do přehrávače a dát vědět serveru
  const index = g?.index ?? 0;
  useEffect(() => {
    if (!audio) return;
    let live = true;
    const m = media();
    const loaded = () => live && send?.({ t: "game.loaded", index });
    const giveUp = () => {
      if (!live) return;
      setStatus({ blocked: false, playing: false, failed: true });
      loaded();
    };
    offset.current = audio.offset;
    setReady("");
    setStatus({ blocked: false, playing: false, failed: false });
    want = false;
    m.pause();

    let second = false;
    const onReady = () => {
      if (!live || m.src !== wanted) return;
      setReady(key);
      loaded();
    };
    const onMeta = () => {
      if (Number.isFinite(m.duration) && offset.current > m.duration - 10) offset.current = 0;
    };
    const onError = () => {
      if (!live || m.src !== wanted) return;
      // Poslední pokus: video verze přímo ze serveru.
      if (!second && audio.alt && wanted !== audio.alt) {
        second = true;
        put(audio.alt);
      } else giveUp();
    };
    const onPlay = () => live && setStatus((st) => ({ ...st, playing: true, blocked: false }));
    const onPause = () => live && setStatus((st) => ({ ...st, playing: false }));
    let wanted = "";
    const put = (url: string) => {
      wanted = url;
      m.src = url;
      m.load();
    };
    m.addEventListener("loadedmetadata", onMeta);
    m.addEventListener("canplay", onReady);
    m.addEventListener("error", onError);
    m.addEventListener("playing", onPlay);
    m.addEventListener("pause", onPause);
    void song(audio.src, audio.alt).then((s) => {
      if (!live) return;
      if (!s) return giveUp();
      put(s.url);
      // Celá v paměti: na nic dalšího se nečeká. iPhone by "canplay" bez klepnutí ani neposlal.
      if (s.local) {
        setReady(key);
        loaded();
      }
    });
    const patience = window.setTimeout(() => {
      if (!live) return;
      if (wanted) setReady(key);
      loaded();
    }, 9000);
    return () => {
      live = false;
      window.clearTimeout(patience);
      m.removeEventListener("loadedmetadata", onMeta);
      m.removeEventListener("canplay", onReady);
      m.removeEventListener("error", onError);
      m.removeEventListener("playing", onPlay);
      m.removeEventListener("pause", onPause);
      m.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const stage = g?.stage;
  const startAt = audio?.startAt ?? null;

  // Další ukázka se stáhne, zatímco hraje tahle
  const next = audio?.next;
  useEffect(() => {
    if (next && ready === key && stage !== "ready") void song(next.src, next.alt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.src, ready, key, stage]);

  const play = () => {
    const m = media();
    want = true;
    return m
      .play()
      .then(() => setStatus((st) => (st.blocked ? { ...st, blocked: false } : st)))
      .catch((e: unknown) => {
        if (want && e instanceof DOMException && e.name === "NotAllowedError") setStatus((st) => ({ ...st, blocked: true }));
      });
  };

  // Hraní: naplánovat start, pak hlídat, jestli hraje a jestli se nerozešlo s ostatními
  const on = !!audio && !paused && startAt !== null && (stage === "question" || stage === "reveal") && ready === key;
  useEffect(() => {
    const m = media();
    if (!on || startAt === null) {
      if (stage !== "question" && stage !== "reveal") want = false;
      if (!on) {
        want = false;
        m.pause();
      }
      return;
    }
    const at = () => offset.current + (now() - startAt) / 1000;
    let lag = 0; // jak dlouho tomuhle telefonu trvá, než se po posunu rozehraje
    const sync = () => {
      const t = Math.max(offset.current, at() + lag);
      if (Number.isFinite(m.duration) && t > m.duration) return;
      m.currentTime = t;
    };
    let fixes = 0;
    const check = () => {
      if (m.ended || (Number.isFinite(m.duration) && at() > m.duration)) return;
      if (m.paused) {
        sync();
        void play();
        return;
      }
      const late = at() - m.currentTime;
      // Pár jemných srovnání po startu, pak už jen když se to rozejde hodně, ať to neškube.
      if (Math.abs(late) > (fixes < 3 ? LATE_S : 0.6)) {
        // Poprvé jen srovnat (rozjezd bývá pomalejší). Zbude-li rozdíl i pak, je to tím, jak dlouho trvá posun.
        if (fixes++) lag = Math.max(0, Math.min(0.5, lag + late));
        sync();
      }
    };
    const before = startAt - now();
    if (before > 0) {
      m.pause();
      m.currentTime = offset.current;
    }
    let watch = 0;
    const start = window.setTimeout(() => {
      if (before <= 0) sync();
      void play();
      watch = window.setInterval(check, 900);
    }, Math.max(0, before));
    return () => {
      window.clearTimeout(start);
      window.clearInterval(watch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, startAt, key]);

  // Když tohle zařízení přestane pouštět zvuk (konec hry, jiné nastavení), ztišit.
  useEffect(() => {
    if (!audio) {
      want = false;
      media().pause();
    }
  }, [audio]);

  return { ...status, retry: () => (on ? void play() : unlockAudio()) };
}
