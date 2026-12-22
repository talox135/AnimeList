import { useState } from "react";
import { REACTIONS, type RoomView } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { isMuted, setMuted } from "../fx";
import { ConnBadge } from "./ui";

export function ReactionRow({ conn }: { conn: RoomConn }) {
  return (
    <div className="react-row">
      {REACTIONS.map((e) => (
        <button key={e} type="button" onClick={() => conn.send({ t: "react", e })} aria-label={`Poslat reakci ${e}`}>
          {e}
        </button>
      ))}
    </div>
  );
}

export function SoundToggle() {
  const [m, setM] = useState(isMuted());
  return (
    <button
      type="button"
      className="icon-btn"
      title={m ? "Zapnout zvuky" : "Vypnout zvuky"}
      aria-label={m ? "Zapnout zvuky" : "Vypnout zvuky"}
      onClick={() => {
        setMuted(!m);
        setM(!m);
      }}
    >
      {m ? "🔇" : "🔊"}
    </button>
  );
}

export function TopBar({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const [open, setOpen] = useState(false);
  const me = view.players.find((p) => p.id === view.me?.id);
  return (
    <header className="topbar">
      <div className="topbar-row">
        <span className="topbar-av">{view.me?.avatar}</span>
        <span className="topbar-who">
          <b>
            {view.me?.name} {view.me?.isMaster && "👑"}
          </b>
          {!!me?.score && <small>{me.score} bodů</small>}
        </span>
        <span className="topbar-code">
          <b>{view.code}</b> <ConnBadge status={conn.status} />
        </span>
        <button type="button" className={`icon-btn ${open ? "on" : ""}`} aria-label="Reakce" aria-expanded={open} onClick={() => setOpen(!open)}>
          😆
        </button>
        <SoundToggle />
      </div>
      {open && <ReactionRow conn={conn} />}
    </header>
  );
}
