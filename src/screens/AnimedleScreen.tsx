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

      {g.stage === "playing" && <AnimedleSummary guesses={g.guesses} />}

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

// ---------- Souhrn "Co zatím víš" ----------

type Known = { text: string; state: "exact" | "range" | "none" };

function rangeOf(guesses: AnimedleGuess[], key: AnimedleCell["key"], unit = ""): Known {
  let lo = -Infinity;
  let hi = Infinity;
  for (const g of guesses) {
    const c = g.cells.find((x) => x.key === key);
    if (!c || c.verdict === "unknown") continue;
    if (c.lo !== undefined && c.lo !== null) lo = Math.max(lo, c.lo);
    if (c.hi !== undefined && c.hi !== null) hi = Math.min(hi, c.hi);
  }
  if (lo === -Infinity && hi === Infinity) return { text: "?", state: "none" };
  if (lo === hi) return { text: `${lo}${unit}`, state: "exact" };
  if (lo === -Infinity) return { text: `≤ ${hi}${unit}`, state: "range" };
  if (hi === Infinity) return { text: `≥ ${lo}${unit}`, state: "range" };
  return { text: `${lo}–${hi}${unit}`, state: "range" };
}

function categoryOf(guesses: AnimedleGuess[], key: AnimedleCell["key"]): Known {
  const no = new Set<string>();
  for (const g of guesses) {
    const c = g.cells.find((x) => x.key === key);
    if (!c || !c.raw?.length) continue;
    if (c.verdict === "match") return { text: `✓ ${c.raw.join(", ")}`, state: "exact" };
    if (c.verdict === "miss") c.raw.forEach((r) => no.add(r));
  }
  if (!no.size) return { text: "?", state: "none" };
  const list = [...no];
  const shown = list.slice(-2).join(", ");
  return { text: `není ${shown}${list.length > 2 ? ` +${list.length - 2}` : ""}`, state: "range" };
}

export function AnimedleSummary({ guesses }: { guesses: AnimedleGuess[] }) {
  if (!guesses.length) return null;
  const solved = guesses.find((g) => g.correct);
  const hits = new Set<string>();
  const misses = new Set<string>();
  let allGenres: string[] | null = null;
  for (const g of guesses) {
    const c = g.cells.find((x) => x.key === "genres");
    if (!c) continue;
    c.hits?.forEach((x) => hits.add(x));
    c.misses?.forEach((x) => misses.add(x));
    if (c.verdict === "match") allGenres = c.hits ?? null;
  }
  const items: [string, Known][] = [
    ["Rok", rangeOf(guesses, "year")],
    ["Díly", rangeOf(guesses, "episodes")],
    ["Hodnocení", rangeOf(guesses, "score", " %")],
    ["Formát", categoryOf(guesses, "format")],
    ["Studio", categoryOf(guesses, "studio")],
    ["Předloha", categoryOf(guesses, "source")],
  ];
  return (
    <div className="dle-summary">
      <div className="dle-summary-head">
        <b>{solved ? `✅ ${solved.title}` : "Co zatím víš"}</b>
        <span className="muted small">z {guesses.length} tipů</span>
      </div>
      <div className="dle-summary-grid">
        {items.map(([label, k]) => (
          <div key={label} className={`dle-known ${k.state}`}>
            <span className="dle-label">{label}</span>
            <span className="dle-value">{k.text}</span>
          </div>
        ))}
      </div>
      <div className="dle-known genres">
        <span className="dle-label">Žánry{allGenres ? " (všechny)" : ""}</span>
        <span className="dle-genres">
          {[...hits].map((x) => (
            <span key={x} className="g-hit">
              ✓ {x}
            </span>
          ))}
          {!allGenres &&
            [...misses].map((x) => (
              <span key={x} className="g-miss">
                ✗ {x}
              </span>
            ))}
          {!hits.size && !misses.size && <span className="muted">?</span>}
        </span>
      </div>
    </div>
  );
}
