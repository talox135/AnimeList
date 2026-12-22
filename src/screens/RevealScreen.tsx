import { useEffect, useRef, useState } from "react";
import { REVEAL_TRIES, type RevealEffect, type RevealView, type RoomView } from "../../shared/protocol";
import { Countdown, Podium } from "../components/ui";
import { useTicker, type RoomConn } from "../net";
import { TitleInput, openingStandings, teamLabel } from "./OpeningScreen";

const EFFECT_NAME: Record<RevealEffect, string> = { pixel: "🟪 Pixely", zoom: "🔍 Přiblížení", tiles: "🧩 Dílky", colors: "🎨 Barvy" };
const FULL_AT = 0.85; // obrázek je celý vidět v 85 % času

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Jak moc je obrázek odkrytý (0–1) podle serverového času. */
function progressOf(g: RevealView, now: number): number {
  if (g.stage === "reveal" || g.stage === "final") return 1;
  if (g.stage !== "question") return 0;
  const left = g.deadline !== null ? Math.max(0, g.deadline - now) : (g.remainingMs ?? g.durationMs);
  return Math.min(1, (g.durationMs - left) / (g.durationMs * FULL_AT));
}

function coverRect(img: HTMLImageElement, W: number, H: number) {
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

function draw(ctx: CanvasRenderingContext2D, img: HTMLImageElement, effect: RevealEffect, seed: number, p: number, tmp: HTMLCanvasElement) {
  const { width: W, height: H } = ctx.canvas;
  const r = coverRect(img, W, H);
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#1b1740";
  ctx.fillRect(0, 0, W, H);
  if (p >= 1) {
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  } else if (effect === "pixel") {
    const e = Math.pow(p, 1.35);
    const cols = Math.max(4, Math.round(4 * Math.pow(W / 4, e)));
    const rows = Math.max(6, Math.round((cols * H) / W));
    tmp.width = cols;
    tmp.height = rows;
    const t = tmp.getContext("2d")!;
    t.imageSmoothingEnabled = true;
    const sr = coverRect(img, cols, rows);
    t.drawImage(img, sr.x, sr.y, sr.w, sr.h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, cols, rows, 0, 0, W, H);
  } else if (effect === "colors") {
    // Nejdřív jen barevné pruhy (paleta obrázku), pruhy se zužují a nakonec je z nich obraz.
    const n = Math.max(5, Math.round(5 * Math.pow(W / 10, Math.pow(p, 1.6))));
    tmp.width = n;
    tmp.height = p < 0.5 ? 1 : Math.max(1, Math.round(1 + (p - 0.5) * 2 * n * 1.5));
    const t = tmp.getContext("2d")!;
    const sr = coverRect(img, tmp.width, (tmp.width * H) / W);
    t.drawImage(img, sr.x, 0, sr.w, tmp.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, 0, 0, W, H);
  } else if (effect === "zoom") {
    const rnd = mulberry32(seed);
    const fx = 0.3 + rnd() * 0.4;
    const fy = 0.22 + rnd() * 0.36;
    const scale = 1 + 7 * Math.pow(1 - p, 1.6);
    ctx.translate(fx * W, fy * H);
    ctx.scale(scale, scale);
    ctx.translate(-fx * W, -fy * H);
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  } else {
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    const C = 4;
    const R = 6;
    const order = Array.from({ length: C * R }, (_, i) => i);
    const rnd = mulberry32(seed);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const shown = 1 + Math.floor(p * (C * R - 1));
    const tw = W / C;
    const th = H / R;
    ctx.font = `${Math.round(th * 0.4)}px "Dela Gothic One", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const idx of order.slice(shown)) {
      const x = (idx % C) * tw;
      const y = Math.floor(idx / C) * th;
      ctx.fillStyle = (idx + Math.floor(idx / C)) % 2 ? "#2a2560" : "#221d50";
      ctx.fillRect(x, y, tw + 1, th + 1);
      ctx.fillStyle = "rgba(255, 207, 63, 0.35)";
      ctx.fillText("?", x + tw / 2, y + th / 2);
    }
    ctx.strokeStyle = "rgba(6, 5, 13, 0.6)";
    ctx.lineWidth = Math.max(1, W / 220);
    for (let c = 1; c < C; c++) {
      ctx.beginPath();
      ctx.moveTo(c * tw, 0);
      ctx.lineTo(c * tw, H);
      ctx.stroke();
    }
    for (let rr = 1; rr < R; rr++) {
      ctx.beginPath();
      ctx.moveTo(0, rr * th);
      ctx.lineTo(W, rr * th);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function RevealCanvas({ g, conn, big = false }: { g: RevealView; conn: RoomConn; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tmp = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const gRef = useRef(g);
  gRef.current = g;
  const nowRef = useRef(conn.now);
  nowRef.current = conn.now;

  useEffect(() => {
    setImg(null);
    setFailed(false);
    const i = new Image();
    i.decoding = "async";
    i.onload = () => setImg(i);
    i.onerror = () => setFailed(true);
    i.src = g.image;
    return () => {
      i.onload = null;
      i.onerror = null;
    };
  }, [g.image]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    tmp.current ??= document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    let raf = 0;
    let last = -1;
    const loop = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(c.clientWidth * dpr);
      const h = Math.round(c.clientHeight * dpr);
      if (w && h && (c.width !== w || c.height !== h)) {
        c.width = w;
        c.height = h;
        last = -1;
      }
      const cur = gRef.current;
      const p = progressOf(cur, nowRef.current());
      if (Math.abs(p - last) > 0.0015 || last < 0) {
        draw(ctx, img, cur.effect, cur.seed, p, tmp.current!);
        last = p;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [img]);

  return (
    <div className={`rv-frame ${g.source === "scene" ? "wide" : ""} ${big ? "big" : ""} ${g.stage === "reveal" ? "done" : ""}`}>
      <canvas ref={ref} className="rv-canvas" />
      {!img && !failed && <div className="rv-over">⏳</div>}
      {failed && <div className="rv-over small">Obrázek se nenačetl 😢</div>}
      {g.stage === "ready" && <ReadyOverlay g={g} conn={conn} />}
    </div>
  );
}

function ReadyOverlay({ g, conn }: { g: RevealView; conn: RoomConn }) {
  useTicker(g.deadline !== null, 100);
  const left = g.deadline !== null ? Math.max(0, g.deadline - conn.now()) : (g.remainingMs ?? 0);
  return (
    <div className="rv-over ready">
      <span className="muted small">{EFFECT_NAME[g.effect]}</span>
      <b key={Math.ceil(left / 1000)}>{Math.max(1, Math.ceil(left / 1000))}</b>
      <span className="small">{g.source === "character" ? "Z jakého anime je postava?" : "Jaké je to anime?"}</span>
    </div>
  );
}

function PointsNow({ g, conn }: { g: RevealView; conn: RoomConn }) {
  useTicker(g.deadline !== null, 250);
  const left = g.deadline !== null ? Math.max(0, g.deadline - conn.now()) : (g.remainingMs ?? 0);
  return <span className="emoji-pts">teď za {Math.round(200 + 800 * (left / g.durationMs))}</span>;
}

export function RevealResults({ view, g, big = false }: { view: RoomView; g: RevealView; big?: boolean }) {
  const r = g.reveal!;
  return (
    <div className={`rv-results ${big ? "big" : ""}`}>
      <div className="rv-title">
        {r.character && <span className="muted">{r.character} z anime</span>}
        <b>{r.title}</b>
      </div>
      <div className="results">
        {r.results.map((x, i) => {
          const t = teamLabel(view, x.teamId);
          return (
            <div key={x.teamId} className={`result-row e-row ${x.teamId === g.myTeamId ? "me" : ""}`} style={{ borderLeftColor: t.color, animationDelay: `${i * 90}ms` }}>
              <span className="rr-icon">{x.correct ? "✅" : x.tries.length ? "❌" : "⌛"}</span>
              <span className="rr-main">
                <b>
                  {t.avatar} {t.name}
                </b>
                <span className="muted small">
                  {x.correct ? `uhodl${x.by && view.teamSize > 1 ? ` (${x.by})` : ""} za ${((x.ms ?? 0) / 1000).toFixed(1)} s` : ""}
                  {x.tries.length ? `${x.correct ? ", předtím " : ""}${x.tries.join(", ")}` : x.correct ? "" : "bez tipu"}
                </span>
              </span>
              <span className="rr-points">{x.points ? `+${x.points}` : "0"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function RevealScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as RevealView;
  const isMaster = !!view.me?.isMaster;
  const playing = !!g.myTeamId;
  const activeTeams = view.teams.filter((t) => t.memberIds.some((id) => view.players.find((p) => p.id === id)?.connected));
  const mine = g.mine;
  const canGuess = !!mine && !mine.correct && mine.triesLeft > 0 && g.stage === "question" && !view.paused && g.deadline !== null && g.deadline > conn.now();
  const myPoints = g.myTeamId ? g.lastPoints?.[g.myTeamId] : undefined;

  if (g.stage === "final") {
    return (
      <div className="quiz">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Odhalovačka" />
        {isMaster && <RevealMasterBar g={g} conn={conn} />}
      </div>
    );
  }

  return (
    <div className="quiz rv-game">
      <div className="quiz-head">
        <span className="q-index">
          Obrázek {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="muted small">{g.source === "character" ? "👤 Postava" : g.source === "scene" ? "🎬 Scéna" : "🖼️ Obal anime"}</span>
      </div>
      {g.stage === "question" && <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      <RevealCanvas g={g} conn={conn} />

      {g.stage === "question" && (
        <>
          {mine && !mine.correct && mine.triesLeft > 0 && (
            <>
              <div className="emoji-tries">
                <span>
                  {"❤️".repeat(mine.triesLeft)}
                  {"🖤".repeat(REVEAL_TRIES - mine.triesLeft)}
                </span>
                <PointsNow g={g} conn={conn} />
              </div>
              <TitleInput key={mine.tries.length} disabled={!canGuess} conn={conn} submitLabel="Tipnout" />
            </>
          )}
          {mine && mine.tries.length > 0 && !mine.correct && (
            <div className="k-reject-old">
              {mine.tries.map((t) => (
                <span key={t}>✗ {t}</span>
              ))}
            </div>
          )}
          {mine?.correct && <div className="result win emoji-hit">🎉 {mine.label} +{mine.points}</div>}
          {mine && !mine.correct && mine.triesLeft === 0 && <div className="result lose">😭 Došly pokusy, počkej na vyhodnocení</div>}
          <div className="answered-divers">
            {g.guessedTeamIds.map((id) => (
              <span key={id} className="splash" title={teamLabel(view, id).name}>
                {teamLabel(view, id).avatar}
              </span>
            ))}
          </div>
          <div className="quiz-status">
            {!playing && <span className="muted">{isMaster ? "Moderuješ, nehraješ." : "Sleduješ."}</span>}
            <span className="muted">
              Uhodlo {g.guessedTeamIds.length}/{activeTeams.length}
            </span>
          </div>
        </>
      )}

      {g.stage === "reveal" && g.reveal && (
        <>
          {myPoints !== undefined && myPoints > 0 && <div className="result win">🎉 +{myPoints}</div>}
          <RevealResults view={view} g={g} />
        </>
      )}

      {isMaster && <RevealMasterBar g={g} conn={conn} />}
    </div>
  );
}

function RevealMasterBar({ g, conn }: { g: RevealView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {(g.stage === "question" || g.stage === "ready") && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 10 })}>
            +10 s
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
            Vyhodnotit
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další obrázek ▶"}
        </button>
      )}
      {g.stage === "final" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          Zpět do lobby
        </button>
      )}
      {g.stage !== "final" && (
        <button className="btn small danger" onClick={() => confirm("Ukončit hru a vrátit se do lobby?") && conn.send({ t: "game.stop" })}>
          ✕
        </button>
      )}
    </div>
  );
}

export function TvReveal({ view, g, conn }: { view: RoomView; g: RevealView; conn: RoomConn }) {
  if (g.stage === "final") {
    return (
      <div className="tv-final">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Odhalovačka" />
      </div>
    );
  }
  return (
    <div className="tv-quiz rv-game">
      <div className="tv-head">
        <span className="q-index">
          {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span>{g.source === "character" ? "👤 Z jakého anime je postava?" : "🖼️ Jaké je to anime?"}</span>
      </div>
      {g.stage === "question" && <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      <div className="rv-tv">
        <RevealCanvas g={g} conn={conn} big />
        <div className="rv-tv-side">
          {g.stage === "reveal" && g.reveal ? (
            <RevealResults view={view} g={g} big />
          ) : (
            <div className="tv-answered">
              <div className="answered-divers big">
                {g.guessedTeamIds.map((id) => (
                  <span key={id} className="splash">
                    {teamLabel(view, id).avatar}
                  </span>
                ))}
              </div>
              Uhodlo {g.guessedTeamIds.length}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
