// Přehrávání ukázek openingů. Jeden skrytý <video> prvek na celou aplikaci:
// telefony (hlavně iPhone) dovolí přehrávat zvuk až po klepnutí, takže prvek
// "odemkneme" při prvním doteku a pak už ho jen přepínáme na další ukázky.
import { useEffect, useRef, useState } from "react";
import type { OpeningView } from "../shared/protocol";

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

function canPlayOgg(m: HTMLMediaElement) {
  return !!(m.canPlayType('audio/ogg; codecs="opus"') || m.canPlayType('audio/ogg; codecs="vorbis"'));
}

export interface AudioStatus {
  blocked: boolean; // prohlížeč nedovolil spustit zvuk – je potřeba klepnout
  playing: boolean;
  failed: boolean; // ukázku se nepodařilo načíst
}

/**
 * Řídí přehrávání podle stavu hry: v "ready" načte ukázku, v "question" hraje
 * (synchronizovaně s časem serveru), v "reveal" nechá dohrát, pauza = pauza.
 */
export function useOpeningAudio(g: OpeningView | null, paused: boolean, now: () => number): AudioStatus & { retry: () => void } {
  const audio = g?.audio ?? null;
  const [status, setStatus] = useState<AudioStatus>({ blocked: false, playing: false, failed: false });
  const srcKey = audio ? `${audio.src}|${audio.alt}|${audio.offset}` : "";
  const offsetRef = useRef(0);
  const triedAlt = useRef(false);
  const [, force] = useState(0);

  useEffect(() => {
    const f = () => force((x) => x + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);

  // Nová ukázka -> načíst
  useEffect(() => {
    if (!audio) return;
    const m = media();
    const first = audio.src && canPlayOgg(m) ? audio.src : audio.alt ?? audio.src;
    if (!first) {
      setStatus({ blocked: false, playing: false, failed: true });
      return;
    }
    triedAlt.current = first === audio.alt;
    offsetRef.current = audio.offset;
    setStatus({ blocked: false, playing: false, failed: false });

    const onMeta = () => {
      if (Number.isFinite(m.duration) && offsetRef.current > m.duration - 10) offsetRef.current = 0;
    };
    const onError = () => {
      const alt = triedAlt.current ? audio.src : audio.alt;
      if (alt && !triedAlt.current) {
        triedAlt.current = true;
        m.src = alt;
        m.load();
      } else {
        setStatus((st) => ({ ...st, failed: true, playing: false }));
      }
    };
    const onPlay = () => setStatus((st) => ({ ...st, playing: true, blocked: false }));
    const onPause = () => setStatus((st) => ({ ...st, playing: false }));
    m.addEventListener("loadedmetadata", onMeta);
    m.addEventListener("error", onError);
    m.addEventListener("playing", onPlay);
    m.addEventListener("pause", onPause);
    m.pause();
    m.src = first;
    m.load();
    return () => {
      m.removeEventListener("loadedmetadata", onMeta);
      m.removeEventListener("error", onError);
      m.removeEventListener("playing", onPlay);
      m.removeEventListener("pause", onPause);
      m.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcKey]);

  const stage = g?.stage;
  const startAt = audio?.startAt ?? null;
  const replay = audio?.replay ?? 0;

  const play = () => {
    const m = media();
    want = true;
    m.play()
      .then(() => setStatus((st) => ({ ...st, blocked: false })))
      .catch((e: unknown) => {
        if (want && e instanceof DOMException && e.name === "NotAllowedError") setStatus((st) => ({ ...st, blocked: true }));
      });
  };

  // Hraní podle fáze kola
  useEffect(() => {
    if (!audio) return;
    const m = media();
    if (paused || stage === "final") {
      want = false;
      m.pause();
      return;
    }
    if (stage === "ready") {
      want = false;
      m.pause();
      if (m.readyState >= 1) m.currentTime = offsetRef.current;
      return;
    }
    if (stage === "question" && startAt !== null) {
      const target = offsetRef.current + Math.max(0, (now() - startAt) / 1000);
      if (Math.abs(m.currentTime - target) > 1.2) m.currentTime = target;
      play();
      return;
    }
    if (stage === "reveal" && m.paused && !m.ended) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcKey, stage, paused, startAt]);

  // Master zmáčkl "znovu"
  const lastReplay = useRef(replay);
  useEffect(() => {
    if (!audio || replay === lastReplay.current) return;
    lastReplay.current = replay;
    const m = media();
    m.currentTime = offsetRef.current;
    if (!paused) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // Když tohle zařízení přestane pouštět zvuk (konec hry, jiné nastavení), ztišit.
  useEffect(() => {
    if (!audio) {
      want = false;
      media().pause();
    }
  }, [audio]);

  return { ...status, retry: play };
}
