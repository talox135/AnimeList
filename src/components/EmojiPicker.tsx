// Výběr emoji s vyhledáváním česky i anglicky. Seznam (src/data/emoji-list.json) je z Unicode CLDR
// a stáhne se, až když je potřeba. Do té doby je tu aspoň sada nejčastějších.
import { useEffect, useMemo, useRef, useState } from "react";
import { splitEmoji } from "../../shared/emoji";
import { normalize } from "../../shared/text";

type Row = [emoji: string, name: string, words: string];
type Group = { n: string; e: Row[] };

let cache: Group[] | null = null;
async function loadAll(): Promise<Group[]> {
  cache ??= (await import("../data/emoji-list.json")).default as unknown as Group[];
  return cache;
}

const score = (row: Row, q: string): number => {
  const name = row[1].split(" ");
  const words = row[2].split(" ");
  if (name.includes(q)) return 5;
  if (words.includes(q)) return 4;
  if (name.some((w) => w.startsWith(q))) return 3;
  if (words.some((w) => w.startsWith(q))) return 2;
  return q.length >= 4 && (row[1].includes(q) || row[2].includes(q)) ? 1 : 0;
};

/** Najde emoji podle slov. Když nic nesedí, zkracuje slova od konce, takže projde i „králíka“ nebo „meče“. */
export function searchEmoji(all: Group[], text: string): string[] {
  const words = normalize(text).split(" ").filter(Boolean);
  if (!words.length) return [];
  const rows = all.flatMap((g) => g.e);
  const run = (qs: string[], every: boolean) =>
    rows
      .map((r) => {
        const s = qs.map((q) => score(r, q));
        return { e: r[0], s: every && s.includes(0) ? 0 : s.reduce((a, b) => a + b, 0) };
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.e);
  for (let cut = 0; cut <= 3; cut++) {
    const qs = words.map((w) => w.slice(0, Math.max(3, w.length - cut)));
    // Nejdřív to, co sedí na všechna slova, pak aspoň na některé.
    const hit = [...new Set([...run(qs, true), ...(words.length > 1 ? run(qs, false) : [])])];
    if (hit.length) return hit.slice(0, 160);
  }
  return [];
}

const ICON: Record<string, string> = { Nejčastější: "⭐", Smajlíci: "😀", Lidi: "🧑", "Zvířata a příroda": "🐰", Jídlo: "🍜", "Místa a doprava": "🏯", Zábava: "🎮", Věci: "🗡️", Symboly: "❤️", Vlajky: "🏴‍☠️" };

export function EmojiPicker({ common, onPick }: { common: string[]; onPick: (e: string) => void }) {
  const [all, setAll] = useState<Group[] | null>(cache);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("Nejčastější");
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true;
    loadAll().then((g) => on && setAll(g)).catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  const found = useMemo(() => (q.trim() && all ? searchEmoji(all, q) : null), [q, all]);
  const list = found ?? (tab === "Nejčastější" ? common : (all?.find((g) => g.n === tab)?.e.map((r) => r[0]) ?? common));
  useEffect(() => {
    if (grid.current) grid.current.scrollTop = 0;
  }, [tab, q]);

  const type = (v: string) => {
    // Emoji z klávesnice telefonu jdou rovnou do odpovědi, slova hledají.
    const typed = v.match(/[^\p{L}\p{N}\s.,!?'-]+/gu)?.join("") ?? "";
    const parts = typed ? splitEmoji(typed) : null;
    if (parts?.length) {
      parts.forEach(onPick);
      setQ("");
    } else setQ(v);
  };

  return (
    <div className="picker">
      <div className="picker-search">
        <input type="text" value={q} onChange={(e) => type(e.target.value)} placeholder="Hledej: králík, sword, oheň…" aria-label="Hledat emoji" autoComplete="off" autoCorrect="off" spellCheck={false} />
        {q && (
          <button className="icon-btn" onClick={() => setQ("")} aria-label="Smazat hledání">
            ✕
          </button>
        )}
      </div>
      {!q.trim() && all && (
        <div className="picker-tabs" role="tablist" aria-label="Druhy emoji">
          {["Nejčastější", ...all.map((g) => g.n)].map((n) => (
            <button key={n} role="tab" aria-selected={tab === n} aria-label={n} title={n} className={tab === n ? "on" : ""} onClick={() => setTab(n)}>
              {ICON[n]}
            </button>
          ))}
        </div>
      )}
      <div className="palette" ref={grid}>
        {list.map((e) => (
          <button key={e} onClick={() => onPick(e)}>
            {e}
          </button>
        ))}
      </div>
      {found?.length === 0 && <p className="muted small center">Nic takového tu není. Zkus jiné slovo, klidně anglicky.</p>}
    </div>
  );
}
