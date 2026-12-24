import { useState } from "react";
import type { OpeningView, RoomView, Standing, Tier } from "../../shared/protocol";
import type { RoomConn } from "../net";
import { useTicker } from "../net";
import { Countdown, Podium } from "../components/ui";
import { suggest, useAnimeIndex } from "../animeIndex";
import { isAudioUnlocked, isSongMuted, setSongMuted, useOpeningAudio } from "../audio";
import { inIndex, lookupAnime } from "../anilist";
import { SHAPES } from "./QuizScreen";

export const TIER_NAME: Record<Tier, string> = { known: "známé", mid: "střední", niche: "niche" };

export function openingStandings(view: RoomView, g: { gameScores: Record<string, number> }): Standing[] {
  return view.teams
    .map((t) => {
      const solo = t.memberIds.length === 1 ? view.players.find((p) => p.id === t.memberIds[0]) : undefined;
      return { name: solo ? solo.name : t.name, avatar: solo ? solo.avatar : "👥", score: g.gameScores[t.id] ?? 0 };
    })
    .sort((a, b) => b.score - a.score);
}

export function teamLabel(view: RoomView, teamId: string): { name: string; avatar: string; color: string } {
  const t = view.teams.find((x) => x.id === teamId);
  if (!t) return { name: "?", avatar: "❔", color: "#888" };
  const solo = t.memberIds.length === 1 ? view.players.find((p) => p.id === t.memberIds[0]) : undefined;
  return { name: solo ? solo.name : t.name, avatar: solo ? solo.avatar : "👥", color: t.color };
}

export function Equalizer({ on }: { on: boolean }) {
  return (
    <div className={`eq ${on ? "on" : ""}`} aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} style={{ animationDelay: `${(i * 137) % 600}ms` }} />
      ))}
    </div>
  );
}

export function AudioNotice({ status, isMaster }: { status: ReturnType<typeof useOpeningAudio>; isMaster: boolean }) {
  if (status.failed) return <div className="banner">Tuhle ukázku se nepodařilo načíst. {isMaster ? "Přeskoč kolo tlačítkem Odhalit." : ""}</div>;
  if (status.blocked || (!status.playing && !isAudioUnlocked()))
    return (
      <button className="btn primary wide" onClick={status.retry}>
        🔊 Klepni pro zapnutí zvuku
      </button>
    );
  return null;
}

export function OpeningScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as OpeningView;
  const isMaster = !!view.me?.isMaster;
  const audio = useOpeningAudio(g, !!view.paused, conn.now, conn.send);
  const playing = !!g.myTeamId;
  const myTeam = view.teams.find((t) => t.id === g.myTeamId);
  const teamMode = view.teamSize > 1;
  const activeTeams = view.teams.filter((t) => t.memberIds.some((id) => view.players.find((p) => p.id === id)?.connected));
  useTicker(g.stage === "ready", 250);
  const canAnswer = playing && g.stage === "question" && !g.myAnswer && !view.paused && g.deadline !== null && g.deadline > conn.now();

  if (g.stage === "final") {
    return (
      <div className="quiz">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Poznej opening" />
        {isMaster && <OpeningMasterBar g={g} conn={conn} paused={!!view.paused} />}
      </div>
    );
  }

  const readyLeft = g.stage === "ready" && g.deadline !== null ? Math.max(1, Math.ceil((g.deadline - conn.now()) / 1000)) : null;

  return (
    <div className="quiz opening">
      <div className="quiz-head">
        <span className="q-index">
          Kolo {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="tags">
          <span className={`tier-tag ${g.tier}`}>{TIER_NAME[g.tier]}</span>
          {teamMode && myTeam && (
            <span className="team-tag" style={{ background: myTeam.color }}>
              {myTeam.name}
            </span>
          )}
        </span>
      </div>

      {g.audio ? <AudioNotice status={audio} isMaster={isMaster} /> : g.stage !== "reveal" && <p className="sound-from">🔈 Hraje to {view.tvSound ? "z televize" : `z mobilu, který má ${view.players.find((p) => p.isMaster)?.name ?? "master"}`}.</p>}
      {g.audio && g.audioMode === "all" && isAudioUnlocked() && !audio.failed && (
        <button className={`pill sound-mine ${isSongMuted() ? "" : "on"}`} onClick={() => setSongMuted(!isSongMuted())}>
          {isSongMuted() ? "🔇 U tebe je ticho" : "🔊 Hraje i u tebe"}
        </button>
      )}

      {g.stage === "ready" && (
        <div className="ready-card">
          <div className="ready-type">{g.themeType === "OP" ? "Opening" : "Ending"}</div>
          {g.loading && !view.paused ? <div className="ready-load">Stahuju hudbu {g.loading.done}/{g.loading.total}</div> : <div className="ready-num">{readyLeft ?? "⏸"}</div>}
          <div className="muted">{g.mode === "choice" ? "Vybíráš ze 4 možností" : "Píšeš název anime"}</div>
        </div>
      )}

      {g.stage === "question" && (
        <>
          <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />
          <div className="listen">
            <Equalizer on={!view.paused} />
            <h2 className="prompt">{g.themeType === "OP" ? "Z jakého anime je tenhle opening?" : "Z jakého anime je tenhle ending?"}</h2>
          </div>

          {!g.myAnswer && g.mode === "choice" && g.options && (
            <div key={g.index} className="answers">
              {g.options.map((opt, i) => (
                <button key={i} className={`answer a${i}`} disabled={!canAnswer} onClick={() => conn.send({ t: "game.answer", choice: i })}>
                  <span className="answer-shape">{SHAPES[i]}</span>
                  <span className="answer-text">{opt}</span>
                </button>
              ))}
            </div>
          )}

          {!g.myAnswer && g.mode === "typing" && playing && <TitleInput disabled={!canAnswer} conn={conn} />}

          {g.myAnswer && (
            <div className="my-answer">
              <span className="muted small">{teamMode ? `Odpověď týmu (${g.myAnswer.by})` : "Tvoje odpověď"}</span>
              <b>{g.myAnswer.label}</b>
            </div>
          )}

          {g.myAnswer && g.bonus && playing && <BonusBet g={g} conn={conn} />}

          <div className="quiz-status">
            {!playing && <span className="muted">{isMaster ? "Moderuješ, nehraješ." : "Sleduješ."}</span>}
            {playing && !g.myAnswer && teamMode && <span className="muted">Za tým odpovídá ten, kdo odešle první.</span>}
            <span className="muted">
              Odpovědělo {g.answeredTeamIds.length}/{activeTeams.length}
            </span>
          </div>
        </>
      )}

      {g.stage === "reveal" && g.reveal && <OpeningReveal view={view} g={g} conn={conn} />}

      {isMaster && <OpeningMasterBar g={g} conn={conn} paused={!!view.paused} />}
    </div>
  );
}

