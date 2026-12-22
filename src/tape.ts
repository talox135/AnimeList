// Nahrávky z hry Pozpátku: mikrofon, otočení, zabalení pro server a přehrání.
import { useRef, useState } from "react";
import { TAPE_RATE } from "../shared/protocol";
import { audio, audioSession } from "./fx";

const MAX_MS = 5000;

/** Zvuk jako vzorky 16 kHz mono, ořízlé o ticho a zesílené na plnou hlasitost. */
export function tidy(b: AudioBuffer): Float32Array {
  const step = b.sampleRate / TAPE_RATE;
  const n = Math.floor(b.length / step);
  const chans = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (const c of chans) for (let k = from; k < to; k++) sum += c[k];
    out[i] = sum / ((to - from) * chans.length);
  }
  const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  if (peak < 0.002) return new Float32Array(0); // jen ticho
  let a = 0;
  let z = n - 1;
  while (a < z && Math.abs(out[a]) < peak * 0.06) a++;
  while (z > a && Math.abs(out[z]) < peak * 0.06) z--;
  const pad = Math.round(TAPE_RATE * 0.12);
  return out.slice(Math.max(0, a - pad), Math.min(n, z + pad)).map((x) => (x / peak) * 0.95);
}

export const flip = (s: Float32Array) => Float32Array.from(s).reverse();

const MU = 255;
export function pack(s: Float32Array): string {
  let bin = "";
  for (const x of s) bin += String.fromCharCode(Math.round(((Math.sign(x) * Math.log1p(MU * Math.abs(x))) / Math.log1p(MU)) * 127) + 128);
  return btoa(bin);
}
export function unpack(d: string): Float32Array {
  const bin = atob(d);
  const out = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    const y = (bin.charCodeAt(i) - 128) / 127;
    out[i] = (Math.sign(y) * (Math.pow(1 + MU, Math.abs(y)) - 1)) / MU;
  }
  return out;
}

let playing: AudioBufferSourceNode | null = null;

/** Pustí vzorky. Vrací false, když prohlížeč zvuk ještě nedovolil a je potřeba klepnout. */
export async function play(s: Float32Array, onEnd?: () => void): Promise<boolean> {
  const c = audio();
  if (!c || !s.length) return false;
  audioSession("playback");
  // Bez klepnutí prohlížeč zvuk nepustí a resume() nemusí nikdy skončit.
  if (c.state !== "running") await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
  if ((c.state as string) !== "running") return false;
  stopTape();
  const b = c.createBuffer(1, s.length, TAPE_RATE);
  b.getChannelData(0).set(s);
  const n = c.createBufferSource();
  n.buffer = b;
  n.connect(c.destination);
  n.onended = () => {
    if (playing === n) playing = null;
    onEnd?.();
  };
  n.start();
  playing = n;
  return true;
}
export function stopTape() {
  try {
    playing?.stop();
  } catch {
    /* už dohrálo */
  }
  playing = null;
}

/** Nahraje pár vteřin z mikrofonu. */
export function useMic() {
  const [state, setState] = useState<"idle" | "wait" | "rec" | "busy">("idle");
  const [error, setError] = useState<{ text: string; noMic: boolean } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const start = async (done: (s: Float32Array) => void) => {
    setError(null);
    stopTape();
    setState("wait");
    const c = audio();
    let stream: MediaStream;
    try {
      audioSession("play-and-record");
      // Potlačení šumu a ozvěny by řeč pozpátku bralo jako hluk a uřízlo ji.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
    } catch {
      audioSession("auto");
      setState("idle");
      setError({ noMic: true, text: "Bez mikrofonu to nejde. Povol ho v nastavení prohlížeče a zkus to znovu, nebo hlášku pozpátku prostě řekni nahlas." });
      return;
    }
    try {
      const r = new MediaRecorder(stream);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && parts.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        audioSession("playback");
        setState("busy");
        try {
          const s = tidy(await c!.decodeAudioData(await new Blob(parts, { type: r.mimeType }).arrayBuffer()));
          if (s.length < TAPE_RATE * 0.3) setError({ noMic: false, text: "Nic nebylo slyšet. Zkus to znovu a mluv blíž k telefonu." });
          else done(s);
        } catch {
          setError({ noMic: false, text: "Nahrávka se nepovedla, zkus to znovu." });
        }
        setState("idle");
      };
      r.start();
      rec.current = r;
      setState("rec");
      window.setTimeout(() => r.state === "recording" && r.stop(), MAX_MS);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setState("idle");
      setError({ noMic: true, text: "Tenhle prohlížeč neumí nahrávat. Hlášku pozpátku řekni nahlas." });
    }
  };
  return { state, error, start, stop: () => rec.current?.state === "recording" && rec.current.stop() };
}
