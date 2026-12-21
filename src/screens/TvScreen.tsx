// Velká obrazovka (notebook / TV). Jen ukazuje, nic se na ní neklikat nemusí.
import type { QuizView, RoomView } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { ConnBadge, Countdown, Podium, Qr } from "../components/ui";
import { joinUrl } from "./Lobby";
import { SHAPES, teamStandings } from "./QuizScreen";

export function TvScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const players = view.players.filter((p) => p.role === "player");
  const g = view.game as QuizView | null;

  return (
    <main className="tv">
      <div className="tv-corner">
        <b>{view.code}</b> <ConnBadge status={conn.status} />
      </div>

      {(!g || view.phase !== "game") && (
        <div className="tv-lobby">
          <div>
            <h1 className="logo">
              ANIME <span>SILVESTR</span>
            </h1>
            <div className="tv-join">
              <Qr text={joinUrl(view.code)} size={260} />
              <div>
                <div className="muted">Připoj se kódem</div>
                <div className="tv-code">{view.code}</div>
                <div className="muted">{location.host}</div>
              </div>
            </div>
          </div>
          <div className="tv-players">
            {players.map((p) => (
              <div key={p.id} className={`tv-player ${p.connected ? "" : "offline"}`}>
                <span className="tv-av">{p.avatar}</span>
                <span>{p.name}</span>
                {p.score > 0 && <b>{p.score}</b>}
              </div>
            ))}
          </div>
        </div>
      )}

      {g && view.phase === "game" && g.stage !== "final" && (
        <div className="tv-quiz">
          <div className="tv-head">
            <span>
              Otázka {g.index + 1}/{g.total}
            </span>
            {g.stage === "question" && (
              <span>
                Odpovědělo {g.answeredTeamIds.length}/{view.teams.length}
              </span>
            )}
          </div>
          {g.stage === "question" && <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
          <h1 className="tv-prompt">{g.prompt}</h1>
          <div className="answers tv-answers">
            {g.options.map((opt, i) => (
              <div key={i} className={`answer a${i} ${g.stage === "reveal" ? (g.correct === i ? "correct" : "dim") : ""}`}>
                <span className="answer-shape">{SHAPES[i]}</span>
                <span className="answer-text">{opt}</span>
                {g.stage === "reveal" && g.counts && <span className="answer-count">{g.counts[i]}</span>}
              </div>
            ))}
          </div>
          {g.stage === "reveal" && (
            <div className="mini-board tv-board">
              {teamStandings(view, g)
                .slice(0, 6)
                .map((s, i) => (
                  <div key={s.name + i} className="mini-row">
                    <span>
                      {i + 1}. {s.avatar} {s.name}
                    </span>
                    <b>{s.score}</b>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {g && g.stage === "final" && (
        <div className="tv-final">
          <Podium rows={teamStandings(view, g)} title="🏆 Výsledky kvízu" />
        </div>
      )}

      {view.paused && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-icon">⏸</div>
            <h2>Pauza</h2>
            {view.paused.reason === "master_left" && !view.masterConnected && <p>Master vypadl, čekáme na návrat…</p>}
          </div>
        </div>
      )}
    </main>
  );
}
