import { useState } from "react";
import { DEFAULT_ANIMEDLE, DEFAULT_EMOJI, DEFAULT_REVEAL, type RevealSettings, DEFAULT_OPENING, DEFAULT_WHOAMI, type AnimedleSettings, type EmojiSettings, type OpeningSettings, type RoomView, type TeamSize, type Tier, type WhoAmISettings } from "../../shared/protocol";
import { useAnimeIndex } from "../animeIndex";
import type { RoomConn } from "../net";
import { Card, PlayerChip, Podium, Qr } from "../components/ui";

type Tab = "game" | "teams" | "people" | "evening";

const UPCOMING = [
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
        <MyListPicker view={view} conn={conn} />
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

type GameId = "opening" | "whoami" | "animedle" | "krillion" | "emoji" | "reveal" | "quiz";

function GamePicker({ conn }: { conn: RoomConn }) {
  const [open, setOpen] = useState<GameId>("opening");
  return (
    <div className="games">
      <GameCard id="opening" open={open} setOpen={setOpen} icon="🎵" name="Poznej opening" desc="Hraje ukázka, hádáte anime. 4 možnosti nebo psaní, bonusová sázka na písničku.">
        <OpeningSettingsForm conn={conn} />
      </GameCard>
      <GameCard id="whoami" open={open} setOpen={setOpen} icon="🧠" name="Kdo jsem?" desc="Hádáš postavu, kterou vidí jen ostatní. Horká židle nebo všichni najednou.">
        <WhoAmISettingsForm conn={conn} />
      </GameCard>
      <GameCard id="animedle" open={open} setOpen={setOpen} icon="🔍" name="Animedle" desc="Hádáte tajné anime. Každý tip ukáže, jestli je hledané novější, lepší, delší… jako Wordle.">
        <AnimedleSettingsForm conn={conn} />
      </GameCard>
      <GameCard id="krillion" open={open} setOpen={setOpen} icon="🦐" name="Anime Krillion" desc="Zadání typu „anime od studia MAPPA“. Platí cokoli správného, ale čím vzácnější, tím víc bodů.">
        <KrillionSettingsForm conn={conn} />
      </GameCard>
      <GameCard id="emoji" open={open} setOpen={setOpen} icon="😀" name="Emoji kvíz" desc="Poznej anime podle 3–5 emoji. Buď naše sady, nebo emoji vymýšlíte vy sami.">
        <EmojiSettingsForm conn={conn} />
      </GameCard>
      <GameCard id="reveal" open={open} setOpen={setOpen} icon="🖼️" name="Odhalovačka" desc="Obal anime nebo postava se pomalu odkrývá z pixelů, detailu nebo dílků. Kdo pozná dřív, bere víc.">
        <RevealSettingsForm conn={conn} />
      </GameCard>
      <GameCard id="quiz" open={open} setOpen={setOpen} icon="❓" name="Zkušební kvíz" desc="Pár anime otázek se 4 možnostmi. Na otestování, že všechno funguje.">
        <QuizSettingsForm conn={conn} />
      </GameCard>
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

function GameCard(props: {
  id: GameId;
  open: GameId;
  setOpen: (id: GameId) => void;
  icon: string;
  name: string;
  desc: string;
  children: React.ReactNode;
}) {
  const isOpen = props.open === props.id;
  return (
    <div className={`game-card ${isOpen ? "active" : "collapsed"}`}>
      <button className="game-head game-toggle" onClick={() => props.setOpen(props.id)} aria-expanded={isOpen}>
        <span className="game-icon">{props.icon}</span>
        <span className="game-text">
          <b>{props.name}</b>
          <span className="muted small">{props.desc}</span>
        </span>
      </button>
      {isOpen && props.children}
    </div>
  );
}

function Pills<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="pill-row">
      {options.map((o) => (
        <button key={String(o.v)} className={`pill ${value === o.v ? "on" : ""}`} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const OPENING_KEY = "as:opening-settings";

function loadOpeningSettings(): OpeningSettings {
  try {
    const raw = localStorage.getItem(OPENING_KEY);
    if (raw) return { ...DEFAULT_OPENING, ...JSON.parse(raw) };
  } catch {
    /* nic */
  }
  return DEFAULT_OPENING;
}

function OpeningSettingsForm({ conn }: { conn: RoomConn }) {
  const index = useAnimeIndex();
  const [st, setSt] = useState<OpeningSettings>(loadOpeningSettings);
  const set = <K extends keyof OpeningSettings>(k: K, v: OpeningSettings[K]) => {
    const next = { ...st, [k]: v };
    setSt(next);
    try {
      localStorage.setItem(OPENING_KEY, JSON.stringify(next));
    } catch {
      /* nic */
    }
  };
  const typesKey = st.types.length === 2 ? "both" : st.types[0];
  const countFor = (tier: Tier) =>
    index?.anime.filter((a) => a.tier === tier && ((st.types.includes("OP") && a.op > 0) || (st.types.includes("ED") && a.ed > 0))).length ?? 0;
  const pool = st.tiers.reduce((sum, t) => sum + countFor(t), 0);
  const tiers: { v: Tier; label: string }[] = [
    { v: "known", label: "Známé" },
    { v: "mid", label: "Střední" },
    { v: "niche", label: "Niche" },
  ];

  return (
    <div className="settings">
      <div className="setting">
        Obtížnost
        <div className="pill-row">
          {tiers.map((t) => {
            const on = st.tiers.includes(t.v);
            return (
              <button
                key={t.v}
                className={`pill ${on ? "on" : ""}`}
                onClick={() => {
                  const next = on ? st.tiers.filter((x) => x !== t.v) : [...st.tiers, t.v];
                  if (next.length) set("tiers", next);
                }}
              >
                {t.label} <span className="pill-count">{index ? countFor(t.v) : "…"}</span>
              </button>
            );
          })}
        </div>
        <span className="muted small">Známé viděli 4 a víc z vás, střední 2–3, niche jen jeden.</span>
      </div>
      <div className="setting">
        Co se hraje
        <Pills
          value={typesKey}
          options={[
            { v: "OP", label: "Openingy" },
            { v: "ED", label: "Endingy" },
            { v: "both", label: "Obojí" },
          ]}
          onChange={(v) => set("types", v === "both" ? ["OP", "ED"] : [v as "OP" | "ED"])}
        />
      </div>
      <div className="setting">
        Jak se odpovídá
        <Pills
          value={st.answer}
          options={[
            { v: "mix", label: "Střídání" },
            { v: "choice", label: "4 možnosti" },
            { v: "typing", label: "Psaní" },
          ]}
          onChange={(v) => set("answer", v)}
        />
      </div>
      <label className="row">
        Počet kol: <b>{Math.min(st.rounds, pool || st.rounds)}</b>
        <input type="range" min={3} max={20} value={st.rounds} onChange={(e) => set("rounds", Number(e.target.value))} />
      </label>
      <div className="setting">
        Čas na odpověď
        <Pills
          value={st.seconds}
          options={[15, 20, 25, 30].map((n) => ({ v: n, label: `${n} s` }))}
          onChange={(v) => set("seconds", v)}
        />
      </div>
      <div className="setting">
        Ukázka hraje
        <Pills
          value={st.start}
          options={[
            { v: "begin", label: "Od začátku" },
            { v: "random", label: "Z náhodného místa" },
          ]}
          onChange={(v) => set("start", v)}
        />
      </div>
      <div className="setting">
        Sázka na název písničky
        <Pills
          value={st.bonus}
          options={[
            { v: "known", label: "Jen u známých" },
            { v: "all", label: "Vždycky" },
            { v: "off", label: "Vypnout" },
          ]}
          onChange={(v) => set("bonus", v)}
        />
      </div>
      <div className="setting">
        Kde hraje zvuk
        <Pills
          value={st.audio}
          options={[
            { v: "host", label: "TV, jinak tvůj mobil" },
            { v: "all", label: "Všechny mobily" },
          ]}
          onChange={(v) => set("audio", v)}
        />
      </div>
      <button
        className="btn primary wide"
        disabled={index !== null && pool === 0}
        onClick={() => conn.send({ t: "game.start", settings: { game: "opening", opening: st } })}
      >
        ▶ Spustit ({index ? `${Math.min(st.rounds, pool)} kol z ${pool} anime` : "…"})
      </button>
    </div>
  );
}

function KrillionSettingsForm({ conn }: { conn: RoomConn }) {
  const [prompts, setPrompts] = useState(7);
  const [seconds, setSeconds] = useState(25);
  return (
    <div className="settings">
      <div className="k-tiers-info">
        <span className="k-tier t0">🦐 Plankton 100</span>
        <span className="k-tier t1">🐟 Hejno 300</span>
        <span className="k-tier t2">🐠 Vzácné 600</span>
        <span className="k-tier t3">🦑 Hlubina 850</span>
        <span className="k-tier t4">🐋 Jeden z krillionu 1000</span>
      </div>
      <span className="muted small">Stejná odpověď od víc týmů = všem o stupeň méně. Anime mimo naši databázi schvaluješ ty (✔ = hlubina).</span>
      <div className="setting">
        Počet zadání
        <Pills value={prompts} options={[5, 7, 10].map((n) => ({ v: n, label: `${n}` }))} onChange={setPrompts} />
      </div>
      <div className="setting">
        Čas na odpověď
        <Pills value={seconds} options={[20, 25, 35, 45].map((n) => ({ v: n, label: `${n} s` }))} onChange={setSeconds} />
      </div>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "krillion", krillion: { prompts, seconds } } })}>
        ▶ Spustit
      </button>
    </div>
  );
}

const REVEAL_KEY = "as:reveal-settings";

function RevealSettingsForm({ conn }: { conn: RoomConn }) {
  const [st, setSt] = useState<RevealSettings>(() => {
    try {
      const raw = localStorage.getItem(REVEAL_KEY);
      if (raw) return { ...DEFAULT_REVEAL, ...JSON.parse(raw) };
    } catch {
      /* nic */
    }
    return DEFAULT_REVEAL;
  });
  const set = <K extends keyof RevealSettings>(k: K, v: RevealSettings[K]) => {
    const next = { ...st, [k]: v };
    setSt(next);
    try {
      localStorage.setItem(REVEAL_KEY, JSON.stringify(next));
    } catch {
      /* nic */
    }
  };
  const tiers: { v: Tier; label: string }[] = [
    { v: "known", label: "Známé" },
    { v: "mid", label: "Střední" },
    { v: "niche", label: "Niche" },
  ];
  return (
    <div className="settings">
      <div className="setting">
        Co se odkrývá
        <Pills
          value={st.source}
          options={[
            { v: "cover", label: "🖼️ Obal anime" },
            { v: "character", label: "👤 Postava" },
            { v: "mix", label: "🔀 Střídání" },
          ]}
          onChange={(v) => set("source", v)}
        />
        <span className="muted small">U postavy se hádá, z jakého je anime.</span>
      </div>
      <div className="setting">
        Efekt
        <Pills
          value={st.effect}
          options={[
            { v: "pixel", label: "🟪 Pixely" },
            { v: "zoom", label: "🔍 Přiblížení" },
            { v: "tiles", label: "🧩 Dílky" },
            { v: "mix", label: "🔀 Mix" },
          ]}
          onChange={(v) => set("effect", v)}
        />
      </div>
      <div className="setting">
        Z jakých anime
        <div className="pill-row">
          {tiers.map((t) => {
            const on = st.tiers.includes(t.v);
            return (
              <button
                key={t.v}
                className={`pill ${on ? "on" : ""}`}
                onClick={() => {
                  const next = on ? st.tiers.filter((x) => x !== t.v) : [...st.tiers, t.v];
                  if (next.length) set("tiers", next);
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="setting">
        Počet obrázků
        <Pills value={st.rounds} options={[5, 10, 15].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("rounds", v)} />
      </div>
      <div className="setting">
        Čas na obrázek
        <Pills value={st.seconds} options={[20, 30, 45].map((n) => ({ v: n, label: `${n} s` }))} onChange={(v) => set("seconds", v)} />
      </div>
      <span className="muted small">Obrázek je celý vidět chvíli před koncem. Body klesají z 1000 na 200, každý tým má 3 pokusy.</span>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "reveal", reveal: st } })}>
        ▶ Spustit
      </button>
    </div>
  );
}

const EMOJI_KEY = "as:emoji-settings";

function EmojiSettingsForm({ conn }: { conn: RoomConn }) {
  const [st, setSt] = useState<EmojiSettings>(() => {
    try {
      const raw = localStorage.getItem(EMOJI_KEY);
      if (raw) return { ...DEFAULT_EMOJI, ...JSON.parse(raw) };
    } catch {
      /* nic */
    }
    return DEFAULT_EMOJI;
  });
  const set = <K extends keyof EmojiSettings>(k: K, v: EmojiSettings[K]) => {
    const next = { ...st, [k]: v };
    setSt(next);
    try {
      localStorage.setItem(EMOJI_KEY, JSON.stringify(next));
    } catch {
      /* nic */
    }
  };
  const tiers: { v: Tier; label: string }[] = [
    { v: "known", label: "Známé" },
    { v: "mid", label: "Střední" },
    { v: "niche", label: "Niche" },
  ];
  return (
    <div className="settings">
      <div className="setting">
        Kdo dělá emoji
        <Pills
          value={st.mode}
          options={[
            { v: "ours", label: "😀 Naše sady" },
            { v: "players", label: "✏️ Vymýšlíte vy" },
            { v: "mix", label: "🔀 Střídání" },
          ]}
          onChange={(v) => set("mode", v)}
        />
        <span className="muted small">
          {st.mode === "ours"
            ? "Nejdřív 3 emoji, postupně přibudou další dvě. Čím dřív uhodnete, tím víc bodů."
            : st.mode === "players"
              ? "Týmy se střídají: jeden dostane anime a poskládá 3–5 emoji, ostatní hádají. Autor bere 150 za každý tým, který uhodne."
              : "Střídá se naše sada a emoji od vás."}
        </span>
      </div>
      <div className="setting">
        Z jakých anime
        <div className="pill-row">
          {tiers.map((t) => {
            const on = st.tiers.includes(t.v);
            return (
              <button
                key={t.v}
                className={`pill ${on ? "on" : ""}`}
                onClick={() => {
                  const next = on ? st.tiers.filter((x) => x !== t.v) : [...st.tiers, t.v];
                  if (next.length) set("tiers", next);
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="setting">
        Počet kol
        <Pills value={st.rounds} options={[5, 10, 15].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("rounds", v)} />
      </div>
      <div className="setting">
        Čas na hádání
        <Pills value={st.seconds} options={[20, 30, 45].map((n) => ({ v: n, label: `${n} s` }))} onChange={(v) => set("seconds", v)} />
      </div>
      {st.mode !== "ours" && (
        <div className="setting">
          Čas na vymyšlení
          <Pills value={st.composeSeconds} options={[45, 60, 90].map((n) => ({ v: n, label: `${n} s` }))} onChange={(v) => set("composeSeconds", v)} />
        </div>
      )}
      <span className="muted small">Každý tým má na kolo 3 pokusy. Uznává se i jiná řada stejného anime.</span>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "emoji", emoji: st } })}>
        ▶ Spustit
      </button>
    </div>
  );
}

const ANIMEDLE_KEY = "as:animedle-settings";

function AnimedleSettingsForm({ conn }: { conn: RoomConn }) {
  const [st, setSt] = useState<AnimedleSettings>(() => {
    try {
      const raw = localStorage.getItem(ANIMEDLE_KEY);
      if (raw) return { ...DEFAULT_ANIMEDLE, ...JSON.parse(raw) };
    } catch {
      /* nic */
    }
    return DEFAULT_ANIMEDLE;
  });
  const set = <K extends keyof AnimedleSettings>(k: K, v: AnimedleSettings[K]) => {
    const next = { ...st, [k]: v };
    setSt(next);
    try {
      localStorage.setItem(ANIMEDLE_KEY, JSON.stringify(next));
    } catch {
      /* nic */
    }
  };
  const tiers: { v: Tier; label: string }[] = [
    { v: "known", label: "Známé" },
    { v: "mid", label: "Střední" },
    { v: "niche", label: "Niche" },
  ];
  return (
    <div className="settings">
      <div className="setting">
        Režim
        <Pills
          value={st.mode}
          options={[
            { v: "race", label: "🏁 Závod" },
            { v: "coop", label: "🤝 Společně" },
          ]}
          onChange={(v) => set("mode", v)}
        />
        <span className="muted small">
          {st.mode === "race"
            ? "Každý tým tipuje sám. Méně tipů = víc bodů, první uhodnutí bonus."
            : "Jedna společná tabulka tipů (hodí se na TV). Kdo trefí, má nejvíc bodů, ostatní taky něco."}
        </span>
      </div>
      <div className="setting">
        Z jakých anime
        <div className="pill-row">
          {tiers.map((t) => {
            const on = st.tiers.includes(t.v);
            return (
              <button
                key={t.v}
                className={`pill ${on ? "on" : ""}`}
                onClick={() => {
                  const next = on ? st.tiers.filter((x) => x !== t.v) : [...st.tiers, t.v];
                  if (next.length) set("tiers", next);
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="setting">
        Počet kol
        <Pills value={st.rounds} options={[1, 3, 5].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("rounds", v)} />
      </div>
      <div className="setting">
        Čas na kolo
        <Pills value={st.seconds} options={[180, 300, 420, 600].map((n) => ({ v: n, label: `${n / 60} min` }))} onChange={(v) => set("seconds", v)} />
      </div>
      <div className="setting">
        Maximum tipů
        <Pills value={st.maxGuesses} options={[8, 10, 12, 15].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("maxGuesses", v)} />
      </div>
      <label className="switch-row">
        <input type="checkbox" checked={st.hints} onChange={(e) => set("hints", e.target.checked)} />
        <span>Nápovědy (po 3 tipech obal, po 5 postava, po 7 písmena)</span>
      </label>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "animedle", animedle: st } })}>
        ▶ Spustit
      </button>
    </div>
  );
}

const WHOAMI_KEY = "as:whoami-settings";

function WhoAmISettingsForm({ conn }: { conn: RoomConn }) {
  const [st, setSt] = useState<WhoAmISettings>(() => {
    try {
      const raw = localStorage.getItem(WHOAMI_KEY);
      if (raw) return { ...DEFAULT_WHOAMI, ...JSON.parse(raw) };
    } catch {
      /* nic */
    }
    return DEFAULT_WHOAMI;
  });
  const set = <K extends keyof WhoAmISettings>(k: K, v: WhoAmISettings[K]) => {
    const next = { ...st, [k]: v };
    if (k === "mode") next.seconds = v === "all" ? 300 : 120;
    setSt(next);
    try {
      localStorage.setItem(WHOAMI_KEY, JSON.stringify(next));
    } catch {
      /* nic */
    }
  };
  const tiers: { v: Tier; label: string }[] = [
    { v: "known", label: "Známé" },
    { v: "mid", label: "Střední" },
    { v: "niche", label: "Niche" },
  ];
  const times = st.mode === "hotseat" ? [60, 90, 120, 180] : [180, 300, 420, 600];
  return (
    <div className="settings">
      <div className="setting">
        Režim
        <Pills
          value={st.mode}
          options={[
            { v: "hotseat", label: "🔥 Horká židle" },
            { v: "all", label: "👥 Všichni najednou" },
          ]}
          onChange={(v) => set("mode", v)}
        />
        <span className="muted small">
          {st.mode === "hotseat"
            ? "Hádá jeden tým, ostatní vidí postavu a odpovídají ano/ne. Týmy se střídají."
            : "Každý má svou postavu a vidí postavy ostatních. Že někdo uhodl, potvrdí ostatní."}
        </span>
      </div>
      <div className="setting">
        Z jakých anime
        <div className="pill-row">
          {tiers.map((t) => {
            const on = st.tiers.includes(t.v);
            return (
              <button
                key={t.v}
                className={`pill ${on ? "on" : ""}`}
                onClick={() => {
                  const next = on ? st.tiers.filter((x) => x !== t.v) : [...st.tiers, t.v];
                  if (next.length) set("tiers", next);
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="setting">
        Postavy
        <Pills
          value={st.roles}
          options={[
            { v: "main", label: "Jen hlavní" },
            { v: "any", label: "I vedlejší" },
          ]}
          onChange={(v) => set("roles", v)}
        />
      </div>
      <label className="switch-row">
        <input type="checkbox" checked={st.fitToGuesser} onChange={(e) => set("fitToGuesser", e.target.checked)} />
        <span>Postava z anime, které hádající viděl</span>
      </label>
      <span className="muted small">Funguje pro hráče, kteří mají nahoře vybraný svůj anime list.</span>
      <div className="setting">
        {st.mode === "hotseat" ? "Čas na jeden tah" : "Čas na kolo"}
        <Pills
          value={st.seconds}
          options={times.map((n) => ({ v: n, label: n % 60 === 0 ? `${n / 60} min` : `${n} s` }))}
          onChange={(v) => set("seconds", v)}
        />
      </div>
      <div className="setting">
        {st.mode === "hotseat" ? "Kolikrát se každý tým vystřídá" : "Počet kol"}
        <Pills value={st.turns} options={[1, 2, 3].map((n) => ({ v: n, label: `${n}×` }))} onChange={(v) => set("turns", v)} />
      </div>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "whoami", whoami: st } })}>
        ▶ Spustit
      </button>
    </div>
  );
}

function QuizSettingsForm({ conn }: { conn: RoomConn }) {
  const [count, setCount] = useState(5);
  const [seconds, setSeconds] = useState(20);
  return (
    <div className="settings">
      <label className="row">
        Počet otázek: <b>{count}</b>
        <input type="range" min={3} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} />
      </label>
      <div className="setting">
        Čas na otázku
        <Pills value={seconds} options={[10, 15, 20, 30].map((n) => ({ v: n, label: `${n} s` }))} onChange={setSeconds} />
      </div>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "quiz", quiz: { count, seconds } } })}>
        ▶ Spustit
      </button>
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
