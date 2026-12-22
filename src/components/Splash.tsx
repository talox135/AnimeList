// Titulní karta při startu hry + společné efekty (správně, vedle, další kolo, vítězství).
import { useEffect, useRef, useState } from "react";
import type { GameKind, RoomView } from "../../shared/protocol";
import { GameArt, gameMeta } from "../games";
import { buzz, fx, setHostAudio, sfx } from "../fx";

/** Hry, kde v každém kole hrají všichni, takže nula bodů znamená „vedle“. */
const EVERYONE: GameKind[] = ["impostor", "case", "same", "quote", "truth", "rank"];

export const SPLASH_MS = 2800;

export function Splash({ id }: { id: GameKind }) {
  const m = gameMeta(id);
  return (
    <div className="titlecard" style={{ ["--world" as string]: m.color }}>
      <div className="tc-rays" />
      <div className="tc-jp" lang="ja">
        {m.jp}
      </div>
      <div className="tc-art">
        <GameArt id={id} />
      </div>
      <div className="tc-name">{m.name}</div>
      <ul className="tc-how">
        {m.how.map((h, i) => (
          <li key={h} style={{ animationDelay: `${0.55 + i * 0.22}s` }}>
            {h}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Snap {
  kind: string | null;
  stage: string | null;
  index: number;
}

const snap = (v: RoomView): Snap => {
  const g = v.phase === "game" ? v.game : null;
  if (!g) return { kind: null, stage: null, index: 0 };
  return { kind: g.kind, stage: g.stage, index: g.kind === "mecha" ? g.wave : "index" in g ? g.index : 0 };
};

/** Sleduje změny stavu hry a spouští k nim zvuky a animace. Vrací hru, jejíž titulka se má ukázat. */
export function useGameFx(view: RoomView | null): GameKind | null {
  const prev = useRef<Snap | null>(null);
  const [splash, setSplash] = useState<GameKind | null>(null);

  const screenOnline = !!view?.players.some((p) => p.role === "screen" && p.connected);
  const isScreen = view?.me?.role === "screen";
  setHostAudio(!!view && (isScreen || (!screenOnline && !!view.me?.isMaster)));

  const world = view?.phase === "game" && view.game ? view.game.kind : view ? "lobby" : "home";
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.world = world;
    const m = world !== "home" && world !== "lobby" ? gameMeta(world) : null;
    if (m?.auto) {
      root.dataset.auto = m.auto;
      root.style.setProperty("--world", m.color);
    }
    return () => {
      root.dataset.world = "home";
      delete root.dataset.auto;
      root.style.removeProperty("--world");
    };
  }, [world]);

  useEffect(() => {
    if (!view) return;
    const was = prev.current;
    const now = snap(view);
    prev.current = now;
    if (!was) return; // první načtení, nic nepřehráváme
    if (now.kind && now.kind !== was.kind) {
      setSplash(now.kind as GameKind);
      sfx("gong");
      sfx("whoosh", true);
      window.scrollTo(0, 0);
      return;
    }
    const g = view.phase === "game" ? view.game : null;
    if (now.kind !== was.kind || now.index !== was.index || now.stage !== was.stage) window.scrollTo({ top: 0, behavior: "smooth" });
    if (!g) return;
    if (now.index !== was.index && now.stage !== "final" && g.kind !== "jeopardy") {
      const word = g.kind === "mecha" ? "Vlna" : g.kind === "case" ? "Případ" : g.kind === "quiz" ? "Otázka" : g.kind === "reveal" ? "Obrázek" : g.kind === "tower" ? "Patro" : "Kolo";
      fx({ t: "wipe", text: `${word} ${now.index + 1}` });
      sfx("whoosh");
      return;
    }
    if (now.stage === was.stage) return;
    if (now.stage === "final") {
      sfx("fanfare", true);
      fx({ t: "firework", count: 8 });
      return;
    }
    const over = now.stage === "reveal" || (g.kind === "mecha" && (now.stage === "clear" || now.stage === "lost"));
    if (!over) return;
    if (g.kind === "mecha") {
      const win = now.stage === "clear";
      fx({ t: "impact", jp: win ? "勝利" : "敗北", text: win ? "Kaiju je dole!" : "Mecha to nevydržela", tone: win ? "gold" : "bad" });
      sfx(win ? "good" : "bad");
      if (win) {
        sfx("fanfare", true);
        fx({ t: "confetti", amount: 120 });
        fx({ t: "firework", count: 5 });
      }
      return;
    }
    if (isScreen) {
      sfx("gong", true);
      fx({ t: "firework", count: 2 });
      return;
    }
    const pts = "lastPoints" in g && g.lastPoints ? g.lastPoints : null;
    const party = "inGame" in g;
    const id = party ? view.me?.id : "myTeamId" in g ? g.myTeamId : null;
    if (!id || (party && "inGame" in g && !g.inGame)) return;
    const mine = pts?.[id] ?? 0;
    // Horká židle: body řeší jen ten, kdo hádal. Pomocník bez bodů nic neprohrál.
    if (g.kind === "whoami" && mine === 0 && !g.cards.some((c) => c.teamId === id)) return;
    if (g.kind === "emoji" && mine === 0 && g.composerTeamId === id) return;
    // Kde neodpovídali všichni, tam nula není prohra.
    if (party && mine === 0 && !EVERYONE.includes(g.kind)) return;
    if (mine > 0) {
      fx({ t: "impact", jp: mine >= 900 ? "ドドーン！" : "ドン！", text: `+${mine}`, tone: mine >= 900 ? "gold" : "good" });
      fx({ t: "confetti", amount: mine >= 900 ? 130 : 70 });
      sfx("good");
      buzz([30, 40, 60]);
    } else {
      fx({ t: "impact", jp: "ガーン", text: mine < 0 ? `${mine}` : "Tentokrát nic", tone: "bad" });
      fx({ t: "shake" });
      sfx("bad");
      buzz(160);
    }
  }, [view, isScreen]);

  useEffect(() => {
    if (!splash) return;
    const t = window.setTimeout(() => setSplash(null), SPLASH_MS);
    return () => window.clearTimeout(t);
  }, [splash]);

  return splash;
}
