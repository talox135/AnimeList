// Efekty: krátké zvuky (syntetizované, žádné soubory), vibrace a sběrnice pro částice.
export type Sfx = "tap" | "pop" | "good" | "bad" | "tick" | "whoosh" | "gong" | "fanfare" | "hit" | "boom" | "alarm" | "charge" | "drum" | "reel" | "latch";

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
export const isHostAudio = () => host;

/** Společný AudioContext i pro nahrávky. Null = prohlížeč zvuk neumí. */
export function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume();
  } catch {
    return null;
  }
  return ctx;
}

/** iPhone jinak ztlumí zvuk přepínačem na boku a po nahrávání ho pouští potichu do sluchátka. */
export function audioSession(type: "auto" | "playback" | "play-and-record") {
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (s) s.type = type;
  } catch {
    /* starší prohlížeč */
  }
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
    case "reel": // zub kola pod šipkou bedny
      tone(1750, t, 0.03, "square", 0.07, 900);
      noise(t, 0.02, 0.09, 3200, 1400);
      break;
    case "latch":
      noise(t, 0.05, 0.3, 2400, 900, 2);
      tone(210, t + 0.02, 0.1, "square", 0.09, 90);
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

/** Hlasitá smyčka do sluchátek, aby hráč neslyšel ostatní. Vrací funkci na vypnutí. */
export function earNoise(): () => void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
  } catch {
    return () => {};
  }
  const c = ctx;
  const out = c.createGain();
  out.gain.value = 0.5;
  out.connect(c.destination);
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < d.length; i++) {
    b = (b + 0.03 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = b * 3 + (Math.random() * 2 - 1) * 0.08;
  }
  const n = c.createBufferSource();
  n.buffer = buf;
  n.loop = true;
  n.connect(out);
  n.start();
  const notes = [220, 262, 330, 392, 440, 392, 330, 262];
  let i = 0;
  const id = window.setInterval(() => {
    const t = c.currentTime + 0.02;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sawtooth";
    o.frequency.value = notes[i % 8] * (i % 32 > 15 ? 0.89 : 1);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.2);
    if (i % 2 === 0) tone(i % 4 ? 160 : 90, t, 0.12, "square", 0.25, 45);
    i++;
  }, 170);
  return () => {
    window.clearInterval(id);
    n.stop();
    out.disconnect();
  };
}

export function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* nic */
  }
}
