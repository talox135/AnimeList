import { useEffect, useRef, useState } from "react";
import { CASE_MISTAKES, type CaseDossier, type CaseView, type RoomView } from "../../shared/protocol";
import { Countdown, Podium } from "../components/ui";
import { buzz, fx, sfx } from "../fx";
import type { RoomConn } from "../net";
import { playerStandings } from "./MechaScreen";

const person = (view: RoomView, id: string | null) => view.players.find((p) => p.id === id);

function useCaseFx(g: CaseView) {
  const m = useRef(g.mistakes);
  const h = useRef(g.publicFacts.length);
  useEffect(() => {
    if (g.mistakes > m.current && g.stage === "play") {
      fx({ t: "impact", jp: "ガーン", text: "Tohle to není, minus 30 s", tone: "bad" });
      fx({ t: "shake" });
      sfx("bad");
      buzz(200);
    }
    m.current = g.mistakes;
    if (g.publicFacts.length > h.current) sfx("pop");
    h.current = g.publicFacts.length;
  }, [g]);
}

function Board({ view, g, sel, onSel, big = false }: { view: RoomView; g: CaseView; sel?: number | null; onSel?: (id: number) => void; big?: boolean }) {
  const mine = new Set(g.dossiers.map((d) => d.id));
  return (
    <div className={`board n${g.board.length} ${big ? "big" : ""}`}>
      {g.board.map((c, i) => {
        const pickers = Object.entries(g.picks).filter(([, id]) => id === c.id);
        const target = g.reveal?.targetId === c.id;
        const cls = ["suspect", c.crossedBy || c.wrong ? "crossed" : "", c.wrong ? "wrong" : "", sel === c.id ? "sel" : "", target ? "target" : g.reveal ? "gone" : ""].join(" ");
        const inner = (
          <>
            <span className="pin" />
            <span className="suspect-pic">
              <em>{c.title.slice(0, 1)}</em>
              {c.cover && (
                <img
                  src={c.cover}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              )}
            </span>
            <span className="suspect-name">{c.title}</span>
            {mine.has(c.id) && !g.reveal && <span className="suspect-file">📁</span>}
            {pickers.length > 0 && <span className="suspect-picks">{pickers.map(([pid]) => person(view, pid)?.avatar).join("")}</span>}
          </>
        );
        const style = { ["--r" as string]: `${((i * 53) % 7) - 3}deg`, ["--i" as string]: i };
        return onSel ? (
          <button key={c.id} className={cls} style={style} onClick={() => onSel(c.id)}>
            {inner}
          </button>
        ) : (
          <div key={c.id} className={cls} style={style}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

function File({ d, title }: { d: CaseDossier; title: string }) {
  const rows: [string, string][] = [
    ["Rok", d.year ? String(d.year) : "?"],
    ["Studio", d.studio],
    ["Formát", d.episodes ? `${d.format}, ${d.episodes} ${d.episodes === 1 ? "díl" : d.episodes < 5 ? "díly" : "dílů"}` : d.format],
    ["Předloha", d.source],
    ["AniList", d.score ? `${d.score} %` : "?"],
    ["Žánry", d.genres],
    ["V listu mají", d.lists],
  ];
  return (
    <div className="file">
      <b>{title}</b>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Notes({ facts, kind = "" }: { facts: string[]; kind?: string }) {
  return (
    <div className={`notes ${kind}`}>
      {facts.map((f, i) => (
        <p key={f} className="note" style={{ ["--r" as string]: `${((i * 31) % 5) - 2}deg` }}>
          {f}
        </p>
      ))}
    </div>
  );
}

function Solved({ view, g }: { view: RoomView; g: CaseView }) {
  const r = g.reveal!;
  const t = g.board.find((b) => b.id === r.targetId)!;
  return (
    <div className="solved">
      <div className={`stamp ${r.solved ? "ok" : "no"}`}>{r.solved ? "Vyřešeno" : "Nevyřešeno"}</div>
      <p>
        Hledané anime: <b>{t.title}</b>
        {r.solved && <> a každý z vás má +{r.points}</>}
      </p>
      <div className="results">
        {r.facts.map((f, i) => (
          <div key={f.text} className="result-row e-row" style={{ animationDelay: `${300 + i * 70}ms` }}>
            <span className="rr-icon">{person(view, f.pid)?.avatar}</span>
            <span className="rr-main">
              <b>{f.text}</b>
            </span>
            <span className="muted small">škrtá {f.out}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CaseScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as CaseView;
  const isMaster = !!view.me?.isMaster;
  const [sel, setSel] = useState<number | null>(null);
  useCaseFx(g);
  useEffect(() => setSel(null), [g.index, g.stage]);

  if (g.stage === "final")
    return (
      <div className="quiz">
        <Podium rows={playerStandings(view, g.gameScores)} title="Detektivní kancelář zavírá" />
        {isMaster && <CaseBar g={g} conn={conn} />}
      </div>
    );

  const c = g.board.find((b) => b.id === sel);
  const d = g.dossiers.find((x) => x.id === sel);
  const myPick = g.picks[view.me?.id ?? ""];
  const titleOf = (id: number) => g.board.find((b) => b.id === id)?.title ?? "";
  const agreed = c ? Object.values(g.picks).filter((x) => x === c.id).length : 0;

  return (
    <div className="quiz case-game">
      <div className="quiz-head">
        <span className="q-index">
          Případ {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="lives" aria-label={`Chyby: ${g.mistakes} z ${CASE_MISTAKES}`}>
          {"🔍".repeat(CASE_MISTAKES - g.mistakes)}
          <s>{"🔍".repeat(g.mistakes)}</s>
        </span>
      </div>
      {g.stage === "play" && <Countdown deadline={g.deadline} remainingMs={null} durationMs={g.durationMs} now={conn.now} />}

      {g.stage === "reveal" && g.reveal && <Solved view={view} g={g} />}

      {g.stage === "play" && g.publicFacts.length > 0 && (
        <section>
          <h3>Od informátora (vidí všichni)</h3>
          <Notes facts={g.publicFacts} kind="public" />
        </section>
      )}
      {g.stage === "play" && g.myFacts.length > 0 && (
        <section>
          <h3>{g.myFacts.length > 1 ? "Tvoje stopy, přečti je nahlas" : "Tvoje stopa, přečti ji nahlas"}</h3>
          <Notes facts={g.myFacts} />
        </section>
      )}
      {g.stage === "play" && !g.inGame && <p className="center muted">Sleduješ. Do dalšího případu naskočíš taky.</p>}

      <section>
        {g.stage === "play" && <h3>Nástěnka, klepni na anime</h3>}
        <Board view={view} g={g} sel={sel} onSel={g.stage === "play" ? (id) => setSel(id === sel ? null : id) : undefined} />
      </section>

      {g.stage === "play" && g.dossiers.length > 0 && (
        <section>
          <h3>Spisy, které máš jen ty 📁</h3>
          <div className="files">
            {g.dossiers.map((x) => (
              <File key={x.id} d={x} title={titleOf(x.id)} />
            ))}
          </div>
        </section>
      )}

      {c && g.stage === "play" && (
        <div className="inspect">
          <div className="inspect-head">
            <b>{c.title}</b>
            <button className="icon-btn" onClick={() => setSel(null)} aria-label="Zavřít">
              ✕
            </button>
          </div>
          {d ? (
            <File d={d} title="Spis máš ty" />
          ) : (
            <p className="muted small">Spis k tomuhle anime má někdo jiný. Zeptej se nahlas, kdo.</p>
          )}
          {g.inGame && !c.wrong && (
            <div className="inspect-actions">
              <button className="btn" onClick={() => conn.send({ t: "act", a: "cross", id: c.id })}>
                {c.crossedBy ? "Vrátit do hry" : "Škrtnout"}
              </button>
              <button className={`btn ${myPick === c.id ? "" : "primary"}`} onClick={() => conn.send({ t: "act", a: "pick", id: c.id })}>
                {myPick === c.id ? "Stáhnout obvinění" : "Obvinit"}
              </button>
            </div>
          )}
          {agreed > 0 && (
            <span className="small center">
              Obviňuje {agreed} z {g.need.length}. Platí, až se shodnete všichni.
            </span>
          )}
        </div>
      )}
      {isMaster && <CaseBar g={g} conn={conn} />}
    </div>
  );
}

function CaseBar({ g, conn }: { g: CaseView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {g.stage === "play" && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 30 })}>
            +30 s
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small grow" onClick={() => conn.send({ t: "act", a: "hint" })}>
            💡 Nápověda (−50)
          </button>
          <button className="btn small" onClick={() => confirm("Vzdát případ a ukázat řešení?") && conn.send({ t: "game.reveal" })}>
            🏳️
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další případ ▶"}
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

export function TvCase({ view, g, conn }: { view: RoomView; g: CaseView; conn: RoomConn }) {
  useCaseFx(g);
  if (g.stage === "final")
    return (
      <div className="tv-final">
        <Podium rows={playerStandings(view, g.gameScores)} title="Detektivní kancelář zavírá" />
      </div>
    );
  return (
    <div className="tv-quiz case-game">
      <div className="tv-head">
        <span className="q-index">
          Případ {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span className="lives">
          {"🔍".repeat(CASE_MISTAKES - g.mistakes)}
          <s>{"🔍".repeat(g.mistakes)}</s>
        </span>
      </div>
      {g.stage === "play" && <Countdown big deadline={g.deadline} remainingMs={null} durationMs={g.durationMs} now={conn.now} />}
      <div className={`tv-case ${g.stage}`}>
        <Board view={view} g={g} big />
        {g.stage === "reveal" && g.reveal ? <Solved view={view} g={g} /> : g.publicFacts.length > 0 && <Notes facts={g.publicFacts} kind="public" />}
      </div>
    </div>
  );
}
