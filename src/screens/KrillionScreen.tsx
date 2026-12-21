import { KRILLION_TIERS, type KrillionResult, type KrillionView, type RoomView } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { Countdown, Podium } from "../components/ui";
import { TitleInput, openingStandings, teamLabel } from "./OpeningScreen";

const TIER_ICON = ["🦐", "🐟", "🐠", "🦑", "🐋"];

export function TierBadge({ tier }: { tier: number | null }) {
  if (tier === null) return null;
  return (
    <span className={`k-tier t${tier}`}>
      {TIER_ICON[tier]} {KRILLION_TIERS[tier]}
    </span>
  );
}

export function KrillionResults({ view, g, conn, big = false }: { view: RoomView; g: KrillionView; conn?: RoomConn; big?: boolean }) {
  const r = g.reveal!;
  const isMaster = !!view.me?.isMaster && !!conn && !big;
  const rows = [...r.results].sort((a, b) => b.points - a.points);
  return (
    <div className={`reveal k-reveal ${big ? "big" : ""}`}>
      <div className="k-facts">
        <div>
          <span className="muted small">Jeden z krillionu</span>
          <b className="k-krill">🐋 {r.krillion ?? "?"}</b>
        </div>
        <div>
          <span className="muted small">Nejčastější (plankton)</span>
          <span>{r.common.join(", ")}</span>
        </div>
        <span className="muted small">V naší databázi platí {r.validCount} anime.</span>
      </div>
      <div className="results">
        {rows.map((x) => (
          <ResultRow key={x.teamId} x={x} view={view} isMaster={isMaster} conn={conn} />
        ))}
      </div>
    </div>
  );
}

function ResultRow({ x, view, isMaster, conn }: { x: KrillionResult; view: RoomView; isMaster: boolean; conn?: RoomConn }) {
  const t = teamLabel(view, x.teamId);
  const icon = x.status === "valid" ? "✅" : x.status === "pending" ? "❔" : x.status === "invalid" ? "❌" : "⌛";
  return (
    <div className={`result-row k-row ${x.status}`} style={{ borderLeftColor: t.color }}>
      <span className="rr-icon">{icon}</span>
      <span className="rr-main">
        <b>
          {t.avatar} {t.name}
        </b>
        <span className="small">{x.label ?? "nic"}</span>
        <span className="k-meta">
          <TierBadge tier={x.tier} />
          {x.dupes > 0 && <span className="k-dupe">👥 stejně odpověděl{x.dupes > 1 ? "i" : ""} {x.dupes}</span>}
          {x.status === "pending" && <span className="muted small">mimo naši databázi, rozhodne master</span>}
        </span>
      </span>
      <b className="rr-points">{x.points ? `+${x.points}` : "0"}</b>
      {isMaster && x.label && (
        <button className="btn small ghost" onClick={() => conn!.send({ t: "game.accept", teamId: x.teamId })}>
          {x.status === "valid" ? "✖" : "✔"}
        </button>
      )}
    </div>
  );
}

export function KrillionScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as KrillionView;
  const isMaster = !!view.me?.isMaster;
  const playing = !!g.myTeamId;
  const teamMode = view.teamSize > 1;
  const activeTeams = view.teams.filter((t) => t.memberIds.some((id) => view.players.find((p) => p.id === id)?.connected));
  const canAnswer = playing && g.stage === "question" && !g.myAnswer && !view.paused && g.deadline !== null && g.deadline > conn.now();
  const mine = g.reveal?.results.find((x) => x.teamId === g.myTeamId);

  if (g.stage === "final") {
    return (
      <div className="quiz">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Anime Krillion" />
        {isMaster && <KrillionMasterBar g={g} conn={conn} />}
      </div>
    );
  }

  return (
    <div className="quiz krillion">
      <div className="quiz-head">
        <span className="q-index">
          Zadání {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="muted small">🦐 Anime Krillion</span>
      </div>
      {g.stage === "question" && <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      <div className="k-prompt">{g.prompt}</div>

      {g.stage === "question" && (
        <>
          {!g.myAnswer && playing && (
            <>
              <p className="muted small center">Platí jakékoli správné anime. Čím míň známé, tím víc bodů, ale když napíšete stejné jako ostatní, všichni ztratíte.</p>
              <TitleInput disabled={!canAnswer} conn={conn} submitLabel="Odeslat" />
            </>
          )}
          {g.myAnswer && (
            <div className="my-answer">
              <span className="muted small">{teamMode ? `Odpověď týmu (${g.myAnswer.by})` : "Tvoje odpověď"}</span>
              <b>{g.myAnswer.label}</b>
            </div>
          )}
          <div className="quiz-status">
            {!playing && <span className="muted">{isMaster ? "Moderuješ, nehraješ." : "Sleduješ."}</span>}
            <span className="muted">
              Odpovědělo {g.answeredTeamIds.length}/{activeTeams.length}
            </span>
          </div>
        </>
      )}

      {g.stage === "reveal" && g.reveal && (
        <>
          {mine && (
            <div className={`result ${mine.points > 0 ? "win" : "lose"}`}>
              {mine.points > 0 ? (
                <>
                  {TIER_ICON[mine.tier ?? 0]} {KRILLION_TIERS[mine.tier ?? 0]} +{mine.points}
                </>
              ) : mine.status === "pending" ? (
                "❔ Čeká na mastera"
              ) : (
                "😭 Neplatí"
              )}
            </div>
          )}
          <KrillionResults view={view} g={g} conn={conn} />
        </>
      )}

      {isMaster && <KrillionMasterBar g={g} conn={conn} />}
    </div>
  );
}

function KrillionMasterBar({ g, conn }: { g: KrillionView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {g.stage === "question" && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 10 })}>
            +10 s
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
            Vyhodnotit
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další zadání ▶"}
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
