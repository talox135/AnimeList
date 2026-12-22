import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { AVATARS, type PublicPlayer, type Standing, type Team } from "../../shared/protocol";
import { useTicker, type ConnStatus } from "../net";
import { calm, fx, sfx } from "../fx";

/** Velký avatar uprostřed a pás všech ostatních pod ním. */
export function AvatarPicker({ value, onChange }: { value: string; onChange: (a: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const step = (d: number) => onChange(AVATARS[(AVATARS.indexOf(value) + d + AVATARS.length) % AVATARS.length]);
  useEffect(() => {
    const box = strip.current;
    const el = box?.querySelector<HTMLElement>(".sel");
    if (box && el) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [value]);
  return (
    <div className="avatar-picker">
      <div className="avatar-stage">
        <button type="button" className="avatar-arrow" onClick={() => step(-1)} aria-label="Předchozí avatar">
          ◀
        </button>
        <span key={value} className="avatar-big">
          {value}
        </span>
        <button type="button" className="avatar-arrow" onClick={() => step(1)} aria-label="Další avatar">
          ▶
        </button>
      </div>
      <div className="avatar-strip" ref={strip} role="radiogroup" aria-label="Avatar">
        {AVATARS.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={value === a}
            className={`avatar-opt ${value === a ? "sel" : ""}`}
            onClick={() => onChange(a)}
          >
            {a}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Číslo, které naskočí od nuly. */
export function CountUp({ value, ms = 900, delay = 0 }: { value: number; ms?: number; delay?: number }) {
  const [v, setV] = useState(calm() ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (calm()) return setV(value);
    let raf = 0;
    let start = 0;
    const a = from.current;
    const step = (t: number) => {
      start ||= t;
      const k = Math.min(1, (t - start) / ms);
      const x = Math.round(a + (value - a) * (1 - Math.pow(1 - k, 3)));
      from.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    const timer = window.setTimeout(() => (raf = requestAnimationFrame(step)), delay);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [value, ms, delay]);
  return <>{v}</>;
}

export function Qr({ text, size = 180 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#0d0b1e", light: "#ffffff" } })
      .then(setSvg)
      .catch(() => setSvg(""));
  }, [text]);
  return <div className="qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function Countdown({
  deadline,
  remainingMs,
  durationMs,
  now,
  big = false,
}: {
  deadline: number | null;
  remainingMs: number | null;
  durationMs: number;
  now: () => number;
  big?: boolean;
}) {
  useTicker(deadline !== null, 100);
  const left = deadline !== null ? Math.max(0, deadline - now()) : (remainingMs ?? 0);
  const frac = Math.max(0, Math.min(1, left / durationMs));
  const secs = Math.ceil(left / 1000);
  const running = deadline !== null;
  const hurry = running && secs <= 5;
  useEffect(() => {
    if (running && secs > 0 && secs <= 5 && document.documentElement.dataset.world !== "opening") sfx("tick", true);
  }, [secs, running]);
  return (
    <div className={`countdown ${big ? "big" : ""} ${hurry ? "hurry" : ""} ${left <= 0 && running ? "out" : ""}`}>
      <div key={hurry ? secs : "n"} className="countdown-num">
        {!running && remainingMs !== null ? "⏸" : secs > 99 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : secs}
      </div>
      <div className="fuse">
        <span className="fuse-bomb" aria-hidden>
          <i />
        </span>
        <div className="fuse-rope">
          <div className="fuse-left" style={{ width: `${frac * 100}%` }}>
            {running && left > 0 && <span className="fuse-spark" />}
          </div>
        </div>
      </div>
      {hurry && left > 0 && <div className="danger-edge" />}
    </div>
  );
}

export function ConnBadge({ status }: { status: ConnStatus }) {
  if (status === "open") return <span className="conn ok" title="Připojeno" />;
  return <span className="conn bad">{status === "connecting" ? "Připojuji…" : "Obnovuji spojení…"}</span>;
}

export function PlayerChip({ p, team, onClick, selected }: { p: PublicPlayer; team?: Team; onClick?: () => void; selected?: boolean }) {
  return (
    <button
      type="button"
      className={`chip ${p.connected ? "" : "offline"} ${selected ? "sel" : ""} ${onClick ? "clickable" : ""}`}
      style={team ? { borderColor: team.color } : undefined}
      onClick={onClick}
      disabled={!onClick}
    >
      <span className="chip-av">{p.avatar}</span>
      <span className="chip-name">{p.name}</span>
      {p.isMaster && <span title="Master">👑</span>}
      {!p.connected && <span className="chip-off" title="Odpojen">💤</span>}
    </button>
  );
}

/** S nadpisem (konec hry) se stupně vítězů odhalují postupně od třetího místa. */
export function Podium({ rows, title }: { rows: Standing[]; title?: string }) {
  const show = !!title && !calm();
  const top = rows.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  const delay = (place: number) => (show ? [2400, 1300, 300][place - 1] : 0);
  useEffect(() => {
    if (!show) return;
    const t = [300, 1300, 2400].slice(3 - Math.min(3, rows.length)).map((ms, i, all) =>
      window.setTimeout(() => {
        sfx("drum", true);
        if (i === all.length - 1) {
          fx({ t: "confetti", amount: 140 });
          fx({ t: "firework", count: 6 });
        }
      }, ms + 250),
    );
    return () => t.forEach((x) => window.clearTimeout(x));
  }, [show, rows.length]);
  return (
    <div className={`podium-wrap ${show ? "show" : ""}`}>
      {title && <h2 className="center podium-title">{title}</h2>}
      <div className="podium">
        {order.map((r, i) => {
          const place = i === 1 ? 1 : i === 0 ? 2 : 3;
          return r ? (
            <div key={r.name + i} className={`podium-col p${place}`} style={{ ["--d" as string]: `${delay(place)}ms` }}>
              {place === 1 && r.score > 0 && <div className="podium-crown">👑</div>}
              <div className="podium-av">{r.avatar}</div>
              <div className="podium-name">{r.name}</div>
              <div className="podium-score">
                <CountUp value={r.score} delay={delay(place) + 200} ms={show ? 900 : 500} />
              </div>
              <div className="podium-block">{place}</div>
            </div>
          ) : (
            <div key={`empty${i}`} className="podium-col empty" />
          );
        })}
      </div>
      {rows.length > 3 && (
        <ol className="rank-list" start={4} style={{ ["--d" as string]: show ? "3100ms" : "0ms" }}>
          {rows.slice(3).map((r, i) => (
            <li key={r.name + i}>
              <span className="rank-no">{i + 4}.</span>
              <span className="rank-name">
                {r.avatar} {r.name}
              </span>
              <b>{r.score}</b>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function Toast({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div key={text} className="toast" role="status">
      {text}
    </div>
  );
}

export function Logo({ sub = true }: { sub?: boolean }) {
  return (
    <div className="logo-wrap">
      <h1 className="logo" aria-label="Anime Silvestr">
        <span className="logo-top">ANIME</span>
        <span className="logo-bottom">SILVESTR</span>
      </h1>
      {sub && <div className="logo-sub" lang="ja">アニメ大晦日</div>}
    </div>
  );
}
