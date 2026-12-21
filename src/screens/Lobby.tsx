import { useState } from "react";
import type { RoomView, TeamSize } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { Card, PlayerChip, Podium, Qr } from "../components/ui";

type Tab = "game" | "teams" | "people" | "evening";

const UPCOMING = [
  { icon: "🎵", name: "Poznej opening / ending" },
  { icon: "🧠", name: "Kdo jsem?" },
  { icon: "🔍", name: "Animedle" },
  { icon: "🦐", name: "Anime Krillion" },
  { icon: "😀", name: "Emoji kvíz" },
  { icon: "👤", name: "Odhalovačka" },
  { icon: "⚔️", name: "Anime War" },
];

export function joinUrl(code: string) {
  return `${location.origin}/?code=${code}`;
}

export function Lobby({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const isMaster = !!view.me?.isMaster;
  const [tab, setTab] = useState<Tab>("game");
  const [showQr, setShowQr] = useState(isMaster);
  const players = view.players.filter((p) => p.role === "player");
  const screens = view.players.filter((p) => p.role === "screen" && p.connected).length;
  const standings = [...players].sort((a, b) => b.score - a.score).map((p) => ({ name: p.name, avatar: p.avatar, score: p.score }));
  const anyScore = standings.some((s) => s.score > 0);

  return (
    <div className="lobby">
      <Card className="invite">
        <div className="invite-row">
          <div>
            <div className="muted small">Kód místnosti</div>
            <div className="big-code">{view.code}</div>
            <div className="muted small">
              {players.length} {players.length === 1 ? "hráč" : players.length < 5 ? "hráči" : "hráčů"}
              {screens > 0 && `, ${screens} ${screens === 1 ? "obrazovka" : "obrazovky"}`}
            </div>
          </div>
          <button className="btn small ghost" onClick={() => setShowQr((v) => !v)}>
            {showQr ? "Skrýt QR" : "Ukázat QR"}
          </button>
        </div>
        {showQr && (
          <div className="center qr-box">
            <Qr text={joinUrl(view.code)} />
            <div className="muted small">Naskenuj a připoj se</div>
          </div>
        )}
      </Card>

      <Card>
        <h3>
          Hráči <span className="count">{players.length}</span>
        </h3>
        <div className="chips">
          {players.map((p) => (
            <PlayerChip key={p.id} p={p} team={view.teamSize > 1 ? view.teams.find((t) => t.id === p.teamId) : undefined} />
          ))}
        </div>
        {view.teamSize > 1 && !isMaster && <TeamsReadOnly view={view} />}
      </Card>

      {anyScore && (
        <Card>
          <h3>Pořadí večera</h3>
          <Podium rows={standings} />
        </Card>
      )}

      {!isMaster && (
        <div className="waiting">
          <div className="spinner small" /> Čekáme, až master vybere hru…
        </div>
      )}

      {isMaster && (
        <Card className="master-panel">
          <div className="tabs small">
            <button className={tab === "game" ? "on" : ""} onClick={() => setTab("game")}>
              🎮 Hry
            </button>
            <button className={tab === "teams" ? "on" : ""} onClick={() => setTab("teams")}>
              👥 Týmy
            </button>
            <button className={tab === "people" ? "on" : ""} onClick={() => setTab("people")}>
              🙋 Lidi
            </button>
            <button className={tab === "evening" ? "on" : ""} onClick={() => setTab("evening")}>
              🌙 Večer
            </button>
          </div>
          {tab === "game" && <GamePicker conn={conn} />}
          {tab === "teams" && <TeamsEditor view={view} conn={conn} />}
          {tab === "people" && <People view={view} conn={conn} />}
          {tab === "evening" && <Evening conn={conn} />}
        </Card>
      )}
    </div>
  );
}

function GamePicker({ conn }: { conn: RoomConn }) {
  const [count, setCount] = useState(5);
  const [seconds, setSeconds] = useState(20);
  return (
    <div className="games">
      <div className="game-card active">
        <div className="game-head">
          <span className="game-icon">❓</span>
          <div>
            <b>Zkušební kvíz</b>
            <div className="muted small">4 možnosti, rychlost = body. Test, že všechno funguje.</div>
          </div>
        </div>
        <label className="row">
          Počet otázek: <b>{count}</b>
          <input type="range" min={3} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <div className="setting">
          Čas na otázku
          <div className="pill-row">
            {[10, 15, 20, 30].map((s) => (
              <button key={s} className={`pill ${seconds === s ? "on" : ""}`} onClick={() => setSeconds(s)}>
                {s} s
              </button>
            ))}
          </div>
        </div>
        <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "quiz", quiz: { count, seconds } } })}>
          ▶ Spustit
        </button>
      </div>
      <h3>Připravujeme</h3>
      <div className="games-soon">
        {UPCOMING.map((g) => (
          <div key={g.name} className="game-card disabled">
            <div className="game-head">
              <span className="game-icon">{g.icon}</span>
              <span>{g.name}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TeamsReadOnly({ view }: { view: RoomView }) {
  return (
    <div className="teams-grid">
      {view.teams.map((t) => (
        <div key={t.id} className="team-card" style={{ borderColor: t.color }}>
          <div className="team-name" style={{ color: t.color }}>
            {t.locked && "🔒 "}
            {t.name}
          </div>
          <div className="team-members">
            {t.memberIds.map((id) => {
              const p = view.players.find((x) => x.id === id);
              return p ? (
                <span key={id} className={p.connected ? "" : "offline"}>
                  {p.avatar} {p.name}
                </span>
              ) : null;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TeamsEditor({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const [selected, setSelected] = useState<string | null>(null);
  const sizes: { v: TeamSize; label: string }[] = [
    { v: 1, label: "Sólo" },
    { v: 2, label: "Dvojice" },
    { v: 3, label: "Trojice" },
  ];
  const selectedTeam = view.teams.find((t) => selected && t.memberIds.includes(selected));

  const moveTo = (teamId: string | "new") => {
    if (!selected) return;
    conn.send({ t: "teams.move", playerId: selected, teamId });
    setSelected(null);
  };

  return (
    <div className="teams-editor">
      <div className="segmented">
        {sizes.map((s) => (
          <button key={s.v} className={view.teamSize === s.v ? "on" : ""} onClick={() => conn.send({ t: "teams.size", size: s.v })}>
            {s.label}
          </button>
        ))}
      </div>

      {view.teamSize === 1 ? (
        <p className="muted small">Každý hraje sám za sebe. Přepni na dvojice nebo trojice a hráči se rozdělí do týmů.</p>
      ) : (
        <>
          <button className="btn wide" onClick={() => conn.send({ t: "teams.shuffle" })}>
            🎲 Zamíchat týmy
          </button>
          <p className="muted small">
            Klikni na hráče a pak na tým, kam ho chceš přesunout. Tým se zámkem 🔒 zůstane při míchání pohromadě.
          </p>
          <div className="teams-grid">
            {view.teams.map((t) => {
              const canDrop = !!selected && selectedTeam?.id !== t.id;
              return (
                <div
                  key={t.id}
                  className={`team-card editable ${canDrop ? "drop" : ""}`}
                  style={{ borderColor: t.color }}
                  onClick={() => canDrop && moveTo(t.id)}
                >
                  <div className="team-head">
                    <button
                      className="team-name link-like"
                      style={{ color: t.color }}
                      onClick={(e) => {
                        e.stopPropagation();
                        const name = prompt("Název týmu", t.name);
                        if (name) conn.send({ t: "teams.rename", teamId: t.id, name });
                      }}
                    >
                      {t.name} ✏️
                    </button>
                    <button
                      className={`lock ${t.locked ? "on" : ""}`}
                      title={t.locked ? "Odemknout" : "Zamknout (při míchání zůstane)"}
                      onClick={(e) => {
                        e.stopPropagation();
                        conn.send({ t: "teams.lock", teamId: t.id, locked: !t.locked });
                      }}
                    >
                      {t.locked ? "🔒" : "🔓"}
                    </button>
                  </div>
                  <div className="chips">
                    {t.memberIds.map((id) => {
                      const p = view.players.find((x) => x.id === id);
                      if (!p) return null;
                      return (
                        <PlayerChip
                          key={id}
                          p={p}
                          selected={selected === id}
                          onClick={() => setSelected(selected === id ? null : id)}
                        />
                      );
                    })}
                  </div>
                  {canDrop && <div className="drop-hint">↓ přesunout sem</div>}
                </div>
              );
            })}
            {selected && (
              <div className="team-card drop new" onClick={() => moveTo("new")}>
                ➕ Nový tým
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function People({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const others = view.players.filter((p) => p.id !== view.me?.id);
  return (
    <div className="people">
      <label className="switch-row">
        <input type="checkbox" checked={view.masterPlays} onChange={(e) => conn.send({ t: "setMasterPlays", value: e.target.checked })} />
        <span>Master hraje taky</span>
      </label>
      <p className="muted small">Když master nehraje, vidí během otázky správnou odpověď.</p>
      {others.length === 0 && <p className="muted">Zatím tu nikdo další není.</p>}
      {others.map((p) => (
        <div key={p.id} className="person">
          <span className={p.connected ? "" : "offline"}>
            {p.avatar} {p.name}
          </span>
          <div className="person-actions">
            {p.role === "player" && (
              <button
                className="btn small ghost"
                onClick={() => confirm(`Předat roli mastera hráči ${p.name}?`) && conn.send({ t: "transferMaster", playerId: p.id })}
              >
                👑 Předat
              </button>
            )}
            <button className="btn small danger" onClick={() => confirm(`Vyhodit ${p.name}?`) && conn.send({ t: "kick", playerId: p.id })}>
              ✕
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Evening({ conn }: { conn: RoomConn }) {
  return (
    <div className="evening">
      <button className="btn wide ghost" onClick={() => confirm("Vynulovat všem body?") && conn.send({ t: "resetScores" })}>
        ♻️ Vynulovat body
      </button>
      <button
        className="btn wide danger"
        onClick={() =>
          confirm("Opravdu ukončit večer? Všem se ukáže konečné pořadí a místnost se smaže.") && conn.send({ t: "endRoom" })
        }
      >
        🛑 Ukončit večer a smazat místnost
      </button>
    </div>
  );
}
