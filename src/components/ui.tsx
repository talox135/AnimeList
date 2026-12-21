import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { AVATARS, type PublicPlayer, type Standing, type Team } from "../../shared/protocol";
import { useTicker, type ConnStatus } from "../net";

export function AvatarPicker({ value, onChange }: { value: string; onChange: (a: string) => void }) {
  return (
    <div className="avatar-grid" role="radiogroup" aria-label="Avatar">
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
  );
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
  return (
    <div className={`countdown ${big ? "big" : ""} ${secs <= 5 && deadline !== null ? "hurry" : ""}`}>
      <div className="countdown-num">{deadline === null && remainingMs !== null ? "⏸" : secs}</div>
      <div className="countdown-bar">
        <div className="countdown-fill" style={{ transform: `scaleX(${frac})` }} />
      </div>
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

export function Podium({ rows, title }: { rows: Standing[]; title?: string }) {
  const top = rows.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  return (
    <div className="podium-wrap">
      {title && <h2 className="center">{title}</h2>}
      <div className="podium">
        {order.map((r, i) =>
          r ? (
            <div key={r.name + i} className={`podium-col p${i === 1 ? 1 : i === 0 ? 2 : 3}`}>
              <div className="podium-av">{r.avatar}</div>
              <div className="podium-name">{r.name}</div>
              <div className="podium-score">{r.score}</div>
              <div className="podium-block">{i === 1 ? "1" : i === 0 ? "2" : "3"}</div>
            </div>
          ) : (
            <div key={`empty${i}`} className="podium-col empty" />
          ),
        )}
      </div>
      {rows.length > 3 && (
        <ol className="rank-list" start={4}>
          {rows.slice(3).map((r, i) => (
            <li key={r.name + i}>
              <span>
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
  return <div className="toast">{text}</div>;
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
