import { useEffect, useState, type SyntheticEvent } from "react";
import type { ImpostorView, RoomView, SecretCard } from "../../shared/protocol";
import { Countdown, Podium } from "../components/ui";
import { buzz, sfx } from "../fx";
import type { RoomConn } from "../net";
import { playerStandings } from "./MechaScreen";

const hide = (e: SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.display = "none";
};
const person = (view: RoomView, id: string | null) => view.players.find((p) => p.id === id);
const names = (view: RoomView, ids: string[]) => ids.map((id) => person(view, id)?.name ?? "?").join(" a ");

/** Tajná karta: ukáže se jen, dokud na ní držíš prst. */
function Peek({ g, small = false }: { g: ImpostorView; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const my = g.my;
  useEffect(() => {
    const off = () => setOpen(false);
    window.addEventListener("pointerup", off);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("pointerup", off);
      window.removeEventListener("blur", off);
    };
  }, []);
  if (!my) return null;
  const bad = my.role === "impostor";
  return (
    <button
      type="button"
      data-quiet
      className={`peek ${small ? "small" : ""} ${open ? "open" : ""}`}
      onPointerDown={() => {
        setOpen(true);
        sfx("whoosh");
        buzz(15);
      }}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && setOpen(true)}
      onKeyUp={() => setOpen(false)}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Podrž a uvidíš svou tajnou kartu"
    >
      <span className="peek-inner">
        <span className="peek-back">
          <i lang="ja">極秘</i>
          <b>Podrž prst</b>
          {!small && <small>a nikomu neukazuj displej</small>}
        </span>
        <span className={`peek-front ${bad ? "bad" : ""}`}>
          {open &&
            (bad ? (
              <>
                <span className="peek-mask">🎭</span>
                <b>Jsi impostor</b>
                <small>{my.hint ? `Víš jen tohle: ${my.hint}` : "Nevíš nic. Hodně štěstí."}</small>
              </>
            ) : (
              my.card && <Card card={my.card} />
            ))}
        </span>
      </span>
    </button>
  );
}

function Card({ card }: { card: SecretCard }) {
  return (
    <>
      {card.image && <img src={card.image} alt="" onError={hide} />}
      <b>{card.title}</b>
      {card.sub && <small>{card.sub}</small>}
    </>
  );
}

const SENSE = {
  deaf: { icon: "🙉", text: "Neslyšíš. Dej si sluchátka a nahlas pusť hudbu, dokud se nehlasuje." },
  blind: { icon: "🙈", text: "Nevidíš. Zapamatuj si kartu, zavři oči a otevři je až na hlasování." },
  mute: { icon: "🙊", text: "Nemluvíš. Svoje slovo ukaž rukama a obličejem." },
};

function Circle({ view, g, big = false }: { view: RoomView; g: ImpostorView; big?: boolean }) {
  const at = g.speakerId ? g.order.indexOf(g.speakerId) : -1;
  return (
    <div className={`circle ${big ? "big" : ""}`}>
      {g.order.map((id, i) => {
        const p = person(view, id);
        const state =
          g.stage === "clues" ? (i === at ? "now" : i < at ? "past" : "") : g.stage === "secret" || g.stage === "discuss" ? (g.readyIds.includes(id) ? "ready" : "") : g.votedIds.includes(id) ? "ready" : "";
        return (
          <span key={id} className={`seat ${state} ${p?.connected ? "" : "offline"}`}>
            <i>{p?.avatar}</i>
            {g.senses[id] && <em>{SENSE[g.senses[id]].icon}</em>}
            <small>{p?.name}</small>
          </span>
        );
      })}
    </div>
  );
}

