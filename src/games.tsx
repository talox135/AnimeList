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
  group: Group;
  min: number;
  time: string;
  /** Hry ze stavebnice: barvy světa se dopočítají z color, hodnota určuje vzor pozadí. */
  auto?: "rays" | "spot" | "grid";
  isNew?: boolean;
  settings?: { k: string; label: string; opts: [string | number, string][]; def: string | number }[];
  tip?: string;
}

export type Group = "spolu" | "napovidani" | "chaos" | "hadani" | "show";
export const GROUPS: { id: Group; name: string }[] = [
  { id: "spolu", name: "🤝 Spolu a proti sobě" },
  { id: "napovidani", name: "🗣️ Napovídání" },
  { id: "chaos", name: "💥 Chaos" },
  { id: "hadani", name: "🔎 Hádání" },
  { id: "show", name: "📺 TV soutěže" },
];

const secs = (def: number, ...o: number[]) => ({ k: "seconds", label: "Čas", opts: o.map((n) => [n, `${n} s`] as [number, string]), def });
const turns = { k: "turns", label: "Kolikrát je každý na řadě", opts: [[0, "Podle počtu lidí"], [1, "1×"], [2, "2×"], [3, "3×"], [5, "5×"]] as [number, string][], def: 0 };
const runs = (auto: boolean, def: number, ...o: number[]) => ({ k: "runs", label: "Kolikrát dokola", opts: [...(auto ? [[0, "Podle počtu lidí"] as [number, string]] : []), ...o.map((n) => [n, `${n}×`] as [number, string])], def });
const rounds = (def: number, ...o: number[]) => ({ k: "rounds", label: "Počet kol", opts: o.map((n) => [n, `${n}`] as [number, string]), def });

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
    time: "10 min",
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
    time: "15–30 min",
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
    time: "15–30 min",
  },
  {
    id: "moment", name: "Uhodni moment", jp: "名場面", color: "#5ad1ff", group: "spolu", min: 2, time: "15–30 min", auto: "spot", isNew: true,
    desc: "Každý má tajně jeden slavný moment z anime. Ptejte se na ano a ne a vyřazujte se navzájem.",
    how: ["Vyber si tajný moment", "Ptej se všech na ano a ne", "Uhodnutý vypadá, poslední vyhrává"],
    settings: [{ k: "laps", label: "Kolikrát se nejvýš vystřídáte", opts: [[3, "3×"], [5, "5×"], [8, "8×"]], def: 5 }, runs(true, 0, 1, 2, 3, 5)],
    tip: "Momenty jsou spoilery. Vyberte si v lobby každý svůj anime list, pak dostanete hlavně to, co jste viděli.",
  },
  {
    id: "contact", name: "Kontakt", jp: "暗号", color: "#6fd3a8", group: "spolu", min: 3, time: "15–25 min", auto: "grid", isNew: true,
    desc: "Jeden střeží tajné slovo. Ostatní si napovídají tak, aby to on neprokoukl.",
    how: ["Vymysli slovo na daná písmena", "Naznač ho nahlas ostatním", "Kdo rozumí, zmáčkne Kontakt"],
    settings: [{ k: "minutes", label: "Čas na slovo", opts: [[3, "3 min"], [4, "4 min"], [6, "6 min"]], def: 4 }, rounds(5, 3, 5, 8)],
  },
  {
    id: "forehead", name: "Na čele", jp: "額", color: "#ffd166", group: "napovidani", min: 2, time: "10–20 min", auto: "spot", isNew: true,
    desc: "Telefon na čelo! Postavu vidí všichni kromě tebe a popisují ti ji, co stíhají.",
    how: ["Dej si telefon na čelo", "Ostatní ti postavu popisují", "Kolik jich dáš za minutu?"],
    settings: [secs(60, 45, 60, 90), turns],
  },
  {
    id: "taboo", name: "Zakázaná slova", jp: "禁", color: "#ff6f61", group: "napovidani", min: 3, time: "10–20 min", auto: "spot", isNew: true,
    desc: "Popiš Naruta bez slov ninja, fox a ramen. Hlídač ti kouká pod ruce.",
    how: ["Popisuj, co máš na kartě", "Pěti slovům se vyhni", "Hlídač při chybě bzučí"],
    settings: [secs(60, 45, 60, 90), turns],
  },
  {
    id: "password", name: "Jedno slovo", jp: "一言", color: "#7cc6fe", group: "napovidani", min: 3, time: "10–20 min", auto: "spot", isNew: true,
    desc: "Napovídáš jediným slovem. Když nikdo netrefí, přidáš další, ale karta zlevní.",
    how: ["Řekni jen jedno slovo", "Kdokoli může tipovat", "Každé další slovo bere body"],
    settings: [secs(90, 60, 90, 120), turns],
  },
  {
    id: "draw", name: "Kreslení", jp: "絵", color: "#ff9f5a", group: "napovidani", min: 2, time: "15–20 min", auto: "grid", isNew: true,
    desc: "Kreslíš prstem, ostatní to vidí živě a předhánějí se, kdo to pozná první.",
    how: ["Vyber si ze tří slov", "Kresli, žádná písmena", "Ostatní píšou, co to je"],
    settings: [secs(80, 60, 80, 120), turns],
  },
  {
    id: "scale", name: "Na stejné vlně", jp: "波", color: "#c69cff", group: "napovidani", min: 2, time: "15 min", auto: "rays", isNew: true,
    desc: "Znáš číslo od 1 do 10 na zvláštní škále. Napověz ho postavou nebo anime.",
    how: ["Jeden zná číslo na škále", "Napoví postavou nebo anime", "Ostatní se dohodnou a tipují"],
    settings: [{ ...secs(45, 30, 45, 75), label: "Čas na dohadování" }, turns],
  },
  {
    id: "bomb", name: "Bomba", jp: "爆弾", color: "#ff5252", group: "chaos", min: 2, time: "5–15 min", auto: "rays", isNew: true,
    desc: "Řekni něco k tématu a rychle podej bombu dál. Kdy bouchne, neví nikdo.",
    how: ["Řekni odpověď nahlas", "Podej bombu dál", "Komu bouchne, ztrácí život"],
    settings: [{ k: "lives", label: "Životů", opts: [[2, "2"], [3, "3"], [5, "5"]], def: 3 }],
  },
  {
    id: "five", name: "Pět věcí", jp: "五", color: "#4dd0e1", group: "chaos", min: 2, time: "10 min", auto: "rays", isNew: true,
    desc: "Pět věcí k tématu a na všechno jen pár vteřin. Snadné, dokud nestojíš na pódiu.",
    how: ["Dostaneš téma", "Vysyp ze sebe pět věcí", "Rozhodčí odklikává platné"],
    settings: [secs(20, 15, 20, 30), turns],
  },
  {
    id: "same", name: "Dvě duše", jp: "双子", color: "#ff8fc7", group: "chaos", min: 2, time: "10 min", auto: "rays", isNew: true,
    desc: "Jednou máte všichni napsat to samé, podruhé se naopak nesmíte shodnout.",
    how: ["Koukni, jestli se máte shodnout", "Napiš jednu odpověď", "Nedomlouvejte se!"],
    settings: [{ k: "mode", label: "Co se hraje", opts: [["same", "To samé"], ["different", "Každý jinak"], ["mix", "Střídat"]], def: "mix" }, rounds(12, 8, 12, 20), secs(25, 15, 25, 40)],
  },
  {
    id: "deaf", name: "Hluchá pošta", jp: "耳", color: "#a3d95b", group: "chaos", min: 2, time: "10–20 min", auto: "rays", isNew: true,
    desc: "Máš sluchátka plná rámusu a z pusy ostatních odezíráš rychlé otázky.",
    how: ["Nasaď si sluchátka", "Odezírej otázku ze rtů", "Odpověz, co stihneš"],
    settings: [secs(60, 45, 60, 90), turns],
    tip: "Hodí se sluchátka. Rámus do nich pouští sám telefon hráče na řadě.",
  },
  {
    id: "reverse", name: "Pozpátku", jp: "逆", color: "#b2a4ff", group: "chaos", min: 2, time: "15–20 min", auto: "rays", isNew: true,
    desc: "Napodob hlášku přehranou pozpátku. Telefon ji otočí zpátky a ostatní hádají, co to mělo být.",
    how: ["Nahraj hlášku", "Napodob ji pozpátku", "Ostatní hádají, co to bylo"],
    settings: [turns, { k: "guess", label: "Jak se hádá", opts: [["pick", "Podobné možnosti"], ["write", "Psaní bez nápovědy"]], def: "pick" }, { k: "sound", label: "Nahrávka se sama pustí", opts: [["all", "Všem"], ["host", "Jen TV nebo master"]], def: "all" }],
    tip: "Telefon se zeptá na mikrofon. Nahrávka se pošle jen lidem v místnosti a po skončení večera se smaže. Když sedíte vedle sebe a vadí vám ozvěna, pusťte ji jen na TV nebo u mastera.",
  },
  {
    id: "quote", name: "Dokonči hlášku", jp: "名言", color: "#ffc75f", group: "hadani", min: 1, time: "5–10 min", auto: "rays", isNew: true,
    desc: "Slavná hláška bez konce. Víš, jak pokračuje?",
    how: ["Přečti začátek hlášky", "Vyber správný konec", "Rychlost dělá body"],
    settings: [rounds(15, 10, 15, 25), secs(15, 10, 15, 25)],
  },
  {
    id: "truth", name: "Pravda, nebo lež", jp: "嘘", color: "#5ad1c8", group: "hadani", min: 1, time: "10 min", auto: "rays", isNew: true,
    desc: "Existuje anime o nápojovém automatu? Některé pravdy znějí hůř než výmysly.",
    how: ["Přečti tvrzení", "Pravda, nebo lež?", "Rychlost dělá body"],
    settings: [rounds(20, 10, 20, 30), secs(15, 10, 15, 25)],
  },
  {
    id: "rank", name: "Žebříček", jp: "順位", color: "#8bd450", group: "hadani", min: 1, time: "10 min", auto: "grid", isNew: true,
    desc: "Kolikáté je mezi vašimi anime Naruto? Čím blíž tipneš, tím víc bodů.",
    how: ["Koukni na anime", "Tipni, kolikáté je v žebříčku", "Přesná trefa je za tisíc"],
    settings: [rounds(15, 10, 15, 25), secs(25, 15, 25, 40)],
  },
  {
    id: "tower", name: "Anime milionář", jp: "百万", color: "#6c8cff", group: "show", min: 1, time: "10–15 min", auto: "spot", isNew: true,
    desc: "Stoupáte všichni naráz, každé patro je těžší. Tři nápovědy, dvě záchytné zastávky.",
    how: ["Každé patro jedna otázka", "Špatná odpověď tě shodí", "Včas odejít se počítá"],
    settings: [{ k: "floors", label: "Pater", opts: [[8, "8"], [10, "10"], [12, "12"]], def: 10 }, runs(false, 3, 1, 2, 3, 5), secs(30, 20, 30, 45)],
  },
  {
    id: "jeopardy", name: "Riskuj", jp: "賭", color: "#4f7cff", group: "show", min: 2, time: "15–20 min", auto: "grid", isNew: true,
    desc: "Vyber téma a cenu, buď první na bzučáku. Špatná odpověď body bere.",
    how: ["Vyber téma a cenu", "Kdo ví, zmáčkne bzučák", "Vedle znamená mínus"],
    settings: [{ k: "cats", label: "Témat", opts: [[4, "4"], [5, "5"], [6, "6"]], def: 5 }],
  },
  {
    id: "weakest", name: "Máte padáka", jp: "弱", color: "#e4576d", group: "show", min: 3, time: "15–20 min", auto: "spot", isNew: true,
    desc: "Společně stavíte řetěz odpovědí do banku. Po každém kole někoho vyhodíte.",
    how: ["Odpovídáte jeden po druhém", "Včas řekni banka", "Po kole hlasujete, kdo letí"],
    settings: [{ ...secs(100, 60, 100, 150), label: "Délka kola" }, runs(true, 0, 1, 2, 3)],
  },
  {
    id: "feud", name: "Souboj týmů", jp: "対決", color: "#ff9a3c", group: "show", min: 2, time: "15–20 min", auto: "rays", isNew: true,
    desc: "Co je na tabuli nejčastějších odpovědí? Tři chyby a kradou to soupeři.",
    how: ["Hádejte odpovědi z tabule", "Tři chyby a jste venku", "Soupeř může všechno ukrást"],
    settings: [rounds(8, 4, 8, 12)],
    tip: "Rozdělíme vás na dva týmy sami. Pořadí na tabuli je podle skutečné popularity na AniListu.",
  },
  {
    id: "wheel", name: "Kolo štěstí", jp: "輪", color: "#f7c948", group: "show", min: 2, time: "15–20 min", auto: "rays", isNew: true,
    desc: "Roztoč kolo, hádej písmena a vyřeš tajenku. Pozor na bankrot.",
    how: ["Roztoč kolo", "Hádej písmena v tajence", "Kdo tajenku řekne, bere vše"],
    settings: [rounds(6, 3, 6, 10)],
  },
  {
    id: "whoami",
    name: "Kdo jsem?",
    jp: "誰？",
    color: "#b78bff",
    desc: "Hádáš postavu, kterou vidí jen ostatní. Horká židle, nebo všichni najednou.",
    how: ["Ostatní vidí tvoji postavu", "Ptej se, na co chceš", "Čím dřív, tím víc bodů"],
    group: "napovidani",
    min: 2,
    time: "15–30 min",
  },
  {
    id: "opening",
    name: "Poznej opening",
    jp: "名曲",
    color: "#ff5fa2",
    desc: "Hraje ukázka, hádáte anime. 4 možnosti nebo psaní, a sázka na název písničky.",
    how: ["Poslouchej ukázku", "Vyber nebo napiš anime", "Vsaď si na název písničky"],
    group: "hadani",
    min: 1,
    time: "10–15 min",
  },
  {
    id: "animedle",
    name: "Animedle",
    jp: "探偵",
    color: "#45e0b0",
    desc: "Hledáte tajné anime. Každý tip ukáže, jestli je novější, delší nebo líp hodnocené.",
    how: ["Tipni jakékoli anime", "Zelená sedí, žlutá je blízko", "Šipka říká výš nebo níž"],
    group: "hadani",
    min: 1,
    time: "10–20 min",
  },
  {
    id: "krillion",
    name: "Anime Krillion",
    jp: "深海",
    color: "#5fd4e6",
    desc: "„Anime by MAPPA.“ Platí cokoli správného, a jestli to platí, pozná hra sama. Čím vzácnější, tím víc bodů.",
    how: ["Napiš odpověď, která sedí na zadání", "Čím míň známá, tím víc bodů", "Stejná odpověď bere body oběma"],
    group: "chaos",
    min: 1,
    time: "10 min",
  },
  {
    id: "emoji",
    name: "Emoji kvíz",
    jp: "顔文字",
    color: "#ffb02e",
    desc: "Poznej anime podle 3–5 emoji. Buď z našich sad, nebo je vymýšlíte vy sami.",
    how: ["Luští se 3 až 5 emoji", "Máte pět pokusů", "Dřív znamená víc bodů"],
    group: "hadani",
    min: 1,
    time: "15–25 min",
  },
  {
    id: "reveal",
    name: "Odhalovačka",
    jp: "謎",
    color: "#ff8a70",
    desc: "Obal nebo postava se pomalu vynořuje z pixelů, detailu nebo dílků.",
    how: ["Obrázek se pomalu odkrývá", "Napiš, z jakého je anime", "Dřív znamená víc bodů"],
    group: "hadani",
    min: 1,
    time: "10–15 min",
  },
  {
    id: "quiz",
    name: "Rychlý kvíz",
    jp: "問答",
    color: "#8f8bff",
    desc: "Anime otázky se 4 možnostmi: postavy, openingy, studia, emoji i vaše listy.",
    how: ["Přečti otázku", "Klepni na odpověď", "Rychlost dělá body"],
    group: "show",
    min: 1,
    time: "10 min",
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
  moment: (
    <g {...S}>
      <rect x="30" y="44" width="140" height="84" rx="8" fill="#1d1b3a" />
      <path d="M30 44l8-26 136-12-4 26z" fill="#fff" />
      <path d="M52 17l14 24M82 14l14 24M112 11l14 24M142 9l14 24" />
      <rect x="42" y="58" width="116" height="58" rx="4" fill="#5ad1ff" />
      <path d="M42 116l30-30 20 18 24-28 42 40z" fill="#4c6ef5" />
      <circle cx="66" cy="74" r="8" fill="#ffcf3f" />
      <text x="126" y="98" textAnchor="middle" fontSize="42" fill="#fff36b" fontFamily="var(--display)">
        ?
      </text>
    </g>
  ),
  contact: (
    <g {...S}>
      <path d="M20 26h72v44H56l-16 16V70H20z" fill="#fff" />
      <path d="M108 44h72v44h-20v16l-16-16h-36z" fill="#ff8fc7" />
      <path d="M34 42h44M34 54h28" stroke="#6fd3a8" />
      <path d="M100 20l-10 34h18l-12 38 34-50h-20l12-22z" fill="#ffcf3f" />
      <path d="M124 60h42M124 72h26" stroke="#fff" />
    </g>
  ),
  forehead: (
    <g {...S}>
      <path d="M50 132q6-26 50-26t50 26z" fill="#4c6ef5" />
      <path d="M64 66h72q4 50-36 52-40-2-36-52z" fill="#ffd9b8" />
      <rect x="46" y="14" width="108" height="52" rx="10" fill="#1d1b3a" />
      <rect x="54" y="21" width="92" height="38" rx="4" fill="#fff36b" />
      <text x="100" y="49" textAnchor="middle" fontSize="24" fill={I} stroke="none" fontFamily="var(--display)">
        GOKU
      </text>
      <path d="M84 82v6M116 82v6" />
      <path d="M90 100q10-8 20 0" fill="none" />
    </g>
  ),
  taboo: (
    <g {...S}>
      <rect x="56" y="10" width="88" height="116" rx="10" fill="#fff" />
      <rect x="56" y="10" width="88" height="34" rx="10" fill="#ffcf3f" />
      <path d="M72 60h56M72 76h56M72 92h56M72 108h36" stroke="#ff4b3e" />
      <circle cx="146" cy="96" r="28" fill="#ff4b3e" />
      <path d="M130 80l32 32" strokeWidth="9" stroke="#fff" />
    </g>
  ),
  password: (
    <g {...S}>
      <path d="M24 24h112v64H84l-24 26V88H24z" fill="#fff" />
      <text x="80" y="70" textAnchor="middle" fontSize="42" fill={I} stroke="none" fontFamily="var(--display)">
        1
      </text>
      <circle cx="150" cy="88" r="26" fill="#ffcf3f" />
      <circle cx="150" cy="84" r="7" fill={I} />
      <path d="M150 86v18" strokeWidth="8" />
    </g>
  ),
  draw: (
    <g {...S}>
      <rect x="30" y="16" width="116" height="100" rx="6" fill="#fff" />
      <path d="M48 96q10-50 34-24t36-30" fill="none" stroke="#59c8ff" strokeWidth="7" />
      <circle cx="62" cy="44" r="10" fill="#ff4b3e" />
      <path d="M112 100l46-66 18 12-46 66-22 8z" fill="#ffcf3f" />
      <path d="M150 46l18 12" />
    </g>
  ),
  scale: (
    <g {...S}>
      <path d="M22 112a78 78 0 01156 0z" fill="#fff" />
      <path d="M22 112a78 78 0 0130-61l48 61z" fill="#59c8ff" />
      <path d="M178 112a78 78 0 00-30-61l-48 61z" fill="#ff4b3e" />
      <path d="M100 112l28-62" strokeWidth="9" />
      <circle cx="100" cy="112" r="13" fill="#ffcf3f" />
    </g>
  ),
  bomb: (
    <g {...S}>
      <circle cx="90" cy="80" r="46" fill="#2b2840" />
      <rect x="106" y="26" width="26" height="22" rx="4" fill="#6d6a8a" transform="rotate(38 119 37)" />
      <path d="M130 30q14-20 30-8" fill="none" stroke="#c98a4c" strokeWidth="6" />
      <path d="M164 6l4 12 12-4-6 11 11 6-13 3 1 13-9-9-9 8 1-13-12-4 12-5-4-11 10 6z" fill="#ffcf3f" />
      <path d="M62 64q8-16 24-18" fill="none" stroke="#fff" />
    </g>
  ),
  five: (
    <g {...S}>
      <path d="M72 124V74L54 50q-4-10 6-10l18 20V18q0-8 8-8t8 8v34V10q0-8 8-8t8 8v42V16q0-8 8-8t8 8v42l6-22q4-8 12-4v60l-14 32z" fill="#ffd9b8" />
      <path d="M72 108h58" stroke="#ff4b3e" strokeWidth="9" />
    </g>
  ),
  same: (
    <g {...S}>
      <circle cx="68" cy="68" r="42" fill="#ff8fc7" />
      <circle cx="132" cy="68" r="42" fill="#fff" />
      <path d="M100 41a42 42 0 010 54 42 42 0 010-54z" fill="#ffcf3f" />
      <path d="M50 60v6M68 60v6M132 60v6M150 60v6M52 82q8 6 14 0M134 82q8 6 14 0" fill="none" />
    </g>
  ),
  deaf: (
    <g {...S}>
      <circle cx="100" cy="76" r="42" fill="#ffd9b8" />
      <path d="M50 80a50 50 0 01100 0" fill="none" strokeWidth="13" />
      <path d="M50 80a50 50 0 01100 0" fill="none" stroke="#a3d95b" strokeWidth="6" />
      <rect x="38" y="66" width="24" height="38" rx="9" fill="#ff4b3e" />
      <rect x="138" y="66" width="24" height="38" rx="9" fill="#ff4b3e" />
      <path d="M82 72l10 4-10 4M118 72l-10 4 10 4" fill="none" />
      <ellipse cx="100" cy="98" rx="9" ry="7" fill={I} />
      <path d="M20 60l10 6M16 84h12M180 60l-10 6M184 84h-12" />
    </g>
  ),
  reverse: (
    <g {...S}>
      <rect x="78" y="10" width="44" height="66" rx="22" fill="#e9edff" />
      <path d="M78 34h44M78 50h44" />
      <path d="M62 56q0 40 38 40t38-40M100 96v26M76 124h48" fill="none" strokeWidth="6" />
      <path d="M46 40L18 66l28 26V76h14V56H46z" fill="#ff4b3e" />
      <path d="M154 40l28 26-28 26V76h-14V56h14z" fill="#ffcf3f" />
    </g>
  ),
  quote: (
    <g {...S}>
      <path d="M22 18h156v74H96l-28 28V92H22z" fill="#fff" />
      <path d="M46 66q-6-22 16-32l4 8q-8 4-8 10h10v18H48zM86 66q-6-22 16-32l4 8q-8 4-8 10h10v18H88z" fill="#ff4b3e" />
      <path d="M126 66h4M142 66h4M158 66h4" strokeWidth="8" />
    </g>
  ),
  truth: (
    <g {...S}>
      <rect x="22" y="26" width="74" height="84" rx="10" fill="#39d98a" transform="rotate(-6 59 68)" />
      <rect x="104" y="26" width="74" height="84" rx="10" fill="#ff4b3e" transform="rotate(6 141 68)" />
      <path d="M40 70l14 14 26-32" fill="none" stroke="#fff" strokeWidth="10" />
      <path d="M124 50l34 34M158 50l-34 34" stroke="#fff" strokeWidth="10" />
    </g>
  ),
  rank: (
    <g {...S}>
      <path d="M24 124V76h50v48zM126 124V88h50v36z" fill="#e9edff" />
      <path d="M74 124V46h52v78z" fill="#ffcf3f" />
      <text x="100" y="94" textAnchor="middle" fontSize="34" fill={I} stroke="none" fontFamily="var(--display)">
        ?
      </text>
      <path d="M100 6l7 14 15 2-11 10 3 15-14-7-14 7 3-15-11-10 15-2z" fill="#ff4b3e" />
    </g>
  ),
  tower: (
    <g {...S}>
      <path d="M56 126l10-88h68l10 88z" fill="#3a4b9c" />
      <path d="M62 96h76M66 66h68" />
      <path d="M50 38h100l-16-16H66z" fill="#ff4b3e" />
      <path d="M100 22V4M100 4l18 6-18 6" fill="#ffcf3f" />
      <path d="M82 76h12v12H82zM106 76h12v12h-12zM82 106h12v12H82zM106 46h12v12h-12z" fill="#ffe48a" />
    </g>
  ),
  jeopardy: (
    <g {...S}>
      <rect x="24" y="14" width="152" height="76" rx="6" fill="#2743b8" />
      <path d="M62 14v76M100 14v76M138 14v76M24 40h152M24 65h152" stroke="#8fa8ff" />
      <path d="M62 40h38v25H62z" fill="#ffcf3f" />
      <path d="M66 126q0-26 34-26t34 26z" fill="#ff4b3e" />
      <path d="M56 126h88" strokeWidth="8" />
    </g>
  ),
  weakest: (
    <g {...S}>
      <path d="M36 62q6-50 64-50t64 50q-16-12-32 0-16-12-32 0-16-12-32 0-16-12-32 0z" fill="#ff4b3e" />
      <path d="M68 62q4-40 32-50 28 10 32 50-16-12-32 0-16-12-32 0z" fill="#fff" />
      <path d="M36 62l52 44M164 62l-52 44M68 62l24 42M132 62l-24 42" fill="none" />
      <circle cx="100" cy="106" r="13" fill="#ffd9b8" />
      <path d="M86 132q2-14 14-14t14 14" fill="#4c6ef5" />
    </g>
  ),
  feud: (
    <g {...S}>
      <rect x="34" y="12" width="132" height="110" rx="10" fill="#7a3b12" />
      <path d="M46 24h108v18H46zM46 50h108v18H46zM46 76h108v18H46z" fill="#ffcf3f" />
      <path d="M56 33h50M56 59h34" />
      <path d="M66 100l12 14M78 100l-12 14M94 100l12 14M106 100l-12 14M122 100l12 14M134 100l-12 14" stroke="#ff4b3e" strokeWidth="6" />
    </g>
  ),
  wheel: (
    <g {...S}>
      <circle cx="100" cy="74" r="54" fill="#fff" />
      {["#ff4b3e", "#ffcf3f", "#59c8ff", "#39d98a", "#ff7ad9", "#b78bff"].map((c, i) => {
        const a = (i * Math.PI) / 3;
        const b = a + Math.PI / 3;
        return <path key={c} d={`M100 74L${100 + 54 * Math.cos(a)} ${74 + 54 * Math.sin(a)}A54 54 0 01${100 + 54 * Math.cos(b)} ${74 + 54 * Math.sin(b)}z`} fill={c} />;
      })}
      <circle cx="100" cy="74" r="12" fill="#fff" />
      <path d="M88 6h24l-12 22z" fill={I} />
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
