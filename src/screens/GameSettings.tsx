// Nastavení jednotlivých her. Každý formulář si pamatuje poslední volbu a sám hru spustí.
import { useState, type ReactNode } from "react";
import {
  DEFAULT_ANIMEDLE,
  DEFAULT_CASE,
  DEFAULT_EMOJI,
  DEFAULT_IMPOSTOR,
  DEFAULT_MECHA,
  DEFAULT_OPENING,
  DEFAULT_REVEAL,
  DEFAULT_WHOAMI,
  type AnimedleSettings,
  type CaseSettings,
  type EmojiSettings,
  type GameKind,
  type GameStartSettings,
  type ImpostorSettings,
  type MechaSettings,
  type OpeningSettings,
  type RevealSettings,
  type Tier,
  type WhoAmISettings,
} from "../../shared/protocol";
import { useAnimeIndex } from "../animeIndex";
import type { RoomConn } from "../net";
import { gameMeta } from "../games";

type FormProps = { conn: RoomConn };

export function GameSettings({ id, conn }: { id: GameKind; conn: RoomConn }): ReactNode {
  switch (id) {
    case "mecha":
      return <MechaSettingsForm conn={conn} />;
    case "impostor":
      return <ImpostorSettingsForm conn={conn} />;
    case "case":
      return <CaseSettingsForm conn={conn} />;
    case "whoami":
      return <WhoAmISettingsForm conn={conn} />;
    case "opening":
      return <OpeningSettingsForm conn={conn} />;
    case "animedle":
      return <AnimedleSettingsForm conn={conn} />;
    case "krillion":
      return <KrillionSettingsForm conn={conn} />;
    case "emoji":
      return <EmojiSettingsForm conn={conn} />;
    case "reveal":
      return <RevealSettingsForm conn={conn} />;
    case "quiz":
      return <QuizSettingsForm conn={conn} />;
    default:
      return <PartySettingsForm key={id} id={id} conn={conn} />;
  }
}

/** Naposledy použité nastavení hry, pro rychlé spuštění z turnaje. */
export function startSettings(id: GameKind): GameStartSettings {
  const saved = (key: string) => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined;
    } catch {
      return undefined;
    }
  };
  switch (id) {
    case "opening":
      return { game: id, opening: saved(OPENING_KEY) };
    case "whoami":
      return { game: id, whoami: saved(WHOAMI_KEY) };
    case "animedle":
      return { game: id, animedle: saved(ANIMEDLE_KEY) };
    case "emoji":
      return { game: id, emoji: saved(EMOJI_KEY) };
    case "reveal":
      return { game: id, reveal: saved(REVEAL_KEY) };
    case "mecha":
      return { game: id, mecha: saved("as:mecha-settings") };
    case "impostor":
      return { game: id, impostor: saved("as:impostor-settings") };
    case "case":
      return { game: id, case: saved("as:case-settings") };
    case "krillion":
      return { game: id };
    case "quiz":
      return { game: id, quiz: { count: 10, seconds: 20 } };
    default:
      return { game: id, party: { ...Object.fromEntries((gameMeta(id).settings ?? []).map((d) => [d.k, d.def])), ...saved(`as:${id}-settings`) } };
  }
}

/**
 * Pohodové tempo turnaje: víc času, pokusů a kol, ať se dvojice stihne domluvit.
 * Nikdy neubírá, když má master uloženo víc. `few` = hraje málo lidí, takže se každý dostane na řadu dvakrát.
 */
