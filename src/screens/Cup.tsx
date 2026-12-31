// Turnaj v lobby: tabulka, bedna s hrami a její nastavení.
import { useEffect, useState } from "react";
import type { CupScoring, GameKind, RoomView, TeamSize } from "../../shared/protocol";
import { CUP_POINTS } from "../../shared/protocol";
import { CaseSpin, Crate, useSpinStage } from "../components/CaseSpin";
import { Card, Podium } from "../components/ui";
import { GAMES, GROUPS, GameArt, gameMeta } from "../games";
import type { RoomConn } from "../net";
import { relaxedSettings, startSettings } from "./GameSettings";

const KEY = "as:cup";
const TOTALS: [number, string][] = [[5, "5"], [10, "10"], [15, "15"], [0, "Bez konce"]];

interface Saved {
  games: GameKind[];
  total: number;
  scoring: CupScoring;
  calm: boolean; // pohodové tempo
}

function savedCup(): Saved {
  const all = GAMES.map((g) => g.id);
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    // Ukládá se, co v bedně není, ať se do ní nově přidané hry dostanou samy.
    if (v && Array.isArray(v.out))
      return { games: all.filter((g) => !v.out.includes(g)), total: Number.isInteger(v.total) ? v.total : 10, scoring: v.scoring === "place" ? "place" : "win", calm: v.calm !== false };
  } catch {
    /* nic */
  }
  return { games: all, total: 10, scoring: "win", calm: true };
}

/** Tým v tabulce: u sólo hráče jeho avatar, jinak barva, název a kdo v něm je. */
function side(view: RoomView, teamId: string) {
  const t = view.teams.find((x) => x.id === teamId);
  const members = (t?.memberIds ?? []).flatMap((id) => view.players.filter((p) => p.id === id));
  const solo = members.length === 1 && view.teamSize === 1;
  return { color: t?.color ?? "#888", name: solo ? members[0].name : t?.name ?? "?", faces: members.map((p) => p.avatar).join(""), people: solo ? "" : members.map((p) => p.name).join(", "), mine: members.some((p) => p.id === view.me?.id) };
}

export const cupPodium = (view: RoomView) =>
  view.cup!.rows.map((r) => {
    const t = side(view, r.teamId);
    return { name: t.name, avatar: t.faces, score: r.pts };
  });

/** Kolik lidí by teď hrálo. */
const playing = (view: RoomView) => view.players.filter((p) => p.role === "player" && p.connected && (view.masterPlays || !p.isMaster)).length;
const gamesWord = (n: number) => (n === 1 ? "hra" : n >= 2 && n <= 4 ? "hry" : "her");

