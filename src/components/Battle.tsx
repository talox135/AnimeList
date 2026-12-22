// Mecha proti kaiju: vlastní kresby a scéna souboje (společná pro telefon i TV).
import type { ReactNode } from "react";
import type { MechaView } from "../../shared/protocol";

const S = { stroke: "var(--ink)", strokeWidth: 5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** Pět příšer: rýžový koláček, takoyaki, havraní démon, stínový brouk a silvestrovský drak. */
const KAIJU: ReactNode[] = [
  <g {...S} key="mochi">
    <path d="M40 210q-24-70 14-120 40-46 100-28 60 20 62 88 2 40-10 60z" fill="#f4f1ff" />
    <path d="M60 92q10-34 30-30-4 20 4 28M150 64q24-26 40-12-14 10-14 28" fill="#ff9db4" />
    <path d="M78 118l30 10-30 10zM176 118l-30 10 30 10z" fill="#ff4b3e" />
    <path d="M86 164q40 34 82 0l-6 26-16-10-18 16-18-16-16 10z" fill="#3a1424" />
    <path d="M36 170q-24 0-26 24 14 6 28-4M218 164q24 2 24 26-14 6-28-4" fill="#f4f1ff" />
  </g>,
  <g {...S} key="tako">
    <path d="M60 170q-40 0-44 40 24-4 34-18-2 22 14 22 6-10 16-18M196 170q40 0 44 40-24-4-34-18 2 22-14 22-6-10-16-18" fill="#c9502e" />
    <circle cx="128" cy="122" r="78" fill="#d98a3d" />
    <path d="M54 100q20-60 78-58 60 2 74 60-14 18-28 2-14 24-32 4-16 26-34 2-14 18-30 0-14 10-28-10z" fill="#5b2413" />
    <path d="M84 70l10 8M120 58l4 12M160 66l-8 10M104 84l8-4M144 86l10 4" stroke="#7fd069" />
    <circle cx="100" cy="134" r="15" fill="#fff" />
    <circle cx="156" cy="134" r="15" fill="#fff" />
    <circle cx="103" cy="136" r="6" fill="var(--ink)" />
    <circle cx="153" cy="136" r="6" fill="var(--ink)" />
    <path d="M82 116l30 8M174 116l-30 8" />
    <path d="M106 166q22 18 44 0" fill="none" />
  </g>,
  <g {...S} key="karasu">
    <path d="M108 92Q30 40 8 120q30-8 38 6-12 18 0 34 14-14 28-4 0 22 20 30zM148 92q78-52 100 28-30-8-38 6 12 18 0 34-14-14-28-4 0 22-20 30z" fill="#2c2450" />
    <path d="M86 212q-14-70 8-120 34-30 68 0 22 50 8 120z" fill="#43367a" />
    <path d="M94 62L78 18l34 26M162 62l16-44-34 26" fill="#ffcf3f" />
    <circle cx="128" cy="78" r="40" fill="#43367a" />
    <path d="M100 66l24 8-20 8zM156 66l-24 8 20 8z" fill="#ff4b3e" />
    <path d="M112 90h32l-16 36z" fill="#ffcf3f" />
    <path d="M104 142l12 10 12-10 12 10 12-10M106 168l11 9 11-9 11 9 11-9" fill="none" stroke="#8a7ad0" />
  </g>,
  <g {...S} key="mushi">
    <path d="M60 130L16 96M58 154l-46 4M66 178l-40 32M196 130l44-34M198 154l46 4M190 178l40 32" fill="none" strokeWidth="11" />
    <path d="M60 130L16 96M58 154l-46 4M66 178l-40 32M196 130l44-34M198 154l46 4M190 178l40 32" fill="none" stroke="#39d98a" strokeWidth="4" />
    <ellipse cx="128" cy="152" rx="76" ry="62" fill="#1f6b4a" />
    <path d="M128 92v120M70 124q58 26 116 0M60 168q68 28 136 0" fill="none" stroke="#134a33" />
    <path d="M84 84q0-46 44-46t44 46q0 28-44 28T84 84z" fill="#39d98a" />
    <path d="M100 42Q86 12 62 18M156 42q14-30 38-24" fill="none" />
    <circle cx="106" cy="78" r="16" fill="#ffcf3f" />
    <circle cx="150" cy="78" r="16" fill="#ffcf3f" />
    <path d="M106 68v20M150 68v20" strokeWidth="7" />
    <path d="M112 100l-6 16M144 100l6 16" />
  </g>,
  <g {...S} key="ryu">
    <path d="M30 214q-26-60 34-78-30-44 22-70 40-18 80 6 58 34 32 82 44 14 30 60z" fill="#c4262e" />
    <path d="M94 214q-10-50 34-52t38 52z" fill="#ffcf3f" />
    <path d="M100 180h54M96 198h64" stroke="#c98b12" />
    <path d="M84 62Q60 40 68 8q24 10 34 40M172 62q24-22 16-54-24 10-34 40" fill="#ffcf3f" />
    <path d="M82 92q46-28 92 0-4 50-46 54-42-4-46-54z" fill="#e0453a" />
    <path d="M94 92l28 10-24 10zM162 92l-28 10 24 10z" fill="#fff36b" />
    <path d="M102 126q26 12 52 0l-6 16-8-8-12 12-12-12-8 8z" fill="#fff" />
    <path d="M80 116q-34-6-52 14M176 116q34-6 52 14" fill="none" stroke="#ffcf3f" />
    <path d="M128 60l-10-18 10-14 10 14z" fill="#59e0ff" />
  </g>,
];

export function Kaiju({ look }: { look: number }) {
  return (
    <svg className="kaiju-svg" viewBox="0 0 256 220" aria-hidden>
      {KAIJU[look % KAIJU.length]}
    </svg>
  );
}

export function MechaBot({ hurt = false }: { hurt?: boolean }) {
  return (
    <svg className="mecha-svg" viewBox="0 0 220 220" aria-hidden>
      <g {...S}>
        <path d="M70 158l-14 58h40l10-40 10 40h40l-14-58z" fill="#3a4b78" />
        <g className="mecha-arm">
          <path d="M150 92l44-10 10 20-44 22z" fill="#e9edff" />
          <path d="M190 74h26v34h-26z" fill="#ff4b3e" />
        </g>
        <path d="M58 86h104l-12 78H70z" fill="#e9edff" />
        <path d="M82 96h56l-28 34z" fill="#ff4b3e" />
        <circle cx="110" cy="142" r="11" fill="#59e0ff" className="mecha-core" />
        <path d="M34 82l34-8 4 38-30 8zM30 122l28-6 2 40-26 4z" fill="#e9edff" />
        <path d="M80 30L58 6l10 38M140 30l22-24-10 38" fill="#ffcf3f" />
        <path d="M76 36q34-22 68 0l4 28-16 22H88L72 64z" fill="#e9edff" />
        <path d="M80 50h60l-4 14-20 2-6 5-6-5-20-2z" fill="#14122e" />
        <path d="M86 53h18l-3 7-12-1zM134 53h-18l3 7 12-1z" fill={hurt ? "#ff4b3e" : "#59e0ff"} stroke="none" />
        <path d="M110 26l7 11-7 9-7-9z" fill="#ff4b3e" />
      </g>
    </svg>
  );
}

export function Bar({ value, max, label, kind }: { value: number; max: number; label: string; kind: "kaiju" | "hull" }) {
  const f = Math.max(0, Math.min(1, value / max));
  return (
    <div className={`hpbar ${kind} ${f < 0.3 ? "low" : ""}`}>
      <span>{label}</span>
      <div>
        <i className="ghost" style={{ width: `${f * 100}%` }} />
        <i style={{ width: `${f * 100}%` }} />
      </div>
    </div>
  );
}

export function BattleScene({ g, big = false }: { g: MechaView; big?: boolean }) {
  const e = g.event;
  const strike = e?.type === "hit" || e?.type === "sync_ok";
  const pain = e?.type === "miss" || e?.type === "sync_fail" || e?.type === "wrong";
  return (
    <div className={`battle ${big ? "big" : ""} k${g.kaiju.look} st-${g.stage}`}>
      <div className="battle-bars">
        <Bar value={g.hull} max={100} label={`Mecha ${g.hull} %`} kind="hull" />
        <Bar value={g.kaiju.hp} max={g.kaiju.maxHp} label={g.kaiju.name} kind="kaiju" />
      </div>
      <div className="battle-ground" />
      <div className={`fighter mecha ${strike ? "punch" : pain ? "pain" : ""}`} key={`m${strike || pain ? e?.n : 0}`}>
        <MechaBot hurt={g.hull < 30} />
      </div>
      <div className={`fighter kaiju ${strike ? "ouch" : pain ? "attack" : ""} ${g.stage === "clear" ? "dead" : ""}`} key={`k${strike || pain ? e?.n : 0}`}>
        <Kaiju look={g.kaiju.look} />
      </div>
      {strike && <span key={`b${e.n}`} className={`battle-bang ${e.type}`}>{e.type === "sync_ok" ? "ドドーン！" : "ドン！"}</span>}
    </div>
  );
}
