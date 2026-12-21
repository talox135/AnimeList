import { useMemo, useState } from "react";
import { EMOJI_MAX, EMOJI_MIN, splitEmoji } from "../../shared/emoji";
import { EMOJI_TRIES, type EmojiView, type RoomView } from "../../shared/protocol";
import { Countdown, Podium } from "../components/ui";
import { useTicker, type RoomConn } from "../net";
import { TitleInput, openingStandings, teamLabel } from "./OpeningScreen";

// Paleta na rychlé ťukání (hlavně na PC, na mobilu jde i emoji klávesnice).
const PALETTE =
  "😀 😂 😍 😎 🤓 😈 👿 😭 😱 🤯 🥶 🥵 🤬 😴 🤤 🙄 😏 🤐 👻 💀 ☠️ 👽 🤖 🎃 🤡 👹 👺 " +
  "👦 👧 🧒 👨 👩 🧓 👴 👵 👶 🧑‍🎓 👩‍🏫 🧙 🧛 🧟 🧝 🧞 🦸 🦹 🕵️ 👮 👸 🤴 👰 🤵 👫 👭 👬 💑 👨‍👩‍👧 " +
  "👊 ✊ 🤞 👆 ✌️ 🙌 👏 🙏 💪 🦾 🦵 👁️ 👀 👂 🦻 🧠 🫀 🩸 " +
  "❤️ 💔 💕 💘 💙 🖤 💯 💢 💥 💫 💤 🔥 ⚡ ❄️ 🌊 💧 ☀️ 🌙 ⭐ 🌟 ✨ ☄️ 🌈 ☁️ 🌪️ " +
  "🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐯 🦁 🐷 🐸 🐵 🐔 🐦 🦅 🦉 🐺 🐴 🦄 🐝 🐛 🦋 🐌 🐙 🦀 🐟 🦈 🐳 🐉 🦖 🐍 🕷️ " +
  "🍎 🍊 🍓 🍇 🍉 🍑 🍒 🍞 🍖 🍕 🍔 🍜 🍙 🍱 🍥 🍡 🍰 🍮 🍭 ☕ 🍺 🥤 " +
  "⚔️ 🗡️ 🔪 🪓 🔫 💣 🛡️ 🏹 🪄 🔮 📖 📚 📓 ✍️ ✉️ 💌 📱 🎮 🕹️ 🎲 🃏 ♟️ 🎤 🎸 🎹 🎻 🎧 " +
  "⚽ 🏀 🏐 ⚾ 🏸 🏆 🥇 🎯 🎭 🎨 🎀 👑 💍 💎 🎩 🕶️ 👓 👗 👘 📦 🗑️ ⏳ ⏰ 🔑 🔒 🚪 " +
  "🏫 🏠 🏰 🏯 ⛩️ 🗼 🏙️ 🌃 🏝️ 🌋 🌲 🌸 🌹 🌼 🍀 🚗 🏍️ 🚄 ✈️ 🚀 🛸 ⛵ 🌍 🕳️ " +
  "⬆️ ⬇️ ⏪ 🔄 ➕ ❓ ❗ 🚫 ✅ ❌ ⭕ 🔺";

function EmojiTiles({ g, big = false }: { g: EmojiView; big?: boolean }) {
  const hidden = Math.max(0, (g.stage === "question" && g.source === "ours" ? g.emojiTotal : g.emoji.length) - g.emoji.length);
  return (
    <div className={`emoji-board ${big ? "big" : ""}`}>
      {g.emoji.map((e, i) => (
        <span key={`${g.index}-${i}`} className="emoji-tile" style={{ ["--r" as string]: `${((i * 37) % 9) - 4}deg` }}>
          {e}
        </span>
      ))}
      {Array.from({ length: hidden }, (_, i) => (
        <span key={`h${i}`} className="emoji-tile hidden">
          ?
        </span>
      ))}
    </div>
  );
}

