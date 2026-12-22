import { useEffect, useRef } from "react";
import type { MechaControl, MechaView, RoomView } from "../../shared/protocol";
import { BattleScene, Kaiju } from "../components/Battle";
import { CountUp, Podium } from "../components/ui";
import { buzz, fx, sfx } from "../fx";
import { useTicker, type RoomConn } from "../net";

const person = (view: RoomView, id: string | null) => view.players.find((p) => p.id === id);

export const playerStandings = (view: RoomView, scores: Record<string, number>) =>
  // I ten, kdo nezískal nic, patří do výsledků.
  view.players
    .filter((p) => p.role === "player" && (p.id in scores || (p.connected && (view.masterPlays || !p.isMaster))))
    .map((p) => ({ name: p.name, avatar: p.avatar, score: scores[p.id] ?? 0 }))
    .sort((a, b) => b.score - a.score);

/** Zvuky a otřesy podle událostí v boji. */
function useBattleFx(g: MechaView, myId: string | null, tv: boolean) {
  const seen = useRef(g.event?.n ?? 0);
  const stage = useRef(g.stage);
  useEffect(() => {
    if (stage.current !== g.stage) {
      stage.current = g.stage;
      if (g.stage === "sync") {
        sfx("alarm");
        buzz([80, 60, 80]);
      }
      if (g.stage === "fight") sfx("gong", true);
    }
    const e = g.event;
    if (!e || e.n <= seen.current) return;
    seen.current = e.n;
    const mine = e.pid === myId;
    if (e.type === "hit") {
      sfx("hit", !mine);
      if (mine) buzz(25);
    } else if (e.type === "miss") {
      sfx("boom", !mine);
      if (mine || tv) fx({ t: "shake" });
      if (mine) buzz(180);
    } else if (e.type === "wrong" && mine) {
      sfx("bad");
      fx({ t: "shake" });
      buzz(90);
    } else if (e.type === "sync_ok") {
      sfx("boom");
      fx({ t: "impact", jp: "ドドーン！", text: e.text, tone: "gold" });
      fx({ t: "shake" });
      buzz([60, 40, 200]);
    } else if (e.type === "sync_fail") {
      sfx("boom");
      fx({ t: "impact", jp: "ガーン", text: "Každý mačkal jindy", tone: "bad" });
      fx({ t: "shake" });
    }
  }, [g, myId, tv]);
}

