import { useEffect, useMemo, type ReactNode } from "react";
import { useRoom, useTicker, useWakeLock, type HelloInfo } from "../net";
import { navigate, store } from "../storage";
import { ConnBadge, Logo, Podium, Toast } from "../components/ui";
import { pendingKey } from "./Home";
import { Lobby } from "./Lobby";
import { QuizScreen } from "./QuizScreen";
import { OpeningScreen } from "./OpeningScreen";
import { WhoAmIScreen } from "./WhoAmIScreen";
import { AnimedleScreen } from "./AnimedleScreen";
import { KrillionScreen } from "./KrillionScreen";
import { EmojiScreen } from "./EmojiScreen";
import { RevealScreen } from "./RevealScreen";
import { TvScreen } from "./TvScreen";
import type { RoomView } from "../../shared/protocol";
import type { RoomConn } from "../net";

function readHello(code: string, asScreen: boolean): HelloInfo | null {
  if (asScreen) return { asScreen: true };
  if (store.getToken(code)) return { asScreen: false };
  const raw = sessionStorage.getItem(pendingKey(code));
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as { name: string; avatar: string };
    return { name: p.name, avatar: p.avatar, asScreen: false };
  } catch {
    return null;
  }
}

export function RoomScreen({ code, asScreen }: { code: string; asScreen: boolean }) {
  const hello = useMemo(() => readHello(code, asScreen), [code, asScreen]);

  useEffect(() => {
    // Nemám token ani přezdívku -> pošleme na úvod s předvyplněným kódem.
    if (!hello) {
      history.replaceState(null, "", `/?code=${code}`);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }, [hello, code]);

  const conn = useRoom(code, hello);
  useWakeLock(!!conn.view && !conn.ended);

  useEffect(() => {
    if (conn.view) sessionStorage.removeItem(pendingKey(code));
  }, [conn.view, code]);

  if (!hello) return null;

  if (conn.kicked)
    return (
      <Message title="Master tě vyhodil z místnosti 😢">
        <button className="btn primary wide" onClick={() => navigate("/")}>
          Na úvod
        </button>
      </Message>
    );

  if (conn.ended)
    return (
      <main className="page">
        <header className="hero">
          <Logo sub={false} />
          <p className="muted">Konec večera. Místnost je smazaná, díky za hru! 🎆</p>
        </header>
        <Podium rows={conn.ended} />
        <button className="btn primary wide" onClick={() => navigate("/")}>
          Na úvod
        </button>
      </main>
    );

  if (conn.replaced)
    return (
      <Message title="Jsi připojený v jiném okně">
        <p className="muted center">Tvoje místo v místnosti teď používá jiné okno nebo zařízení.</p>
        <button className="btn primary wide" onClick={conn.retryHere}>
          Hrát tady
        </button>
      </Message>
    );

  if (conn.fatal)
    return (
      <Message title="Jejda">
        <p className="center">{conn.fatal.message}</p>
        <button className="btn primary wide" onClick={() => navigate(conn.fatal?.code === "unknown_token" ? `/?code=${code}` : "/")}>
          {conn.fatal.code === "unknown_token" ? "Připojit se znovu" : "Na úvod"}
        </button>
      </Message>
    );

  if (!conn.view)
    return (
      <Message title="Připojuji se…">
        <div className="spinner" />
      </Message>
    );

  const view = conn.view;
  if (view.me?.role === "screen") return <TvScreen view={view} conn={conn} />;

  return (
    <main className="page room">
      <TopBar view={view} conn={conn} />
      <MasterAwayBanner view={view} conn={conn} />
      {view.phase === "game" && view.game ? (
        view.game.kind === "opening" ? (
          <OpeningScreen view={view} conn={conn} />
        ) : view.game.kind === "whoami" ? (
          <WhoAmIScreen view={view} conn={conn} />
        ) : view.game.kind === "animedle" ? (
          <AnimedleScreen view={view} conn={conn} />
        ) : view.game.kind === "krillion" ? (
          <KrillionScreen view={view} conn={conn} />
        ) : view.game.kind === "emoji" ? (
          <EmojiScreen view={view} conn={conn} />
        ) : view.game.kind === "reveal" ? (
          <RevealScreen view={view} conn={conn} />
        ) : (
          <QuizScreen view={view} conn={conn} />
        )
      ) : (
        <Lobby view={view} conn={conn} />
      )}
      {view.paused && <PauseOverlay view={view} conn={conn} />}
      <Toast text={conn.toast} />
    </main>
  );
}

function TopBar({ view, conn }: { view: RoomView; conn: RoomConn }) {
  return (
    <header className="topbar">
      <div className="topbar-code">
        <span className="muted">Kód</span> <b>{view.code}</b>
      </div>
      <ConnBadge status={conn.status} />
      <div className="topbar-me">
        {view.me?.avatar} {view.me?.name} {view.me?.isMaster && "👑"}
      </div>
    </header>
  );
}

export function canClaimMaster(view: RoomView, now: number) {
  return (
    !!view.me &&
    view.me.role === "player" &&
    !view.me.isMaster &&
    !view.masterConnected &&
    view.masterAwaySince !== null &&
    now - view.masterAwaySince >= view.claimAfterMs
  );
}

function MasterAwayBanner({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const away = !view.masterConnected && !view.me?.isMaster;
  useTicker(away, 1000);
  if (!away || view.paused) return null;
  const master = view.players.find((p) => p.id === view.masterId);
  return (
    <div className="banner">
      👑 {master?.name ?? "Master"} je offline.
      {canClaimMaster(view, conn.now()) && (
        <button className="btn small" onClick={() => conn.send({ t: "claimMaster" })}>
          Převzít mastera
        </button>
      )}
    </div>
  );
}

function PauseOverlay({ view, conn }: { view: RoomView; conn: RoomConn }) {
  useTicker(true, 1000);
  const p = view.paused!;
  const master = view.players.find((x) => x.id === view.masterId);
  const isMaster = !!view.me?.isMaster;
  const secsAway = view.masterAwaySince ? Math.floor((conn.now() - view.masterAwaySince) / 1000) : 0;
  const claimIn = Math.max(0, Math.ceil((view.claimAfterMs - (conn.now() - (view.masterAwaySince ?? conn.now()))) / 1000));
  return (
    <div className="overlay">
      <div className="overlay-card">
        <div className="overlay-icon">⏸</div>
        <h2>Pauza</h2>
        {p.reason === "master_left" && !view.masterConnected && (
          <p>
            {master?.avatar} <b>{master?.name}</b> (master) vypadl. Čekáme na návrat… <span className="muted">({secsAway} s)</span>
          </p>
        )}
        {p.reason === "master_left" && view.masterConnected && !isMaster && <p>Master je zpátky, hned se pokračuje.</p>}
        {p.reason === "manual" && !isMaster && <p>Master dal pauzu.</p>}
        {isMaster && (
          <button className="btn primary wide" onClick={() => conn.send({ t: "resume" })}>
            ▶ Pokračovat
          </button>
        )}
        {!isMaster && !view.masterConnected && (
          canClaimMaster(view, conn.now()) ? (
            <button className="btn wide" onClick={() => conn.send({ t: "claimMaster" })}>
              👑 Převzít roli mastera
            </button>
          ) : (
            <p className="muted small">Pokud se nevrátí, za {claimIn} s půjde roli převzít.</p>
          )
        )}
      </div>
    </div>
  );
}

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="page center-page">
      <div className="card message">
        <h2 className="center">{title}</h2>
        {children}
      </div>
    </main>
  );
}
