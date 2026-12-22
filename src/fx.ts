// Efekty: krátké zvuky (syntetizované, žádné soubory), vibrace a sběrnice pro částice.
type Sfx = "tap" | "pop" | "good" | "bad" | "tick" | "whoosh" | "gong" | "fanfare" | "hit" | "boom" | "alarm" | "charge" | "drum";

export type FxEvent =
  | { t: "firework"; count?: number }
  | { t: "confetti"; amount?: number }
  | { t: "sparks"; x: number; y: number; color?: string }
  | { t: "react"; e: string; name?: string; avatar?: string }
  | { t: "impact"; jp: string; text: string; tone: "good" | "bad" | "gold" }
  | { t: "wipe"; text: string }
  | { t: "shake" };

const listeners = new Set<(e: FxEvent) => void>();
export function onFx(f: (e: FxEvent) => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
export function fx(e: FxEvent) {
  listeners.forEach((f) => f(e));
}

export const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Zvuk ----------

const MUTE_KEY = "as:mute";
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();
let ctx: AudioContext | null = null;
let host = false; // společné zvuky (tikání, fanfáry) hraje jen TV, nebo bez ní telefon mastera

export const isMuted = () => muted;
export function setMuted(v: boolean) {
  muted = v;
  try {
    localStorage.setItem(MUTE_KEY, v ? "1" : "0");
  } catch {
    /* nic */
  }
}
export function setHostAudio(v: boolean) {
  host = v;
}

if (typeof document !== "undefined") {
  const wake = () => {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === "suspended") void ctx.resume();
    } catch {
      /* bez zvuku */
    }
  };
  document.addEventListener("pointerdown", wake, { passive: true });
  document.addEventListener("keydown", wake);
  // Drobné cvaknutí na všech tlačítkách.
  document.addEventListener(
    "click",
    (e) => {
      const b = (e.target as HTMLElement | null)?.closest?.("button");
      if (b && !b.disabled && !b.dataset.quiet) sfx("tap");
    },
    { passive: true },
  );
}

function tone(freq: number, at: number, len: number, type: OscillatorType, vol: number, to?: number) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + len + 0.03);
}

let noiseBuf: AudioBuffer | null = null;
function noise(at: number, len: number, vol: number, from: number, to: number, q = 1) {
  const c = ctx!;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + len);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(f).connect(g).connect(c.destination);
  s.start(at);
  s.stop(at + len);
}

/** shared = zvuk pro celou místnost, zahraje jen jedno zařízení. */
export function sfx(name: Sfx, shared = false) {
  if (muted || !ctx || ctx.state !== "running" || (shared && !host)) return;
  const t = ctx.currentTime + 0.005;
  switch (name) {
    case "tap":
      tone(520, t, 0.05, "triangle", 0.05, 380);
      break;
    case "pop":
      tone(320, t, 0.09, "sine", 0.12, 760);
      break;
    case "good":
      [660, 880, 1320].forEach((f, i) => tone(f, t + i * 0.08, 0.22, "triangle", 0.14));
      break;
    case "bad":
      tone(240, t, 0.28, "sawtooth", 0.08, 120);
      tone(180, t + 0.14, 0.35, "sawtooth", 0.07, 80);
      break;
    case "tick":
      tone(1100, t, 0.035, "square", 0.04);
      break;
    case "whoosh":
      noise(t, 0.38, 0.22, 300, 3200, 0.8);
      break;
    case "drum":
      tone(150, t, 0.2, "sine", 0.35, 55);
      noise(t, 0.06, 0.1, 1800, 600);
      break;
    case "gong":
      [98, 147, 233].forEach((f, i) => tone(f, t, 1.4 - i * 0.3, "sine", 0.2 / (i + 1)));
      noise(t, 0.25, 0.08, 2600, 900);
      break;
    case "fanfare":
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + [0, 0.13, 0.26, 0.42, 0.62, 0.74][i], i === 5 ? 0.7 : 0.2, "triangle", 0.15));
      break;
    case "hit":
      noise(t, 0.12, 0.3, 1400, 300);
      tone(190, t, 0.14, "square", 0.08, 70);
      break;
    case "boom":
      noise(t, 0.7, 0.45, 700, 60, 0.6);
      tone(110, t, 0.6, "sine", 0.4, 34);
      break;
    case "alarm":
      tone(620, t, 0.16, "square", 0.05);
      tone(470, t + 0.17, 0.2, "square", 0.05);
      break;
    case "charge":
      tone(140, t, 1.9, "sawtooth", 0.07, 900);
      break;
  }
}

export function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* nic */
  }
}
