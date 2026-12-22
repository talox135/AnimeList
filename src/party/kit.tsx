// Společný základ obrazovek pro hry ze stavebnice (telefon i TV).
import type { ReactNode } from "react";
import type { PartyView, RoomView } from "../../shared/protocol";
import { Countdown } from "../components/ui";
import type { RoomConn } from "../net";

export interface BodyProps<V = PartyView> {
  view: RoomView;
  g: V;
  conn: RoomConn;
  me: string;
  tv: boolean;
  act: (a: string, id?: string | number, v?: string | number | boolean) => void;
}

export const person = (view: RoomView, id: string | null | undefined) => view.players.find((p) => p.id === id);
export const nameOf = (view: RoomView, id: string | null | undefined) => person(view, id)?.name ?? "?";

export function Clock({ g, conn, tv }: { g: { deadline: number | null; durationMs: number }; conn: RoomConn; tv: boolean }) {
  if (g.deadline === null) return null;
  return <Countdown deadline={g.deadline} remainingMs={null} durationMs={g.durationMs} now={conn.now} big={tv} />;
}

/** Hráč jako kolečko s avatarem a jménem. */
export function Who({ view, id, cls = "", note }: { view: RoomView; id: string; cls?: string; note?: ReactNode }) {
  const p = person(view, id);
  return (
    <span className={`seat ${cls} ${p && !p.connected ? "offline" : ""}`}>
      <i>{p?.avatar ?? "❔"}</i>
      <small>{p?.name}</small>
      {note !== undefined && <strong>{note}</strong>}
    </span>
  );
}

export function Crew({ view, ids, done = [], now, note }: { view: RoomView; ids: string[]; done?: string[]; now?: string | null; note?: (id: string) => ReactNode }) {
  return (
    <div className="circle">
      {ids.map((id) => (
        <Who key={id} view={view} id={id} cls={`${done.includes(id) ? "ready" : ""} ${now === id ? "now" : ""}`} note={note?.(id)} />
      ))}
    </div>
  );
}

export function Hero({ icon, title, children, mine = false }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; mine?: boolean }) {
  return (
    <div className={`speaker ${mine ? "mine" : ""}`}>
      {icon && <span className="speaker-av">{icon}</span>}
      <b>{title}</b>
      {children && <span>{children}</span>}
    </div>
  );
}

const SHAPES = ["▲", "◆", "●", "■"];
export function Options({
  options,
  onPick,
  mine = null,
  correct = null,
  hidden = [],
  notes,
}: {
  options: string[];
  onPick?: (i: number) => void;
  mine?: number | null;
  correct?: number | null;
  hidden?: number[];
  notes?: (i: number) => ReactNode;
}) {
  return (
    <div className="answers">
      {options.map((o, i) => (
        <button
          key={o}
          disabled={!onPick || hidden.includes(i) || mine !== null}
          className={`answer a${i} ${mine === i ? "mine" : ""} ${correct !== null ? (correct === i ? "correct" : "dim") : (mine !== null && mine !== i) || hidden.includes(i) ? "dim" : ""}`}
          onClick={() => onPick?.(i)}
        >
          <span className="answer-shape">{SHAPES[i]}</span>
          <span className="answer-text">{hidden.includes(i) ? "" : o}</span>
          {notes && <span className="answer-count">{notes(i)}</span>}
        </button>
      ))}
    </div>
  );
}

/** Pořadí v tomhle kole: kdo co a za kolik. */
export function Rows({ view, me, rows }: { view: RoomView; me: string; rows: { id: string; note?: ReactNode; pts?: number; icon?: ReactNode }[] }) {
  return (
    <div className="results">
      {rows.map((r) => (
        <div key={r.id} className={`result-row ${r.id === me ? "me" : ""}`}>
          <span className="rr-icon">{r.icon ?? person(view, r.id)?.avatar}</span>
          <span className="rr-main">
            <b>{nameOf(view, r.id)}</b>
            {r.note && <span className="muted small">{r.note}</span>}
          </span>
          {r.pts !== undefined && <span className={`rr-points ${r.pts < 0 ? "neg" : ""}`}>{r.pts > 0 ? `+${r.pts}` : r.pts}</span>}
        </div>
      ))}
    </div>
  );
}

export const gained = (g: { lastPoints: Record<string, number> | null }, order?: string[]) =>
  Object.entries(g.lastPoints ?? {})
    .filter(([id]) => !order || order.includes(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id, pts]) => ({ id, pts }));
