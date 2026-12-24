// Výběr anime do her: master vyřadí kousky, které nikdo nezná. Pamatuje si to jeho mobil.
import { useEffect, useMemo, useState } from "react";
import type { RoomView, Tier } from "../../shared/protocol";
import { normalize } from "../../shared/text";
import { useAnimeIndex } from "../animeIndex";
import type { RoomConn } from "../net";
import { store } from "../storage";
import { TIER_NAME } from "./OpeningScreen";

type Filter = "off" | Tier;

/** Nová místnost dostane výběr, který si master uložil minule. */
export function useSavedPool(view: RoomView, conn: RoomConn) {
  const isMaster = !!view.me?.isMaster;
  const send = conn.send;
  useEffect(() => {
    const saved = store.pool();
    if (isMaster && !view.offSet && saved) send({ t: "pool", off: saved });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMaster, view.code]);
}

export function AnimePool({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const index = useAnimeIndex();
  const [filter, setFilter] = useState<Filter>("off");
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);
  const off = useMemo(() => new Set(view.off ?? []), [view.off]);
  // Právě vrácené anime ze záložky „Vyřazená“ hned nezmizí, ať se dá omyl vzít zpátky.
  const [shownOff, setShownOff] = useState<Set<number>>(new Set(view.off ?? []));
  if (!index) return <p className="muted">Načítám anime…</p>;

  const save = (next: Set<number> | null) => {
    const list = next ? [...next] : null;
    store.setPool(list);
    conn.send({ t: "pool", off: list });
  };
  const toggle = (id: number) => {
    const next = new Set(off);
    if (!next.delete(id)) next.add(id);
    save(next);
    setShownOff((s) => new Set(s).add(id));
  };

  const text = normalize(q);
  const list = index.anime
    .filter((a) => (text ? [a.title, ...a.alts].some((t) => normalize(t).includes(text)) : filter === "off" ? off.has(a.id) || shownOff.has(a.id) : a.tier === filter))
    .sort((a, b) => a.pop - b.pop);
  const filters: { v: Filter; label: string; n: number }[] = [
    { v: "off", label: "Vyřazená", n: off.size },
    ...(["niche", "mid", "known"] as Tier[]).map((t) => ({ v: t, label: TIER_NAME[t][0].toUpperCase() + TIER_NAME[t].slice(1), n: index.anime.filter((a) => a.tier === t).length })),
  ];
  const copy = async () => {
    const names = index.anime.filter((a) => off.has(a.id)).map((a) => a.title);
    try {
      await navigator.clipboard.writeText(`Vyřadit z her:\n${names.join("\n")}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* prohlížeč nedovolil */
    }
  };

  return (
    <div className="pool">
      <p>
        Ve hrách je <b>{index.anime.length - off.size}</b> z {index.anime.length} anime. Klepnutím anime vyřadíš nebo vrátíš.
      </p>
      <input type="search" value={q} placeholder="Hledat anime…" aria-label="Hledat anime" onChange={(e) => setQ(e.target.value)} />
      {!text && (
        <div className="chips-row" role="tablist" aria-label="Které anime ukázat">
          {filters.map((f) => (
            <button
              key={f.v}
              role="tab"
              aria-selected={filter === f.v}
              className={`pill ${filter === f.v ? "on" : ""}`}
              onClick={() => {
                setFilter(f.v);
                setShownOff(new Set(off));
              }}
            >
              {f.label} <span className="pill-count">{f.n}</span>
            </button>
          ))}
        </div>
      )}
      <ul className="pool-list">
        {list.map((a) => {
          const on = !off.has(a.id);
          return (
            <li key={a.id}>
              <button className={on ? "" : "off"} aria-pressed={on} onClick={() => toggle(a.id)}>
                {a.cover ? <img src={a.cover} alt="" loading="lazy" /> : <span className="pool-noimg">🎬</span>}
                <span className="pool-name">
                  <b>{a.title}</b>
                  <small>{a.seenBy.join(", ")}</small>
                </span>
                <span className="pool-state">{on ? "✔ ve hře" : "✕ vyřazené"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!list.length && <p className="muted">Nic takového tu není.</p>}
      <div className="pool-foot">
        <button className="btn small" onClick={() => confirm("Vrátit výchozí výběr?") && (save(null), setShownOff(new Set(index.off)))}>
          Vrátit výchozí
        </button>
        <button className="btn small" onClick={copy}>
          {copied ? "Zkopírováno" : "Zkopírovat vyřazená"}
        </button>
      </div>
      <p className="muted small">Seřazené od nejmíň známých. Výběr si pamatuje tenhle mobil i pro další místnosti.</p>
    </div>
  );
}