function Verdict({ view, g }: { view: RoomView; g: ImpostorView }) {
  const r = g.reveal!;
  const out = person(view, r.ejectedId);
  const caught = !!r.ejectedId && r.impostorIds.includes(r.ejectedId);
  return (
    <div className="verdict">
      <div className={`verdict-hero ${caught ? "caught" : "free"}`}>
        <span className="verdict-av">{out?.avatar ?? "🤷"}</span>
        <b>{out ? (caught ? `Máte impostora: ${out.name}` : `Vyhodili jste nevinného: ${out.name}`) : "Hlasy se rozdělily, nikdo nevypadl"}</b>
        {!caught && (
          <span>
            {r.impostorIds.length > 1 ? "Blafovali" : "Skutečný impostor:"} {names(view, r.impostorIds)}
          </span>
        )}
        {caught && r.impostorIds.length > 1 && <span>Společník: {names(view, r.impostorIds.filter((x) => x !== r.ejectedId))}</span>}
        {r.guessed && <span>{r.guessed.correct ? "Tajemství ale trefil, a tak si část bodů odnáší." : `Poslední tip: ${r.guessed.label}. Vedle!`}</span>}
      </div>
      <div className="secrets">
        <div className="secret-card">
          <span>Tajemství</span>
          <Card card={r.card} />
        </div>
        {r.twin && (
          <div className="secret-card twin">
            <span>Impostor měl</span>
            <Card card={r.twin} />
          </div>
        )}
      </div>
      <div className="results">
        {g.order.map((id, i) => {
          const p = person(view, id);
          const v = person(view, r.votes[id] ?? null);
          const pts = g.lastPoints?.[id] ?? 0;
          return (
            <div key={id} className={`result-row e-row ${id === view.me?.id ? "me" : ""}`} style={{ animationDelay: `${600 + i * 80}ms` }}>
              <span className="rr-icon">{p?.avatar}</span>
              <span className="rr-main">
                <b>
                  {p?.name} {r.impostorIds.includes(id) && "🎭"}
                </b>
                <span className="muted small">{v ? `hlas pro ${v.name}` : "bez hlasu"}</span>
              </span>
              <span className="rr-points">{pts ? `+${pts}` : "0"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const TITLES: Record<string, string> = {
  secret: "Tajná karta",
  clues: "Po jednom slově",
  discuss: "Hádejte se",
  vote: "Tajné hlasování",
  guess: "Poslední šance",
  reveal: "Pravda",
};

export function ImpostorScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as ImpostorView;
  const isMaster = !!view.me?.isMaster;
  const me = view.me?.id ?? "";
  const speaker = person(view, g.speakerId);
  const mine = g.speakerId === me;
  useEffect(() => {
    if (mine) {
      buzz([60, 50, 60]);
      sfx("pop");
    }
  }, [mine, g.clueRound]);

  if (g.stage === "final")
    return (
      <div className="quiz">
        <Podium rows={playerStandings(view, g.gameScores)} title="Nejlepší lháři a detektivové" />
        {isMaster && <ImpostorBar g={g} conn={conn} />}
      </div>
    );

  const ready = g.readyIds.includes(me);
  return (
    <div className="quiz impostor-game">
      <div className="quiz-head">
        <span className="q-index">
          {TITLES[g.stage]}
          <span>
            {" "}
            kolo {g.index + 1} z {g.total}
          </span>
        </span>
      </div>
      {g.deadline !== null && <Countdown deadline={g.deadline} remainingMs={null} durationMs={g.durationMs} now={conn.now} />}

      {g.stage === "secret" && (
        <>
          {g.senses[me] && (
            <div className="banner">
              {SENSE[g.senses[me]].icon} {SENSE[g.senses[me]].text}
            </div>
          )}
          {g.inGame ? <Peek g={g} /> : <p className="center muted">Sleduješ. Do dalšího kola naskočíš taky.</p>}
          <p className="center">
            Mezi vámi {g.impostorCount > 1 ? "jsou dva impostoři" : "je jeden impostor"}.{g.mode === "twin" && " Možná jsi to ty a nevíš o tom."}
          </p>
          {g.inGame && (
            <button className="btn primary wide" disabled={ready} onClick={() => conn.send({ t: "act", a: "ready" })}>
              {ready ? "Čekáme na ostatní" : "Mám zapamatováno"}
            </button>
          )}
          <Circle view={view} g={g} />
        </>
      )}

      {g.stage === "clues" && (
        <>
          <div key={`${g.speakerId}${g.clueRound}`} className={`speaker ${mine ? "mine" : ""}`}>
            <span className="speaker-av">{speaker?.avatar}</span>
            <b>{mine ? "Mluvíš ty" : `Mluví ${speaker?.name}`}</b>
            <span>{mine ? `Řekni nahlas jedno slovo k ${g.subject === "character" ? "té postavě" : "tomu anime"}. Ne moc jasné, ne moc divné.` : "Poslouchej. Sedí to slovo?"}</span>
          </div>
          {mine && (
            <button className="btn primary wide big-btn" onClick={() => conn.send({ t: "act", a: "said" })}>
              Hotovo, další
            </button>
          )}
          <Circle view={view} g={g} />
          <span className="center muted small">
            {g.clueRounds > 1 ? `Slovo ${g.clueRound + 1} z ${g.clueRounds}` : "Každý řekne jedno slovo"}
          </span>
          {g.inGame && <Peek g={g} small />}
        </>
      )}

      {g.stage === "discuss" && (
        <>
          <div className="speaker">
            <span className="speaker-av">🗣️</span>
            <b>Kdo blafoval?</b>
            <span>Mluvte všichni. Ptejte se, proč zrovna tohle slovo.</span>
          </div>
          {g.inGame && (
            <button className={`btn wide ${ready ? "" : "primary"}`} onClick={() => conn.send({ t: "act", a: "ready" })}>
              {ready ? "Ještě chci mluvit" : "Mám jasno, jdeme hlasovat"}
            </button>
          )}
          <Circle view={view} g={g} />
          {g.inGame && <Peek g={g} small />}
        </>
      )}

      {g.stage === "vote" && (
        <>
          <p className="center">Klepni na toho, komu nevěříš. Hlas můžeš měnit, dokud nehlasují všichni.</p>
          <div className="ballot">
            {g.order
              .filter((id) => id !== me)
              .map((id) => {
                const p = person(view, id);
                return (
                  <button key={id} disabled={!g.inGame} className={g.myVote === id ? "on" : ""} onClick={() => conn.send({ t: "act", a: "vote", id })}>
                    <i>{p?.avatar}</i>
                    <b>{p?.name}</b>
                  </button>
                );
              })}
          </div>
          <span className="center muted small">
            Hlasovalo {g.votedIds.length} z {g.order.length}
          </span>
        </>
      )}

      {g.stage === "guess" && g.guess && (
        <>
          <div className="speaker">
            <span className="speaker-av">{person(view, g.guess.impostorId)?.avatar}</span>
            <b>{g.guess.options ? "Chytili tě!" : `${person(view, g.guess.impostorId)?.name} je impostor!`}</b>
            <span>{g.guess.options ? "Uhodni, co měli ostatní na kartě, a zachráníš si část bodů." : "Teď má poslední šanci uhodnout vaše tajemství. Nenapovídejte!"}</span>
          </div>
          {g.guess.options && (
            <div className="guess-list">
              {g.guess.options.map((o) => (
                <button key={o} className="btn wide" onClick={() => conn.send({ t: "act", a: "guess", v: o })}>
                  {o}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {g.stage === "reveal" && g.reveal && <Verdict view={view} g={g} />}
      {isMaster && <ImpostorBar g={g} conn={conn} />}
    </div>
  );
}

function ImpostorBar({ g, conn }: { g: ImpostorView; conn: RoomConn }) {
  const skip: Record<string, string> = { secret: "Začít mluvit", clues: "Přeskočit hráče", discuss: "Jdeme hlasovat", vote: "Sečíst hlasy", guess: "Ukončit hádání" };
  return (
    <div className="master-bar">
      {skip[g.stage] && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 20 })}>
            +20 s
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small grow" onClick={() => conn.send({ t: "game.reveal" })}>
            {skip[g.stage]}
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další kolo ▶"}
        </button>
      )}
      {g.stage === "final" ? (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          Zpět do lobby
        </button>
      ) : (
        <button className="btn small danger" onClick={() => confirm("Ukončit hru a vrátit se do lobby?") && conn.send({ t: "game.stop" })}>
          ✕
        </button>
      )}
    </div>
  );
}

export function TvImpostor({ view, g, conn }: { view: RoomView; g: ImpostorView; conn: RoomConn }) {
  if (g.stage === "final")
    return (
      <div className="tv-final">
        <Podium rows={playerStandings(view, g.gameScores)} title="Nejlepší lháři a detektivové" />
      </div>
    );
  const sp = person(view, g.speakerId);
  return (
    <div className="tv-quiz impostor-game">
      <div className="tv-head">
        <span className="q-index">{TITLES[g.stage]}</span>
        <span>
          Kolo {g.index + 1} z {g.total}
        </span>
      </div>
      {g.deadline !== null && <Countdown big deadline={g.deadline} remainingMs={null} durationMs={g.durationMs} now={conn.now} />}
      {g.stage === "reveal" && g.reveal ? (
        <Verdict view={view} g={g} />
      ) : (
        <>
          <div key={`${g.stage}${g.speakerId}`} className="speaker">
            {g.stage === "clues" && <span className="speaker-av">{sp?.avatar}</span>}
            <b>
              {g.stage === "secret" && "Podívejte se na svou kartu v telefonu"}
              {g.stage === "clues" && `Mluví ${sp?.name}`}
              {g.stage === "discuss" && "Kdo blafoval?"}
              {g.stage === "vote" && `Hlasovalo ${g.votedIds.length} z ${g.order.length}`}
              {g.stage === "guess" && `${person(view, g.guess?.impostorId ?? null)?.name} hádá vaše tajemství`}
            </b>
          </div>
          <Circle view={view} g={g} big />
        </>
      )}
    </div>
  );
}