export function relaxedSettings(id: GameKind, players: number): GameStartSettings {
  const s = startSettings(id);
  const few = players <= 5;
  const more = <T extends object>(have: T | undefined, min: Record<string, number>): T => {
    const out: Record<string, unknown> = { ...have };
    for (const [k, v] of Object.entries(min)) out[k] = Math.max(Number(out[k]) || 0, v);
    return out as T;
  };
  const turns = few ? 2 : 1;
  switch (id) {
    case "opening":
      return { ...s, opening: more(s.opening, { seconds: 40, rounds: 10 }) };
    case "whoami":
      return { ...s, whoami: more(s.whoami, { seconds: 240, turns }) };
    case "animedle":
      return { ...s, animedle: more(s.animedle, { seconds: 480, maxGuesses: 15, rounds: 3 }) };
    case "krillion":
      return { ...s, krillion: { prompts: 8, seconds: 50 } };
    case "emoji":
      return { ...s, emoji: more(s.emoji, { seconds: 60, composeSeconds: 100, rounds: 10 }) };
    case "reveal":
      return { ...s, reveal: more(s.reveal, { seconds: 50, rounds: 10 }) };
    case "quiz":
      return { ...s, quiz: { count: 12, seconds: 30 } };
    case "mecha":
      return { ...s, mecha: { waves: Math.max(3, s.mecha?.waves ?? 0), level: "easy" } };
    case "impostor":
      return { ...s, impostor: more(s.impostor, { discuss: 150, rounds: 3, clueRounds: 2 }) };
    case "case":
      return { ...s, case: more(s.case, { seconds: 420, rounds: 3 }) };
    default: {
      const min: Partial<Record<GameKind, Record<string, number>>> = {
        moment: { laps: few ? 5 : 3 },
        contact: { minutes: 6, rounds: 3 },
        forehead: { seconds: 90, turns },
        taboo: { seconds: 90, turns },
        password: { seconds: 120, turns },
        draw: { seconds: 120, turns },
        scale: { seconds: 75, turns },
        bomb: { lives: 3 },
        five: { seconds: 30, turns },
        same: { seconds: 40, rounds: 10 },
        deaf: { seconds: 90, turns },
        reverse: { turns },
        quote: { seconds: 25, rounds: 12 },
        truth: { seconds: 25, rounds: 12 },
        rank: { seconds: 40, rounds: 10 },
        tower: { seconds: 45, floors: 10 },
        jeopardy: { cats: 4 },
        weakest: { seconds: 120 },
        feud: { rounds: 6 },
        wheel: { rounds: 4 },
      };
      return { ...s, party: more(s.party, min[id] ?? {}) };
    }
  }
}

/** Hry ze stavebnice mají nastavení popsané v src/games.tsx. */
function PartySettingsForm({ id, conn }: { id: GameKind; conn: RoomConn }) {
  const m = gameMeta(id);
  const defs = m.settings ?? [];
  const [st, set] = useSaved<Record<string, string | number>>(`as:${id}-settings`, Object.fromEntries(defs.map((d) => [d.k, d.def])));
  return (
    <div className="settings">
      {defs.map((d) => (
        <div key={d.k} className="setting">
          {d.label}
          <Pills value={st[d.k]} options={d.opts.map(([v, label]) => ({ v, label }))} onChange={(v) => set(d.k, v)} />
        </div>
      ))}
      {m.tip && <span className="muted small">{m.tip}</span>}
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: id, party: st } })}>
        ▶ Spustit
      </button>
    </div>
  );
}

/** Nastavení, které si telefon pamatuje mezi hrami. */
function useSaved<T extends object>(key: string, def: T) {
  const [st, setSt] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return { ...def, ...JSON.parse(raw) };
    } catch {
      /* nic */
    }
    return def;
  });
  const set = <K extends keyof T>(k: K, v: T[K]) => {
    const next = { ...st, [k]: v };
    setSt(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* nic */
    }
  };
  return [st, set] as const;
}

function MechaSettingsForm({ conn }: FormProps) {
  const [st, set] = useSaved<MechaSettings>("as:mecha-settings", DEFAULT_MECHA);
  return (
    <div className="settings">
      <div className="setting">
        Obtížnost
        <Pills
          value={st.level}
          options={[
            { v: "easy", label: "Kadet" },
            { v: "normal", label: "Pilot" },
            { v: "hard", label: "Legenda" },
          ]}
          onChange={(v) => set("level", v)}
        />
        <span className="muted small">Čím těžší, tím kratší čas na rozkaz a tím víc bolí chyby.</span>
      </div>
      <div className="setting">
        Kolik kaiju
        <Pills value={st.waves} options={[3, 4, 5].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("waves", v)} />
      </div>
      <span className="muted small">Hrajete všichni spolu, na týmy se nehledí. Body dostane celá posádka, a kdo splní víc rozkazů, má něco navíc.</span>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "mecha", mecha: st } })}>
        ▶ Nastoupit do mechy
      </button>
    </div>
  );
}

