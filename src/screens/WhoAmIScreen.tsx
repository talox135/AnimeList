import type { SyntheticEvent } from "react";
import type { RoomView, WhoAmICard, WhoAmIView } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { Countdown, Podium } from "../components/ui";
import { openingStandings, teamLabel } from "./OpeningScreen";

function hideBroken(e: SyntheticEvent<HTMLImageElement>) {
  e.currentTarget.style.visibility = "hidden";
}

export function CharacterCard({ card, view, big = false }: { card: WhoAmICard; view: RoomView; big?: boolean }) {
  const c = card.character;
  const t = teamLabel(view, card.teamId);
  return (
    <div className={`char-card ${big ? "big" : ""} ${card.status}`} style={{ borderTopColor: t.color }}>
      {c ? (
        <>
          <img className="char-img" src={c.image} alt="" onError={hideBroken} />
          <div className="char-name">{c.name}</div>
          <div className="char-anime">{c.anime}</div>
          {c.alt.length > 0 && <div className="muted small">{c.alt.slice(0, 2).join(", ")}</div>}
        </>
      ) : (
        <>
          <div className="char-img hidden">?</div>
          <div className="char-name">???</div>
        </>
      )}
    </div>
  );
}

const STATUS: Record<string, string> = { playing: "hádá", guessed: "uhodl", gaveup: "vzdal" };

