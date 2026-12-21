import type { AnimedleCell, AnimedleGuess, AnimedleView, RoomView } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { Countdown, Podium } from "../components/ui";
import { TitleInput, openingStandings, teamLabel } from "./OpeningScreen";

function Cell({ c }: { c: AnimedleCell }) {
  return (
    <div className={`dle-cell ${c.verdict} ${c.key}`}>
      <span className="dle-label">{c.label}</span>
      <span className="dle-value">
        {c.value}
        {c.arrow === "up" && " ↑"}
        {c.arrow === "down" && " ↓"}
      </span>
    </div>
  );
}

export function GuessRow({ g, showBy }: { g: AnimedleGuess; showBy: boolean }) {
  return (
    <div className={`dle-guess ${g.correct ? "correct" : ""}`}>
      <div className="dle-title">
        <b>{g.title}</b>
        {showBy && <span className="muted small">{g.by}</span>}
      </div>
      <div className="dle-cells">
        {g.cells.map((c) => (
          <Cell key={c.key} c={c} />
        ))}
      </div>
    </div>
  );
}

export function AnimedleHints({ g }: { g: AnimedleView }) {
  const h = g.hints;
  if (!h.cover && !h.character && !h.letters && h.next === null) return null;
  return (
    <div className="dle-hints">
      {h.cover && <img className="hint-cover" src={h.cover} alt="" />}
      {h.character && <img className="hint-char" src={h.character} alt="" />}
      <div className="hint-text">
        {h.letters && <div className="hint-letters">{h.letters}</div>}
        {h.next !== null && <span className="muted small">Další nápověda po {h.next}. špatném tipu</span>}
      </div>
    </div>
  );
}

export function AnimedleScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as AnimedleView;
  const isMaster = !!view.me?.isMaster;
  const coop = g.mode === "coop";

  if (g.stage === "final") {
    return (
      <div className="quiz">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Animedle" />
        {isMaster && <AnimedleMasterBar g={g} conn={conn} />}
      </div>
    );
  }

  const used = g.guesses.length;
  const left = Math.max(0, g.maxGuesses - (coop ? used : g.guesses.filter((x) => x.teamId === g.myTeamId).length));
  const canGuess = g.stage === "playing" && g.myStatus === "playing" && !view.paused && left > 0;
  const guesses = [...g.guesses].reverse();

  return (
    <div className="quiz animedle">
      <div className="quiz-head">
        <span className="q-index">
          Kolo {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="muted small">{coop ? "Společně" : "Závod"}</span>
      </div>

      {g.stage === "playing" && (
        <>
          <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />
          {g.myStatus === "solved" && <div className="result win">🎉 Uhodnuto! Čekáme na ostatní.</div>}
          {g.myStatus === "failed" && <div className="result lose">Došly tipy. Čekáme na ostatní.</div>}
          {canGuess && (
            <>
              <div className="dle-left">
                Zbývá tipů: <b>{left}</b> z {g.maxGuesses}
              </div>
              <TitleInput disabled={!canGuess} conn={conn} clearAfterSend exclude={g.guesses.map((x) => x.animeId)} submitLabel="Tipnout" />
            </>
          )}
          <AnimedleHints g={g} />
          <Progress view={view} g={g} />
        </>
      )}

      {g.stage === "reveal" && g.reveal && <AnimedleReveal view={view} g={g} />}

      {guesses.length > 0 && (
        <div className="dle-list">
          <div className="dle-legend">
            <span className="dle-chip match">sedí</span>
            <span className="dle-chip close">blízko</span>
            <span className="dle-chip partial">částečně</span>
            <span className="dle-chip miss">vedle</span>
            <span className="muted small">↑ hledané má víc, ↓ míň</span>
          </div>
          {guesses.map((x) => (
            <GuessRow key={`${x.teamId}-${x.animeId}`} g={x} showBy={coop || view.teamSize > 1} />
          ))}
        </div>
      )}

      {isMaster && <AnimedleMasterBar g={g} conn={conn} />}
    </div>
  );
}

function Progress({ view, g }: { view: RoomView; g: AnimedleView }) {
  if (g.mode === "coop") return null;
  return (
    <div className="dle-progress">
      {g.progress.map((p) => {
        const t = teamLabel(view, p.teamId);
        return (
          <span key={p.teamId} className={`dle-team ${p.status}`} style={{ borderColor: t.color }}>
            {t.avatar} {t.name}: {p.status === "solved" ? "✅" : p.status === "failed" ? "❌" : `${p.guesses} tipů`}
          </span>
        );
      })}
    </div>
  );
}

export function AnimedleReveal({ view, g, big = false }: { view: RoomView; g: AnimedleView; big?: boolean }) {
  const r = g.reveal!;
  const mine = g.myTeamId ? g.lastPoints?.[g.myTeamId] ?? 0 : null;
  return (
    <div className={`reveal ${big ? "big" : ""}`}>
      <div className="reveal-card" style={{ ["--accent" as string]: "var(--gold)" }}>
        {r.cover && <img className="reveal-cover" src={r.cover} alt="" />}
        <div className="reveal-info">
          <div className="reveal-title">{r.title}</div>
          <div className="muted small">
            {r.year ?? ""} {r.studios.join(", ")}
          </div>
          <div className="small">{r.genres.join(", ")}</div>
          <div className="small">
            {r.solvedBy.length
              ? `Uhodli: ${r.solvedBy.map((t) => teamLabel(view, t).name).join(", ")}`
              : "Nikdo neuhodl 😱"}
          </div>
        </div>
      </div>
      {mine !== null && !big && <div className={`result ${mine > 0 ? "win" : "lose"}`}>{mine > 0 ? `🎉 +${mine}` : "😭 Tentokrát nic"}</div>}
      <div className="mini-board">
        {openingStandings(view, g).map((s, i) => (
          <div key={s.name + i} className="mini-row">
            <span>
              {i + 1}. {s.avatar} {s.name}
            </span>
            <b>{s.score}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function AnimedleMasterBar({ g, conn }: { g: AnimedleView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {g.stage === "playing" && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 60 })}>
            +1 min
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
            Ukončit kolo
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další kolo ▶"}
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
