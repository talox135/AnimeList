/** Rozdělí text na jednotlivá emoji (grafémy). Vrátí null, když je tam i něco jiného než emoji. */
export function splitEmoji(input: string): string[] | null {
  const text = input.replace(/\s+/g, "");
  if (!text) return [];
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  const parts = Seg ? Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(text), (x) => x.segment) : Array.from(text);
  for (const g of parts) {
    if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) return null;
    // Písmena a číslice nepustíme (ani 1️⃣), ať se do emoji nedá napsat název.
    if (/[\p{L}\p{N}]/u.test(g)) return null;
  }
  return parts;
}

export const EMOJI_MIN = 3;
export const EMOJI_MAX = 5;