function NextEmoji({ g, conn }: { g: EmojiView; conn: RoomConn }) {
  useTicker(g.nextEmojiAt !== null && g.deadline !== null, 250);
  if (g.nextEmojiAt === null || g.deadline === null) return null;
  const s = Math.max(0, Math.ceil((g.nextEmojiAt - conn.now()) / 1000));
  return <div className="emoji-next">Další emoji za {s} s, body ale klesají</div>;
}

function PointsNow({ g, conn }: { g: EmojiView; conn: RoomConn }) {
  useTicker(g.deadline !== null, 250);
  const left = g.deadline !== null ? Math.max(0, g.deadline - conn.now()) : (g.remainingMs ?? 0);
  const pts = Math.round(300 + 700 * (left / g.durationMs));
  return <span className="emoji-pts">teď za {pts}</span>;
}

function Composer({ view, g, conn }: { view: RoomView; g: EmojiView; conn: RoomConn }) {
  const [text, setText] = useState("");
  const parts = useMemo(() => splitEmoji(text), [text]);
  const count = parts?.length ?? 0;
  const ok = parts !== null && count >= EMOJI_MIN && count <= EMOJI_MAX;
  const c = g.compose!;
  const add = (e: string) => {
    if ((parts?.length ?? 0) >= EMOJI_MAX) return;
    setText((t) => t + e);
  };
  const back = () => {
    const p = splitEmoji(text);
    if (p && p.length) setText(p.slice(0, -1).join(""));
    else setText(Array.from(text).slice(0, -1).join(""));
  };
  return (
    <div className="compose">
      <div className="compose-anime">
        {c.cover && (
          <img
            src={c.cover}
            alt=""
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        )}
        <div>
          <span className="muted small">Popiš emoji tohle anime</span>
          <b>{c.title}</b>
          {c.rerollsLeft > 0 && (
            <button className="btn ghost small" onClick={() => conn.send({ t: "game.reroll" })}>
              🎲 Jiné anime ({c.rerollsLeft})
            </button>
          )}
        </div>
      </div>
      <div className={`compose-preview ${parts === null ? "bad" : ""}`}>
        {parts && parts.length ? parts.map((e, i) => <span key={i}>{e}</span>) : <span className="muted">{parts === null ? "Jen emoji, žádná písmena" : "Ťukej emoji…"}</span>}
      </div>
      <div className="compose-row">
        <input
          className="compose-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nebo je napiš emoji klávesnicí"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button className="btn small" onClick={back} aria-label="Smazat poslední">
          ⌫
        </button>
      </div>
      <div className={`compose-count ${ok ? "ok" : ""}`}>
        {count}/{EMOJI_MAX} {count < EMOJI_MIN ? `(aspoň ${EMOJI_MIN})` : ""}
      </div>
      <button className="btn primary wide" disabled={!ok} onClick={() => conn.send({ t: "game.emoji", emoji: text })}>
        Poslat ostatním
      </button>
      <div className="palette">
        {PALETTE.split(" ").map((e) => (
          <button key={e} onClick={() => add(e)}>
            {e}
          </button>
        ))}
      </div>
      <p className="muted small center">{view.teamSize > 1 ? "Stačí, když pošle jeden z vás." : ""} Za každý tým, který uhodne, dostaneš 150 bodů.</p>
    </div>
  );
}

function ComposeWait({ view, g, big = false }: { view: RoomView; g: EmojiView; big?: boolean }) {
  const t = teamLabel(view, g.composerTeamId ?? "");
  return (
    <div className={`compose-wait ${big ? "big" : ""}`}>
      <div className="compose-wait-av">{t.avatar}</div>
      <b>{t.name} vymýšlí emoji</b>
      <div className="typing">
        <span>😀</span>
        <span>🤔</span>
        <span>✨</span>
      </div>
    </div>
  );
}

