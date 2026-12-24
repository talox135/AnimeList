import { useEffect, useState } from "react";
import { KRILLION_POINTS, KRILLION_TIERS, type KrillionAnswerKind, type KrillionResult, type KrillionView, type RoomView } from "../../shared/protocol";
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

// ---------- Oceán, hloubkoměr a animace ----------

const BUBBLES = Array.from({ length: 16 }, (_, i) => ({
  left: (i * 37) % 100,
  size: 6 + ((i * 7) % 14),
  delay: (i * 1.3) % 9,
  dur: 7 + ((i * 3) % 8),
}));

/** Pozadí s hloubkou a stoupajícími bublinkami (za obsahem, na celou obrazovku). */
export function Ocean() {
  return (
    <div className="ocean" aria-hidden>
      <div className="ocean-rays" />
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="bubble"
          style={{ left: `${b.left}%`, width: b.size, height: b.size, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s` }}
        />
      ))}
    </div>
  );
}

function useCountUp(target: number, ms = 1200, delay = 0) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf = 0;
    let start = 0;
    const timer = window.setTimeout(() => {
      const step = (t: number) => {
        if (!start) start = t;
        const k = Math.min(1, (t - start) / ms);
        setValue(Math.round(target * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [target, ms, delay]);
  return value;
}

const LAYER_DELAY = 450; // ms mezi vrstvami při odhalování (od hladiny dolů)

/** Hloubkoměr: 5 vrstev oceánu, avatary klesají každý do své hloubky. */
export function DepthChart({ view, g, big = false }: { view: RoomView; g: KrillionView; big?: boolean }) {
  const results = g.reveal!.results;
  const sunk = results.filter((r) => r.tier !== null && r.points > 0);
  const floating = results.filter((r) => r.tier === null || r.points === 0);
  return (
    <div className={`depth ${big ? "big" : ""}`}>
      <div className="depth-surface">
        <span className="depth-label">🚫 Neplatí</span>
        <span className="divers">
          {floating.map((r, i) => {
            const t = teamLabel(view, r.teamId);
            return (
              <span key={r.teamId} className="diver float" style={{ animationDelay: `${i * 120}ms` }} title={r.label ?? ""}>
                {t.avatar} <span className="diver-name">{t.name}</span>
              </span>
            );
          })}
        </span>
      </div>
      {KRILLION_TIERS.map((name, tier) => {
        const here = sunk.filter((r) => r.tier === tier);
        return (
          <div key={name} className={`depth-layer d${tier} ${here.length ? "has" : ""}`}>
            <span className="depth-label">
              {TIER_ICON[tier]} {name} <b>{KRILLION_POINTS[tier]}</b>
            </span>
            <span className="divers">
              {here.map((r, i) => {
                const t = teamLabel(view, r.teamId);
                return (
                  <span
                    key={r.teamId}
                    className={`diver ${r.teamId === g.myTeamId ? "me" : ""}`}
                    style={{ animationDelay: `${tier * LAYER_DELAY + i * 140}ms`, ["--fall" as string]: `${-70 - tier * 58}px` }}
                    title={r.label ?? ""}
                  >
                    {t.avatar} <span className="diver-name">{t.name}</span>
                    {r.dupes > 0 && <span className="diver-dupe">👥</span>}
                  </span>
                );
              })}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function MyResult({ mine, ask }: { mine: KrillionResult; ask: KrillionAnswerKind }) {
  const delay = mine.tier !== null ? mine.tier * LAYER_DELAY + 500 : 300;
  const shown = useCountUp(mine.points, 1100, delay);
  if (mine.status === "pending")
    return (
      <div className="k-my pending">
        {mine.contested ? "🙋 Trváš na svém, rozhodne master" : `❔ ${ASK[ask].missing}, rozhodne master`}
      </div>
    );
  if (!mine.points) return <div className="k-my none">😭 {mine.status === "none" ? "Bez odpovědi" : "Neplatí"}</div>;
  const tier = mine.tier ?? 0;
  return (
    <div className={`k-my t${tier}`} style={{ animationDelay: `${delay}ms` }}>
      <span className="k-my-tier">
        {TIER_ICON[tier]} {KRILLION_TIERS[tier]}
      </span>
      <span className="k-my-points">+{shown}</span>
      {mine.dupes > 0 && <span className="k-my-dupe">👥 stejně odpověděl{mine.dupes > 1 ? "i" : ""} ještě {mine.dupes}, o stupeň níž</span>}
      {tier >= 3 && (
        <span className="burst" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ ["--a" as string]: `${i * 30}deg`, animationDelay: `${delay + 200}ms` }} />
          ))}
        </span>
      )}
      {tier === 4 && <span className="whale" style={{ animationDelay: `${delay}ms` }}>🐋</span>}
    </div>
  );
}

const ASK: Record<KrillionAnswerKind, { hint: string; field: string; other: string; missing: string; count: string }> = {
  anime: { hint: "Čím míň známé anime, tím víc bodů.", field: "Název anime…", other: "Zkus jiné anime", missing: "Tohle anime jsme nenašli", count: "V naší databázi pasuje" },
  character: { hint: "Čím míň známá postava, tím víc bodů. Stačí křestní jméno.", field: "Jméno postavy…", other: "Zkus jinou postavu", missing: "Tuhle postavu jsme nenašli", count: "Postav v naší databázi:" },
  studio: { hint: "Čím míň známé studio, tím víc bodů.", field: "Název studia…", other: "Zkus jiné studio", missing: "Tohle studio jsme nenašli", count: "Studií v naší databázi:" },
  artist: { hint: "Čím míň známý interpret, tím víc bodů.", field: "Kapela nebo zpěvák…", other: "Zkus někoho jiného", missing: "Tohohle interpreta jsme nenašli", count: "Interpretů v naší databázi:" },
};

/** Odpověď volným textem (postava, studio, interpret). */
function PlainInput({ ask, disabled, conn }: { ask: KrillionAnswerKind; disabled: boolean; conn: RoomConn }) {
  const [text, setText] = useState("");
  return (
    <form
      className="title-input"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) conn.send({ t: "game.answer", text: text.trim() });
      }}
    >
      <input
        type="text"
        value={text}
        disabled={disabled}
        placeholder={ASK[ask].field}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn primary wide" disabled={disabled || !text.trim()}>
        Odeslat
      </button>
      <p className="muted small">Drobné překlepy nevadí.</p>
    </form>
  );
}

function Rejects({ g, conn, canAnswer }: { g: KrillionView; conn: RoomConn; canAnswer: boolean }) {
  const last = g.myRejects[g.myRejects.length - 1];
  const count = g.myRejects.length;
  useEffect(() => {
    if (count) navigator.vibrate?.(120);
  }, [count]);
  if (!last) return null;
  const older = g.myRejects.slice(0, -1);
  return (
    <div className="k-rejects">
      <div key={count} className="k-reject">
        <b>❌ {last.label} sem nepasuje</b>
        <span>{last.reason}</span>
        <span className="muted small">{ASK[g.answer].other}, čas běží dál.</span>
        {canAnswer && (
          <button className="btn ghost small" onClick={() => conn.send({ t: "game.answer", animeId: last.animeId, force: true })}>
            🙋 Trvám na svém, ať rozhodne master
          </button>
        )}
      </div>
      {older.length > 0 && (
        <div className="k-reject-old">
          {older.map((r) => (
            <span key={r.animeId} title={r.reason}>
              ✗ {r.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Divers({ view, g }: { view: RoomView; g: KrillionView }) {
  return (
    <div className="answered-divers">
      {g.answeredTeamIds.map((id) => {
        const t = teamLabel(view, id);
        return (
          <span key={id} className="splash" title={t.name}>
            {t.avatar}
          </span>
        );
      })}
    </div>
  );
}

export function KrillionResults({ view, g, conn, big = false }: { view: RoomView; g: KrillionView; conn?: RoomConn; big?: boolean }) {
  const r = g.reveal!;
  const isMaster = !!view.me?.isMaster && !!conn && !big;
  const rows = [...r.results].sort((a, b) => b.points - a.points);
  return (
    <div className={`reveal k-reveal ${big ? "big" : ""}`}>
      <DepthChart view={view} g={g} big={big} />
      <div className="k-facts">
        <div className="k-krill-box">
          <span className="muted small">Jeden z krillionu</span>
          <b className="k-krill">
            <span className="swim">🐋</span> {r.krillion ?? "?"}
          </b>
        </div>
        <div>
          <span className="muted small">Nejčastější (plankton)</span>
          <span>{r.common.join(", ")}</span>
        </div>
        <span className="muted small">{ASK[g.answer].count} {r.validCount}.</span>
      </div>
      <div className="results">
        {rows.map((x, i) => (
          <ResultRow key={x.teamId} x={x} view={view} isMaster={isMaster} conn={conn} delay={KRILLION_TIERS.length * LAYER_DELAY + i * 90} />
        ))}
      </div>
    </div>
  );
}

function ResultRow({ x, view, isMaster, conn, delay }: { x: KrillionResult; view: RoomView; isMaster: boolean; conn?: RoomConn; delay: number }) {
  const t = teamLabel(view, x.teamId);
  const icon = x.status === "valid" ? "✅" : x.status === "pending" ? "❔" : x.status === "invalid" ? "❌" : "⌛";
  return (
    <div className={`result-row k-row ${x.status}`} style={{ borderLeftColor: t.color, animationDelay: `${delay}ms` }}>
      <span className="rr-icon">{icon}</span>
      <span className="rr-main">
        <b>
          {t.avatar} {t.name}
        </b>
        <span className="small">{x.label ?? "nic"}</span>
        <span className="k-meta">
          <TierBadge tier={x.tier} />
          {x.dupes > 0 && <span className="k-dupe">👥 stejně odpověděl{x.dupes > 1 ? "i" : ""} {x.dupes}</span>}
          {x.status === "pending" && (
            <span className="muted small">{x.contested ? "🙋 databáze nesouhlasí, tým trvá na svém, rozhodne master" : "mimo naši databázi, rozhodne master"}</span>
          )}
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
      <Ocean />
      <div className="quiz-head">
        <span className="q-index">
          Zadání {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="muted small">🦐 Anime Krillion</span>
      </div>
      {g.stage === "question" && <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />}
      <div key={g.index} className={`k-prompt ${g.stage === "question" ? "bob" : ""}`}>
        {g.prompt}
      </div>

      {g.stage === "question" && (
        <>
          {!g.myAnswer && playing && (
            <>
              <p className="muted small center">{ASK[g.answer].hint} Když nesedí, hned uvidíš proč. Stejná odpověď jako ostatní bere všem body.</p>
              {g.answer === "anime" ? (
                <TitleInput
                  key={g.myRejects.length}
                  disabled={!canAnswer}
                  conn={conn}
                  exclude={g.myRejects.map((r) => r.animeId)}
                  lookupMs={() => (g.deadline ?? 0) - conn.now()}
                />
              ) : (
                <PlainInput key={`${g.index}-${g.myRejects.length}`} ask={g.answer} disabled={!canAnswer} conn={conn} />
              )}
              <Rejects g={g} conn={conn} canAnswer={canAnswer} />
            </>
          )}
          {g.myAnswer && (
            <div className="my-answer">
              <span className="muted small">{teamMode ? `Odpověď týmu (${g.myAnswer.by})` : "Tvoje odpověď"}</span>
              <b>{g.myAnswer.label}</b>
            </div>
          )}
          <Divers view={view} g={g} />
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
          {mine && <MyResult key={`${g.index}-${mine.points}`} mine={mine} ask={g.answer} />}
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
