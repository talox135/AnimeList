// Porovnávání názvů anime: odolné vůči velkým písmenům, diakritice, interpunkci
// i drobným překlepům (autokorekce na mobilu).

export function normalize(s: string): string {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`´]/g, "")
    .replace(/√/g, " root ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function bigrams(s: string): Map<string, number> {
  const t = ` ${s} `;
  const m = new Map<string, number>();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** Podobnost 0–1 (Dice koeficient na dvojicích písmen). */
export function similarity(a: string, b: string): number {
  a = normalize(a);
  b = normalize(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  for (const [g, n] of A) inter += Math.min(n, B.get(g) ?? 0);
  let total = 0;
  for (const n of A.values()) total += n;
  for (const n of B.values()) total += n;
  return (2 * inter) / total;
}

const STOP = new Set(["the", "a", "an", "of", "no", "wa", "to", "in", "season", "movie", "film"]);

/** Klíč série: slova před dvojtečkou bez výplňových slov ("Tokyo Ghoul:re" -> ["tokyo","ghoul"]). */
function franchiseWords(title: string): string[] {
  const head = title.split(/[:：]| [-–] /)[0] ?? title;
  return normalize(head)
    .split(" ")
    .filter((w) => w && !STOP.has(w));
}

/** Patří dva názvy ke stejné sérii? (Tokyo Ghoul / Tokyo Ghoul √A / Tokyo Ghoul:re ano, Tokyo Revengers ne) */
export function sameFranchise(a: string, b: string): boolean {
  const A = franchiseWords(a);
  const B = franchiseWords(b);
  if (!A.length || !B.length) return false;
  const [short, long] = A.length <= B.length ? [A, B] : [B, A];
  if (short.every((w, i) => long[i] === w)) return true;
  return A.length >= 3 && B.length >= 3 && A.slice(0, 3).join(" ") === B.slice(0, 3).join(" ");
}
