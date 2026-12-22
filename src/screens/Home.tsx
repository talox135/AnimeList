import { useState, type FormEvent } from "react";
import { AVATARS, CODE_ALPHABET } from "../../shared/protocol";
import { AvatarPicker, Logo } from "../components/ui";
import { Lanterns, Sky } from "../components/Sky";
import { navigate, store } from "../storage";

type Mode = "join" | "create" | "tv";

export function pendingKey(code: string) {
  return `as:pending:${code}`;
}

export function Home() {
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState<Mode>(params.get("code") ? "join" : "join");
  const [code, setCode] = useState((params.get("code") ?? "").toUpperCase().slice(0, 4));
  const [nick, setNick] = useState(store.nick());
  const [avatar, setAvatar] = useState(store.avatar() || AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = store.lastRoom();

  const cleanCode = (v: string) =>
    v
      .toUpperCase()
      .split("")
      .filter((c) => CODE_ALPHABET.includes(c))
      .join("")
      .slice(0, 4);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = nick.trim();
    if (mode !== "tv" && !name) return setError("Zadej přezdívku.");
    if (mode !== "create" && code.length !== 4) return setError("Kód místnosti má 4 písmena.");
    setBusy(true);
    try {
      if (mode !== "tv") {
        store.setNick(name);
        store.setAvatar(avatar);
      }
      if (mode === "create") {
        const res = await fetch("/api/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, avatar }),
        });
        const data = (await res.json()) as { code?: string; token?: string; error?: string };
        if (!res.ok || !data.code || !data.token) throw new Error(data.error ?? "Nepodařilo se založit místnost.");
        store.setToken(data.code, data.token);
        navigate(`/r/${data.code}`);
        return;
      }
      const res = await fetch(`/api/rooms/${code}`);
      const data = (await res.json()) as { exists?: boolean };
      if (!data.exists) throw new Error("Místnost s tímhle kódem neexistuje.");
      if (mode === "tv") {
        navigate(`/tv/${code}`);
      } else {
        sessionStorage.setItem(pendingKey(code), JSON.stringify({ name, avatar }));
        navigate(`/r/${code}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Něco se pokazilo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page home">
      <Sky festive={2600} />
      <Lanterns />
      <header className="hero">
        <Logo />
      </header>

      {last && (
        <button className="btn ghost wide" onClick={() => navigate(`/r/${last}`)}>
          Vrátit se do místnosti <b>{last}</b>
        </button>
      )}

      <div className="tabs">
        <button className={mode === "join" ? "on" : ""} onClick={() => setMode("join")}>
          Připojit se
        </button>
        <button className={mode === "create" ? "on" : ""} onClick={() => setMode("create")}>
          Založit místnost
        </button>
      </div>

      <form className="card form join-card" onSubmit={onSubmit}>
        {mode !== "create" && (
          <label>
            Kód místnosti
            <span className="code-tiles" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <i key={`${i}${code[i] ?? ""}`} className={code[i] ? "full" : i === code.length ? "next" : ""}>
                  {code[i] ?? ""}
                </i>
              ))}
            </span>
            <input
              className="code-input"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(cleanCode(e.target.value))}
            />
          </label>
        )}
        {mode !== "tv" && (
          <>
            <AvatarPicker value={avatar} onChange={setAvatar} />
            <label>
              Přezdívka
              <input
                maxLength={20}
                autoComplete="nickname"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Tvoje jméno"
                value={nick}
                onChange={(e) => setNick(e.target.value)}
              />
            </label>
          </>
        )}
        {error && <div className="error">{error}</div>}
        <button className="btn primary wide cta" disabled={busy}>
          {busy ? "Moment…" : mode === "create" ? "Založit a být master 👑" : mode === "tv" ? "Připojit obrazovku 📺" : "Připojit se ⚡"}
        </button>
      </form>

      <button className="link" onClick={() => setMode(mode === "tv" ? "join" : "tv")}>
        {mode === "tv" ? "← zpět" : "📺 Připojit notebook / TV jako velkou obrazovku"}
      </button>
    </main>
  );
}
