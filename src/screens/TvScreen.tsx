// Velká obrazovka (notebook / TV). Jen ukazuje, nic se na ní neklikat nemusí.
import type { AnimedleView, EmojiView, RevealView, KrillionView, OpeningView, QuizView, RoomView, WhoAmIView } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { useTicker } from "../net";
import { ConnBadge, Countdown, Logo, Podium, Qr } from "../components/ui";
import { CaseSpin } from "../components/CaseSpin";
import { CupBoard, cupPodium } from "./Cup";
import { Crowd, joinUrl } from "./Lobby";
import { SHAPES, teamStandings } from "./QuizScreen";
import { Equalizer, OpeningReveal, TIER_NAME, openingStandings, teamLabel } from "./OpeningScreen";
import { CharacterCard } from "./WhoAmIScreen";
import { AnimedleHints, AnimedleReveal, AnimedleSummary, GuessRow } from "./AnimedleScreen";
import { KrillionResults, Ocean } from "./KrillionScreen";
import { TvEmoji } from "./EmojiScreen";
import { TvReveal } from "./RevealScreen";
import { TvMecha } from "./MechaScreen";
import { TvImpostor } from "./ImpostorScreen";
import { TvCase } from "./CaseScreen";
import { PartyScreen, isPartyView } from "../party/PartyScreen";
import { Lanterns, Sky } from "../components/Sky";
import { isAudioUnlocked, onAudioUnlock, unlockAudio, useOpeningAudio } from "../audio";
import { useEffect, useState } from "react";

