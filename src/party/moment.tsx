// Uhodni moment: výběr tajného momentu, otázky na ano/ne, tipování a vyřazování.
import { useEffect, useRef, useState } from "react";
import type { MomentAnswer, MomentCard, MomentView } from "../../shared/protocol";
import { buzz, sfx } from "../fx";
import { Crew, Hero, nameOf, person, type BodyProps } from "./kit";
import { Say } from "./talk";

const SIGN: Record<MomentAnswer, string> = { yes: "✔", no: "✘", dunno: "?" };
const SAY: Record<MomentAnswer, string> = { yes: "Ano", no: "Ne", dunno: "Nevím" };

function Card({ c }: { c: MomentCard }) {
  return (
    <span className="mo-card">
      {c.cover && <img src={c.cover} alt="" />}
      <span>
        <b>{c.text}</b>
        {c.anime && <small>{c.anime}</small>}
      </span>
    </span>
  );
}

function Pick({ g, act }: { g: MomentView; act: BodyProps["act"] }) {
  const [text, setText] = useState("");
  const [anime, setAnime] = useState("");
  return (
    <>
      <Hero title="Vyber si tajný moment">Ostatní ho budou hádat. Nikomu ho neukazuj.</Hero>
      <div className="mo-pick">
        {g.options!.map((o) => (
          <button key={o.i} className="mo-opt" onClick={() => act("pick", o.i)}>
            {o.cover && <img src={o.cover} alt="" />}
            <span>
              <b>{o.text}</b>
              <small>{o.anime}</small>
            </span>
          </button>
        ))}
      </div>
      <button className="btn wide" onClick={() => act("more")}>
        🔄 Jiné návrhy
      </button>
      <details className="mo-own">
        <summary>✏️ Napsat vlastní moment</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) act("own", anime.trim(), text.trim());
          }}
        >
          <input type="text" value={text} maxLength={60} placeholder="Co se v něm stane" aria-label="Co se v něm stane" autoComplete="off" onChange={(e) => setText(e.target.value)} />
          <input type="text" value={anime} maxLength={60} placeholder="Z jakého je anime" aria-label="Z jakého je anime" autoComplete="off" onChange={(e) => setAnime(e.target.value)} />
          <button className="btn primary wide" disabled={!text.trim()}>
            Vzít tenhle
          </button>
        </form>
      </details>
    </>
  );
}

