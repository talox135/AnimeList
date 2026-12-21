// Když se mezitím nasadí nová verze webu, nabídne obnovení stránky
// (místnost i body zůstanou, po obnovení se automaticky připojíš zpátky).
import { useEffect, useState } from "react";

function currentScript(): string | null {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return s ? new URL(s.src).pathname : null;
}

async function latestScript(): Promise<string | null> {
  try {
    const html = await (await fetch("/", { cache: "no-store" })).text();
    return html.match(/\/assets\/index-[^"']+\.js/)?.[0] ?? null;
  } catch {
    return null;
  }
}

export function UpdateBanner() {
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    const mine = currentScript();
    if (!mine) return; // vývojový režim
    let stopped = false;
    const check = async () => {
      const latest = await latestScript();
      if (!stopped && latest && latest !== mine) setOutdated(true);
    };
    const id = window.setInterval(check, 60_000);
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    void check();
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  if (!outdated) return null;
  return (
    <button className="update-banner" onClick={() => location.reload()}>
      ✨ Je nová verze, klepni pro obnovení
    </button>
  );
}
