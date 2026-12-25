// Balíčky témat: ručně psaná z content.ts a k nim dopočítaná z anime, která jsou zrovna ve hře.
import { SAME_TOPICS, TOPICS } from "./content";
import { byPopularity } from "./data";

const GENRES = ["Action", "Romance", "Fantasy", "Horror", "Comedy", "Sci-Fi", "Mystery", "Drama"];
/** Slavná anime s krátkým názvem, ať se zadání vejde na obrazovku. */
const famous = (n: number) => byPopularity().filter((a) => a.title.length <= 28).slice(0, n);

/** Bomba a Pět věcí: vyjmenovat jich jde víc. */
export function topics(): string[] {
  const more = famous(45).filter((a) => a.characters.length >= 10).map((a) => `Characters from ${a.title}`);
  // „Naruto characters“ a „Characters from Naruto“ je totéž.
  const own = new Set(TOPICS.map((t) => t.toLowerCase()));
  return [...TOPICS, ...more.filter((t) => !own.has(`${t.slice(16)} characters`.toLowerCase()))];
}

/** Dvě duše: jedna odpověď, na které se má parta shodnout. */
export function sameTopics(): string[] {
  return [
    ...SAME_TOPICS,
    ...famous(40).map((a) => `Best character in ${a.title}`),
    ...famous(20).map((a) => `Worst person in ${a.title}`),
    ...GENRES.map((g) => `Best ${g} anime`),
  ];
}
