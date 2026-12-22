// Všechno, co web potřebuje vědět o jednotlivých hrách: jméno, barva světa, pravidla, ilustrace.
import type { ReactNode } from "react";
import type { GameKind } from "../shared/protocol";

export interface GameMeta {
  id: GameKind;
  name: string;
  jp: string;
  color: string;
  desc: string;
  how: string[]; // tři krátké věty na titulní kartu
  group: "spolu" | "kviz";
  min: number;
  time: string;
}

export const GAMES: GameMeta[] = [
  {
    id: "mecha",
    name: "Mecha posádka",
    jp: "機動戦",
    color: "#ff5a3c",
    desc: "Řídíte jednoho obřího robota. Rozkaz vidíš ty, ale páku má někdo jiný, takže musíš křičet.",
    how: ["Přečti svůj rozkaz nahlas", "Poslouchej, co je na tvém panelu", "Společný úder: všichni drží naráz"],
    group: "spolu",
    min: 2,
    time: "5–10 min",
  },
  {
    id: "impostor",
    name: "Impostor",
    jp: "人狼",
    color: "#ff3d64",
    desc: "Všichni vidí stejné anime, jen impostor ne. Po jednom slově, pak hádka a tajné hlasování.",
    how: ["Podívej se na svou tajnou kartu", "Řekni jedno slovo, ať neprozradíš moc", "Najděte, kdo blafuje"],
    group: "spolu",
    min: 3,
    time: "10–20 min",
  },
  {
    id: "case",
    name: "Tajný spis",
    jp: "極秘",
    color: "#ffce54",
    desc: "Každý má v telefonu jiné stopy a jiné spisy. Hledané anime najdete, jen když si všechno řeknete.",
    how: ["Přečti ostatním svoje stopy", "Hledejte ve spisech a škrtejte", "Obviňte všichni stejné anime"],
    group: "spolu",
    min: 2,
    time: "10–15 min",
  },
  {
    id: "whoami",
    name: "Kdo jsem?",
    jp: "誰？",
    color: "#b78bff",
    desc: "Hádáš postavu, kterou vidí jen ostatní. Horká židle, nebo všichni najednou.",
    how: ["Ostatní vidí tvoji postavu", "Ptej se, na co chceš", "Čím dřív, tím víc bodů"],
    group: "spolu",
    min: 2,
    time: "10–20 min",
  },
  {
    id: "opening",
    name: "Poznej opening",
    jp: "名曲",
    color: "#ff5fa2",
    desc: "Hraje ukázka, hádáte anime. 4 možnosti nebo psaní, a sázka na název písničky.",
    how: ["Poslouchej ukázku", "Vyber nebo napiš anime", "Vsaď si na název písničky"],
    group: "kviz",
    min: 1,
    time: "10 min",
  },
  {
    id: "animedle",
    name: "Animedle",
    jp: "探偵",
    color: "#45e0b0",
    desc: "Hledáte tajné anime. Každý tip ukáže, jestli je novější, delší nebo líp hodnocené.",
    how: ["Tipni jakékoli anime", "Zelená sedí, žlutá je blízko", "Šipka říká výš nebo níž"],
    group: "kviz",
    min: 1,
    time: "5–10 min",
  },
  {
    id: "krillion",
    name: "Anime Krillion",
    jp: "深海",
    color: "#5fd4e6",
    desc: "„Anime od studia MAPPA.“ Platí cokoli správného, ale čím vzácnější, tím hlubší a dražší.",
    how: ["Napiš anime, které sedí na zadání", "Čím míň známé, tím víc bodů", "Stejná odpověď bere body oběma"],
    group: "kviz",
    min: 1,
    time: "5 min",
  },
  {
    id: "emoji",
    name: "Emoji kvíz",
    jp: "顔文字",
    color: "#ffb02e",
    desc: "Poznej anime podle 3–5 emoji. Buď z našich sad, nebo je vymýšlíte vy sami.",
    how: ["Luští se 3 až 5 emoji", "Máte tři pokusy", "Dřív znamená víc bodů"],
    group: "kviz",
    min: 1,
    time: "5–10 min",
  },
  {
    id: "reveal",
    name: "Odhalovačka",
    jp: "謎",
    color: "#ff8a70",
    desc: "Obal nebo postava se pomalu vynořuje z pixelů, detailu nebo dílků.",
    how: ["Obrázek se pomalu odkrývá", "Napiš, z jakého je anime", "Dřív znamená víc bodů"],
    group: "kviz",
    min: 1,
    time: "5–10 min",
  },
  {
    id: "quiz",
    name: "Zkušební kvíz",
    jp: "問答",
    color: "#8f8bff",
    desc: "Pár anime otázek se 4 možnostmi. Na rozjezd a otestování.",
    how: ["Přečti otázku", "Klepni na odpověď", "Rychlost dělá body"],
    group: "kviz",
    min: 1,
    time: "2 min",
  },
];

