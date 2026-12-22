// Živé pozadí: noční město s ohňostrojem. Kreslí se jen, když je co (šetří baterku).
import { memo, useEffect, useRef } from "react";
import { calm, onFx } from "../fx";

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  c: string;
  r: number;
  rocket?: number; // výška, kde vybuchne
  shape?: number;
}

const COLORS = ["#ff4b3e", "#ffcf3f", "#59c8ff", "#39d98a", "#ff7ad9", "#b78bff", "#fff3c4"];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** festive: 0 = klid (jen na povel), jinak průměrný rozestup raket v ms. */
export const Sky = memo(function Sky({ festive = 0, city = true }: { festive?: number; city?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const every = useRef(festive);
  every.current = festive;
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext("2d")!;
    const still = calm();
    let W = 0;
    let H = 0;
    let dpr = 1;
    let ps: P[] = [];
    let raf = 0;
    let timer = 0;
    let last = 0;

    const size = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const rocket = () => {
      const x = W * (0.12 + Math.random() * 0.76);
      ps.push({ x, y: H * 0.98, vx: (Math.random() - 0.5) * 0.5, vy: -(7 + H / 160), life: 0, max: 400, c: "#fff3c4", r: 2, rocket: H * (0.1 + Math.random() * 0.3) });
      run();
    };
    const boom = (x: number, y: number) => {
      const col = pick(COLORS);
      const col2 = pick(COLORS);
      const n = W < 600 ? 44 : 80;
      const shape = Math.floor(Math.random() * 4);
      const base = 2.2 + Math.min(3, H / 420);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        let s = base * (0.85 + Math.random() * 0.3);
        if (shape === 1) s = base * (i % 2 ? 1 : 0.55);
        if (shape === 2) s = base * (0.45 + 0.55 * Math.abs(Math.cos(a * 2.5))); // květ
        if (shape === 3) s = base * Math.random() * 1.25;
        ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 60 + Math.random() * 34, c: i % 3 ? col : col2, r: 1.6 + Math.random() * 1.1 });
      }
    };

    const frame = (t: number) => {
      raf = 0;
      const dt = Math.min(2.4, (t - last) / 16.7 || 1);
      last = t;
      c.globalCompositeOperation = "destination-out";
      c.fillStyle = `rgba(0,0,0,${0.16 * dt})`;
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = "lighter";
      const next: P[] = [];
      for (const p of ps) {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.rocket !== undefined) {
          p.vy *= Math.pow(0.988, dt);
          if (p.y <= p.rocket || p.vy > -1.6) {
            boom(p.x, p.y);
            continue;
          }
        } else {
          p.vx *= Math.pow(0.972, dt);
          p.vy = p.vy * Math.pow(0.972, dt) + 0.035 * dt;
          if (p.life > p.max) continue;
        }
        c.globalAlpha = p.rocket !== undefined ? 0.9 : Math.max(0, 1 - p.life / p.max);
        c.fillStyle = p.c;
        c.beginPath();
        c.arc(p.x, p.y, p.r, 0, 6.3);
        c.fill();
        next.push(p);
      }
      c.globalAlpha = 1;
      ps = next.slice(-900);
      if (ps.length) raf = requestAnimationFrame(frame);
      else window.setTimeout(() => !ps.length && c.clearRect(0, 0, W, H), 200);
    };
    const run = () => {
      if (!raf && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    const schedule = () => {
      window.clearTimeout(timer);
      if (!every.current || still) return;
      timer = window.setTimeout(() => {
        if (!document.hidden) rocket();
        schedule();
      }, every.current * (0.5 + Math.random()));
    };
    kick.current = schedule;

    size();
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const off = onFx((e) => {
      if (e.t !== "firework" || still) return;
      const n = e.count ?? 1;
      for (let i = 0; i < n; i++) window.setTimeout(rocket, i * 260 * (0.6 + Math.random() * 0.8));
    });
    if (every.current && !still) rocket();
    schedule();
    return () => {
      off();
      ro.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => kick.current(), [festive]);

  return (
    <div className="sky" aria-hidden>
      <div className="stars" />
      <canvas ref={ref} />
      {city && <City />}
      <div className="world-fx" />
    </div>
  );
});

/** Silueta města: paneláky, torii, pagoda. Okna se rozsvěcují přes CSS. */
function City() {
  return (
    <svg className="city" viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice">
      <g className="city-far">
        <path d="M0 220V120h60V90h50v50h40V70h70v80h40v-40h60v60h50V60h20V40h10v20h20v110h60v-60h70v40h50V80h60v80h40v-50h70v-40h50v90h60v-50h50V50h60v100h50v-40h70v110z" />
      </g>
      <g className="city-near">
        <path d="M0 220v-70h70v-40h80v60h50v50h60v-20h30v20h210l-6-70h-24v-10h16l-4-18h-24l-10-12h120l-10 12h-24l-4 18h16v10h-24l-6 70h150v-60h60v-50h20V80h30v30h20v70h70v-30h50v70h40v-34h-22c18-6 28-16 34-28h-18c16-6 24-14 30-26h-14c14-6 20-14 24-26l4-14 4 14c4 12 10 20 24 26h-14c6 12 14 20 30 26h-18c6 12 16 22 34 28h-22v34h60v-60h80v60z" />
        {[
          [18, 168], [40, 168], [18, 188], [86, 128], [110, 128], [130, 150], [86, 170], [110, 190], [600, 176], [622, 176], [676, 128], [676, 150], [700, 170], [748, 196], [770, 176], [800, 196], [1148, 176], [1170, 176], [1148, 196],
        ].map(([x, y], i) => (
          <rect key={i} className="win" x={x} y={y} width="10" height="12" style={{ animationDelay: `${(i * 1.7) % 9}s` }} />
        ))}
      </g>
    </svg>
  );
}

/** Lampiony na šňůře (úvod, lobby, TV). */
export function Lanterns({ n = 7 }: { n?: number }) {
  return (
    <div className="lanterns" aria-hidden>
      <svg viewBox="0 0 400 40" preserveAspectRatio="none">
        <path d="M0 4 Q200 52 400 4" fill="none" stroke="var(--ink)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      {Array.from({ length: n }, (_, i) => {
        const x = (i + 0.5) / n;
        return (
          <span key={i} className={`lantern l${i % 3}`} style={{ left: `${x * 100}%`, top: `${4 + 4 * x * (1 - x) * 24}px`, animationDelay: `${-i * 0.7}s` }}>
            <i />
          </span>
        );
      })}
    </div>
  );
}