export function EmojiReveal({ view, g, big = false }: { view: RoomView; g: EmojiView; big?: boolean }) {
  const r = g.reveal!;
  const composer = g.composerTeamId ? teamLabel(view, g.composerTeamId) : null;
  return (
    <div className={`reveal ${big ? "big" : ""}`}>
      <div className="reveal-card">
        {r.cover && (
          <img
            className="reveal-cover"
            src={r.cover}
            alt=""
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        )}
        <div className="reveal-info">
          <div className="reveal-title">{r.title}</div>
          {r.skipped ? (
            <span className="muted">{composer?.name} nestihl vymyslet emoji</span>
          ) : (
            <div className="emoji-inline">{g.emoji.join(" ")}</div>
          )}
          {composer && !r.skipped && (
            <span className="small">
              ✏️ {composer.name} {r.composerPoints ? <b className="gold">+{r.composerPoints}</b> : <span className="muted">nikdo neuhodl, 0</span>}
            </span>
          )}
        </div>
      </div>
      <div className="results">
        {r.results.map((x, i) => {
          const t = teamLabel(view, x.teamId);
          return (
            <div
              key={x.teamId}
              className={`result-row e-row ${x.teamId === g.myTeamId ? "me" : ""}`}
              style={{ borderLeftColor: t.color, animationDelay: `${i * 90}ms` }}
            >
              <span className="rr-icon">{x.correct ? "✅" : x.tries.length ? "❌" : "⌛"}</span>
              <span className="rr-main">
                <b>
                  {t.avatar} {t.name}
                </b>
                <span className="muted small">
                  {x.correct ? `uhodl${x.by && view.teamSize > 1 ? ` (${x.by})` : ""} za ${((x.ms ?? 0) / 1000).toFixed(1)} s` : ""}
                  {x.tries.length ? `${x.correct ? ", předtím " : ""}${x.tries.join(", ")}` : x.correct ? "" : "bez tipu"}
                </span>
              </span>
              <span className="rr-points">{x.points ? `+${x.points}` : "0"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EmojiScreen({ view, conn }: { view: RoomView; conn: RoomConn }) {
  const g = view.game as EmojiView;
  const isMaster = !!view.me?.isMaster;
  const playing = !!g.myTeamId;
  const isComposer = !!g.myTeamId && g.myTeamId === g.composerTeamId;
  const activeTeams = view.teams.filter((t) => t.id !== g.composerTeamId && t.memberIds.some((id) => view.players.find((p) => p.id === id)?.connected));
  const mine = g.mine;
  const canGuess = !!mine && !mine.correct && mine.triesLeft > 0 && g.stage === "question" && !view.paused && g.deadline !== null && g.deadline > conn.now();
  const myPoints = g.myTeamId ? g.lastPoints?.[g.myTeamId] : undefined;

  if (g.stage === "final") {
    return (
      <div className="quiz">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Emoji kvíz" />
        {isMaster && <EmojiMasterBar g={g} conn={conn} />}
      </div>
    );
  }

  return (
    <div className="quiz emoji-game">
      <div className="quiz-head">
        <span className="q-index">
          Kolo {g.index + 1}
          <span> z {g.total}</span>
        </span>
        <span className="muted small">{g.source === "ours" ? "😀 Emoji kvíz" : "✏️ Vymýšlíte vy"}</span>
      </div>
      {(g.stage === "question" || g.stage === "compose") && (
        <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} />
      )}

      {g.stage === "compose" && (isComposer ? <Composer key={g.index} view={view} g={g} conn={conn} /> : <ComposeWait view={view} g={g} />)}

      {g.stage === "question" && (
        <>
          <EmojiTiles g={g} />
          {g.source === "ours" && <NextEmoji g={g} conn={conn} />}
          {isComposer && <div className="my-answer center">Tohle jste vymysleli vy. Teď sledujte, kdo to dá. 🍿</div>}
          {mine && !mine.correct && mine.triesLeft > 0 && (
            <>
              <div className="emoji-tries">
                <span>
                  {"❤️".repeat(mine.triesLeft)}
                  {"🖤".repeat(EMOJI_TRIES - mine.triesLeft)}
                </span>
                <PointsNow g={g} conn={conn} />
              </div>
              <TitleInput key={mine.tries.length} disabled={!canGuess} conn={conn} submitLabel="Tipnout" />
            </>
          )}
          {mine && mine.tries.length > 0 && !mine.correct && (
            <div className="k-reject-old">
              {mine.tries.map((t) => (
                <span key={t}>✗ {t}</span>
              ))}
            </div>
          )}
          {mine?.correct && <div className="result win emoji-hit">🎉 {mine.label} +{mine.points}</div>}
          {mine && !mine.correct && mine.triesLeft === 0 && <div className="result lose">😭 Došly pokusy, počkej na vyhodnocení</div>}
          <div className="answered-divers">
            {g.guessedTeamIds.map((id) => (
              <span key={id} className="splash" title={teamLabel(view, id).name}>
                {teamLabel(view, id).avatar}
              </span>
            ))}
          </div>
          <div className="quiz-status">
            {!playing && <span className="muted">{isMaster ? "Moderuješ, nehraješ." : "Sleduješ."}</span>}
            <span className="muted">
              Uhodlo {g.guessedTeamIds.length}/{activeTeams.length}
            </span>
          </div>
        </>
      )}

      {g.stage === "reveal" && g.reveal && (
        <>
          {myPoints !== undefined && myPoints > 0 && <div className="result win">🎉 +{myPoints}</div>}
          <EmojiReveal view={view} g={g} />
        </>
      )}

      {isMaster && <EmojiMasterBar g={g} conn={conn} />}
    </div>
  );
}

function EmojiMasterBar({ g, conn }: { g: EmojiView; conn: RoomConn }) {
  return (
    <div className="master-bar">
      {(g.stage === "question" || g.stage === "compose") && (
        <>
          <button className="btn small" onClick={() => conn.send({ t: "game.addTime", seconds: 10 })}>
            +10 s
          </button>
          <button className="btn small" title="Pauza" onClick={() => conn.send({ t: "pause" })}>
            ⏸️
          </button>
          <button className="btn small primary grow" onClick={() => conn.send({ t: "game.reveal" })}>
            {g.stage === "compose" ? "Přeskočit" : "Vyhodnotit"}
          </button>
        </>
      )}
      {g.stage === "reveal" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          {g.index + 1 >= g.total ? "🏆 Výsledky" : "Další kolo ▶"}
        </button>
      )}
      {g.stage === "final" && (
        <button className="btn primary grow" onClick={() => conn.send({ t: "game.next" })}>
          Zpět do lobby
        </button>
      )}
      {g.stage !== "final" && (
        <button className="btn small danger" onClick={() => confirm("Ukončit hru a vrátit se do lobby?") && conn.send({ t: "game.stop" })}>
          ✕
        </button>
      )}
    </div>
  );
}

/** TV: velká emoji a kdo už uhodl. */
export function TvEmoji({ view, g, conn }: { view: RoomView; g: EmojiView; conn: RoomConn }) {
  if (g.stage === "final") {
    return (
      <div className="tv-final">
        <Podium rows={openingStandings(view, g)} title="🏆 Výsledky: Emoji kvíz" />
      </div>
    );
  }
  return (
    <div className="tv-quiz emoji-game">
      <div className="tv-head">
        <span className="q-index">
          {g.index + 1}
          <span>/{g.total}</span>
        </span>
        <span>{g.source === "ours" ? "😀 Emoji kvíz" : "✏️ Vymýšlíte vy"}</span>
      </div>
      {(g.stage === "question" || g.stage === "compose") && (
        <Countdown deadline={g.deadline} remainingMs={g.remainingMs} durationMs={g.durationMs} now={conn.now} big />
      )}
      {g.stage === "compose" && <ComposeWait view={view} g={g} big />}
      {g.stage === "question" && (
        <>
          <EmojiTiles g={g} big />
          {g.source === "ours" && <NextEmoji g={g} conn={conn} />}
          <div className="tv-answered">
            <div className="answered-divers big">
              {g.guessedTeamIds.map((id) => (
                <span key={id} className="splash">
                  {teamLabel(view, id).avatar}
                </span>
              ))}
            </div>
            Uhodlo {g.guessedTeamIds.length}
          </div>
        </>
      )}
      {g.stage === "reveal" && g.reveal && <EmojiReveal view={view} g={g} big />}
    </div>
  );
}
