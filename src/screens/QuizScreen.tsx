import type { QuizView, RoomView, Standing } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { Countdown, Podium } from "../components/ui";

export const SHAPES = ["▲", "◆", "●", "■"];

export function teamStandings(view: RoomView, game: QuizView): Standing[] {
  return view.teams
    .map((t) => {
      const solo = t.memberIds.length === 1 ? view.players.find((p) => p.id === t.memberIds[0]) : undefined;
      return {
        name: solo ? solo.name : t.name,
        avatar: solo ? solo.avatar : "👥",
        score: game.gameScores[t.id] ?? 0,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function QuizScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as QuizView;
  const isMaster = !!view.me?.isMaster;
  const playing = !!g.myTeamId;
  const myTeam = view.teams.find((t) => t.id === g.myTeamId);
  const teamMode = view.teamSize > 1;
  const activeTeams = view.teams.filter((t) => t.memberIds.some((id) => view.players.find((p) => p.id === id)?.connected));
  const timeUp = g.deadline !== null && g.deadline <= conn.now();
  const canAnswer = playing && g.stage === "question" && g.myAnswer === null && !view.paused && g.deadline !== null && !timeUp;

  return (
    <div className="quiz">
      {g.stage !== "final" && (
        <>
          <div className="quiz-head">
            <span className="q-index">
              Otázka {g.index + 1}
              <span> z {g.total}</span>
            </span>
            {teamMode && myTeam && (
              <span className="team-tag" style={{ background: myTeam.color }}>
                {myTeam.name}
              </span>
            )}
          </div>
          {g.stage === "question" && <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
          <h2 key={`q${g.index}`} className="prompt enter">{g.prompt}</h2>

          <div key={`a${g.index}`} className="answers">
            {g.options.map((opt, i) => {
              const mine = g.myAnswer === i;
              const isCorrect = g.correct === i;
              const revealed = g.stage === "reveal";
              const cls = [
                "answer",
                `a${i}`,
                mine ? "mine" : "",
                revealed && isCorrect ? "correct" : "",
                revealed && !isCorrect ? "dim" : "",
                !revealed && g.myAnswer !== null && !mine ? "dim" : "",
                !revealed && isMaster && !view.masterPlays && isCorrect ? "hint" : "",
              ].join(" ");
              return (
                <button key={i} className={cls} disabled={!canAnswer} onClick={() => conn.send({ t: "game.answer", choice: i })}>
                  <span className="answer-shape">{SHAPES[i]}</span>
                  <span className="answer-text">{opt}</span>
                  {revealed && g.counts && <span className="answer-count">{g.counts[i]}</span>}
                  {revealed && isCorrect && <span className="answer-check">✓</span>}
                </button>
              );
            })}
          </div>

          {g.stage === "question" && (
            <div className="quiz-status">
              {!playing && <span className="muted">{isMaster ? "Moderuješ – nehraješ." : "Sleduješ."}</span>}
              {playing && g.myAnswer === null && teamMode && <span className="muted">Za tým odpovídá ten, kdo klikne první.</span>}
              {playing && g.myAnswer !== null && (
                <span>
                  ✅ Odpověď uložena{teamMode && g.myAnswerBy ? ` (${g.myAnswerBy})` : ""}
                </span>
              )}
              <span className="muted">
                Odpovědělo {g.answeredTeamIds.length}/{activeTeams.length}
              </span>
            </div>
          )}

          {g.stage === "reveal" && playing && (
            <div className={`result ${(g.lastPoints?.[g.myTeamId!] ?? 0) > 0 ? "win" : "lose"}`}>
              {g.myAnswer === null
                ? "⌛ Nestihli jste odpovědět"
                : (g.lastPoints?.[g.myTeamId!] ?? 0) > 0
                  ? `🎉 +${g.lastPoints?.[g.myTeamId!]} bodů`
                  : "😭 Vedle!"}
            </div>
          )}

          {g.stage === "reveal" && (
            <div className="mini-board">
              {teamStandings(view, g)
                .slice(0, 5)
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
        </>
      )}

      {g.stage === "final" && <Podium rows={teamStandings(view, g)} title="🏆 Výsledky kvízu" />}

      {isMaster && <MasterBar g={g} conn={conn} paused={!!view.paused} />}
    </div>
  );
}

function MasterBar({ g, conn, paused }: { g: QuizView; conn: RoomConn; paused: boolean }) {
  return (
    <div className="master-bar">
      {g.stage === "question" && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 10 })}>
            +10 s
          </button>
          {!paused && (
            <button className="btn small" onClick={() => conn.send({ t: "pause" })}>
              ⏸️
            </button>
          )}
          <button className="btn small primary" onClick={() => conn.send({ t: "game.reveal" })}>
            Odhalit
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další otázka ▶"}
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
