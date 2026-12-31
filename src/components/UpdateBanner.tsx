// Když se mezitím nasadí nová verze webu, v lobby se stránka obnoví sama, během hry to jen nabídne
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

const TRIED = "as:reloaded";

/** V lobby není o co přijít. Kdo zrovna něco píše, nastavuje nebo kouká na bednu, toho nerušíme. */
function safeToReload(): boolean {
  const el = document.activeElement;
  const typing = !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  return document.documentElement.dataset.world === "lobby" && !typing && !document.querySelector(".sheet, .spin");
}

export function UpdateBanner() {
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    const mine = currentScript();
    if (!mine) return; // vývojový režim
    let stopped = false;
    const check = async () => {
      const latest = await latestScript();
      if (stopped || !latest || latest === mine) return;
      setOutdated(true);
      try {
        // Jen jednou na každou verzi, ať se stránka nikdy neobnovuje dokola.
        if (safeToReload() && sessionStorage.getItem(TRIED) !== latest) {
          sessionStorage.setItem(TRIED, latest);
          location.reload();
        }
      } catch {
        /* zůstane tlačítko */
      }
    };
    const id = window.setInterval(check, 20_000);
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
