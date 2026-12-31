// Losování hry: bedna se otevře, pás karet se roztočí a šipka vybere. Co padne, rozhodl už server,
// tady se to jen přehraje. Podle času serveru, takže na všech zařízeních stejně.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { CupDraw, GameKind, RoomView } from "../../shared/protocol";
import { LAND } from "../caseFx";
import { buzz, calm, fx, sfx } from "../fx";
import { GameArt, gameMeta } from "../games";
import type { RoomConn } from "../net";

const BOX_MS = 1700;
const SPIN_MS = 7200;
const LAND_AT = BOX_MS + SPIN_MS + 450; // po zastavení se karta ještě dorovná pod šipku
const COUNT = 44;
const WIN = 38;

type Stage = "box" | "spin" | "land";
const stageAt = (ms: number): Stage => (ms >= LAND_AT ? "land" : ms >= BOX_MS ? "spin" : "box");

/** V jaké části je losování. `live` = dopad jsme opravdu viděli (ne až po obnovení stránky). */
export function useSpinStage(draw: CupDraw | null | undefined, now: () => number): { stage: Stage; live: boolean } | null {
  const [st, setSt] = useState<{ no: number; stage: Stage; live: boolean } | null>(null);
  const no = draw?.no;
  const at = draw?.at ?? 0;
  useEffect(() => {
    if (no === undefined) {
      setSt(null);
      return;
    }
    const ms = now() - at;
    const first = stageAt(ms);
    setSt({ no, stage: first, live: false });
    const t: number[] = [];
    if (first === "box") t.push(window.setTimeout(() => setSt({ no, stage: stageAt(BOX_MS), live: true }), Math.max(0, BOX_MS - ms)));
    if (first !== "land") t.push(window.setTimeout(() => setSt({ no, stage: "land", live: true }), LAND_AT - ms));
    return () => t.forEach((x) => window.clearTimeout(x));
  }, [no, at, now]);
  return st && st.no === no ? st : null;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pás karet. Náhoda je ze semínka, ať všichni vidí stejný. */
function buildStrip(games: GameKind[], draw: CupDraw) {
  const r = rng((draw.at % 1e9) + draw.no * 7919);
  const strip: GameKind[] = [];
  for (let i = 0; i < COUNT; i++) {
    if (i === WIN) {
      strip.push(draw.game);
      continue;
    }
    const ok = games.filter((g) => g !== strip[i - 1] && !(i === WIN - 1 && g === draw.game));
    const from = ok.length ? ok : games;
    strip.push(from[Math.floor(r() * from.length)]);
  }
  // Kde přesně pod šipkou karta zastaví. Občas o chlup, ať to bolí.
  const edge = r() < 0.45 ? 0.38 + r() * 0.08 : r() * 0.34;
  return { strip, off: r() < 0.5 ? -edge : edge };
}

export function CaseSpin({ view, conn, tv = false, onPlay, onSettings, onAgain, onClose }: {
  view: RoomView;
  conn: RoomConn;
  tv?: boolean;
  onPlay?: () => void;
  onSettings?: () => void;
  onAgain?: () => void;
  onClose?: () => void;
}) {
  const draw = view.cup!.draw!;
  const st = useSpinStage(draw, conn.now);
  const m = gameMeta(draw.game);
  const stage = st?.stage ?? "box";
  const land = LAND[draw.game];

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  // Bedna: chvilku se třese, pak povolí zámek a vyletí víko.
  useEffect(() => {
    const ms = conn.now() - draw.at;
    if (ms > 700) return;
    sfx("drum", true);
    const t = [
      window.setTimeout(() => sfx("drum", true), 380),
      window.setTimeout(() => sfx("latch", true), 820),
      window.setTimeout(() => {
        sfx("boom", true);
        sfx("whoosh", true);
        buzz([40, 30, 80]);
        fx({ t: "shake" });
      }, 1150),
    ];
    return () => t.forEach((x) => window.clearTimeout(x));
  }, [draw.no, draw.at, conn.now]);

  const hit = stage === "land" && !!st?.live;
  useEffect(() => {
    if (!hit) return;
    land.sfx.forEach((s, i) => window.setTimeout(() => sfx(s, true), i * 260));
    buzz([30, 40, 120]);
    fx({ t: "confetti", amount: 130 });
    fx({ t: "firework", count: 4 });
    if (land.move === "boom" || land.move === "shake") {
      fx({ t: "shake" });
      const t = window.setTimeout(() => fx({ t: "shake" }), 380);
      return () => window.clearTimeout(t);
    }
  }, [hit, land]);

  return (
    <div className={`spin ${stage} ${tv ? "spin-tv" : ""}`} style={{ ["--world" as string]: stage === "land" ? m.color : "var(--gold)" }} role="dialog" aria-modal="true" aria-label="Losování hry">
      <div className="spin-rays" aria-hidden />
      {stage === "box" && (
        <div className="spin-stage">
          <b className="spin-title">Co se bude hrát?</b>
          <Crate opening />
        </div>
      )}
      {stage === "spin" && (
        <div className="spin-stage">
          <b className="spin-title">Bedna vybírá…</b>
          {calm() ? <Flip key={draw.at} games={view.cup!.games} draw={draw} now={conn.now} /> : <Reel key={draw.at} games={view.cup!.games} draw={draw} now={conn.now} />}
        </div>
      )}
      {stage === "land" && (
        <>
          {hit && <Burst land={land} />}
          <div className="spin-stage">
            <div className={`won ${hit ? `won-${land.move}` : ""}`}>
              <span className="won-jp" lang="ja" aria-hidden>
                {m.jp}
              </span>
              <GameArt id={draw.game} />
              <h2>{m.name}</h2>
            </div>
            <p className="spin-line">{land.line}</p>
            {onPlay ? (
              <div className="spin-actions">
                <button className="btn primary wide" onClick={onPlay}>
                  ▶ Hrát
                </button>
                <div className="duo">
                  <button className="btn" onClick={onSettings}>
                    ⚙️ Nastavit
                  </button>
                  <button className="btn" onClick={onAgain}>
                    🎁 Točit znovu
                  </button>
                </div>
                <button className="link" onClick={onClose}>
                  Zpátky do lobby
                </button>
              </div>
            ) : (
              <div className="spin-actions">
                <span className="spin-wait">Master to hned spustí.</span>
                {onClose && (
                  <button className="link" onClick={onClose}>
                    Zpátky do lobby
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Reel({ games, draw, now }: { games: GameKind[]; draw: CupDraw; now: () => number }) {
  const strip = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const { strip: list, off } = useMemo(() => buildStrip(games, draw), [games, draw]);

  useEffect(() => {
    const el = strip.current!;
    const a = el.children[0] as HTMLElement;
    const b = el.children[1] as HTMLElement;
    const step = b.offsetLeft - a.offsetLeft;
    const from = 1.5;
    const to = WIN + off;
    let raf = 0;
    let at = -1;
    const frame = () => {
      const ms = now() - draw.at - BOX_MS;
      const p = Math.max(0, Math.min(1, ms / SPIN_MS));
      let pos = from + (to - from) * (1 - Math.pow(1 - p, 3.7));
      // Dorovnání na střed vítězné karty.
      if (ms > SPIN_MS) pos = WIN + off * (1 - Math.min(1, (ms - SPIN_MS) / 330));
      el.style.transform = `translate3d(${-(pos * step + a.offsetWidth / 2)}px,0,0)`;
      const i = Math.round(pos);
      if (i !== at) {
        if (at >= 0) {
          sfx("reel", true);
          if (p > 0.8) sfx("drum", true);
          if (p > 0.45) buzz(8);
          pin.current?.animate([{ transform: "rotate(0)" }, { transform: "rotate(-24deg)" }, { transform: "rotate(0)" }], { duration: 140 });
        }
        at = i;
      }
      raf = ms < SPIN_MS + 340 ? requestAnimationFrame(frame) : 0;
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [draw, now, off]);

  return (
    <div className="reel">
      <div className="reel-pin" ref={pin} aria-hidden />
      <div className="reel-strip" ref={strip}>
        {list.map((g, i) => (
          <div key={i} className="reel-card" style={{ ["--world" as string]: gameMeta(g).color }}>
            <GameArt id={g} />
            <b>{gameMeta(g).name}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Losování bez pohybu (omezené animace, na některých telefonech i úsporný režim): karty se na místě střídají čím dál pomaleji. */
function Flip({ games, draw, now }: { games: GameKind[]; draw: CupDraw; now: () => number }) {
  const { strip } = useMemo(() => buildStrip(games, draw), [games, draw]);
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = Math.max(0, Math.min(1, (now() - draw.at - BOX_MS) / SPIN_MS));
      setI(Math.round(WIN * (1 - Math.pow(1 - p, 3))));
    }, 80);
    return () => window.clearInterval(id);
  }, [draw, now]);
  useEffect(() => {
    if (i) sfx("reel", true);
  }, [i]);
  return (
    <div className="reel-card reel-one" style={{ ["--world" as string]: gameMeta(strip[i]).color }}>
      <GameArt id={strip[i]} />
      <b>{gameMeta(strip[i]).name}</b>
    </div>
  );
}

/** Emoji podle hry. */
function Burst({ land }: { land: (typeof LAND)[GameKind] }) {
  const bits = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => {
        const a = (i / 30) * Math.PI * 2 + Math.random() * 0.3;
        const far = 34 + Math.random() * 40;
        return {
          e: land.e[i % land.e.length],
          css: {
            left: land.how === "boom" ? "50%" : `${Math.random() * 100}%`,
            fontSize: `${1.5 + Math.random() * 2}rem`,
            animationDelay: `${land.how === "boom" ? Math.random() * 0.15 : Math.random() * 1.6}s`,
            ["--dx" as string]: `${Math.cos(a) * far}vmax`,
            ["--dy" as string]: `${Math.sin(a) * far}vmax`,
            ["--r" as string]: `${(Math.random() - 0.5) * 720}deg`,
          } as CSSProperties,
        };
      }),
    [land],
  );
  return (
    <div className={`spin-burst spin-burst-${land.how}`} aria-hidden>
      {bits.map((b, i) => (
        <span key={i} style={b.css}>
          {b.e}
        </span>
      ))}
    </div>
  );
}

/** Naše bedna. Víko se otevírá zvlášť. */
export function Crate({ opening = false }: { opening?: boolean }) {
  return (
    <svg className={`crate ${opening ? "opening" : ""}`} viewBox="0 0 240 190" aria-hidden>
      <g className="crate-light">
        <path d="M60 78 8 -60h224L180 78z" fill="#ffe48a" opacity=".55" />
        <path d="M84 78 60 -60h120L156 78z" fill="#fff" opacity=".6" />
      </g>
      <g stroke="#06050d" strokeWidth="5" strokeLinejoin="round">
        <path d="M22 78h196l-10 104H32z" fill="#ff4b3e" />
        <path d="M22 78h196l-2 20H24z" fill="#c72f27" />
        <path d="M48 78l5 104h22L70 78zM192 78l-5 104h-22l5-104z" fill="#ffcf3f" />
        <circle cx="120" cy="138" r="27" fill="#f6f3ff" />
        <g className="crate-lid">
          <path d="M14 48q106-34 212 0v32H14z" fill="#ff6a5c" />
          <path d="M42 41l4 39h26l-3-46zM198 41l-4 39h-26l3-46z" fill="#ffcf3f" />
          <path d="M100 62h40v34q-20 14-40 0z" fill="#ffcf3f" />
        </g>
      </g>
      <text x="120" y="150" textAnchor="middle" fontSize="34" fill="#06050d" style={{ fontFamily: "var(--display)" }}>
        運
      </text>
    </svg>
  );
}