export function WhoAmIScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as WhoAmIView;
  const isMaster = !!view.me?.isMaster;

  if (g.stage === "final") {
    return (
      <div className="quiz">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Kdo jsem?" />
        {isMaster && <WhoAmIMasterBar g={g} conn={conn} />}
      </div>
    );
  }

  return (
    <div className="quiz whoami">
      <div className="quiz-head">
        <span className="q-index">
          {g.mode === "hotseat" ? "Tah" : "Kolo"} {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="muted small">{g.mode === "hotseat" ? "Horká židle" : "Všichni najednou"}</span>
      </div>
      {g.stage === "playing" && <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      {g.mode === "hotseat" ? <Hotseat view={view} g={g} conn={conn} /> : <AllAtOnce view={view} g={g} conn={conn} />}
      {isMaster && <WhoAmIMasterBar g={g} conn={conn} />}
    </div>
  );
}

function Hotseat({ view, g, conn }: { view: RoomView; g: WhoAmIView; conn: RoomConn }) {
  const card = g.cards[0];
  const guesser = teamLabel(view, card.teamId);
  const iGuess = g.myTeamId === card.teamId;

  if (g.stage === "reveal") {
    return (
      <div className="reveal">
        <div className="who-banner">
          {guesser.avatar} {guesser.name}:{" "}
          {card.accepted ? `uhodl${view.teamSize > 1 ? "i" : ""}! +${card.points}` : card.status === "gaveup" ? "vzdáno" : "neuhodnuto"}
        </div>
        <CharacterCard card={card} view={view} big />
        {view.me?.isMaster && (
          <button className="btn wide" onClick={() => conn.send({ t: "game.accept", teamId: card.teamId })}>
            {card.accepted ? "Neuznat (podvod / špatně)" : "Uznat jako uhodnuté"}
          </button>
        )}
      </div>
    );
  }

  if (iGuess) {
    return (
      <div className="guesser">
        <div className="guesser-big">🫣</div>
        <h2 className="center">Hádáš {view.teamSize > 1 ? "se svým týmem" : "ty"}!</h2>
        <p className="center muted">Ptej se ostatních na otázky, na které jde odpovědět jen ano, nebo ne. Na displej se nedívej, nic tam stejně není.</p>
        <button className="btn primary wide big-btn" onClick={() => conn.send({ t: "game.guessed" })}>
          ✅ Uhodli jsme
        </button>
        <button className="btn danger wide" onClick={() => confirm("Opravdu to vzdát?") && conn.send({ t: "game.giveup" })}>
          🏳️ Vzdát se
        </button>
      </div>
    );
  }

  return (
    <div className="helper">
      <div className="who-banner">
        Hádá {guesser.avatar} <b>{guesser.name}</b>. Odpovídejte jen ano, nebo ne!
      </div>
      <CharacterCard card={card} view={view} big />
      <p className="muted small center">Neukazujte displej hádajícímu 😉</p>
    </div>
  );
}

function AllAtOnce({ view, g, conn }: { view: RoomView; g: WhoAmIView; conn: RoomConn }) {
  const mine = g.cards.find((c) => c.teamId === g.myTeamId);
  const others = g.cards.filter((c) => c.teamId !== g.myTeamId);
  const revealed = g.stage === "reveal";
  const isMaster = !!view.me?.isMaster;

  return (
    <div className="all-mode">
      {mine && (
        <div className={`my-slot ${mine.status}`}>
          {revealed ? (
            <CharacterCard card={mine} view={view} />
          ) : (
            <>
              <div className="my-slot-q">?</div>
              <div>
                <b>Tvoje postava je tajná</b>
                <div className="muted small">
                  {mine.status === "guessed"
                    ? `Uhodnuto jako ${mine.order}. 🎉`
                    : mine.status === "gaveup"
                      ? "Vzdáno."
                      : "Ptej se ostatních. Že jsi uhodl, potvrdí oni pod tvou postavou."}
                </div>
              </div>
              {mine.status === "playing" && (
                <button className="btn small danger" onClick={() => confirm("Opravdu to vzdát?") && conn.send({ t: "game.giveup" })}>
                  🏳️
                </button>
              )}
            </>
          )}
          {revealed && <ResultLine card={mine} />}
        </div>
      )}

      <h3>{revealed ? "Postavy ostatních" : "Postavy ostatních (jen oni je nevidí)"}</h3>
      <div className="char-grid">
        {others.map((card) => {
          const t = teamLabel(view, card.teamId);
          return (
            <div key={card.teamId} className="char-slot">
              <div className="char-owner">
                {t.avatar} {t.name}
              </div>
              <CharacterCard card={card} view={view} />
              {!revealed && card.status === "playing" && (
                <button className="btn small primary" onClick={() => conn.send({ t: "game.guessed", teamId: card.teamId })}>
                  ✅ Uhodl/a
                </button>
              )}
              {!revealed && card.status !== "playing" && (
                <div className={`slot-status ${card.status}`}>{card.status === "guessed" ? `✅ ${card.order}.` : "🏳️ vzdal"}</div>
              )}
              {revealed && <ResultLine card={card} />}
              {revealed && isMaster && (
                <button className="btn small ghost" onClick={() => conn.send({ t: "game.accept", teamId: card.teamId })}>
                  {card.accepted ? "Neuznat" : "Uznat"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {revealed && isMaster && mine && (
        <button className="btn small ghost" onClick={() => conn.send({ t: "game.accept", teamId: mine.teamId })}>
          Moje: {mine.accepted ? "Neuznat" : "Uznat"}
        </button>
      )}
    </div>
  );
}

function ResultLine({ card }: { card: WhoAmICard }) {
  return (
    <div className={`slot-status ${card.accepted ? "guessed" : "gaveup"}`}>
      {card.accepted ? `✅ ${card.order ? `${card.order}. ` : ""}+${card.points}` : `❌ ${STATUS[card.status]}`}
    </div>
  );
}

function WhoAmIMasterBar({ g, conn }: { g: WhoAmIView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {g.stage === "playing" && (
        <>
          {g.mode === "hotseat" && (
            <button className="btn small" title="Označit jako uhodnuté" onClick={() => conn.send({ t: "game.guessed" })}>
              ✅
            </button>
          )}
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 30 })}>
            +30 s
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
            Ukončit {g.mode === "hotseat" ? "tah" : "kolo"}
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : g.mode === "hotseat" ? "Další na řadě ▶" : "Další kolo ▶"}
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
