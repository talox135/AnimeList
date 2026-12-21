// Seznam anime (pro našeptávač a nastavení her). Stáhne se jednou za návštěvu.
import { useEffect, useState } from "react";
import type { AnimeIndex } from "../shared/protocol";
import { normalize } from "../shared/text";

let cache: AnimeIndex | null = null;
let pending: Promise<AnimeIndex> | null = null;

export function loadAnimeIndex(): Promise<AnimeIndex> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch("/api/anime")
      .then((r) => r.json() as Promise<AnimeIndex>)
      .then((d) => (cache = d))
      .catch((e) => {
        pending = null;
        throw e;
      });
  }
  return pending;
}

export function useAnimeIndex(): AnimeIndex | null {
  const [data, setData] = useState<AnimeIndex | null>(cache);
  useEffect(() => {
    if (!data) loadAnimeIndex().then(setData).catch(() => {});
  }, [data]);
  return data;
}

export interface Suggestion {
  id: number;
  title: string;
  hint: string | null; // jiný název, podle kterého se to našlo
}

/** Našeptávač: nejdřív názvy, které daným textem začínají, pak ty, které ho obsahují. */
export function suggest(index: AnimeIndex | null, text: string, limit = 6): Suggestion[] {
  const q = normalize(text);
  if (!index || q.length < 2) return [];
  const scored: { s: Suggestion; score: number }[] = [];
  for (const a of index.anime) {
    let best = -1;
    let hint: string | null = null;
    for (const [i, t] of [a.title, ...a.alts].entries()) {
      const n = normalize(t);
      let score = -1;
      if (n.startsWith(q)) score = 3;
      else if (n.split(" ").some((w) => w.startsWith(q))) score = 2;
      else if (q.length >= 5 && n.includes(q)) score = 1;
      if (score > best) {
        best = score;
        hint = i === 0 ? null : t;
      }
    }
    if (best > 0) scored.push({ s: { id: a.id, title: a.title, hint }, score: best });
  }
  return scored
    .sort((x, y) => y.score - x.score || x.s.title.length - y.s.title.length)
    .slice(0, limit)
    .map((x) => x.s);
}
