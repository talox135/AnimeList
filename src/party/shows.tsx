// Kvízy a televizní soutěže.
import { useEffect, useRef, useState } from "react";
import { WHEEL, type FeudView, type JeopardyView, type TowerView, type TriviaView, type WeakestView, type WheelView } from "../../shared/protocol";
import { CountUp } from "../components/ui";
import { buzz, sfx } from "../fx";
import { useTicker } from "../net";
import { Crew, Hero, Options, Rows, Who, gained, nameOf, person, type BodyProps } from "./kit";
import { Say } from "./talk";

const online = (view: BodyProps["view"]) => view.players.filter((p) => p.role === "player" && p.connected).map((p) => p.id);

// ---------- Hlášky, pravda/lež, žebříček ----------

export function TriviaBody({ view, g, me, tv, act }: BodyProps<TriviaView>) {
  const [n, setN] = useState(Math.round(g.max / 2));
  useEffect(() => setN(Math.round(g.max / 2)), [g.index, g.max]);
  const over = g.stage === "reveal";
  const count = (i: number) => Object.values(g.answers ?? {}).filter((x) => x === i).length;
  return (
    <>
      {g.image && (
        <div className="cover-hero" key={g.index}>
          <img
            src={g.image}
            alt=""
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </div>
      )}
      <h2 key={`q${g.index}`} className={`prompt enter ${g.kind === "quote" ? "quote" : ""}`}>
        {g.text}
      </h2>
      {g.sub && <p className="center muted">{g.sub}</p>}
      {g.options ? (
        <Options
          key={g.index}
          options={g.options}
          mine={g.mine}
          correct={g.correct}
          onPick={over || tv || !g.inGame ? undefined : (i) => act("answer", undefined, i)}
          notes={over ? count : undefined}
        />
      ) : (
        <div className="ranker">
          {g.mine === null && !over && !tv && g.inGame ? (
            <>
              <b>{n}.</b>
              <input type="range" min={1} max={g.max} value={n} aria-label="Místo v žebříčku" onChange={(e) => setN(Number(e.target.value))} />
              <div className="stepper">
                {[-10, -1, 1, 10].map((d) => (
                  <button data-quiet key={d} className="btn small" onClick={() => setN((x) => Math.max(1, Math.min(g.max, x + d)))}>
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>
              <button className="btn primary wide" onClick={() => act("answer", undefined, n)}>
                Tipnout {n}. místo
              </button>
            </>
          ) : (
            <Track g={g} view={view} />
          )}
        </div>
      )}
      {!over && <Crew view={view} ids={online(view)} done={g.doneIds} />}
      {over && (
        <>
          {g.note && <div className="note-line">{g.note}</div>}
          <Rows view={view} me={me} rows={
              g.options
                ? gained(g)
                : Object.entries(g.answers ?? {})
                    .map(([id, n]) => ({ id, note: `tip ${n}. místo`, pts: g.lastPoints?.[id] ?? 0 }))
                    .sort((a, b) => b.pts - a.pts)
            } />
        </>
      )}
    </>
  );
}

function Track({ g, view }: { g: TriviaView; view: BodyProps["view"] }) {
  const at = (n: number) => `${((n - 1) / (g.max - 1)) * 100}%`;
  return (
    <div className="track">
      {g.mine !== null && !g.answers && <span style={{ left: at(g.mine) }}>🫵</span>}
      {Object.entries(g.answers ?? {}).map(([id, n], i, all) => (
        <span key={id} style={{ left: at(n), bottom: 4 + 24 * all.slice(0, i).filter(([, x]) => Math.abs(x - n) < g.max / 16).length }}>
          {person(view, id)?.avatar}
        </span>
      ))}
      {g.correct !== null && (
        <b style={{ left: at(g.correct) }}>
          {g.correct}.
        </b>
      )}
      <small>1</small>
      <small>{g.max}</small>
    </div>
  );
}

// ---------- Anime milionář ----------

const LIFE: [string, string][] = [
  ["half", "50:50"],
  ["crowd", "👥 Hlas lidu"],
  ["shield", "🛡️ Druhý pokus"],
];

export function TowerBody({ view, g, me, tv, act }: BodyProps<TowerView>) {
  const live = g.alive.includes(me);
  const over = g.stage === "reveal";
  const play = g.stage === "play" && !tv && g.inGame && g.mine === null;
  return (
    <div className={`tower ${tv ? "on-tv" : ""}`}>
      <div className="ladder">
        {[...g.ladder].reverse().map((v, k) => {
          const i = g.ladder.length - 1 - k;
          return (
            <span key={i} className={`${i === g.index ? "now" : i < g.index ? "past" : ""} ${g.safe.includes(i) ? "safe" : ""}`}>
              {v}
            </span>
          );
        })}
      </div>
      <div className="tower-main">
        <span className="cat">{g.cat}</span>
        <h2 key={g.index} className="prompt enter">
          {g.text}
        </h2>
        <Options key={g.index} options={g.options} mine={g.mine} correct={g.correct} hidden={g.hidden} onPick={play ? (i) => act("answer", undefined, i) : undefined} notes={g.crowd && !over ? (i) => g.crowd![i] : over ? (i) => Object.values(g.answers ?? {}).filter((x) => x === i).length : undefined} />
        {g.shield && <div className="banner">🛡️ První chybu ti odpustíme.</div>}
        {!live && g.inGame && !tv && !over && <p className="center muted">Už jen fandíš, ale tvoje odpovědi uvidí ostatní v hlasu lidu.</p>}
        {live && play && (
          <div className="lifelines">
            {LIFE.map(([id, label]) => (
              <button key={id} className="btn small" disabled={g.used.includes(id)} onClick={() => act("life", id)}>
                {label}
              </button>
            ))}
            {g.index > 0 && (
              <button className="btn small ghost" onClick={() => confirm(`Odejít s ${g.ladder[g.index - 1]} body?`) && act("leave")}>
                🚪 Odejít s {g.ladder[g.index - 1]}
              </button>
            )}
          </div>
        )}
        {over && g.note && <div className="note-line">{g.note}</div>}
        <Crew view={view} ids={view.players.filter((p) => p.id in g.won || g.alive.includes(p.id)).map((p) => p.id)} done={over ? g.alive : g.doneIds} note={(id) => (id in g.won ? `🏁 ${g.won[id]}` : "")} />
      </div>
    </div>
  );
}

// ---------- Riskuj ----------

export function JeopardyBody({ view, g, me, tv, act }: BodyProps<JeopardyView>) {
  const choose = g.stage === "pick" && g.chooser === me && !tv;
  const was = useRef(g.buzzer);
  useEffect(() => {
    if (g.buzzer && g.buzzer !== was.current) sfx("alarm", g.buzzer !== me);
    was.current = g.buzzer;
  }, [g.buzzer, me]);
  const score = (id: string) => g.gameScores[id] ?? 0;
  if (g.stage === "pick")
    return (
      <>
        <p className="center">
          {choose ? <b>Vybíráš ty</b> : <>Vybírá {person(view, g.chooser)?.avatar} {nameOf(view, g.chooser)}</>}
        </p>
        <div className="jboard" style={{ gridTemplateColumns: `repeat(${g.cats.length}, 1fr)` }}>
          {g.cats.map((c) => (
            <b key={c}>{c}</b>
          ))}
          {g.values.flatMap((v, r) =>
            g.cats.map((_, c) => {
              const id = `${c}:${r}`;
              const gone = g.taken.includes(id);
              return (
                <button key={id} disabled={gone || !choose} className={gone ? "gone" : ""} onClick={() => act("pick", id)}>
                  {gone ? "" : v}
                </button>
              );
            }),
          )}
        </div>
        <Crew view={view} ids={online(view)} now={g.chooser} note={score} />
      </>
    );
  const [c, r] = (g.cell ?? "0:0").split(":").map(Number);
  return (
    <>
      <span className="cat">
        {g.cats[c]} za {g.values[r]}
      </span>
      <h2 className="prompt enter">{g.text}</h2>
      {g.stage === "buzz" && !tv && g.inGame && (
        <button data-quiet className="buzzer" disabled={g.out.includes(me)} onClick={() => (act("buzz"), buzz(40))}>
          {g.out.includes(me) ? "Už ne" : "VÍM!"}
        </button>
      )}
      {g.stage === "answer" && (
        <p className="center">
          Odpovídá {person(view, g.buzzer)?.avatar} <b>{nameOf(view, g.buzzer)}</b>
        </p>
      )}
      {g.options && <Options options={g.options} correct={g.correct} onPick={g.stage === "answer" && g.buzzer === me && !tv ? (i) => act("answer", undefined, i) : undefined} />}
      {g.stage === "reveal" && <Rows view={view} me={me} rows={gained(g)} />}
      <Crew view={view} ids={online(view)} now={g.buzzer} note={score} />
    </>
  );
}

// ---------- Máte padáka ----------

export function WeakestBody({ view, g, me, tv, act }: BodyProps<WeakestView>) {
  const mine = g.turn === me;
  const n = useRef(0);
  useEffect(() => {
    if (g.lastAnswer && n.current) sfx(g.lastAnswer.ok ? "good" : "bad", g.lastAnswer.pid !== me);
    n.current += 1;
  }, [g.lastAnswer, me]);
  useEffect(() => {
    if (mine) buzz(50);
  }, [mine, g.text]);
  const can = !tv && g.alive.includes(me);
  return (
    <>
      {!g.duel && (
        <div className="chain">
          {g.steps.map((s, i) => (
            <span key={s} className={i + 1 === g.chain ? "now" : i < g.chain ? "past" : ""}>
              {s}
            </span>
          ))}
          <b>
            🏦 <CountUp value={g.bank + (g.stage === "play" ? g.roundBank : 0)} />
          </b>
        </div>
      )}
      {g.stage === "play" && (
        <>
          <p className="center bomb-who">{mine ? "Odpovídáš ty!" : `Odpovídá ${person(view, g.turn)?.avatar} ${nameOf(view, g.turn)}`}</p>
          <h2 key={g.text} className="prompt enter">
            {g.text}
          </h2>
          {g.options && <Options key={`o${g.text}`} options={g.options} onPick={mine && can ? (i) => act("answer", undefined, i) : undefined} />}
          {mine && can && !g.duel && g.chain > 0 && (
            <button className="btn wide big-btn bank" onClick={() => act("bank")}>
              BANKA! Uložit {g.steps[g.chain - 1]}
            </button>
          )}
          {g.lastAnswer && (
            <p className="center small muted">
              {nameOf(view, g.lastAnswer.pid)}: {g.lastAnswer.ok ? "správně" : `špatně, bylo to ${g.lastAnswer.right}`}
            </p>
          )}
        </>
      )}
      {g.stage === "vote" && (
        <>
          <Hero icon="🪂" title="Koho vyhodíte?">
            V kole jste uložili {g.roundBank}. Kdo vás brzdil?
          </Hero>
          {can && (
            <div className="ballot">
              {g.alive
                .filter((id) => id !== me)
                .map((id) => (
                  <button key={id} className={g.myVote === id ? "on" : ""} onClick={() => act("vote", id)}>
                    <i>{person(view, id)?.avatar}</i>
                    <b>{nameOf(view, id)}</b>
                  </button>
                ))}
            </div>
          )}
        </>
      )}
      {g.stage === "reveal" && g.outId && (
        <div className="padak">
          <span className="chute">
            <em>🪂</em>
            {person(view, g.outId)?.avatar}
          </span>
          <b>{nameOf(view, g.outId)}, máte padáka!</b>
          {g.votes && !g.duel && <span>{Object.entries(g.votes).filter(([, v]) => v === g.outId).map(([p]) => person(view, p)?.avatar).join(" ")}</span>}
        </div>
      )}
      <Crew view={view} ids={g.alive} now={g.turn} done={g.stage === "vote" ? g.votedIds : []} note={g.duel ? (id) => g.duelScore[id] ?? 0 : undefined} />
    </>
  );
}

// ---------- Souboj týmů ----------

export function FeudBody({ view, g, me, tv, act }: BodyProps<FeudView>) {
  const s = useRef(g.strikes);
  const open = g.board.filter(Boolean).length;
  const o = useRef(open);
  useEffect(() => {
    if (g.strikes > s.current) sfx("bad", g.turn !== me);
    if (open > o.current && g.stage !== "reveal") sfx("good", true);
    s.current = g.strikes;
    o.current = open;
  }, [g.strikes, open, g.stage, g.turn, me]);
  const mySide = g.sides[0].includes(me) ? 0 : g.sides[1].includes(me) ? 1 : -1;
  const can = !tv && (g.stage === "steal" ? mySide === g.side : g.stage === "play" && g.turn === me);
  const team = (i: 0 | 1) => (
    <div className={`side s${i} ${g.side === i && g.stage !== "reveal" ? "on" : ""}`}>
      <b>{i ? "Modří" : "Červení"}</b>
      <strong>
        <CountUp value={g.sideScore[i]} />
      </strong>
      <span>{g.sides[i].map((id) => person(view, id)?.avatar).join(" ")}</span>
    </div>
  );
  return (
    <>
      <div className="sides">
        {team(0)}
        <div className="pot">
          <small>ve hře</small>
          <CountUp value={g.pot} ms={400} />
        </div>
        {team(1)}
      </div>
      <h2 key={g.index} className="prompt enter">
        {g.text}
      </h2>
      <div className="fboard">
        {g.board.map((b, i) => (
          <div key={`${g.index}${i}`} className={b ? `open ${b.by === null ? "late" : ""}` : ""}>
            <i>{i + 1}</i>
            {b && (
              <>
                <b>{b.label}</b>
                <em>{b.points}</em>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="strikes">
        {[0, 1, 2].map((i) => (
          <span key={i} className={i < g.strikes ? "on" : ""}>
            ✕
          </span>
        ))}
      </div>
      {g.stage !== "reveal" && (
        <p className="center">
          {g.stage === "steal" ? (
            <b>{mySide === g.side ? "Poraďte se a ukradněte to jednou odpovědí!" : `${g.side ? "Modří" : "Červení"} můžou krást`}</b>
          ) : can ? (
            <b>Odpovídáš ty!</b>
          ) : (
            <>
              Odpovídá {person(view, g.turn)?.avatar} {nameOf(view, g.turn)}
            </>
          )}
        </p>
      )}
      {can && <Say placeholder="Co je na tabuli?" label="Hádat" max={60} onSend={(t) => act("say", undefined, t)} />}
      {g.last && g.stage !== "reveal" && (
        <p className="center small muted">
          {nameOf(view, g.last.pid)}: „{g.last.text}“ {g.last.ok ? "✅" : "❌"}
        </p>
      )}
    </>
  );
}

// ---------- Kolo štěstí ----------

const SEG = 360 / WHEEL.length;
const WCOL = ["#ff4b3e", "#ffcf3f", "#59c8ff", "#39d98a", "#ff7ad9", "#b78bff"];

function Wheel({ g }: { g: WheelView }) {
  const [rot, setRot] = useState(0);
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (!g.spin || seen.current === g.spin.n) return;
    seen.current = g.spin.n;
    const goal = -(g.spin.seg + 0.5) * SEG;
    setRot((r) => {
      const base = Math.ceil((r - goal) / 360);
      return goal + (base - 6) * 360 < r - 1440 ? goal + (base - 6) * 360 : goal + (base - 7) * 360;
    });
    let i = 0;
    const id = window.setInterval(() => (i++ < 26 ? sfx("tick", true) : window.clearInterval(id)), 130);
    return () => window.clearInterval(id);
  }, [g.spin]);
  const pt = (deg: number, r: number) => `${100 + r * Math.sin((deg * Math.PI) / 180)} ${100 - r * Math.cos((deg * Math.PI) / 180)}`;
  return (
    <div className="wheel">
      <svg viewBox="0 0 200 200" aria-hidden>
        <g style={{ transform: `rotate(${rot}deg)` }} className="wheel-disc">
          {WHEEL.map((v, i) => (
            <g key={i}>
              <path d={`M100 100L${pt(i * SEG, 96)}A96 96 0 01${pt((i + 1) * SEG, 96)}z`} fill={v === 0 ? "#14122e" : v < 0 ? "#fff" : WCOL[i % 6]} stroke="var(--ink)" strokeWidth="2" />
              <text transform={`rotate(${(i + 0.5) * SEG} 100 100) translate(100 23) rotate(90)`} fontSize="13" dominantBaseline="middle" fill={v === 0 ? "#ff6b5e" : "#06050d"} fontFamily="var(--display)">
                {v === 0 ? "💥" : v < 0 ? "⏭" : v}
              </text>
            </g>
          ))}
          <circle cx="100" cy="100" r="17" fill="#ffcf3f" stroke="var(--ink)" strokeWidth="4" />
        </g>
      </svg>
      <i className="wheel-pin" />
    </div>
  );
}

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function WheelBody({ view, g, me, tv, act, conn }: BodyProps<WheelView>) {
  const mine = g.turn === me && !tv;
  const [solving, setSolving] = useState(false);
  useEffect(() => setSolving(false), [g.turn, g.stage]);
  useTicker(g.stage === "letter", 200);
  const spinning = g.stage === "letter" && !!g.spin && conn.now() < g.spin.at + 4000;
  return (
    <>
      <span className="cat">{g.hint}</span>
      <div className="puzzle" key={g.index}>
        {g.puzzle.split(" ").map((w, i) => (
          <span key={i}>
            {[...w].map((ch, k) => (
              <i key={k} className={ch === "_" ? "" : "on"}>
                {ch === "_" ? "" : ch.toUpperCase()}
              </i>
            ))}
          </span>
        ))}
      </div>
      {g.stage !== "reveal" && (
        <>
          <Wheel g={g} />
          <p className="center">
            {g.said && <b>{g.said}. </b>}
            {spinning ? "Točí se…" : g.stage === "letter" ? (g.value === 0 ? "💥 Bankrot!" : g.value < 0 ? "Další hráč" : `Hraje se o ${g.value} za písmeno`) : mine ? "Jsi na řadě" : `Na řadě je ${person(view, g.turn)?.avatar} ${nameOf(view, g.turn)}`}
          </p>
          {mine && g.stage === "spin" && !solving && (
            <div className="duo">
              <button className="btn yes" onClick={() => act("spin")}>
                Roztočit
              </button>
              <button className="btn" onClick={() => setSolving(true)}>
                Znám tajenku
              </button>
            </div>
          )}
          {mine && g.stage === "spin" && solving && <Say placeholder="Celá tajenka" label="Říct" max={80} onSend={(t) => act("solve", undefined, t)} />}
          {mine && g.stage === "letter" && g.value > 0 && !spinning && (
            <div className="abc">
              {ABC.map((l) => (
                <button data-quiet key={l} disabled={g.used.includes(l)} onClick={() => act("letter", undefined, l)}>
                  {l}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {g.stage === "reveal" && <Rows view={view} me={me} rows={gained(g)} />}
      <div className="circle">
        {Object.keys(g.money).map((id) => (
          <Who key={id} view={view} id={id} cls={g.turn === id && g.stage !== "reveal" ? "now" : ""} note={g.money[id]} />
        ))}
      </div>
    </>
  );
}
