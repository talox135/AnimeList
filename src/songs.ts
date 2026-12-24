// Ukázky openingů stažené celé předem, aby začaly hrát hned a všem naráz. Kdyby se je přehrávač
// stahoval po kouskách sám, na pomalé síti by začal pozdě, nebo by ho AnimeThemes přibrzdily.

export interface Song {
  url: string; // blob: (celá v paměti), nebo přímá adresa, když stáhnout nejde
  local: boolean;
}

const KEEP = 4;
const cache = new Map<string, Promise<Song | null>>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function playsOgg() {
  const a = document.createElement("audio");
  return !!a.canPlayType('audio/ogg; codecs="opus"');
}

async function download(url: string): Promise<ArrayBuffer | null> {
  for (let i = 0; i < 3; i++) {
    const stop = new AbortController();
    const timer = window.setTimeout(() => stop.abort(), 20_000);
    try {
      const res = await fetch(url, { signal: stop.signal, credentials: "omit" });
      if (res.ok) return await res.arrayBuffer();
      if (res.status === 404) return null;
    } catch {
      /* zkusíme znovu */
    } finally {
      window.clearTimeout(timer);
    }
    await wait(600 * (i + 1) + Math.random() * 500);
  }
  return null;
}

/** Starší iPhony ogg nepřehrají. Dekodér se stáhne jen jim a udělá z ukázky obyčejný WAV. */
async function toWav(data: ArrayBuffer): Promise<Blob> {
  const { OggOpusDecoder } = await import("ogg-opus-decoder");
  const dec = new OggOpusDecoder();
  await dec.ready;
  const { channelData, samplesDecoded: n, sampleRate } = await dec.decodeFile(new Uint8Array(data));
  dec.free();
  if (!n) throw new Error("empty");
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (at: number, t: string) => [...t].forEach((c, i) => buf.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF");
  buf.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, sampleRate, true);
  buf.setUint32(28, sampleRate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  str(36, "data");
  buf.setUint32(40, n * 2, true);
  const [l, r = l] = channelData;
  for (let i = 0; i < n; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, (l[i] + r[i]) / 2)) * 32767, true);
  return new Blob([buf.buffer as ArrayBuffer], { type: "audio/wav" });
}

async function load(src: string | null, alt: string | null): Promise<Song | null> {
  const ogg = playsOgg();
  const data = src ? await download(src) : null;
  if (data) {
    try {
      return { url: URL.createObjectURL(ogg ? new Blob([data], { type: "audio/ogg" }) : await toWav(data)), local: true };
    } catch {
      /* není to Opus, zkusí se video */
    }
  }
  const direct = ogg ? (src ?? alt) : (alt ?? src);
  return direct ? { url: direct, local: false } : null;
}

/** Stáhne ukázku (nebo vrátí už staženou). */
export function song(src: string | null, alt: string | null): Promise<Song | null> {
  const key = src ?? alt ?? "";
  const hit = cache.get(key);
  if (hit) return hit;
  const p = load(src, alt);
  cache.set(key, p);
  for (const [k, old] of [...cache].slice(0, -KEEP)) {
    cache.delete(k);
    void old.then((s) => s?.local && URL.revokeObjectURL(s.url));
  }
  return p;
}