function Control({ c, send, off }: { c: MechaControl; send: (v?: number | boolean) => void; off: boolean }) {
  return (
    <div className={`ctl ${c.type}`}>
      <span className="ctl-name">{c.name}</span>
      {c.type === "button" && (
        <button
          data-quiet
          className="ctl-push"
          disabled={off}
          aria-label={c.name}
          onClick={(e) => {
            fx({ t: "sparks", x: e.clientX, y: e.clientY });
            send();
          }}
        />
      )}
      {c.type === "toggle" && (
        <button data-quiet className={`ctl-switch ${c.value ? "on" : ""}`} disabled={off} aria-pressed={c.value} onClick={() => send(!c.value)}>
          <i />
          <span>{c.value ? "ON" : "OFF"}</span>
        </button>
      )}
      {c.type === "dial" && (
        <div className="ctl-dial">
          <span className="knob" style={{ transform: `rotate(${-125 + c.value * 50}deg)` }} />
          <div className="ctl-steps">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <button data-quiet key={n} disabled={off || n === c.value} className={n === c.value ? "on" : ""} onClick={() => send(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      {c.type === "mode" && (
        <div className="ctl-modes">
          {c.options.map((o, n) => (
            <button data-quiet key={o} disabled={off || n === c.value} className={n === c.value ? "on" : ""} onClick={() => send(n)}>
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function OrderCard({ g, conn }: { g: MechaView; conn: RoomConn }) {
  const o = g.order;
  if (!o) return <div className="order empty">Čekej na rozkaz a poslouchej ostatní</div>;
  const total = o.until - o.startedAt;
  return (
    <div key={o.id} className="order">
      <span className="order-tag">Zakřič</span>
      <b>{o.text}!</b>
      <i className="order-time" style={{ animationDuration: `${total}ms`, animationDelay: `${o.startedAt - conn.now()}ms` }} />
    </div>
  );
}

function SyncPanel({ view, g, conn, big = false }: { view: RoomView; g: MechaView; conn: RoomConn; big?: boolean }) {
  const s = g.sync!;
  useTicker(true, 200);
  const me = view.me?.id ?? "";
  const holding = s.holding.includes(me);
  const down = useRef(false);
  const set = (v: boolean) => {
    if (down.current === v) return;
    down.current = v;
    conn.send({ t: "act", a: "hold", v });
    if (v) {
      sfx("charge");
      buzz(40);
    }
  };
  useEffect(
    () => () => {
      if (down.current) conn.send({ t: "act", a: "hold", v: false });
    },
    [conn.send],
  );
  const left = Math.max(0, Math.ceil(((g.deadline ?? 0) - conn.now()) / 1000));
  return (
    <div className={`sync ${big ? "big" : ""} ${s.fireAt ? "firing" : ""}`}>
      <span className="sync-top">Společný úder, zbývá {left} s</span>
      <b className="sync-name">{s.attack}</b>
      <div className="sync-crew">
        {s.need.map((id) => (
          <span key={id} className={s.holding.includes(id) ? "on" : ""}>
            {person(view, id)?.avatar}
          </span>
        ))}
      </div>
      {!big && g.inGame && (
        <button
          data-quiet
          className={`sync-btn ${holding ? "on" : ""}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            set(true);
          }}
          onPointerUp={() => set(false)}
          onPointerCancel={() => set(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {s.fireAt ? "Nepouštěj!" : holding ? "Drž a čekej na ostatní" : "Podrž prst"}
        </button>
      )}
      <span className="sync-hint">{s.fireAt ? "Teď to všichni zařvěte!" : `Drží ${s.holding.length} z ${s.need.length}. Musí všichni naráz.`}</span>
    </div>
  );
}

function CrewTable({ view, g }: { view: RoomView; g: MechaView }) {
  const best = [...g.rows].sort((a, b) => b.done - a.done)[0];
  const loud = [...g.rows].sort((a, b) => b.shouted - a.shouted)[0];
  return (
    <>
      {best?.done > 0 && (
        <div className="medals">
          <div>
            <span>🛠️</span>
            <b>{person(view, best.pid)?.name}</b>
            <small>nejrychlejší ruce, {best.done} rozkazů</small>
          </div>
          <div>
            <span>📣</span>
            <b>{person(view, loud.pid)?.name}</b>
            <small>nejhlasitější, prošlo {loud.shouted} rozkazů</small>
          </div>
        </div>
      )}
      <div className="results">
        {g.rows.map((r, i) => (
          <div key={r.pid} className={`result-row e-row ${r.pid === view.me?.id ? "me" : ""}`} style={{ animationDelay: `${i * 70}ms` }}>
            <span className="rr-icon">{person(view, r.pid)?.avatar}</span>
            <span className="rr-main">
              <b>{person(view, r.pid)?.name ?? "?"}</b>
              <span className="muted small">
                splněno {r.done}, vykřičeno {r.shouted}
              </span>
            </span>
            <span className="rr-points">
              <CountUp value={r.points} />
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

export function MechaScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as MechaView;
  const isMaster = !!view.me?.isMaster;
  useBattleFx(g, view.me?.id ?? null, false);
  useTicker(g.stage === "briefing", 250);

  if (g.stage === "final")
    return (
      <div className="quiz">
        <Podium rows={playerStandings(view, g.gameScores)} title={g.won ? "Město je zachráněné" : `Došli jste do vlny ${g.wave + 1}`} />
        <CrewTable view={view} g={g} />
        {isMaster && <MechaBar g={g} conn={conn} />}
      </div>
    );

  const left = g.deadline !== null ? Math.max(0, Math.ceil((g.deadline - conn.now()) / 1000)) : 0;
  const off = g.stage !== "fight" || !!view.paused;
  return (
    <div className={`quiz mecha-game ${g.hull < 30 ? "critical" : ""}`}>
      <BattleScene g={g} />
      {g.stage === "briefing" && (
        <div className="brief">
          <span>
            Vlna {g.wave + 1} z {g.waves}: blíží se
          </span>
          <b>{g.kaiju.name}</b>
          <p>{g.inGame ? "Tohle je tvůj panel. Zapamatuj si, co na něm máš, za chvíli to po tobě budou křičet." : "Sleduješ posádku. Do další vlny můžeš nastoupit."}</p>
          <span className="brief-num" key={left}>
            {left}
          </span>
        </div>
      )}
      {g.stage === "fight" && g.inGame && <OrderCard g={g} conn={conn} />}
      {g.stage === "sync" && <SyncPanel view={view} g={g} conn={conn} />}
      {(g.stage === "briefing" || g.stage === "fight") && g.inGame && (
        <div className="cockpit">
          {g.controls.map((c) => (
            <Control key={c.id} c={c} off={off} send={(v) => conn.send({ t: "act", a: "use", id: c.id, v })} />
          ))}
        </div>
      )}
      {!g.inGame && g.stage === "fight" && <p className="center muted">Fandíš posádce. V další vlně hraješ taky.</p>}
      {(g.stage === "clear" || g.stage === "lost") && (
        <>
          <div className={`result ${g.stage === "clear" ? "win" : "lose"}`}>
            {g.stage === "clear" ? (g.won ? "Poslední kaiju padl!" : "Vlna odražena") : "Mecha je v kouskách"}
          </div>
          <CrewTable view={view} g={g} />
        </>
      )}
      {isMaster && <MechaBar g={g} conn={conn} />}
    </div>
  );
}

function MechaBar({ g, conn }: { g: MechaView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {(g.stage === "briefing" || g.stage === "fight" || g.stage === "sync") && (
        <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
          ⏸️
        </button>
      )}
      {g.stage === "briefing" && (
        <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
          Jsme připravení
        </button>
      )}
      {(g.stage === "fight" || g.stage === "sync") && <span className="grow muted small center">Vlna {g.wave + 1} z {g.waves}</span>}
      {g.stage === "clear" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.won ? "🏆 Výsledky" : "Další vlna ▶"}
        </button>
      )}
      {g.stage === "lost" && (
        <>
          <button className="btn primary grow" onClick={() => conn.send({ t: "act", a: "retry" })}>
            Zkusit vlnu znovu
          </button>
          <button className="btn small" onClick={() => conn.send({ t: "game.next" })}>
            Výsledky
          </button>
        </>
      )}
      {g.stage === "final" ? (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          Zpět do lobby
        </button>
      ) : (
        <button className="btn small danger" onClick={() => confirm("Ukončit hru a vrátit se do lobby?") && conn.send({ t: "game.stop" })}>
          ✕
        </button>
      )}
    </div>
  );
}

export function TvMecha({ view, g, conn }: { view: RoomView; g: MechaView; conn: RoomConn }) {
  useBattleFx(g, null, true);
  useTicker(g.stage === "briefing", 250);
  if (g.stage === "final")
    return (
      <div className="tv-final">
        <Podium rows={playerStandings(view, g.gameScores)} title={g.won ? "Město je zachráněné" : `Došli jste do vlny ${g.wave + 1}`} />
      </div>
    );
  const e = g.event;
  const who = e?.pid ? person(view, e.pid) : null;
  return (
    <div className="tv-quiz tv-mecha">
      <BattleScene g={g} big />
      <div className="tv-mecha-foot">
        {g.stage === "briefing" && (
          <div className="tv-brief">
            <Kaiju look={g.kaiju.look} />
            <div>
              <span>
                Vlna {g.wave + 1} z {g.waves}
              </span>
              <b>{g.kaiju.name}</b>
              <small>Prohlédněte si panely na telefonech</small>
            </div>
          </div>
        )}
        {g.stage === "fight" && e && (
          <div key={e.n} className={`ticker ${e.type}`}>
            {e.type === "hit" && `${who?.avatar ?? ""} ${who?.name ?? ""}: ${e.text}`}
            {e.type === "miss" && `Nikdo neudělal: ${e.text}`}
            {e.type === "wrong" && `${who?.avatar ?? ""} ${who?.name ?? ""} mačká, co nemá`}
            {e.type === "sync_ok" && e.text}
            {e.type === "sync_fail" && "Úder se rozpadl"}
          </div>
        )}
        {g.stage === "sync" && <SyncPanel view={view} g={g} conn={conn} big />}
        {(g.stage === "clear" || g.stage === "lost") && <CrewTable view={view} g={g} />}
      </div>
    </div>
  );
}
