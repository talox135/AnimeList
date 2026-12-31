import { useEffect, useState } from "react";
import type { GameKind, PublicPlayer, RoomView, TeamSize } from "../../shared/protocol";
import { useAnimeIndex } from "../animeIndex";
import { GAMES, GROUPS, GameArt, gameMeta, type GameMeta, type Group } from "../games";
import type { RoomConn } from "../net";
import { Card, CountUp, PlayerChip, Podium, Qr } from "../components/ui";
import { ReactionRow } from "../components/TopBar";
import { AnimePool, useSavedPool } from "./AnimePool";
import { CupPanel } from "./Cup";
import { GameSettings } from "./GameSettings";

type Tab = "teams" | "people" | "anime" | "evening";

export function joinUrl(code: string) {
  return `${location.origin}/?code=${code}`;
}

export function Lobby({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const isMaster = !!view.me?.isMaster;
  useSavedPool(view, conn);
  const [tab, setTab] = useState<Tab>("teams");
  const [open, setOpen] = useState<GameKind | null>(null);
  const players = view.players.filter((p) => p.role === "player");
  const [showQr, setShowQr] = useState(isMaster && players.length < 3);
  const standings = [...players].sort((a, b) => b.score - a.score).map((p) => ({ name: p.name, avatar: p.avatar, score: p.score }));
  const anyScore = standings.some((s) => s.score > 0);

  return (
    <div className="lobby">
      <div className="ticket">
        <div className="ticket-main">
          <span className="ticket-label">Vstupenka do místnosti</span>
          <div className="big-code">
            {view.code.split("").map((ch, i) => (
              <span key={i} style={{ animationDelay: `${i * 0.12}s` }}>
                {ch}
              </span>
            ))}
          </div>
          <span className="ticket-host">{location.host}</span>
        </div>
        <button className="ticket-stub" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}>
          {showQr ? "Skrýt QR" : "Ukázat QR"}
        </button>
      </div>
      {showQr && (
        <div className="qr-pop">
          <Qr text={joinUrl(view.code)} size={190} />
          <span>Naskenuj a jsi uvnitř</span>
        </div>
      )}

      <Crowd players={players} view={view} />
      <ReactionRow conn={conn} />

      <CupPanel view={view} conn={conn} onSettings={setOpen} />

      {anyScore && !view.cup && (
        <Card>
          <h3>Pořadí večera</h3>
          <Podium rows={standings} />
        </Card>
      )}

      {!isMaster && (
        <div className="waiting">
          <b>Na co máš chuť?</b>
          <span>Klepni na hru a master uvidí tvoje srdíčko. Vybírá on.</span>
        </div>
      )}

      <Gallery view={view} onOpen={(id) => (isMaster ? setOpen(id) : conn.send({ t: "wish", game: id }))} />

      <Card>
        <MyListPicker view={view} conn={conn} />
        {view.teamSize > 1 && !isMaster && <TeamsReadOnly view={view} />}
      </Card>

      {isMaster && (
        <Card className="master-panel">
          <div className="tabs small">
            <button className={tab === "teams" ? "on" : ""} onClick={() => setTab("teams")}>
              👥 Týmy
            </button>
            <button className={tab === "people" ? "on" : ""} onClick={() => setTab("people")}>
              🙋 Lidi
            </button>
            <button className={tab === "anime" ? "on" : ""} onClick={() => setTab("anime")}>
              🎬 Anime
            </button>
            <button className={tab === "evening" ? "on" : ""} onClick={() => setTab("evening")}>
              🌙 Večer
            </button>
          </div>
          {tab === "teams" && <TeamsEditor view={view} conn={conn} />}
          {tab === "people" && <People view={view} conn={conn} />}
          {tab === "anime" && <AnimePool view={view} conn={conn} />}
          {tab === "evening" && <Evening conn={conn} />}
        </Card>
      )}

      {open && <GameSheet meta={gameMeta(open)} players={players.filter((p) => p.connected && (view.masterPlays || !p.isMaster)).length} conn={conn} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Parta na jednom místě: kdo přijde, seskočí mezi ostatní. */
export function Crowd({ players, view, big = false }: { players: PublicPlayer[]; view: RoomView; big?: boolean }) {
  return (
    <div className={`crowd ${big ? "big" : ""}`}>
      {players.map((p, i) => {
        const team = view.teamSize > 1 ? view.teams.find((t) => t.id === p.teamId) : undefined;
        return (
          <div key={p.id} className={`token ${p.connected ? "" : "offline"} ${p.id === view.me?.id ? "me" : ""}`} style={{ ["--i" as string]: i, ["--team" as string]: team?.color ?? "var(--hue)" }}>
            {p.wish && <span className="token-wish">{gameMeta(p.wish).name}</span>}
            <span className="token-av">
              <i>{p.avatar}</i>
              {p.isMaster && <em>👑</em>}
            </span>
            <span className="token-name">{p.name}</span>
            {!p.connected ? <small>💤</small> : big && p.score > 0 && <small><CountUp value={p.score} /></small>}
          </div>
        );
      })}
    </div>
  );
}

function Gallery({ view, onOpen }: { view: RoomView; onOpen: (id: GameKind) => void }) {
  const [tab, setTab] = useState<Group | "all" | "new">("new");
  const mine = view.players.find((p) => p.id === view.me?.id)?.wish;
  const votes = (id: GameKind) => view.players.filter((p) => p.wish === id);
  const poster = (g: GameMeta, i: number) => {
    const v = votes(g.id);
    return (
      <button key={g.id} className={`poster ${mine === g.id ? "wished" : ""}`} style={{ ["--world" as string]: g.color, ["--i" as string]: i }} onClick={() => onOpen(g.id)}>
        <span className="poster-jp" lang="ja" aria-hidden>
          {g.jp}
        </span>
        <GameArt id={g.id} />
        {g.isNew && tab !== "new" && <span className="poster-new">nové</span>}
        <span className="poster-name">{g.name}</span>
        <span className="poster-desc">{g.desc}</span>
        {v.length > 0 && (
          <span className="poster-votes">
            ❤️ {v.map((p) => p.avatar).slice(0, 5).join("")}
            {v.length > 5 && ` +${v.length - 5}`}
          </span>
        )}
      </button>
    );
  };
  const list = GAMES.filter((g) => (tab === "all" ? true : tab === "new" ? g.isNew : g.group === tab));
  const wished = GAMES.some((g) => votes(g.id).length > 0);
  if (tab === "all" && wished) list.sort((a, b) => votes(b.id).length - votes(a.id).length);
  return (
    <>
      <div className="chips-row" role="tablist" aria-label="Kategorie her">
        {[{ id: "new" as const, name: "🆕 Novinky" }, ...GROUPS, { id: "all" as const, name: `Všech ${GAMES.length}` }].map((c) => (
          <button key={c.id} role="tab" aria-selected={tab === c.id} className={`pill ${tab === c.id ? "on" : ""}`} onClick={() => setTab(c.id)}>
            {c.name}
          </button>
        ))}
      </div>
      <div key={tab} className="gallery">
        {list.map(poster)}
      </div>
      <button className="btn wide dice" onClick={() => onOpen(list[Math.floor(Math.random() * list.length)].id)}>
        🎲 Nevím, vyber za mě
      </button>
    </>
  );
}

function GameSheet({ meta, players, conn, onClose }: { meta: GameMeta; players: number; conn: RoomConn; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={meta.name} style={{ ["--world" as string]: meta.color }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <GameArt id={meta.id} />
          <div>
            <h2>{meta.name}</h2>
            <span>{meta.time}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </div>
        <div className="sheet-body">
          <ol className="sheet-how">
            {meta.how.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ol>
          {players < meta.min && <div className="banner">Na tuhle hru musíte být aspoň {meta.min}, zatím vás hraje {players}.</div>}
          <GameSettings id={meta.id} conn={conn} />
        </div>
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
        className="btn wide ghost"
        onClick={() => confirm("Zapomenout, co už bylo? Otázky, témata a obrázky z minula se pak můžou zase objevit.") && conn.send({ t: "forget" })}
      >
        🧠 Zapomenout, co už bylo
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

function MyListPicker({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const index = useAnimeIndex();
  const me = view.players.find((p) => p.id === view.me?.id);
  if (!me || me.role !== "player" || !index?.people.length) return null;
  const taken = new Map(view.players.filter((p) => p.list && p.id !== me.id).map((p) => [p.list!, p.name]));
  return (
    <label className="list-picker">
      Můj anime list
      <select value={me.list ?? ""} onChange={(e) => conn.send({ t: "profile", list: e.target.value || null })}>
        <option value="">Nemám / nevím</option>
        {index.people.map((name) => (
          <option key={name} value={name}>
            {name}
            {taken.has(name) ? ` (vybral ${taken.get(name)})` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