export const gameMeta = (id: GameKind): GameMeta => GAMES.find((g) => g.id === id) ?? GAMES[GAMES.length - 1];

// ---------- Ilustrace (vlastní kresby, silná linka jako v manze) ----------

const I = "var(--ink)";
const S = { stroke: I, strokeWidth: 4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

const ART: Record<GameKind, ReactNode> = {
  mecha: (
    <g {...S}>
      <path d="M52 128l8-38h80l8 38z" fill="#3a4b78" />
      <path d="M58 28l-20-20 6 34zM142 28l20-20-6 34z" fill="#ffcf3f" />
      <path d="M56 32q44-26 88 0l6 40-22 26H72L50 72z" fill="#e9edff" />
      <path d="M62 50h76l-6 18-26 2-6 6-6-6-26-2z" fill="#14122e" />
      <path d="M70 54h22l-4 9-14-1zM130 54h-22l4 9 14-1z" fill="#59e0ff" stroke="none" className="art-glow" />
      <path d="M100 22l9 14-9 12-9-12z" fill="#ff4b3e" />
      <path d="M86 84h28M90 91h20" fill="none" />
      <path d="M26 128l4-30 22-6 2 36zM174 128l-4-30-22-6-2 36z" fill="#ff4b3e" />
    </g>
  ),
  impostor: (
    <g {...S}>
      <path d="M22 118q6-34 30-34t30 34zM118 118q6-34 30-34t30 34z" fill="#3b2a4a" />
      <circle cx="52" cy="66" r="19" fill="#5b4a72" />
      <circle cx="148" cy="66" r="19" fill="#5b4a72" />
      <path d="M58 130q4-44 42-44t42 44z" fill="#ff3d64" />
      <path d="M70 30q30-22 60 0 6 48-30 64Q64 78 70 30z" fill="#fff" />
      <path d="M80 48q9-7 17 3-9 7-17-3zM120 48q-9-7-17 3 9 7 17-3z" fill="#14122e" />
      <path d="M84 68q16 14 32 0" fill="none" />
      <path d="M100 18v14M92 22l8 10 8-10" fill="none" stroke="#ff3d64" />
      <path d="M78 58l-4 8M122 58l4 8" stroke="#ff3d64" />
    </g>
  ),
  case: (
    <g {...S}>
      <path d="M36 34h46l10 12h74v72H36z" fill="#d99b3f" />
      <path d="M52 26h70l14 14v52H52z" fill="#fff8e6" transform="rotate(-5 90 60)" />
      <path d="M62 44h40M62 56h54M62 68h34" fill="none" transform="rotate(-5 90 60)" stroke="#a99a7c" />
      <path d="M30 58h140l-10 62H40z" fill="#ffce54" />
      <g transform="rotate(-10 100 92)">
        <rect x="62" y="76" width="76" height="30" rx="4" fill="none" stroke="#e0362b" strokeWidth="5" />
        <text x="100" y="99" textAnchor="middle" fontSize="22" fill="#e0362b" stroke="none" fontFamily="var(--display)">
          極秘
        </text>
      </g>
      <circle cx="152" cy="36" r="17" fill="#cfefff" fillOpacity=".85" />
      <path d="M164 49l14 16" strokeWidth="9" />
    </g>
  ),
  whoami: (
    <g {...S}>
      <path d="M46 130q6-34 54-34t54 34z" fill="#6b4fc0" />
      <path d="M66 52q0-34 34-34t34 34v18q-6 30-34 30T66 70z" fill="#ffd9b8" />
      <path d="M62 56q-6-46 38-46t38 46q-8-4-12-16-24 12-52 0-4 12-12 16z" fill="#2b2140" />
      <rect x="76" y="20" width="48" height="34" rx="5" fill="#ffcf3f" transform="rotate(-4 100 36)" />
      <text x="100" y="47" textAnchor="middle" fontSize="28" fill={I} stroke="none" fontFamily="var(--display)">
        ?
      </text>
      <path d="M84 68v6M116 68v6M92 86q8 6 16 0" fill="none" />
    </g>
  ),
  opening: (
    <g {...S}>
      <circle cx="100" cy="72" r="52" fill="#1d1430" />
      <circle cx="100" cy="72" r="38" fill="none" stroke="#54406f" strokeWidth="2" />
      <circle cx="100" cy="72" r="29" fill="none" stroke="#54406f" strokeWidth="2" />
      <circle cx="100" cy="72" r="19" fill="#ff5fa2" />
      <circle cx="100" cy="72" r="4" fill="#fff" />
      <path d="M46 70a54 54 0 01108 0" fill="none" stroke="#ffcf3f" strokeWidth="9" />
      <rect x="34" y="62" width="22" height="38" rx="9" fill="#ff4b3e" />
      <rect x="144" y="62" width="22" height="38" rx="9" fill="#ff4b3e" />
      <path d="M18 44v-22l16-5v22M178 36V14l-14 5v20" fill="none" stroke="#fff" />
    </g>
  ),
  animedle: (
    <g {...S}>
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3].map((k) => (
          <rect key={`${r}${k}`} x={34 + k * 31} y={18 + r * 31} width="26" height="26" rx="5" fill={["#2c5a55", "#ffcf3f", "#39d98a"][(r * 2 + k * (r + 1)) % 3]} />
        )),
      )}
      <circle cx="132" cy="80" r="28" fill="#d9fff4" fillOpacity=".88" />
      <path d="M152 101l24 24" strokeWidth="12" />
      <path d="M124 74q0-10 9-10t9 9q0 6-9 10v4M133 96v1" fill="none" stroke="#0a2a2c" strokeWidth="5" />
    </g>
  ),
  krillion: (
    <g {...S}>
      <path d="M20 40q14-12 28 0t28 0 28 0 28 0 28 0 20 0v90H20z" fill="#1a6fae" stroke="none" />
      <path d="M20 40q14-12 28 0t28 0 28 0 28 0 28 0 20 0" fill="none" stroke="#c4f4ff" />
      <path d="M48 96q4-34 48-32 34 2 40 24 12-2 18-14 6 16-4 28-10 10-24 8-14 12-40 8-34-2-38-22z" fill="#ffcf3f" />
      <path d="M58 104q30 14 56 2" fill="none" />
      <circle cx="72" cy="90" r="4" fill={I} />
      <path d="M92 64q-4-12-14-14M92 64q4-12 14-12" fill="none" stroke="#c4f4ff" />
      <circle cx="150" cy="58" r="5" fill="none" stroke="#c4f4ff" />
      <circle cx="162" cy="46" r="3" fill="none" stroke="#c4f4ff" />
    </g>
  ),
  emoji: (
    <g {...S}>
      <circle cx="54" cy="84" r="32" fill="#ff8a70" transform="rotate(-8 54 84)" />
      <path d="M40 78l12 4-12 5M68 78l-12 4 12 5M44 100q10-8 20 0" fill="none" />
      <circle cx="146" cy="84" r="32" fill="#59c8ff" />
      <path d="M134 78v6M158 78v6" fill="none" />
      <circle cx="146" cy="100" r="7" fill={I} />
      <circle cx="100" cy="60" r="40" fill="#ffcf3f" />
      <path d="M80 54q6-9 13 0M107 54q6-9 13 0" fill="none" />
      <path d="M78 68h44q-4 24-22 24T78 68z" fill="#fff" />
    </g>
  ),
  reveal: (
    <g {...S}>
      <rect x="52" y="10" width="96" height="118" rx="6" fill="#8a5a2b" />
      <rect x="63" y="21" width="74" height="96" fill="#ffd9c9" />
      <g stroke="none">
        {Array.from({ length: 30 }, (_, i) => {
          const x = i % 5;
          const y = Math.floor(i / 5);
          const c = ["#ff8a70", "#ffb59e", "#5b2f4a", "#ffd9c9", "#c94f5c", "#7a3f63"][(x * 7 + y * 5 + x * y) % 6];
          return y > 1 || x > 2 ? <rect key={i} x={65 + x * 14} y={23 + y * 15.3} width="14.3" height="15.6" fill={c} /> : null;
        })}
      </g>
      <circle cx="79" cy="38" r="5" fill={I} />
      <path d="M70 28q8-6 16 0" fill="none" />
    </g>
  ),
  quiz: (
    <g {...S}>
      <rect x="44" y="16" width="52" height="48" rx="8" fill="#e63e3a" />
      <rect x="104" y="16" width="52" height="48" rx="8" fill="#2f6fe4" />
      <rect x="44" y="72" width="52" height="48" rx="8" fill="#f0b400" />
      <rect x="104" y="72" width="52" height="48" rx="8" fill="#22a046" />
      <g fill="#fff" stroke="none">
        <path d="M70 28l13 24H57zM130 26l14 14-14 14-14-14z" />
        <circle cx="70" cy="96" r="12" />
        <rect x="119" y="85" width="22" height="22" />
      </g>
    </g>
  ),
};

export function GameArt({ id }: { id: GameKind }) {
  return (
    <svg className="game-art" viewBox="0 0 200 136" aria-hidden>
      {ART[id]}
    </svg>
  );
}
