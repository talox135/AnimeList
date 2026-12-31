// Rám pro všechny hry ze stavebnice: hlavička, čas, tělo hry, výsledky a tlačítka mastera.
import { useLayoutEffect, useRef, useState, type FC, type ReactNode } from "react";
import type { GameView, PartyKind, PartyView, RoomView } from "../../shared/protocol";
import { Podium } from "../components/ui";
import { gameMeta } from "../games";
import type { RoomConn } from "../net";
import { playerStandings } from "../screens/MechaScreen";
import { Clock, type BodyProps } from "./kit";
import { FeudBody, JeopardyBody, TowerBody, TriviaBody, WeakestBody, WheelBody } from "./shows";
import { MomentBody } from "./moment";
import { BombBody, ContactBody, DrawBody, ReverseBody, SameBody, ScaleBody, StageBody } from "./talk";

const BODY: Record<PartyKind, unknown> = {
  forehead: StageBody,
  taboo: StageBody,
  password: StageBody,
  deaf: StageBody,
  five: StageBody,
  draw: DrawBody,
  same: SameBody,
  scale: ScaleBody,
  bomb: BombBody,
  quote: TriviaBody,
  truth: TriviaBody,
  rank: TriviaBody,
  tower: TowerBody,
  jeopardy: JeopardyBody,
  weakest: WeakestBody,
  feud: FeudBody,
  wheel: WheelBody,
  reverse: ReverseBody,
  contact: ContactBody,
  moment: MomentBody,
};

export const isPartyView = (g: GameView | null): g is PartyView => !!g && Object.hasOwn(BODY, g.kind);

const ROUND: Partial<Record<PartyKind, string>> = { tower: "Patro", jeopardy: "Otázka", quote: "Hláška" };
const NO_TOTAL: PartyKind[] = ["bomb"];
const NO_CLOCK: PartyKind[] = ["bomb"];

export function PartyScreen({ view, conn, tv = false }: { view: RoomView; conn: RoomConn; tv?: boolean }) {
  const g = view.game as PartyView;
  const m = gameMeta(g.kind);
  const isMaster = !!view.me?.isMaster && !tv;
  if (g.stage === "final")
    return (
      <div className={tv ? "tv-final" : "quiz"}>
        <Podium rows={playerStandings(view, g.gameScores)} title={`Výsledky: ${m.name}`} />
        {isMaster && <PartyBar g={g} conn={conn} />}
      </div>
    );
  const Body = BODY[g.kind] as FC<BodyProps>;
  const wait = view.me && !g.inGame && !tv && view.me.role === "player";
  const Frame = tv ? TvFit : PhoneFrame;
  return (
    <Frame cls={`p-${g.kind}`}>
      <div className="quiz-head">
        <span className="q-index">
          {ROUND[g.kind] ?? "Kolo"} {g.index + 1}
          {!NO_TOTAL.includes(g.kind) && <span> z {g.total}</span>}
          {g.runs > 1 && <span>, {g.run}. hra z {g.runs}</span>}
        </span>
        {!tv && <span className="muted small">{m.name}</span>}
      </div>
      <Clock g={g} conn={conn} tv={false} />
      {wait && <p className="center muted">Sleduješ. Do dalšího kola naskočíš, jakmile to půjde.</p>}
      <Body view={view} g={g} conn={conn} me={view.me?.role === "player" ? view.me.id : ""} tv={tv} act={(a, id, v) => conn.send({ t: "act", a, id, v })} />
      {isMaster && <PartyBar g={g} conn={conn} />}
    </Frame>
  );
}

const PhoneFrame = ({ cls, children }: { cls: string; children: ReactNode }) => <div className={`quiz party ${cls}`}>{children}</div>;

/** Na TV je stejná obrazovka zvětšená tak, aby se vešla celá bez posouvání. */
function TvFit({ cls, children }: { cls: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1.5);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => {
      const top = el.parentElement!.getBoundingClientRect().top + window.scrollY;
      setScale(Math.max(0.7, Math.min((window.innerWidth * 0.87) / 720, (window.innerHeight - top - 34) / el.offsetHeight)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  return (
    <div className="tv-fit" style={{ height: 0 }}>
      <div ref={box} className={`quiz party tv-party ${cls}`} style={{ transform: `scale(${scale})`, alignSelf: "flex-start" }}>
        {children}
      </div>
    </div>
  );
}

function PartyBar({ g, conn }: { g: PartyView; conn: RoomConn }) {
  const live = g.stage !== "reveal" && g.stage !== "final";
  const last = (g.kind === "moment" && g.run >= g.runs) || (g.index + 1 >= g.total && g.kind !== "weakest" && g.kind !== "tower" && g.kind !== "bomb" && g.kind !== "moment");
  return (
    <div className="master-bar">
      {live && (
        <>
          {g.deadline !== null && !NO_CLOCK.includes(g.kind) && (
            <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 15 })}>
              +15 s
            </button>
          )}
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small grow" onClick={() => conn.send({ t: "game.reveal" })}>
            {g.kind === "bomb" ? "Nechat bouchnout" : g.kind === "wheel" ? "Ukázat tajenku" : g.stage === "play" ? "Ukončit hned" : "Přeskočit"}
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {last ? "🏆 Výsledky" : "Dál ▶"}
        </button>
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