export function CupPanel({ view, conn, onSettings }: { view: RoomView; conn: RoomConn; onSettings: (id: GameKind) => void }) {
  const isMaster = !!view.me?.isMaster;
  const cup = view.cup;
  const [edit, setEdit] = useState(false);
  const [hidden, setHidden] = useState(0);
  const n = playing(view);
  const can = GAMES.filter((g) => g.min <= n).map((g) => g.id);
  const spin = () => conn.send({ t: "cup.draw", can });
  const sheet = edit && <CupSheet view={view} conn={conn} players={n} onClose={() => setEdit(false)} />;

  if (!cup)
    return isMaster ? (
      <>
        <button className="cup-teaser" onClick={() => setEdit(true)}>
          <Crate />
          <span>
            <b>Turnaj</b>
            <span>Hry nevybíráte vy, ale bedna. Zatočí se, na co padne, to se hraje.</span>
          </span>
        </button>
        {sheet}
      </>
    ) : (
      <div className="cup-teaser">
        <Crate />
        <span>
          <b>Turnaj</b>
          <span>Až ho master založí, bude hry vybírat bedna. Losování uvidíš tady.</span>
        </span>
      </div>
    );

  const draw = cup.draw;
  return (
    <>
      <Card className="cup">
        {cup.done ? (
          <>
            <Podium
              title={view.teamSize > 1 ? "🏆 Vítězný tým" : "🏆 Vítěz turnaje"}
              rows={cupPodium(view)}
            />
            <CupBoard view={view} />
            {isMaster && (
              <>
                <button className="btn primary wide" onClick={() => setEdit(true)}>
                  🎁 Nový turnaj
                </button>
                <button className="btn wide ghost" onClick={() => conn.send({ t: "cup.end" })}>
                  Zavřít turnaj
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <CupBoard view={view} />
            {isMaster ? (
              <>
                <button className="cup-open" data-quiet onClick={spin}>
                  <Crate />
                  <b>Otevřít bednu</b>
                </button>
                <div className="duo cup-tools">
                  <button className="btn ghost" onClick={() => setEdit(true)}>
                    Upravit bednu
                  </button>
                  <button className="btn ghost" onClick={() => confirm("Ukončit turnaj? Tabulka turnaje zmizí, body večera zůstanou.") && conn.send({ t: "cup.end" })}>
                    Ukončit turnaj
                  </button>
                </div>
              </>
            ) : (
              <div className="cup-open waiting-open">
                <Crate />
                <b>Otevírá master</b>
              </div>
            )}
          </>
        )}
      </Card>
      {sheet}
      {draw &&
        hidden !== draw.at &&
        (isMaster ? (
          <CaseSpin
            view={view}
            conn={conn}
            onPlay={() => conn.send({ t: "game.start", settings: savedCup().calm ? relaxedSettings(draw.game) : startSettings(draw.game) })}
            onSettings={() => onSettings(draw.game)}
            onAgain={spin}
            onClose={() => conn.send({ t: "cup.cancel" })}
          />
        ) : (
          <CaseSpin view={view} conn={conn} onClose={() => setHidden(draw.at)} />
        ))}
    </>
  );
}

/** Kolik se odehrálo, co se hrálo a kdo vede. */
export function CupBoard({ view, tv = false }: { view: RoomView; tv?: boolean }) {
  const cup = view.cup!;
  const slots = Math.max(cup.total || cup.played.length + 1, cup.played.length);
  return (
    <div className={`cup-board ${tv ? "cup-tv" : ""}`}>
      <div className="cup-head">
        <h3>🏆 Turnaj</h3>
        <span>{cup.done ? "Konec" : cup.total ? `Hra ${cup.played.length + 1} z ${cup.total}` : `Hra ${cup.played.length + 1}`}</span>
      </div>
      <ol className={`cup-slots ${slots > 10 ? "many" : ""}`}>
        {Array.from({ length: slots }, (_, i) => {
          const p = cup.played[i];
          const won = p?.winners.map((id) => side(view, id));
          return p ? (
            <li key={i} className="cup-slot full" style={{ ["--world" as string]: gameMeta(p.game).color }} title={gameMeta(p.game).name}>
              <GameArt id={p.game} />
              <span className="cup-won">{won.length ? won.slice(0, 5).map((t, n) => <i key={n} style={{ background: t.color }} title={t.name} />) : "–"}</span>
            </li>
          ) : (
            <li key={i} className={`cup-slot ${i === cup.played.length ? "next" : ""}`}>
              ?
            </li>
          );
        })}
      </ol>
      <div className="cup-rows">
        {cup.rows.map((r) => {
          const t = side(view, r.teamId);
          return (
            <div key={r.teamId} className={`cup-row ${t.mine ? "me" : ""} ${r.place === 1 && r.pts > 0 ? "lead" : ""}`} style={{ ["--team" as string]: t.color }}>
              <span className="cup-place">{cup.played.length ? `${r.place}.` : ""}</span>
              <span className="cup-who">
                <b>
                  {t.faces} {t.name}
                </b>
                {t.people && <small>{t.people}</small>}
              </span>
              {r.last > 0 && <em>+{r.last}</em>}
              <strong>{r.pts}</strong>
            </div>
          );
        })}
      </div>
      {cup.played.length === 0 && (
        <p className="muted small">
          {cup.scoring === "win" ? "Kdo vyhraje hru, má bod. Při shodě rozhodne, kdo byl lepší v ostatních hrách." : `Body za umístění v každé hře: ${CUP_POINTS.join(", ")}.`}
        </p>
      )}
    </div>
  );
}

function CupSheet({ view, conn, players, onClose }: { view: RoomView; conn: RoomConn; players: number; onClose: () => void }) {
  const running = !!view.cup && !view.cup.done;
  const [st, setSt] = useState(() => (running ? { ...savedCup(), games: view.cup!.games, total: view.cup!.total, scoring: view.cup!.scoring } : savedCup()));
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const inside = new Set(st.games);
  const put = (ids: GameKind[], on: boolean) => {
    const next = new Set(inside);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    setSt({ ...st, games: GAMES.map((g) => g.id).filter((id) => next.has(id)) });
  };
  const all = GAMES.map((g) => g.id);
  const ready = st.games.filter((id) => gameMeta(id).min <= players).length;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ out: all.filter((g) => !inside.has(g)), total: st.total, scoring: st.scoring, calm: st.calm }));
    } catch {
      /* nic */
    }
    conn.send({ t: "cup.set", games: st.games, total: st.total, scoring: st.scoring });
    onClose();
  };
  const tooFew = running && st.total > 0 && st.total <= view.cup!.played.length;

  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Turnaj" style={{ ["--world" as string]: "var(--gold)" }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <Crate />
          <div>
            <h2>{running ? "Upravit bednu" : "Turnaj"}</h2>
            <span>Vyber, co může padnout</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </div>
        <div className="sheet-body">
          <div className="settings">
            {!running && <CupTeams view={view} conn={conn} />}
            <div className="setting">
              Kolik her se bude hrát
              <div className="pill-row">
                {TOTALS.map(([v, label]) => (
                  <button key={v} className={`pill ${st.total === v ? "on" : ""}`} aria-pressed={st.total === v} onClick={() => setSt({ ...st, total: v })}>
                    {label}
                  </button>
                ))}
              </div>
              {tooFew && <span className="muted small">Tolik her už je odehraných, takže turnaj tímhle skončí.</span>}
            </div>
            <div className="setting">
              Za co jsou body
              <div className="pill-row">
                <button className={`pill ${st.scoring === "win" ? "on" : ""}`} aria-pressed={st.scoring === "win"} onClick={() => setSt({ ...st, scoring: "win" })}>
                  Jen za výhru
                </button>
                <button className={`pill ${st.scoring === "place" ? "on" : ""}`} aria-pressed={st.scoring === "place"} onClick={() => setSt({ ...st, scoring: "place" })}>
                  Za umístění
                </button>
              </div>
              <span className="muted small">{st.scoring === "win" ? "Bod dostane tým, který hru vyhraje. Při remíze oba." : `První tým ${CUP_POINTS.join(", další ")}.`}</span>
            </div>
            <div className="setting">
              Čas a pokusy
              <div className="pill-row">
                <button className={`pill ${st.calm ? "on" : ""}`} aria-pressed={st.calm} onClick={() => setSt({ ...st, calm: true })}>
                  Pohodově
                </button>
                <button className={`pill ${!st.calm ? "on" : ""}`} aria-pressed={!st.calm} onClick={() => setSt({ ...st, calm: false })}>
                  Jak to mám nastavené
                </button>
              </div>
              <span className="muted small">{st.calm ? "Víc času, pokusů i kol, ať se dvojice stihne domluvit." : "Každá hra vezme tvoje poslední nastavení."}</span>
            </div>
            <div className="cup-all">
              <b>
                V bedně: {st.games.length} z {all.length}
              </b>
              <button className="btn small" onClick={() => put(all, true)}>
                Dát tam všechno
              </button>
              <button className="btn small" onClick={() => put(all, false)}>
                Vysypat
              </button>
            </div>
            {GROUPS.map((gr) => {
              const list = GAMES.filter((g) => g.group === gr.id);
              const full = list.every((g) => inside.has(g.id));
              return (
                <div key={gr.id} className="cup-group">
                  <div className="cup-group-head">
                    <b>{gr.name}</b>
                    <button className="link" onClick={() => put(list.map((g) => g.id), !full)}>
                      {full ? "Vyndat všechny" : "Přidat všechny"}
                    </button>
                  </div>
                  <div className="cup-grid">
                    {list.map((g) => {
                      const on = inside.has(g.id);
                      return (
                        <button key={g.id} className={`cup-pick ${on ? "on" : ""}`} aria-pressed={on} style={{ ["--world" as string]: g.color }} onClick={() => put([g.id], !on)}>
                          <GameArt id={g.id} />
                          <b>{g.name}</b>
                          {g.min > players && <small>až od {g.min} lidí</small>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {ready < st.games.length && st.games.length > 0 && (
              <span className="muted small">Hry, na které vás teď není dost, bedna sama přeskočí.</span>
            )}
            <button className="btn primary wide" disabled={!st.games.length} onClick={save}>
              {!st.games.length ? "Bedna je prázdná" : running ? "Uložit bednu" : `▶ Zahájit turnaj (${st.games.length} ${gamesWord(st.games.length)})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Rozdělení do týmů ještě před začátkem. */
function CupTeams({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const sizes: [TeamSize, string][] = [[1, "Sólo"], [2, "Dvojice"], [3, "Trojice"]];
  return (
    <div className="setting">
      Týmy
      <div className="pill-row">
        {sizes.map(([v, label]) => (
          <button key={v} className={`pill ${view.teamSize === v ? "on" : ""}`} aria-pressed={view.teamSize === v} onClick={() => view.teamSize !== v && conn.send({ t: "teams.size", size: v })}>
            {label}
          </button>
        ))}
      </div>
      {view.teamSize > 1 && (
        <>
          <div className="cup-teams">
            {view.teams.map((t) => {
              const s = side(view, t.id);
              return (
                <div key={t.id} className="cup-team" style={{ ["--team" as string]: t.color }}>
                  <b>{t.name}</b>
                  <span>{t.memberIds.map((id) => view.players.find((p) => p.id === id)).map((p) => (p ? `${p.avatar} ${p.name}` : "")).join(", ") || s.name}</span>
                </div>
              );
            })}
          </div>
          <button className="btn wide" onClick={() => conn.send({ t: "teams.shuffle" })}>
            🎲 Zamíchat týmy
          </button>
          <span className="muted small">Kdo má hrát s kým, přesuneš dole v lobby v záložce Týmy.</span>
        </>
      )}
    </div>
  );
}

/** Hra, na kterou bedna právě padla: web se do ní přebarví ještě před spuštěním. */
export function useLandedGame(view: RoomView | null, now: () => number): GameKind | null {
  const draw = view?.phase === "lobby" ? view.cup?.draw : null;
  const st = useSpinStage(draw, now);
  return draw && st?.stage === "land" ? draw.game : null;
}
