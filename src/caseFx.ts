// Co se stane, když bedna padne na danou hru: hláška, pohyb karty, emoji a zvuky. Klidně připisujte.
import type { GameKind } from "../shared/protocol";
import type { Sfx } from "./fx";

export interface Land {
  line: string;
  e: string[];
  /** Kudy letí emoji: déšť shora, bubliny zdola, výbuch ze středu. */
  how: "rain" | "rise" | "boom";
  /** Jak se karta předvede, viz .won-* v party.css. */
  move: "stamp" | "boom" | "shake" | "flip" | "spin" | "blur" | "sink" | "blink" | "tilt" | "wave" | "drop" | "grow";
  sfx: Sfx[];
}

export const LAND: Record<GameKind, Land> = {
  mecha: { line: "Všichni do kokpitu! A kde je zase ta páka?", e: ["🤖", "🔧", "⚙️", "🚨"], how: "boom", move: "shake", sfx: ["alarm", "boom"] },
  impostor: { line: "Jeden z vás lže. Tvař se nenápadně.", e: ["🔪", "👀", "🎭", "🤥"], how: "rise", move: "blink", sfx: ["bad", "drum"] },
  case: { line: "Detektivové, kafe do ruky a jdeme na to.", e: ["🔍", "📁", "☕", "🕵️"], how: "rain", move: "stamp", sfx: ["hit", "drum"] },
  moment: { line: "Spoilery jen na vlastní nebezpečí.", e: ["🎬", "🍿", "🎞️", "😭"], how: "rain", move: "stamp", sfx: ["hit", "good"] },
  contact: { line: "Bip bip, příjem. Rozumí mi tu vůbec někdo?", e: ["📡", "📻", "🛸", "❓"], how: "rise", move: "wave", sfx: ["alarm", "pop"] },
  forehead: { line: "Telefon na čelo. Důstojnost zůstala doma.", e: ["📱", "🤳", "🤪", "🫠"], how: "boom", move: "tilt", sfx: ["pop", "good"] },
  taboo: { line: "Tohle neříkej. A tohle taky ne. Vlastně radši mlč.", e: ["🤐", "🚫", "🔇", "🫢"], how: "rain", move: "stamp", sfx: ["alarm", "hit"] },
  password: { line: "Jedno slovo. Ne, „ehm“ se počítá taky.", e: ["☝️", "🤏", "🗝️", "💬"], how: "rise", move: "grow", sfx: ["pop", "good"] },
  draw: { line: "Dneska vznikne umění. Nebo aspoň něco s nohama.", e: ["🎨", "🖍️", "✏️", "🖼️"], how: "boom", move: "tilt", sfx: ["pop", "good"] },
  scale: { line: "Nalaďte se na stejnou vlnu. Bzzzzz.", e: ["🌊", "📶", "🧠", "🏄"], how: "rise", move: "wave", sfx: ["charge", "good"] },
  bomb: { line: "Tik. Ťak. Hlavně s tím neházejte!", e: ["💣", "💥", "🔥", "🧨"], how: "boom", move: "boom", sfx: ["boom", "alarm"] },
  five: { line: "Pět věcí! Rychle! Proč máš zrovna teď v hlavě prázdno?", e: ["🖐️", "⏱️", "😰", "💨"], how: "boom", move: "shake", sfx: ["alarm", "hit"] },
  same: { line: "Myslete všichni na to samé. Ne, na tohle ne.", e: ["👯", "🧠", "🔗", "💞"], how: "rise", move: "grow", sfx: ["pop", "good"] },
  deaf: { line: "COŽE? JAKÉ BOTY?", e: ["🎧", "👂", "🗣️", "🤷"], how: "rain", move: "shake", sfx: ["charge", "bad"] },
  reverse: { line: "!uktápzop ej onhcešV", e: ["⏪", "🙃", "🔄", "🎙️"], how: "rise", move: "flip", sfx: ["whoosh", "pop"] },
  quote: { line: "Omae wa mou… jak to bylo dál?", e: ["💬", "📢", "😤", "👊"], how: "boom", move: "stamp", sfx: ["hit", "gong"] },
  truth: { line: "Tahle věta je lež. Nebo ne?", e: ["🤥", "✅", "❌", "🧐"], how: "rain", move: "flip", sfx: ["good", "bad"] },
  rank: { line: "Kdo je nejlepší? Hádka začíná právě teď.", e: ["🥇", "🥈", "🥉", "📈"], how: "rise", move: "grow", sfx: ["drum", "good"] },
  tower: { line: "Je to vaše konečná odpověď?", e: ["💰", "💎", "🪙", "🎩"], how: "rain", move: "drop", sfx: ["drum", "fanfare"] },
  jeopardy: { line: "Risk je zisk. Většinou teda ne.", e: ["🎲", "💸", "📉", "😬"], how: "rain", move: "spin", sfx: ["drum", "bad"] },
  weakest: { line: "Padáky si prosím připravte předem.", e: ["🪂", "👋", "😇", "🕳️"], how: "rain", move: "drop", sfx: ["whoosh", "boom"] },
  feud: { line: "Tým proti týmu. Tady kamarádství končí.", e: ["🥊", "⚔️", "😡", "🏆"], how: "boom", move: "shake", sfx: ["gong", "hit"] },
  wheel: { line: "Bedna se dotočila a teď se bude točit kolo.", e: ["🎡", "🍀", "🌀", "😵‍💫"], how: "boom", move: "spin", sfx: ["whoosh", "fanfare"] },
  whoami: { line: "Kdo jsem? Na Silvestra dost dobrá otázka.", e: ["❓", "🎭", "🪞", "🤔"], how: "rise", move: "flip", sfx: ["pop", "gong"] },
  opening: { line: "Hlasivky připravit, sousedi prominou.", e: ["🎵", "🎤", "🎸", "🎶"], how: "rise", move: "wave", sfx: ["good", "fanfare"] },
  animedle: { line: "Zelená, žlutá, panika.", e: ["🟩", "🟨", "⬛", "🕵️"], how: "rain", move: "drop", sfx: ["pop", "good"] },
  krillion: { line: "Jdeme ke dnu! Krevety už salutují.", e: ["🦐", "🫧", "🐋", "🦑"], how: "rise", move: "sink", sfx: ["whoosh", "drum"] },
  emoji: { line: "Od teď už mluvíme jenom v emoji.", e: ["😂", "🥶", "👹", "🍥", "💀", "🤯"], how: "boom", move: "grow", sfx: ["pop", "good"] },
  reveal: { line: "Zaostři… ještě trochu… ne, nemáš špinavý brýle.", e: ["👓", "🔎", "🟦", "🟧"], how: "rise", move: "blur", sfx: ["charge", "good"] },
  quiz: { line: "Nejdřív klikat, myslet až potom.", e: ["❓", "⚡", "🧠", "🔔"], how: "boom", move: "stamp", sfx: ["alarm", "good"] },
};
