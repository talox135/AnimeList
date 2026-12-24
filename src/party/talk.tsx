// Napovídání a chaos: pódium, kreslení, shody, škála, bomba, pozpátku, kontakt.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { BombView, ContactView, DrawView, ReverseView, SameView, ScaleView, StageView, Stroke } from "../../shared/protocol";
import { buzz, earNoise, fx, isHostAudio, sfx } from "../fx";
import { onInk, onTape, useTicker } from "../net";
import { flip, pack, play, stopTape, unpack, useMic } from "../tape";
import { Crew, Hero, Rows, gained, nameOf, person, type BodyProps } from "./kit";

function Say({ placeholder, label, onSend, max = 40, big = false }: { placeholder: string; label: string; onSend: (t: string) => void; max?: number; big?: boolean }) {
  const [t, setT] = useState("");
  return (
    <form
      className={`say ${big ? "big" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!t.trim()) return;
        onSend(t.trim());
        setT("");
      }}
    >
      <input type="text" value={t} maxLength={max} placeholder={placeholder} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" onChange={(e) => setT(e.target.value)} />
      <button className="btn primary" disabled={!t.trim()}>
        {label}
      </button>
    </form>
  );
}
export { Say };

// ---------- Pódium ----------

const INTRO: Record<StageView["kind"], { mine: string; other: string }> = {
  forehead: { mine: "Zvedni telefon displejem k ostatním a polož si ho na čelo. Ptát se nemusíš, oni ti postavu popisují.", other: "Popisujte postavu, ale neříkejte její jméno ani název anime." },
  taboo: { mine: "Popisuj slovo na kartě. Pět zakázaných slov nesmíš říct.", other: "Hádejte nahlas, všichni naráz." },
  password: { mine: "Napovídej vždycky jen jedním slovem. Když nikdo netrefí, dej další.", other: "Po každém slově může kdokoli tipovat nahlas." },
  deaf: { mine: "Nasaď si sluchátka. Po startu ti do nich pustím pořádný rámus a ty odezíráš ze rtů.", other: "Mluvte zřetelně, ale neřvěte. Slyšet vás nemá." },
  five: { mine: "Uvidíš téma a musíš nahlas vysypat pět věcí.", other: "Počítejte s rozhodčím, jestli to platí." },
};
const HELPER: Partial<Record<StageView["kind"], string>> = { taboo: "Hlídač", deaf: "Předčítá", five: "Rozhodčí" };

export function StageBody({ view, g, me, tv, act, conn }: BodyProps<StageView>) {
  const mine = g.role === "performer";
  const p = person(view, g.performer);
  const stop = useRef<(() => void) | null>(null);
  const noisy = g.kind === "deaf" && g.stage === "play" && mine && !view.paused;
  useEffect(() => {
    if (!noisy) return;
    stop.current = earNoise();
    return () => stop.current?.();
  }, [noisy]);
  const no = useRef(g.no);
  useEffect(() => {
    if (g.no !== no.current && g.stage === "play") {
      const l = g.log[g.log.length - 1];
      if (!noisy) sfx(l && !l.ok ? "bad" : "good", !mine && g.role !== "helper");
      if (mine) buzz(40);
    }
    no.current = g.no;
  }, [g.no, g.stage, g.log, mine, noisy, g.role]);
  useTicker(g.stage === "play" && g.kind === "forehead", 200);
  const lift = g.kind === "forehead" && g.stage === "play" && g.deadline !== null ? Math.ceil((g.durationMs - (g.deadline - conn.now())) / 1000) : 9;

  if (g.stage === "ready")
    return (
      <>
        <Hero icon={p?.avatar} mine={mine} title={mine ? "Na řadě jsi ty" : `Na řadě je ${p?.name}`}>
          {mine ? INTRO[g.kind].mine : INTRO[g.kind].other}
        </Hero>
        {g.helper && (
          <p className="center">
            {HELPER[g.kind]}: <b>{g.helper === me ? "ty" : nameOf(view, g.helper)}</b>
          </p>
        )}
        {mine && (
          <button className="btn primary wide big-btn" onClick={() => act("go")}>
            {g.kind === "forehead" ? "Mám ho na čele, start" : "Start"}
          </button>
        )}
      </>
    );

  if (g.stage === "reveal") {
    const ok = g.log.filter((x) => x.ok).length;
    return (
      <>
        <Hero icon={p?.avatar} title={g.kind === "five" ? (g.hits >= 5 ? "Všech pět!" : `${g.hits} z pěti`) : `${p?.name}: ${ok} ${ok === 1 ? "karta" : ok > 1 && ok < 5 ? "karty" : "karet"}`} />
        <div className="cards-log">
          {g.log.map((x, i) => (
            <span key={i} className={x.ok ? "ok" : "no"}>
              {x.word}
              {x.pid && x.ok && ` ${person(view, x.pid)?.avatar ?? ""}`}
            </span>
          ))}
        </div>
        <Rows view={view} me={me} rows={gained(g)} />
      </>
    );
  }

  const c = g.card;
  if (g.kind === "forehead" && mine && !tv)
    return (
      <div className="forehead">
        {lift < 3 ? <b>{Math.max(1, 3 - lift)}</b> : <b>{c?.word}</b>}
        {lift >= 3 && <span>{c?.sub}</span>}
      </div>
    );
  const guessers = view.players.filter((x) => x.role === "player" && x.id !== g.performer && (g.kind !== "taboo" || x.id !== g.helper));
  return (
    <>
      {c ? (
        <div key={g.no} className="gcard">
          {g.kind === "password" && <em>za {g.value}</em>}
          <b>{c.word}</b>
          {c.sub && <span>{c.sub}</span>}
          {c.answer && <span className="gcard-a">{c.answer}</span>}
          {c.bad.length > 0 && (
            <ul>
              {c.bad.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <Hero icon={p?.avatar} title={mine ? "Odezírej!" : g.kind === "deaf" ? `${p?.name} odezírá` : g.kind === "forehead" ? `${p?.name} hádá` : "Hádej nahlas!"}>
          {mine ? "Koukej na předčítače a odpovídej nahlas." : g.kind === "password" ? `Karta je teď za ${g.value}` : `Zatím ${g.hits}`}
        </Hero>
      )}
      {!tv && g.kind === "five" && (
        <div className="five-dots">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} className={i < g.hits ? "on" : ""} />
          ))}
        </div>
      )}
      {!tv && ((g.kind === "forehead" && !mine) || ((g.kind === "deaf" || g.kind === "five") && g.role === "helper")) && (
        <div className="duo">
          <button data-quiet className="btn yes" onClick={() => act("hit", undefined, g.no)}>
            {g.kind === "five" ? "Platí" : g.kind === "deaf" ? "Správně" : "Uhodl"}
          </button>
          {g.kind !== "five" && (
            <button data-quiet className="btn" onClick={() => act("pass", undefined, g.no)}>
              Dál
            </button>
          )}
        </div>
      )}
      {!tv && mine && (g.kind === "taboo" || g.kind === "password") && (
        <>
          <h3>Kdo to uhodl?</h3>
          <div className="ballot">
            {guessers.map((x) => (
              <button data-quiet key={x.id} onClick={() => act("hit", x.id, g.no)}>
                <i>{x.avatar}</i>
                <b>{x.name}</b>
              </button>
            ))}
          </div>
          <div className="duo">
            {g.kind === "password" && (
              <button className="btn" onClick={() => act("clue", undefined, g.no)}>
                Další slovo
              </button>
            )}
            <button className="btn" onClick={() => act("pass", undefined, g.no)}>
              Přeskočit kartu
            </button>
          </div>
        </>
      )}
      {!tv && g.kind === "taboo" && g.role === "helper" && (
        <button data-quiet className="buzzer" onClick={() => act("foul", undefined, g.no)}>
          BZZZ
        </button>
      )}
      {g.kind === "five" && g.role !== "helper" && !tv && !mine && <p className="center muted">Rozhoduje {nameOf(view, g.helper)}</p>}
    </>
  );
}

// ---------- Kreslení ----------

const INK = ["#14122e", "#ff4b3e", "#ffb000", "#22a046", "#2f6fe4", "#9b51e0", "#8a5a2b", "#ffffff"];

function Canvas({ active, conn }: { active: boolean; conn: BodyProps["conn"] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const [c, setC] = useState(0);
  const [w, setW] = useState(10);
  const buf = useRef<number[]>([]);
  const down = useRef(false);
  const fresh = useRef(true);
  const timer = useRef(0);

  const line = (s: Stroke, from = 0) => {
    const cv = ref.current;
    if (!cv) return;
    const x = cv.getContext("2d")!;
    const k = cv.width / 1000;
    x.lineCap = x.lineJoin = "round";
    x.strokeStyle = x.fillStyle = INK[s.c] ?? INK[0];
    x.lineWidth = s.w * k;
    x.beginPath();
    const st = Math.max(0, from - 2);
    x.moveTo(s.p[st] * k, s.p[st + 1] * k);
    if (s.p.length <= 2) x.lineTo(s.p[0] * k + 0.1, s.p[1] * k);
    for (let i = st + 2; i < s.p.length; i += 2) x.lineTo(s.p[i] * k, s.p[i + 1] * k);
    x.stroke();
  };
  const all = () => {
    const cv = ref.current;
    if (!cv) return;
    const x = cv.getContext("2d")!;
    x.fillStyle = "#fffdf6";
    x.fillRect(0, 0, cv.width, cv.height);
    strokes.current.forEach((s) => line(s));
  };

  useEffect(() => {
    const cv = ref.current!;
    const fit = () => {
      const d = Math.min(2, devicePixelRatio || 1);
      const n = Math.round(cv.clientWidth * d);
      if (n && n !== cv.width) {
        cv.width = cv.height = n;
        all();
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    const off = onInk((m) => {
      if (m.all) {
        strokes.current = m.all;
        all();
      } else if (m.s) {
        const last = strokes.current[strokes.current.length - 1];
        if (m.join && last) {
          const at = last.p.length;
          last.p.push(...m.s.p);
          line(last, at);
        } else {
          strokes.current.push(m.s);
          line(m.s);
        }
      }
    });
    conn.send({ t: "ink", op: "all" });
    return () => {
      ro.disconnect();
      off();
      window.clearInterval(timer.current);
    };
    // Plátno se zakládá pro každé kolo znovu (key), jiné závislosti nemá.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = () => {
    if (!buf.current.length) return;
    conn.send({ t: "ink", s: { c, w, p: buf.current } });
    buf.current = [];
  };
  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * 1000)].map((n) => Math.max(0, Math.min(1000, n)));
  };
  const add = (p: number[]) => {
    if (fresh.current) {
      strokes.current.push({ c, w, p: [...p] });
      line(strokes.current[strokes.current.length - 1]);
      fresh.current = false;
    } else {
      const s = strokes.current[strokes.current.length - 1];
      const n = s.p.length;
      s.p.push(...p);
      line(s, n);
    }
    buf.current.push(...p);
  };
  const up = () => {
    if (!down.current) return;
    down.current = false;
    window.clearInterval(timer.current);
    flush();
    conn.send({ t: "ink", end: true });
  };
  return (
    <div className="easel">
      <canvas
        ref={ref}
        className={active ? "on" : ""}
        onPointerDown={(e) => {
          if (!active) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          down.current = true;
          fresh.current = true;
          add(at(e));
          timer.current = window.setInterval(flush, 60);
        }}
        onPointerMove={(e) => down.current && add(at(e))}
        onPointerUp={up}
        onPointerCancel={up}
      />
      {active && (
        <div className="paints">
          {INK.map((x, i) => (
            <button data-quiet key={x} className={c === i ? "on" : ""} style={{ background: x }} aria-label={i === 7 ? "Guma" : `Barva ${i + 1}`} onClick={() => (setC(i), i === 7 && setW(40))}>
              {i === 7 && "🧽"}
            </button>
          ))}
          {[6, 16, 40].map((n) => (
            <button data-quiet key={n} className={`dot ${w === n ? "on" : ""}`} aria-label={`Tloušťka ${n}`} onClick={() => setW(n)}>
              <i style={{ width: 4 + n / 2, height: 4 + n / 2 }} />
            </button>
          ))}
          <button className="dot" aria-label="Zpět" onClick={() => conn.send({ t: "ink", op: "undo" })}>
            ↩
          </button>
          <button className="dot" aria-label="Smazat všechno" onClick={() => conn.send({ t: "ink", op: "clear" })}>
            🗑️
          </button>
        </div>
      )}
    </div>
  );
}

export function DrawBody({ view, g, me, tv, act, conn }: BodyProps<DrawView>) {
  const mine = g.drawer === me;
  const got = g.guessed.includes(me);
  const n = useRef(g.guessed.length);
  useEffect(() => {
    if (g.guessed.length > n.current) sfx("good", !g.guessed.includes(me));
    n.current = g.guessed.length;
  }, [g.guessed, me]);
  useTicker(g.stage === "play", 1000);
  if (g.stage === "pick")
    return (
      <>
        <Hero icon={person(view, g.drawer)?.avatar} mine={mine} title={mine ? "Co nakreslíš?" : `${nameOf(view, g.drawer)} si vybírá`} />
        {g.choices?.map((w, i) => (
          <button key={w} className="btn wide big-btn" onClick={() => act("pick", i)}>
            {w}
          </button>
        ))}
      </>
    );
  return (
    <div className={`draw-stage ${tv ? "on-tv" : ""}`}>
      <div className="mask">
        {g.word ?? g.mask}
        {g.stage === "play" && !mine && <small>{g.mask.replace(/[^\p{L}\p{N}_]/gu, "").length} písmen</small>}
      </div>
      <Canvas key={g.index} active={mine && g.stage === "play" && !view.paused} conn={conn} />
      <div className="draw-side">
        {g.stage === "play" && !mine && !tv && g.inGame && (got ? <div className="result win">Máš to! Nic neprozrazuj.</div> : <Say placeholder="Co to je?" label="Tip" onSend={(t) => act("guess", undefined, t)} />)}
        {g.stage === "reveal" ? (
          <Rows view={view} me={me} rows={gained(g)} />
        ) : (
          <div className="chat">
            {g.guessed.map((id) => (
              <span key={id} className="ok">
                {person(view, id)?.avatar} {nameOf(view, id)} to má
              </span>
            ))}
            {g.chat.slice(-6).map((x, i) => (
              <span key={`${x.text}${i}`}>
                {person(view, x.pid)?.avatar} {x.text}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Dvě duše ----------

export function SameBody({ view, g, tv, act }: BodyProps<SameView>) {
  const same = g.mode === "same";
  return (
    <>
      <div key={g.index} className={`mode-flag ${same ? "same" : "diff"}`}>
        {same ? "Napište to samé!" : "Každý něco jiného!"}
      </div>
      <h2 className="prompt enter">{g.topic}</h2>
      {g.stage === "play" && !tv && g.inGame && (g.mine ? <div className="my-answer center"><b>{g.mine}</b></div> : <Say placeholder="Tvoje odpověď" label="Poslat" onSend={(t) => act("say", undefined, t)} />)}
      {g.stage === "play" && <Crew view={view} ids={view.players.filter((p) => p.role === "player" && p.connected).map((p) => p.id)} done={g.doneIds} />}
      {g.groups && (
        <div className="groups">
          {g.groups.map((x, i) => (
            <div key={x.label} className={x.points ? "hit" : ""} style={{ animationDelay: `${i * 0.18}s` }}>
              <b>{x.label}</b>
              <span>{x.pids.map((id) => person(view, id)?.avatar).join(" ")}</span>
              <em>{x.points ? `+${x.points}` : "0"}</em>
            </div>
          ))}
          {!g.groups.length && <p className="center muted">Nikdo nic nenapsal.</p>}
        </div>
      )}
    </>
  );
}

// ---------- Na stejné vlně ----------

function Dial({ g, value, onPick }: { g: ScaleView; value: number | null; onPick?: (n: number) => void }) {
  return (
    <div className="dial">
      <div className="dial-row">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} disabled={!onPick} className={`${value === n ? "on" : ""} ${g.target === n ? "goal" : ""}`} style={{ ["--h" as string]: `${200 - n * 20}` }} onClick={() => onPick?.(n)}>
            {n}
          </button>
        ))}
      </div>
      <div className="dial-ends">
        <span>{g.low}</span>
        <span>{g.high}</span>
      </div>
    </div>
  );
}

export function ScaleBody({ view, g, me, tv, act }: BodyProps<ScaleView>) {
  const mine = g.speaker === me;
  const sp = person(view, g.speaker);
  return (
    <>
      {g.stage === "clue" && (
        <>
          <Hero icon={sp?.avatar} mine={mine} title={mine ? `Tvoje číslo je ${g.target}` : `${sp?.name} vymýšlí nápovědu`}>
            {mine ? "Vymysli postavu nebo anime, které na škále sedí přesně sem." : "Na téhle škále se bude hádat:"}
          </Hero>
          <Dial g={g} value={null} />
          {mine && (
            <>
              <Say placeholder="Postava nebo anime" label="Napovědět" onSend={(t) => act("clue", undefined, t)} />
              <button className="link" onClick={() => act("clue")}>
                Řeknu to radši nahlas
              </button>
            </>
          )}
        </>
      )}
      {g.stage !== "clue" && (
        <>
          <Hero icon={sp?.avatar} title={g.clue ?? "Poslouchejte nápovědu"}>
            {g.stage === "play" ? (mine ? "Teď mlč a tvař se neutrálně." : "Domluvte se nahlas, tipuje ale každý za sebe.") : `Správně bylo ${g.target}`}
          </Hero>
          <Dial g={g} value={g.mine} onPick={g.stage === "play" && !mine && !tv && g.inGame ? (n) => act("guess", undefined, n) : undefined} />
        </>
      )}
      {g.stage === "play" && <Crew view={view} ids={view.players.filter((p) => p.role === "player" && p.connected && p.id !== g.speaker).map((p) => p.id)} done={g.doneIds} />}
      {g.stage === "reveal" && g.guesses && (
        <Rows view={view} me={me} rows={gained(g).map((r) => ({ ...r, note: g.guesses![r.id] ? `tip ${g.guesses![r.id]}` : r.id === g.speaker ? "nápověda" : undefined }))} />
      )}
    </>
  );
}

// ---------- Bomba ----------

export function BombBody({ view, g, me, tv, act }: BodyProps<BombView>) {
  const mine = g.holder === me;
  const live = g.stage === "play" && !view.paused;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => sfx("tick", !mine), 520);
    return () => window.clearInterval(id);
  }, [live, mine]);
  const stage = useRef(g.stage);
  useEffect(() => {
    if (stage.current === "play" && g.stage === "reveal") {
      sfx("boom");
      fx({ t: "shake" });
      fx({ t: "impact", jp: "バーン！", text: `Bouchla ${nameOf(view, g.holder)}`, tone: "bad" });
      buzz(mine ? [200, 80, 300] : 80);
    }
    stage.current = g.stage;
  }, [g.stage, g.holder, mine, view]);
  useEffect(() => {
    if (mine && g.stage === "play") buzz(60);
  }, [mine, g.stage]);
  return (
    <>
      <h2 key={g.index} className="prompt enter bomb-topic">
        {g.topic}
      </h2>
      <div className={`bomb ${g.stage === "reveal" ? "gone" : ""}`} key={`${g.holder}${g.stage}`}>
        <svg viewBox="0 0 200 200" aria-hidden>
          <path d="M118 52q14-30 44-22" fill="none" stroke="#c98a4c" strokeWidth="8" />
          <circle cx="164" cy="30" r="12" className="bomb-spark" />
          <rect x="96" y="44" width="36" height="24" rx="5" transform="rotate(24 114 56)" fill="#6d6a8a" stroke="var(--ink)" strokeWidth="5" />
          <circle cx="96" cy="118" r="62" fill="#2b2840" stroke="var(--ink)" strokeWidth="5" />
          <path d="M56 96q10-22 32-26" stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" />
        </svg>
        <span>{person(view, g.holder)?.avatar}</span>
      </div>
      {g.stage === "play" && (
        <>
          <p className="center bomb-who">{mine ? "Máš ji ty! Řekni odpověď nahlas a pryč s ní" : `Drží ji ${nameOf(view, g.holder)}`}</p>
          {mine && !tv && (
            <button data-quiet className="buzzer green" onClick={() => act("pass")}>
              Podat dál
            </button>
          )}
          {!mine && !tv && g.lastPasser && g.lastPasser !== me && g.inGame && (
            <button className="btn wide" disabled={g.blame.includes(me)} onClick={() => act("blame")}>
              To neplatí! {nameOf(view, g.lastPasser)} ať to řekne znovu ({g.blame.length}/{g.blameNeed})
            </button>
          )}
        </>
      )}
      {g.stage === "reveal" && (
        <div className="result lose">
          {nameOf(view, g.holder)} {g.lives[g.holder ?? ""] ? "přichází o život" : "vypadává"}
        </div>
      )}
      <Crew view={view} ids={g.order} now={g.stage === "play" ? g.holder : null} note={(id) => (g.lives[id] ? "❤️".repeat(g.lives[id]) : "💀")} />
    </>
  );
}

// ---------- Pozpátku ----------

export function ReverseBody({ view, g, me, tv, act, conn }: BodyProps<ReverseView>) {
  const mine = g.performer === me;
  const mic = useMic();
  const [model, setModel] = useState<Float32Array | null>(null); // hláška pozpátku
  const [copy, setCopy] = useState<Float32Array | null>(null); // moje napodobenina otočená zpátky
  const [tape, setTape] = useState<Float32Array | null>(null); // co přišlo ze serveru, slyší to všichni stejně
  const [sound, setSound] = useState<"idle" | "on" | "blocked">("idle");
  const { index, stage, playAt } = g;

  useEffect(() => {
    setModel(null);
    setCopy(null);
    setTape(null);
    setSound("idle");
    return stopTape;
  }, [index]);
  useEffect(() => onTape((m) => m.n === index && setTape(unpack(m.d))), [index]);
  // Kdo se připojil později nebo obnovil stránku, řekne si o nahrávku sám.
  const missing = g.tape && !tape;
  useEffect(() => {
    if (!missing) return;
    const id = window.setInterval(() => conn.send({ t: "tape" }), 1500);
    return () => window.clearInterval(id);
  }, [missing, conn.send]);

  const listen = async (s: Float32Array) => setSound((await play(s, () => setSound("idle"))) ? "on" : "blocked");
  const auto = g.everyone || tv || isHostAudio();
  useEffect(() => {
    if (!tape || !playAt || stage !== "play" || !auto) return;
    const wait = playAt - conn.now();
    if (wait < -4000) return; // dávno odehráno, kdo přišel pozdě, má tlačítko
    const id = window.setTimeout(() => void listen(tape), Math.max(0, wait));
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tape, playAt, stage, auto]);

  const recBtn = (label: string, done: (s: Float32Array) => void) => (
    <button data-quiet className={`btn wide big-btn ${mic.state === "rec" ? "recording" : "primary"}`} disabled={mic.state === "busy" || mic.state === "wait"} onClick={() => (mic.state === "rec" ? mic.stop() : void mic.start(done))}>
      {mic.state === "rec" ? "⏹ Hotovo" : mic.state === "wait" ? "Povol mikrofon…" : label}
    </button>
  );
  return (
    <>
      {stage === "record" && !mine && (
        <Hero icon={person(view, g.performer)?.avatar} title={`${nameOf(view, g.performer)} trénuje řeč pozpátku`}>
          Za chvíli se vám nahrávka sama pustí. Zapněte si zvuk.
        </Hero>
      )}
      {stage === "record" && mine && (
        <>
          <div className="gcard">
            <span>Tvoje hláška (neříkej ji ostatním)</span>
            <b>{g.phrase}</b>
          </div>
          <ol className="steps">
            <li className={model ? "done" : "now"}>
              <span>Potichu ji nahraj normálně</span>
              {!model && recBtn("🎙️ Nahrát hlášku", (s) => setModel(flip(s)))}
            </li>
            <li className={!model ? "" : copy ? "done" : "now"}>
              <span>Poslechni si ji pozpátku a napodob, co slyšíš</span>
              {model && (
                <>
                  <button data-quiet className="btn wide" disabled={mic.state === "rec"} onClick={() => void listen(model)}>
                    🔁 Pustit pozpátku
                  </button>
                  {recBtn(copy ? "🎙️ Zkusit znovu" : "🎙️ Nahrát napodobeninu", (s) => setCopy(flip(s)))}
                </>
              )}
            </li>
            <li className={copy ? "now" : ""}>
              <span>Poslechni si výsledek a pošli ho ostatním</span>
              {copy && (
                <>
                  <button data-quiet className="btn wide" disabled={mic.state === "rec"} onClick={() => void listen(copy)}>
                    👂 Poslechnout jen sobě
                  </button>
                  <button
                    data-quiet
                    className="btn primary wide big-btn"
                    disabled={mic.state !== "idle"}
                    onClick={() => {
                      stopTape();
                      conn.send({ t: "tape", d: pack(copy) });
                      act("ready");
                    }}
                  >
                    🔊 Přehrát všem
                  </button>
                </>
              )}
            </li>
          </ol>
          {mic.error && (
            <div className="banner">
              {mic.error.text}
              {mic.error.noMic && (
                <button className="btn small" onClick={() => act("ready")}>
                  Řeknu to nahlas
                </button>
              )}
            </div>
          )}
        </>
      )}
      {stage !== "record" && (
        <>
          <Hero icon={person(view, g.performer)?.avatar} title={stage === "reveal" ? (g.phrase ?? "") : "Co to mělo být?"}>
            {stage === "play" && !g.tape && `${nameOf(view, g.performer)} to říká nahlas, poslouchejte.`}
          </Hero>
          {g.tape && !tv && (
            <button data-quiet className={`btn wide big-btn ${sound === "blocked" ? "recording" : "primary"}`} disabled={!tape} onClick={() => tape && void listen(tape)}>
              {!tape ? "Stahuju nahrávku…" : sound === "on" ? "🔊 Hraje…" : sound === "blocked" ? "🔇 Klepni a poslechni si to" : "🔊 Poslechnout znovu"}
            </button>
          )}
          {g.tape && stage === "play" && !tv && (mine || view.me?.isMaster) && (
            <button data-quiet className="btn wide" onClick={() => act("replay")}>
              📢 Pustit znovu všem naráz
            </button>
          )}
          {tv && g.tape && <p className="center">{sound === "blocked" ? "Klikni kamkoli, ať může hrát zvuk" : sound === "on" ? "🔊 Poslouchejte!" : "Nahrávku máte i v telefonu"}</p>}
          {g.options && stage === "play" && (
            <div className="guess-list">
              {g.options.map((o) => (
                <button key={o} className={`btn wide ${g.mine === o ? "on" : ""}`} disabled={mine || tv || !g.inGame} onClick={() => act("answer", undefined, o)}>
                  {o}
                </button>
              ))}
            </div>
          )}
          {g.blanks && (
            <p className="blanks" aria-label={`Slov: ${g.blanks.length}`}>
              {g.blanks.map((n, i) => (
                <span key={i}>{"_".repeat(n)}</span>
              ))}
            </p>
          )}
          {g.writing && stage === "play" && !mine && !tv && g.inGame && !g.mine && (
            <>
              <Say key={index} placeholder="Co to bylo?" label="Zkusit" max={60} onSend={(t) => act("answer", undefined, t)} />
              <button className="link" onClick={() => act("answer", "giveup", "")}>
                Vzdávám to
              </button>
            </>
          )}
          {g.writing && stage === "play" && g.mine && <p className="center"><b>{g.mine === "Vzdáno" ? "Čeká se na ostatní" : `🎉 Máš to: ${g.mine}`}</b></p>}
          {stage === "play" && <Crew view={view} ids={view.players.filter((p) => p.role === "player" && p.connected && p.id !== g.performer).map((p) => p.id)} done={g.doneIds} />}
          {g.answers && <Rows view={view} me={me} rows={Object.entries({ ...g.tries, ...g.answers }).map(([id, a]) => ({ id, note: a, icon: a === g.phrase ? "✅" : "❌", pts: g.lastPoints?.[id] ?? 0 }))} />}
          {stage === "reveal" && !Object.keys({ ...g.tries, ...g.answers }).length && <p className="center muted">Nikdo netipoval.</p>}
        </>
      )}
    </>
  );
}

// ---------- Kontakt ----------

export function ContactBody({ view, g, me, tv, act, conn }: BodyProps<ContactView>) {
  const think = g.thinker === me;
  const c = g.clue;
  useTicker(!!c?.at, 200);
  const at = c?.at ?? null;
  const count = at ? Math.max(1, Math.ceil((at - conn.now()) / 1000)) : 0;
  useEffect(() => {
    if (count) sfx("tick");
  }, [count]);
  const word = [...(g.word ?? g.prefix.padEnd(g.length, "_"))];
  return (
    <>
      <div className="letters">
        {word.map((ch, i) => (
          <i key={i} className={i < [...g.prefix].length ? "on" : g.word ? "soon" : ""}>
            {ch === "_" ? "" : ch}
          </i>
        ))}
      </div>
      <p className="center">
        {g.stage === "reveal" ? `Slovo bylo ${g.word}` : think ? "Tohle slovo střežíš. Ostatní ho nesmí odkrýt." : `Slovo střeží ${nameOf(view, g.thinker)}. Zatím víte „${g.prefix}…“`}
      </p>
      {g.stage === "reveal" && <Rows view={view} me={me} rows={gained(g)} />}
      {g.stage === "play" && at && (
        <div className="countdown-big" key={count}>
          {count}
          <small>Oba nahlas naráz!</small>
        </div>
      )}
      {g.stage === "play" && !at && (
        <>
          {!c && !think && g.inGame && !tv && (
            <div className="card">
              <h3>Vymysli slovo na „{g.prefix}…“ a nahlas ho naznač</h3>
              <Say placeholder={`Slovo na ${g.prefix}…`} label="Mám ho" onSend={(t) => act("clue", undefined, t)} />
              <span className="muted small">Slovo vidíš jen ty. Nahlas řekni třeba: „Je to ostré a má to samuraj.“</span>
            </div>
          )}
          {!c && (think || tv) && <Hero icon="🤫" title="Čeká se na nápovědu" />}
          {c && (
            <>
              <Hero icon={person(view, c.by)?.avatar} mine={c.by === me} title={c.by === me ? `Naznačuj „${c.word}“` : `${nameOf(view, c.by)} napovídá`}>
                {think ? "Prokoukni to dřív než ostatní!" : c.by === me ? "Musí tě pochopit někdo jiný než myslitel." : "Víš, co myslí? Napiš to a dej Kontakt."}
              </Hero>
              {!tv && think && <Say placeholder="Myslíš tím…" label="Vím to!" onSend={(t) => act("break", undefined, t)} />}
              {!tv && !think && c.by !== me && g.inGame && <Say placeholder={`Slovo na ${g.prefix}…`} label="Kontakt!" onSend={(t) => act("contact", undefined, t)} />}
              {c.by === me && (
                <button className="link" onClick={() => act("cancel")}>
                  Zkusím jiné slovo
                </button>
              )}
            </>
          )}
        </>
      )}
      <div className="chat">
        {g.log.map((l, i) => (
          <span key={`${l.text}${i}`} className={l.good ? "ok" : ""}>
            {l.text}
          </span>
        ))}
      </div>
    </>
  );
}

