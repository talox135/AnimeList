// Vrstva nad celou aplikací: konfety, jiskry, létající reakce, manga citoslovce a předěly.
import { useEffect, useRef, useState } from "react";
import { calm, onFx, type FxEvent } from "../fx";

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  w: number;
  h: number;
  c: string;
  life: number;
  max: number;
  dot: boolean;
}
const COLORS = ["#ff4b3e", "#ffcf3f", "#59c8ff", "#39d98a", "#ff7ad9", "#f6f3ff"];

type Float = { id: number; e: string; name?: string; x: number; r: number };
type Impact = Extract<FxEvent, { t: "impact" }> & { id: number };

export function FxLayer() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [floats, setFloats] = useState<Float[]>([]);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [wipe, setWipe] = useState<{ id: number; text: string } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext("2d")!;
    const still = calm();
    let bits: Bit[] = [];
    let raf = 0;
    let last = 0;
    const size = () => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      cv.width = innerWidth * d;
      cv.height = innerHeight * d;
      c.setTransform(d, 0, 0, d, 0, 0);
    };
    size();
    window.addEventListener("resize", size);
    const frame = (t: number) => {
      // Na pomalém telefonu se pohyb zpomalí, ale konfety musí zmizet včas.
      const real = Math.max(0.2, (t - last) / 16.7 || 1);
      const dt = Math.min(2.5, real);
      last = t;
      c.clearRect(0, 0, innerWidth, innerHeight);
      bits = bits.filter((b) => b.life < b.max && b.y < innerHeight + 30);
      for (const b of bits) {
        b.life += real;
        b.vy += (b.dot ? 0.12 : 0.16) * dt;
        b.vx *= Math.pow(0.985, dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.a += b.va * dt;
        c.save();
        c.globalAlpha = Math.max(0, Math.min(1, (b.max - b.life) / 18));
        c.translate(b.x, b.y);
        c.fillStyle = b.c;
        if (b.dot) {
          c.beginPath();
          c.arc(0, 0, Math.max(0, b.w * (1 - b.life / b.max)), 0, 6.3);
          c.fill();
        } else {
          c.rotate(b.a);
          c.scale(1, Math.cos(b.a * 2.2));
          c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        }
        c.restore();
      }
      raf = bits.length ? requestAnimationFrame(frame) : 0;
      if (!raf) c.clearRect(0, 0, innerWidth, innerHeight);
    };
    const run = () => {
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    const timers = new Set<number>();
    const later = (f: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        f();
      }, ms);
      timers.add(id);
    };
    const off = onFx((e) => {
      if (e.t === "confetti" && !still) {
        const n = Math.min(e.amount ?? 90, 400 - bits.length);
        for (let i = 0; i < n; i++) {
          const left = i % 2 === 0;
          bits.push({
            x: left ? -10 : innerWidth + 10,
            y: innerHeight * (0.45 + Math.random() * 0.25),
            vx: (left ? 1 : -1) * (3 + Math.random() * (innerWidth / 110)),
            vy: -(6 + Math.random() * 8),
            a: Math.random() * 6,
            va: (Math.random() - 0.5) * 0.3,
            w: 7 + Math.random() * 6,
            h: 10 + Math.random() * 8,
            c: COLORS[i % COLORS.length],
            life: 0,
            max: 130 + Math.random() * 50,
            dot: false,
          });
        }
        run();
      } else if (e.t === "sparks" && !still) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * 6.28;
          const s = 3 + Math.random() * 5;
          bits.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, a: 0, va: 0, w: 3 + Math.random() * 3, h: 0, c: e.color ?? COLORS[i % 2], life: 0, max: 26 + Math.random() * 14, dot: true });
        }
        run();
      } else if (e.t === "react") {
        const id = ++seq.current;
        setFloats((f) => [...f.slice(-24), { id, e: e.e, name: e.name, x: 8 + Math.random() * 78, r: (Math.random() - 0.5) * 40 }]);
        later(() => setFloats((f) => f.filter((x) => x.id !== id)), 3000);
      } else if (e.t === "impact") {
        const id = ++seq.current;
        setImpact({ ...e, id });
        later(() => setImpact((x) => (x?.id === id ? null : x)), 1500);
      } else if (e.t === "wipe" && !still) {
        const id = ++seq.current;
        setWipe({ id, text: e.text });
        later(() => setWipe((x) => (x?.id === id ? null : x)), 900);
      } else if (e.t === "shake" && !still) {
        document.getElementById("root")?.animate(
          [{ transform: "none" }, { transform: "translate(-7px,4px)" }, { transform: "translate(6px,-4px)" }, { transform: "translate(-4px,2px)" }, { transform: "none" }],
          { duration: 320 },
        );
      }
    });
    return () => {
      off();
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("resize", size);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="fx-layer" aria-hidden>
      <canvas ref={ref} />
      {floats.map((f) => (
        <span key={f.id} className="float" style={{ left: `${f.x}%`, ["--r" as string]: `${f.r}deg`, ["--up" as string]: (f.id * 13) % 40 }}>
          <b>{f.e}</b>
          {f.name && <small>{f.name}</small>}
        </span>
      ))}
      {wipe && (
        <div key={wipe.id} className="wipe">
          <span>{wipe.text}</span>
        </div>
      )}
      {impact && (
        <div key={impact.id} className={`impact ${impact.tone}`}>
          <div className="impact-lines" />
          <span className="impact-jp" lang="ja" style={{ ["--n" as string]: impact.jp.length + 0.6 }}>
            {impact.jp}
          </span>
          <span className="impact-text">{impact.text}</span>
        </div>
      )}
    </div>
  );
}