export function TitleInput({
  disabled,
  conn,
  clearAfterSend = false,
  exclude = [],
  submitLabel = "Odeslat",
  lookupMs,
}: {
  disabled: boolean;
  conn: RoomConn;
  clearAfterSend?: boolean;
  exclude?: number[];
  submitLabel?: string;
  lookupMs?: () => number; // zbývající čas: co neznáme, zkusí mobil najít na AniListu
}) {
  const index = useAnimeIndex();
  const [text, setText] = useState("");
  const [searching, setSearching] = useState(false);
  const list = suggest(index, text).filter((x) => !exclude.includes(x.id));

  const sendPick = (id: number) => {
    conn.send({ t: "game.answer", animeId: id });
    if (clearAfterSend) setText("");
  };
  const submitText = async () => {
    if (searching) return;
    const t = text.trim();
    if (!t) return;
    const exact = list.find((s) => s.title.toLowerCase() === t.toLowerCase());
    if (exact) return sendPick(exact.id);
    if (lookupMs && !inIndex(index, t)) {
      setSearching(true);
      const facts = await lookupAnime(t, Math.min(3500, lookupMs() - 900));
      setSearching(false);
      if (facts === "down") return conn.send({ t: "game.answer", text: t, down: true });
      if (facts) return conn.send({ t: "game.answer", text: t, facts });
    }
    conn.send({ t: "game.answer", text: t });
    if (clearAfterSend) setText("");
  };

  return (
    <form
      className="title-input"
      onSubmit={(e) => {
        e.preventDefault();
        void submitText();
      }}
    >
      <input
        type="text"
        value={text}
        disabled={disabled || searching}
        placeholder="Začni psát název anime…"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
      />
      {list.length > 0 && (
        <ul className="suggestions">
          {list.map((s) => (
            <li key={s.id}>
              <button type="button" disabled={disabled} onClick={() => sendPick(s.id)}>
                <b>{s.title}</b>
                {s.hint && <span className="muted small">{s.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn primary wide" disabled={disabled || searching || !text.trim()}>
        {searching ? "Hledám na AniListu…" : submitLabel}
      </button>
      <p className="muted small">{lookupMs ? "Platí jakékoli anime, i když ho nabídka nezná. Drobné překlepy nevadí." : "Nejjistější je vybrat název z nabídky. Velká písmena, háčky ani drobné překlepy nevadí."}</p>
    </form>
  );
}

function BonusBet({ g, conn }: { g: OpeningView; conn: RoomConn }) {
  const b = g.bonus!;
  if (g.myBonus !== null) {
    return (
      <div className="bonus done">
        🎲 {g.myBonus === "skip" ? "Bez sázky." : <>Vsazeno na <b>{b.options[g.myBonus]}</b></>}
      </div>
    );
  }
  return (
    <div className="bonus">
      <div className="bonus-head">
        <b>🎲 Bonus: jak se jmenuje písnička?</b>
        <span className="small">
          trefa <span className="plus">+{b.win}</span>, vedle <span className="minus">−{b.lose}</span>
        </span>
      </div>
      <div className="bonus-options">
        {b.options.map((o, i) => (
          <button key={i} className="btn small" onClick={() => conn.send({ t: "game.bonus", choice: i })}>
            {o}
          </button>
        ))}
      </div>
      <button className="link" onClick={() => conn.send({ t: "game.bonus", choice: null })}>
        Neriskuju
      </button>
    </div>
  );
}

function verdictIcon(v: string, accepted: boolean) {
  if (accepted || v === "correct") return "✅";
  if (v === "partial") return "🟡";
  if (v === "wrong") return "❌";
  return "⌛";
}

export function OpeningReveal({ view, g, conn, big = false }: { view: RoomView; g: OpeningView; conn?: RoomConn; big?: boolean }) {
  const r = g.reveal!;
  const isMaster = !!view.me?.isMaster;
  const mine = r.results.find((x) => x.teamId === g.myTeamId);
  const myTotal = mine ? mine.points + mine.bonusPoints : 0;
  const results = [...r.results].sort((a, b) => b.points + b.bonusPoints - (a.points + a.bonusPoints));

  return (
    <div className={`reveal ${big ? "big" : ""}`}>
      <div className="reveal-card" style={{ ["--accent" as string]: r.color ?? "var(--gold)" }}>
        {r.cover && (
          <img
            className="reveal-cover"
            src={r.cover}
            alt=""
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        )}
        <div className="reveal-info">
          <div className="reveal-title">{r.title}</div>
          <div className="muted small">{r.from ?? r.year ?? ""}</div>
          <div className="reveal-song">
            <span className="slug">{r.slug.replace(/^(OP|ED)(\d+).*/, "$1 $2")}</span> {r.song ?? "Neznámá písnička"}
            {r.artists.length > 0 && <span className="muted"> ({r.artists.join(", ")})</span>}
          </div>
          <div className="muted small">Viděli: {r.seenBy.join(", ")}</div>
        </div>
      </div>

      {mine && !big && (
        <div className={`result ${myTotal > 0 ? "win" : "lose"}`}>
          {mine.verdict === "none" ? "⌛ Bez odpovědi" : myTotal > 0 ? `🎉 +${myTotal}` : myTotal < 0 ? `💸 ${myTotal}` : "😭 Vedle"}
        </div>
      )}

      <div className="results">
        {results.map((x) => {
          const t = teamLabel(view, x.teamId);
          const total = x.points + x.bonusPoints;
          return (
            <div key={x.teamId} className={`result-row ${x.teamId === g.myTeamId ? "me" : ""}`} style={{ borderLeftColor: t.color }}>
              <span className="rr-icon">{verdictIcon(x.verdict, x.accepted)}</span>
              <span className="rr-main">
                <b>
                  {t.avatar} {t.name}
                </b>
                <span className="muted small">
                  {x.label ?? "nic"}
                  {x.bonus === "correct" && ", 🎲 trefa"}
                  {x.bonus === "wrong" && ", 🎲 vedle"}
                </span>
              </span>
              <b className={`rr-points ${total < 0 ? "neg" : ""}`}>{total > 0 ? `+${total}` : total}</b>
              {isMaster && conn && !big && (x.verdict === "wrong" || x.verdict === "partial") && x.label && (
                <button className={`btn small ${x.accepted ? "" : "ghost"}`} onClick={() => conn.send({ t: "game.accept", teamId: x.teamId })}>
                  {x.accepted ? "Zrušit" : "Uznat"}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OpeningMasterBar({ g, conn, paused }: { g: OpeningView; conn: RoomConn; paused: boolean }) {
  return (
    <div className="master-bar">
      {(g.stage === "ready" || g.stage === "question") && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.audio", mode: g.audioMode === "all" ? "host" : "all" })}>
            {g.audioMode === "all" ? "🔊 Všude" : "🔈 Jen tady"}
          </button>
          {g.stage === "question" && (
            <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 10 })}>
              +10 s
            </button>
          )}
          <button className="btn small" title="Pustit ukázku znovu" onClick={() => conn.send({ t: "game.replay" })}>
            🔁
          </button>
          {!paused && (
            <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
              ⏸️
            </button>
          )}
          {g.stage === "question" && (
            <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
              Odhalit
            </button>
          )}
        </>
      )}
      {g.stage === "reveal" && (
        <>
          <button className="btn small" title="Pustit znovu" onClick={() => conn.send({ t: "game.replay" })}>
            🔁
          </button>
          <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
            {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další kolo ▶"}
          </button>
        </>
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