export function TvScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const players = view.players.filter((p) => p.role === "player");
  const opening = view.game?.kind === "opening" && view.phase === "game" ? (view.game as OpeningView) : null;
  const g = view.game?.kind === "quiz" ? (view.game as QuizView) : null;
  const whoami = view.game?.kind === "whoami" && view.phase === "game" ? (view.game as WhoAmIView) : null;
  const animedle = view.game?.kind === "animedle" && view.phase === "game" ? (view.game as AnimedleView) : null;
  const krillion = view.game?.kind === "krillion" && view.phase === "game" ? (view.game as KrillionView) : null;
  const emoji = view.game?.kind === "emoji" && view.phase === "game" ? (view.game as EmojiView) : null;
  const reveal = view.game?.kind === "reveal" && view.phase === "game" ? (view.game as RevealView) : null;

  // Prohlížeč na TV nepustí zvuk, dokud na něj někdo jednou neklepne. Místnost to musí vědět,
  // jinak by čekala na zvuk z TV a neslyšel by nikdo nic.
  const [canPlay, setCanPlay] = useState(isAudioUnlocked());
  useEffect(() => onAudioUnlock(() => setCanPlay(isAudioUnlocked())), []);
  const online = conn.status === "open";
  useEffect(() => {
    if (online && view.tvSound !== canPlay) conn.send({ t: "sound", ok: canPlay });
  }, [online, canPlay, view.tvSound, conn.send]);

  const game = view.phase === "game" ? view.game : null;
  const lobby = !game;

  return (
    <main className={`tv ${lobby ? "is-lobby" : ""}`}>
      <Sky festive={lobby ? 2200 : game.stage === "final" ? 1000 : 0} city={lobby || game.stage === "final"} />
      <div className="tv-corner">
        <b>{view.code}</b> <ConnBadge status={conn.status} />
      </div>

      {opening && <TvOpening view={view} g={opening} conn={conn} />}
      {whoami && <TvWhoAmI view={view} g={whoami} conn={conn} />}
      {animedle && <TvAnimedle view={view} g={animedle} conn={conn} />}
      {krillion && <TvKrillion view={view} g={krillion} conn={conn} />}
      {emoji && <TvEmoji view={view} g={emoji} conn={conn} />}
      {reveal && <TvReveal view={view} g={reveal} conn={conn} />}
      {isPartyView(game) && <PartyScreen view={view} conn={conn} tv />}
      {game?.kind === "mecha" && <TvMecha view={view} g={game} conn={conn} />}
      {game?.kind === "impostor" && <TvImpostor view={view} g={game} conn={conn} />}
      {game?.kind === "case" && <TvCase view={view} g={game} conn={conn} />}

      {!canPlay && !opening && (
        <button className="tap-sound" onClick={unlockAudio}>
          🔊 Klikni sem, ať může TV hrát zvuk
        </button>
      )}
      {lobby && (
        <div className="tv-lobby">
          <Lanterns n={11} />
          <div className="tv-lobby-top">
            <Logo />
            <div className="tv-join">
              <Qr text={joinUrl(view.code)} size={220} />
              <div>
                <div className="tv-host">{location.host}</div>
                <div className="tv-code">{view.code}</div>
              </div>
            </div>
          </div>
          {view.cup?.done ? (
            <Podium title={view.teamSize > 1 ? "🏆 Vítězný tým" : "🏆 Vítěz turnaje"} rows={cupPodium(view)} />
          ) : view.cup ? (
            <CupBoard view={view} tv />
          ) : (
            <Crowd players={[...players].sort((a, b) => b.score - a.score)} view={view} big />
          )}
          {view.cup?.draw && <CaseSpin view={view} conn={conn} tv />}
        </div>
      )}

      {g && view.phase === "game" && g.stage !== "final" && (
        <div className="tv-quiz">
          <div className="tv-head">
            <span className="q-index">
              {g.index + 1}
              <span>/{g.total}</span>
            </span>
            {g.stage === "question" && (
              <span>
                Odpovědělo {g.answeredTeamIds.length}/{view.teams.length}
              </span>
            )}
          </div>
          {g.stage === "question" && <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
          <h1 key={`q${g.index}`} className="tv-prompt enter">{g.prompt}</h1>
          <div key={`a${g.index}`} className="answers tv-answers">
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

function TvOpening({ view, g, conn }: { view: RoomView; g: OpeningView; conn: RoomConn }) {
  const audio = useOpeningAudio(g, !!view.paused, conn.now, conn.send);
  useTicker(g.stage === "ready", 250);
  const needsTap = !!g.audio && (!isAudioUnlocked() || audio.blocked);
  const readyLeft = g.stage === "ready" && g.deadline !== null ? Math.max(1, Math.ceil((g.deadline - conn.now()) / 1000)) : null;

  if (g.stage === "final") {
    return (
      <div className="tv-final">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Poznej opening" />
      </div>
    );
  }

  return (
    <div className="tv-quiz tv-opening">
      <div className="tv-head">
        <span className="q-index">
          {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span>
          {g.themeType === "OP" ? "Opening" : "Ending"}, {TIER_NAME[g.tier]}
        </span>
      </div>

      {g.stage === "ready" && (
        <div className="tv-ready">
          <div className="ready-type">Poznej {g.themeType === "OP" ? "opening" : "ending"}</div>
          {g.loading && !view.paused ? <div className="ready-load">Stahuju hudbu {g.loading.done}/{g.loading.total}</div> : <div className="ready-num">{readyLeft ?? "⏸"}</div>}
          <div className="muted">{g.mode === "choice" ? "4 možnosti na mobilu" : "Pište název anime na mobilu"}</div>
        </div>
      )}

      {g.stage === "question" && (
        <>
          <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />
          <div className="tv-listen">
            <Equalizer on={!view.paused && audio.playing} />
          </div>
          {g.mode === "choice" && g.options ? (
            <div className="answers tv-answers">
              {g.options.map((opt, i) => (
                <div key={i} className={`answer a${i}`}>
                  <span className="answer-shape">{SHAPES[i]}</span>
                  <span className="answer-text">{opt}</span>
                </div>
              ))}
            </div>
          ) : (
            <h1 className="tv-prompt">Napište název anime</h1>
          )}
          <div className="tv-answered">
            Odpovědělo {g.answeredTeamIds.length}/{view.teams.length}
          </div>
        </>
      )}

      {g.stage === "reveal" && g.reveal && <OpeningReveal view={view} g={g} big />}

      {audio.failed && g.audio && <div className="banner">Ukázku se nepodařilo načíst.</div>}

      {needsTap && (
        <button
          className="tap-sound"
          onClick={() => {
            unlockAudio();
            audio.retry();
          }}
        >
          🔊 Klepni sem pro zapnutí zvuku
        </button>
      )}
    </div>
  );
}

function TvWhoAmI({ view, g, conn }: { view: RoomView; g: WhoAmIView; conn: RoomConn }) {
  if (g.stage === "final") {
    return (
      <div className="tv-final">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Kdo jsem?" />
      </div>
    );
  }
  const revealed = g.stage === "reveal";
  return (
    <div className="tv-quiz tv-whoami">
      <div className="tv-head">
        <span className="q-index">
          {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span>Kdo jsem? {g.mode === "hotseat" ? "Horká židle" : "Všichni najednou"}</span>
      </div>
      {g.stage === "playing" && <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      {g.mode === "hotseat" ? (
        revealed ? (
          <div className="tv-who-reveal">
            <CharacterCard card={g.cards[0]} view={view} big />
          </div>
        ) : (
          <div className="tv-ready">
            <div className="ready-type">Hádá</div>
            <div className="tv-who-name">
              {teamLabel(view, g.cards[0].teamId).avatar} {teamLabel(view, g.cards[0].teamId).name}
            </div>
            <div className="muted">Postava je na mobilech ostatních. Ptejte se, odpovídá se jen ano / ne.</div>
          </div>
        )
      ) : (
        <div className="tv-char-grid">
          {g.cards.map((card) => {
            const t = teamLabel(view, card.teamId);
            return (
              <div key={card.teamId} className="char-slot">
                <div className="char-owner">
                  {t.avatar} {t.name}
                </div>
                {revealed ? (
                  <CharacterCard card={card} view={view} />
                ) : (
                  <div className={`tv-status ${card.status}`}>{card.status === "guessed" ? `✅ ${card.order}.` : card.status === "gaveup" ? "🏳️" : "❓"}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TvAnimedle({ view, g, conn }: { view: RoomView; g: AnimedleView; conn: RoomConn }) {
  if (g.stage === "final") {
    return (
      <div className="tv-final">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Animedle" />
      </div>
    );
  }
  return (
    <div className="tv-quiz tv-animedle">
      <div className="tv-head">
        <span className="q-index">
          {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span>Animedle {g.mode === "coop" ? "společně" : "závod"}</span>
      </div>
      {g.stage === "playing" && <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      {g.stage === "reveal" && <AnimedleReveal view={view} g={g} big />}
      {g.stage === "playing" && g.mode === "race" && (
        <div className="tv-char-grid">
          {g.progress.map((p) => {
            const t = teamLabel(view, p.teamId);
            return (
              <div key={p.teamId} className="char-slot">
                <div className="char-owner">
                  {t.avatar} {t.name}
                </div>
                <div className={`tv-status ${p.status === "solved" ? "guessed" : p.status === "failed" ? "gaveup" : ""}`}>
                  {p.status === "solved" ? "✅" : p.status === "failed" ? "❌" : `${p.guesses}/${g.maxGuesses}`}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {g.stage === "playing" && g.mode === "coop" && (
        <div className="tv-dle">
          <div className="tv-dle-side">
            <AnimedleSummary guesses={g.guesses} />
            <AnimedleHints g={g} />
          </div>
          <div className="dle-list">
            {[...g.guesses].reverse().map((x) => (
              <GuessRow key={x.animeId} g={x} showBy />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TvKrillion({ view, g, conn }: { view: RoomView; g: KrillionView; conn: RoomConn }) {
  if (g.stage === "final") {
    return (
      <div className="tv-final">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Anime Krillion" />
      </div>
    );
  }
  return (
    <div className="tv-quiz tv-krillion krillion">
      <Ocean />
      <div className="tv-head">
        <span className="q-index">
          {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span>🦐 Anime Krillion</span>
      </div>
      {g.stage === "question" && <Countdown big deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      <div key={g.index} className={`k-prompt k-big ${g.stage === "question" ? "bob" : ""}`}>
        {g.prompt}
      </div>
      {g.stage === "question" && (
        <div className="tv-answered">
          <div className="answered-divers big">
            {g.answeredTeamIds.map((id) => (
              <span key={id} className="splash">
                {teamLabel(view, id).avatar}
              </span>
            ))}
          </div>
          Odpovědělo {g.answeredTeamIds.length}/{view.teams.length}
        </div>
      )}
      {g.stage === "reveal" && g.reveal && <KrillionResults view={view} g={g} big />}
    </div>
  );
}