/** Co už hráč prozradil, nejnovější nahoře. `max` = kolik ukázat, zbytek se rozbalí klepnutím. */
function Notes({ list, max, tv }: { list: { q: string; a: MomentAnswer }[]; max?: number; tv?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const all = [...list].reverse();
  const shown = max && !open ? all.slice(0, max) : all;
  const rest = all.length - shown.length;
  return (
    <span className="mo-notes">
      {shown.map((n, i) => (
        <em key={all.length - i} className={n.a}>
          {SIGN[n.a]} {n.q}
        </em>
      ))}
      {rest > 0 && !tv && (
        <button className="mo-more" onClick={() => setOpen(true)}>
          Ukázat starší ({rest})
        </button>
      )}
    </span>
  );
}

/** Hráči a co o svém momentu prozradili. */
function People({ view, g, me, tv }: { view: BodyProps["view"]; g: MomentView; me: string; tv: boolean }) {
  return (
    <div className="mo-people">
      {[...g.alive, ...g.players.filter((p) => !g.alive.includes(p))].map((id) => {
        const gone = !g.alive.includes(id);
        const card = id === me ? null : g.cards[id];
        return (
          <div key={id} className={`mo-row ${gone ? "gone" : ""}`}>
            <i>{gone ? "💀" : person(view, id)?.avatar}</i>
            <span>
              <b>{id === me ? "Ty" : nameOf(view, id)}</b>
              {gone && g.out[id] && <small className="muted"> 🎯 {nameOf(view, g.out[id].by)}</small>}
              {card && <Card c={card} />}
              {!gone && <Notes list={g.notes[id] ?? []} max={tv ? 2 : 3} tv={tv} />}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Guess({ view, g, me, act, pass }: { view: BodyProps["view"]; g: MomentView; me: string; act: BodyProps["act"]; pass?: () => void }) {
  const others = g.alive.filter((p) => p !== me);
  const [target, setTarget] = useState<string | null>(others.length === 1 ? others[0] : null);
  const at = target && others.includes(target) ? target : null;
  return (
    <>
      <b className="center">Čí moment znáš?</b>
      <div className="mo-who">
        {others.map((id) => (
          <button key={id} className={at === id ? "on" : ""} aria-pressed={at === id} onClick={() => setTarget(id)}>
            <i>{person(view, id)?.avatar}</i>
            <b>{nameOf(view, id)}</b>
          </button>
        ))}
      </div>
      {at && <Say key={at} placeholder={`Jaký moment má ${nameOf(view, at)}?`} label="Tipnout" max={80} onSend={(t) => act("guess", at, t)} />}
      {at && <Notes list={g.notes[at] ?? []} />}
      {pass && (
        <button className="btn wide" onClick={pass}>
          Netipuju, další
        </button>
      )}
    </>
  );
}

export function MomentBody({ view, g, me, tv, act }: BodyProps<MomentView>) {
  const mine = g.turn === me && !tv;
  const turn = person(view, g.turn);
  const inside = g.alive.includes(me) && !tv;
  const [early, setEarly] = useState(false);
  useEffect(() => setEarly(false), [g.turn, g.stage]);

  const no = useRef(g.last?.no ?? 0);
  useEffect(() => {
    const l = g.last;
    if (!l || l.no === no.current) return;
    no.current = l.no;
    sfx(l.ok ? "good" : "bad", true);
    if (l.ok && l.ids.includes(me)) buzz(200);
  }, [g.last, me]);

  if (g.stage === "pick")
    return (
      <>
        {g.options && !tv ? (
          <Pick g={g} act={act} />
        ) : (
          <Hero title={g.my ? "Máš vybráno" : "Všichni si vybírají tajný moment"}>{g.my ? "Čeká se na ostatní." : "Každý má na mobilu svou nabídku."}</Hero>
        )}
        {g.my && !tv && <Mine c={g.my} />}
        <Crew view={view} ids={g.players} done={g.readyIds} />
      </>
    );

  if (g.stage === "reveal") {
    const left = g.alive;
    return (
      <>
        <Hero icon={left.length === 1 ? person(view, left[0])?.avatar : "🎬"} title={left.length === 1 ? `Poslední neodhalený: ${nameOf(view, left[0])}` : "Konec, karty na stůl"}>
          {left.length > 1 ? `Neodhalení zůstali: ${left.map((id) => nameOf(view, id)).join(", ")}.` : undefined}
        </Hero>
        <div className="mo-people">
          {[...left, ...g.players.filter((p) => !left.includes(p))].map((id) => (
            <div key={id} className={`mo-row ${id === me ? "on" : ""}`}>
              <i>{person(view, id)?.avatar}</i>
              <span>
                <small className="muted">
                  {nameOf(view, id)}
                  {g.out[id] ? ` 🎯 ${nameOf(view, g.out[id].by)}` : " zůstává v utajení"}
                </small>
                {g.cards[id] && <Card c={g.cards[id]} />}
              </span>
              {!!g.lastPoints?.[id] && <strong className="rr-points">+{g.lastPoints[id]}</strong>}
            </div>
          ))}
        </div>
      </>
    );
  }

  const l = g.last;
  return (
    <>
      {l && g.stage !== "judge" && (
        <p key={l.no} className={`mo-last ${l.ok ? "" : "miss"}`}>
          {l.ok
            ? `💥 ${nameOf(view, l.by)} má trefu! ${l.ids.length > 1 ? "Jedním tipem vypadli" : "Vypadává"} ${l.ids.map((id) => nameOf(view, id)).join(" a ")}.`
            : `„${l.text}“ u hráče ${nameOf(view, l.ids[0])} nesedí.`}
        </p>
      )}

      {g.stage === "ask" &&
        (mine ? (
          early ? (
            <Guess view={view} g={g} me={me} act={act} pass={() => setEarly(false)} />
          ) : (
            <>
              <Hero icon={turn?.avatar} mine title="Na řadě jsi ty">
                Polož všem otázku, na kterou jde odpovědět ano nebo ne.
              </Hero>
              <Say placeholder="Vlastní otázka…" label="Zeptat se" max={80} onSend={(t) => act("ask", undefined, t)} />
              <div className="duo">
                <button className="btn" onClick={() => act("ask", undefined, "")}>
                  🗣️ Otázka padla nahlas
                </button>
                <button className="btn" onClick={() => setEarly(true)}>
                  🎯 Rovnou tipovat
                </button>
              </div>
              <div className="mo-ideas">
                {g.ideas.map((q) => (
                  <button key={q} className="pill" onClick={() => act("ask", undefined, q)}>
                    {q}
                  </button>
                ))}
              </div>
            </>
          )
        ) : (
          <Hero icon={turn?.avatar} title={`Ptá se ${turn?.name}`}>
            Za chvíli odpovíte všichni naráz.
          </Hero>
        ))}

      {g.stage === "answer" && (
        <>
          <div className="gcard">
            <span>{turn?.name} se ptá všech</span>
            <b>{g.question}</b>
          </div>
          {inside && !mine && !g.answers[me] && (
            <div className="mo-trio">
              {(["yes", "no", "dunno"] as const).map((a) => (
                <button key={a} data-quiet className={`btn ${a === "yes" ? "yes" : a === "no" ? "danger" : ""}`} onClick={() => act("answer", undefined, a)}>
                  {SAY[a]}
                </button>
              ))}
            </div>
          )}
          <Crew view={view} ids={g.alive.filter((p) => p !== g.turn)} done={Object.keys(g.answers)} note={(id) => (g.answers[id] ? SAY[g.answers[id]] : "")} />
        </>
      )}

      {g.stage === "guess" &&
        (mine ? (
          <Guess view={view} g={g} me={me} act={act} pass={() => act("pass")} />
        ) : (
          <Hero icon={turn?.avatar} title={`${turn?.name} přemýšlí`}>
            Bude tipovat, nebo to pustí dál?
          </Hero>
        ))}

      {g.stage === "judge" && g.guess && (
        <>
          <div className="gcard">
            <span>
              {nameOf(view, g.guess.by)} tipuje, že {g.guess.target === me ? "máš" : `${nameOf(view, g.guess.target)} má`}
            </span>
            <b>{g.guess.text}</b>
          </div>
          {g.guess.target === me && !tv ? (
            <>
              {g.my && <Card c={g.my} />}
              <div className="duo">
                <button className="btn yes" onClick={() => act("judge", undefined, "yes")}>
                  Jo, to je ono
                </button>
                <button className="btn danger" onClick={() => act("judge", undefined, "no")}>
                  Ne
                </button>
              </div>
            </>
          ) : (
            <p className="center muted">Rozhodne {nameOf(view, g.guess.target)}.</p>
          )}
        </>
      )}

      {g.my && inside && g.stage !== "judge" && <Mine c={g.my} />}
      {g.out[me] && !tv && <p className="center muted">Tvůj moment uhodli, teď už vidíš karty všech. Neprozrazuj je!</p>}
      {!(mine && (g.stage === "guess" || early)) && <People view={view} g={g} me={me} tv={tv} />}
    </>
  );
}

/** Vlastní moment je schovaný, ať ho nevidí soused. */
function Mine({ c }: { c: MomentCard }) {
  return (
    <details className="mo-mine">
      <summary>🤫 Ukázat můj moment</summary>
      <Card c={c} />
    </details>
  );
}