function ImpostorSettingsForm({ conn }: FormProps) {
  const [st, set] = useSaved<ImpostorSettings>("as:impostor-settings", DEFAULT_IMPOSTOR);
  return (
    <div className="settings">
      <div className="setting">
        Co dostane impostor
        <Pills
          value={st.mode}
          options={[
            { v: "blank", label: "🎭 Nic" },
            { v: "twin", label: "👯 Podobné anime" },
          ]}
          onChange={(v) => set("mode", v)}
        />
        <span className="muted small">
          {st.mode === "blank"
            ? "Impostor o sobě ví a musí blafovat. Když ho chytíte, může se ještě zachránit, pokud uhodne tajemství."
            : "Impostor dostane jiné, ale podobné anime a neví, že je to on. Nikdo si nemůže být jistý ani sám sebou."}
        </span>
      </div>
      <div className="setting">
        Tajemství
        <Pills
          value={st.subject}
          options={[
            { v: "anime", label: "Anime" },
            { v: "character", label: "Postava" },
            { v: "mix", label: "Střídat" },
          ]}
          onChange={(v) => set("subject", v)}
        />
      </div>
      {st.mode === "blank" && (
        <div className="setting">
          Nápověda pro impostora
          <Pills
            value={st.hint ? 1 : 0}
            options={[
              { v: 1, label: "Žánr" },
              { v: 0, label: "Žádná" },
            ]}
            onChange={(v) => set("hint", v === 1)}
          />
        </div>
      )}
      <div className="setting">
        Kolik slov řekne každý
        <Pills
          value={st.clueRounds}
          options={[
            { v: 1, label: "Jedno" },
            { v: 2, label: "Dvě" },
          ]}
          onChange={(v) => set("clueRounds", v as 1 | 2)}
        />
      </div>
      <div className="setting">
        Hendikepy
        <Pills
          value={st.senses ? 1 : 0}
          options={[
            { v: 0, label: "Bez nich" },
            { v: 1, label: "🙉 🙈 🙊" },
          ]}
          onChange={(v) => set("senses", v === 1)}
        />
        <span className="muted small">Jeden neslyší, druhý nevidí a třetí nemluví. Každé kolo někdo jiný.</span>
      </div>
      <div className="setting">
        Čas na hádku
        <Pills value={st.discuss} options={[60, 90, 150].map((n) => ({ v: n, label: `${n} s` }))} onChange={(v) => set("discuss", v)} />
      </div>
      <div className="setting">
        Počet kol
        <Pills value={st.rounds} options={[1, 3, 5].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("rounds", v)} />
      </div>
      <span className="muted small">Od 7 hráčů jsou impostoři dva. Tajemství se vybírá z anime, která zná většina z vás.</span>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "impostor", impostor: st } })}>
        ▶ Rozdat karty
      </button>
    </div>
  );
}

function CaseSettingsForm({ conn }: FormProps) {
  const [st, set] = useSaved<CaseSettings>("as:case-settings", DEFAULT_CASE);
  return (
    <div className="settings">
      <div className="setting">
        Podezřelých na nástěnce
        <Pills value={st.board} options={([9, 12, 16] as const).map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("board", v as CaseSettings["board"])} />
      </div>
      <div className="setting">
        Čas na případ
        <Pills
          value={st.seconds}
          options={[
            { v: 180, label: "3 min" },
            { v: 240, label: "4 min" },
            { v: 360, label: "6 min" },
          ]}
          onChange={(v) => set("seconds", v)}
        />
      </div>
      <div className="setting">
        Počet případů
        <Pills value={st.rounds} options={[1, 3, 5].map((n) => ({ v: n, label: `${n}` }))} onChange={(v) => set("rounds", v)} />
      </div>
      <span className="muted small">Hrajete všichni proti času. Anime znát nemusíte, všechno potřebné má v telefonu někdo z vás. Špatné obvinění stojí 30 vteřin, třetí případ zavře.</span>
      <button className="btn primary wide" onClick={() => conn.send({ t: "game.start", settings: { game: "case", case: st } })}>
        ▶ Otevřít spis
      </button>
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

const OPENING_KEY = "as:opening-settings2";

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
  const off = new Set(conn.view?.off ?? []);
  const countFor = (tier: Tier) =>
    index?.anime.filter((a) => !off.has(a.id) && a.tier === tier && ((st.types.includes("OP") && a.op > 0) || (st.types.includes("ED") && a.ed > 0))).length ?? 0;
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
            { v: "all", label: "Všude" },
            { v: "host", label: "Jen TV nebo tvůj mobil" },
          ]}
          onChange={(v) => set("audio", v)}
        />
        <span className="muted small">„Všude“ hraje na každém mobilu. Když sedíte u jedné televize, dej radši jen TV. Jde to přepnout i během hry.</span>
      </div>
      <button
        className="btn primary wide"
        disabled={index !== null && pool === 0}
        onClick={() => conn.send({ t: "game.start", settings: { game: "opening", opening: st } })}
      >
        ▶ Spustit ({index ? `${st.rounds} kol z ${pool} anime` : "…"})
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
      <span className="muted small">Stejná odpověď od víc týmů = všem o stupeň méně. Správnost i body určuje hra podle AniListu, nikdo z vás nic nehodnotí.</span>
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
            { v: "scene", label: "🎬 Scéna" },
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
            { v: "colors", label: "🎨 Barvy" },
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
  const [count, setCount] = useState(10);
  const [seconds, setSeconds] = useState(20);
  return (
    <div className="settings">
      <label className="row">
        Počet otázek: <b>{count}</b>
        <input type="range" min={3} max={30} value={count} onChange={(e) => setCount(Number(e.target.value))} />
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

