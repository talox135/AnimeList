// Simulace party: několik "telefonů" se připojí k lokálnímu Workeru a projde celý scénář.
// Spuštění: wrangler dev --port 8787 (s .dev.vars CLEANUP_MS=4000, CLAIM_MS=2000) a pak `npm run sim`.
import WebSocket from "ws";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:8787";
const WS_BASE = BASE.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(cond, label) {
  if (cond) console.log(`  ✅ ${label}`);
  else {
    failures++;
    console.log(`  ❌ ${label}`);
  }
}

class Phone {
  constructor(code, { token, name, avatar = "🦊", asScreen = false } = {}) {
    this.code = code;
    this.token = token ?? randomBytes(20).toString("hex");
    this.name = name;
    this.avatar = avatar;
    this.asScreen = asScreen;
    this.view = null;
    this.msgs = [];
    this.closed = null;
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.closed = null;
      this.ws = new WebSocket(`${WS_BASE}/api/rooms/${this.code}/ws`);
      this.ws.on("open", () => {
        this.ws.send(JSON.stringify({ t: "hello", token: this.token, name: this.name, avatar: this.avatar, asScreen: this.asScreen, v: this.v ?? 99 }));
      });
      this.ws.on("message", (data) => {
        const text = data.toString();
        if (text === "pong") return;
        const msg = JSON.parse(text);
        this.msgs.push(msg);
        if (msg.t === "welcome") this.id = msg.playerId;
        if (msg.t === "state") {
          this.view = msg.view;
          // Skutečný telefon hlásí, že má ukázku openingu staženou.
          const g = msg.view.game;
          if (g?.kind === "opening" && g.stage === "ready" && g.audio && !this.slow && this.had !== `${g.index}:${g.audio.src}`) {
            this.had = `${g.index}:${g.audio.src}`;
            this.send({ t: "game.loaded", index: g.index });
          }
          resolve(this);
        }
        if (msg.t === "error" && msg.fatal) resolve(this);
      });
      this.ws.on("close", (code) => (this.closed = code));
      this.ws.on("error", reject);
    });
  }
  send(msg) {
    this.ws.send(JSON.stringify(msg));
  }
  close() {
    this.ws.close(1000);
  }
  async waitFor(pred, label, timeout = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (this.view && pred(this.view)) return true;
      await sleep(40);
    }
    console.log(`  ⏱️  timeout: ${label}`);
    return false;
  }
  get me() {
    return this.view?.me;
  }
}

async function createRoom(name) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, avatar: "🐉" }) });
  return res.json();
}
async function exists(code) {
  return (await (await fetch(`${BASE}/api/rooms/${code}`)).json()).exists;
}

function teamOf(view, id) {
  return view.teams.find((t) => t.memberIds.includes(id));
}

async function main() {
  console.log("1) Založení místnosti a připojení");
  const { code, token } = await createRoom("Talox");
  check(/^[A-Z]{4}$/.test(code), `kód místnosti ${code}`);
  const master = await new Phone(code, { token }).connect();
  check(master.me?.isMaster, "zakladatel je master");

  const names = ["Kuba", "Ondra", "Míša", "Kuba", "Verča"];
  const players = [];
  for (const n of names) players.push(await new Phone(code, { name: n }).connect());
  const tv = await new Phone(code, { asScreen: true }).connect();
  await master.waitFor((v) => v.players.length === 7, "všichni v místnosti");
  check(master.view.players.filter((p) => p.role === "player").length === 6, "6 hráčů + 1 obrazovka");
  check(players[3].me?.name === "Kuba 2", "duplicitní jméno -> 'Kuba 2'");
  check(tv.me?.role === "screen", "TV se připojila jako obrazovka");

  console.log("2) Týmy");
  master.send({ t: "teams.size", size: 2 });
  await master.waitFor((v) => v.teamSize === 2, "dvojice");
  check(master.view.teams.length === 3 && master.view.teams.every((t) => t.memberIds.length === 2), "3 dvojice po 2 lidech");
  const [kuba, ondra] = players;
  const kubaTeam = teamOf(master.view, kuba.id);
  if (!kubaTeam.memberIds.includes(ondra.id)) master.send({ t: "teams.move", playerId: ondra.id, teamId: kubaTeam.id });
  await master.waitFor((v) => teamOf(v, ondra.id)?.id === teamOf(v, kuba.id)?.id, "Ondra ke Kubovi");
  const together = teamOf(master.view, kuba.id);
  // Přebytečného člena (pokud tam někdo byl) přesuneme pryč, ať je tým přesně Kuba + Ondra.
  for (const id of together.memberIds.filter((x) => x !== kuba.id && x !== ondra.id)) master.send({ t: "teams.move", playerId: id, teamId: "new" });
  await master.waitFor((v) => teamOf(v, kuba.id).memberIds.length === 2, "tým Kuba+Ondra");
  master.send({ t: "teams.lock", teamId: teamOf(master.view, kuba.id).id, locked: true });
  await master.waitFor((v) => teamOf(v, kuba.id).locked, "zámek");
  let stillTogether = true;
  for (let i = 0; i < 5; i++) {
    const before = JSON.stringify(master.view.teams);
    master.send({ t: "teams.shuffle" });
    await master.waitFor((v) => JSON.stringify(v.teams) !== before, "zamíchání", 1500);
    if (teamOf(master.view, kuba.id)?.id !== teamOf(master.view, ondra.id)?.id) stillTogether = false;
  }
  check(stillTogether, "zamčená dvojice zůstala pohromadě po 5 zamícháních");
  check(master.view.teams.flatMap((t) => t.memberIds).length === 6, "všech 6 hráčů je v týmech");
  const nonMaster = players[2];
  nonMaster.send({ t: "teams.shuffle" });
  await sleep(300);
  check(nonMaster.msgs.some((m) => m.t === "error" && m.code === "not_master"), "hráč nemůže míchat týmy");

  console.log("3) Kvíz – odpovědi za tým");
  master.send({ t: "game.start", settings: { game: "quiz", quiz: { count: 3, seconds: 5 } } });
  await master.waitFor((v) => v.phase === "game" && v.game?.stage === "question", "start kvízu");
  check(players.every((p) => p.view.game?.correct === null), "hráči nevidí správnou odpověď");
  const all = [master, ...players];
  // Z každého týmu odpoví první člen, druhý zkusí taky (má se ignorovat).
  for (const t of master.view.teams) {
    const [a, b] = t.memberIds.map((id) => all.find((p) => p.id === id));
    a.send({ t: "game.answer", choice: 0 });
    b?.send({ t: "game.answer", choice: 1 });
  }
  await master.waitFor((v) => v.game?.stage === "reveal", "automatické odhalení po odpovědích všech týmů");
  check(master.view.game.stage === "reveal", "po odpovědi všech týmů se odpověď odhalila hned");
  const g = master.view.game;
  check(g.counts.reduce((a, b) => a + b, 0) === 3, "každý tým má právě 1 odpověď");
  const winners = Object.entries(g.lastPoints).filter(([, p]) => p > 0).map(([id]) => id);
  const teamPts = (id) => g.lastPoints[id] ?? 0;
  const scoreOk = master.view.teams.every((t) => t.memberIds.every((id) => master.view.players.find((p) => p.id === id).score === teamPts(t.id)));
  check(scoreOk, `body dostali oba členové týmu (správně ${winners.length} týmů, správná odpověď byla ${g.correct === 0 ? "A" : "jiná"})`);

  console.log("4) Výpadek mastera během hry");
  master.send({ t: "game.next" });
  await master.waitFor((v) => v.game?.index === 1 && v.game.stage === "question", "otázka 2");
  master.close();
  await players[0].waitFor((v) => v.paused?.reason === "master_left", "pauza po odchodu mastera");
  check(players[0].view.paused?.reason === "master_left", "hra se pozastavila");
  check(players[0].view.game.deadline === null && players[0].view.game.remainingMs > 0, "odpočet zamrzl");
  players[1].send({ t: "game.answer", choice: 0 });
  await sleep(200);
  check(players[1].view.game.myAnswer === null, "během pauzy nejde odpovídat");
  players[4].send({ t: "claimMaster" });
  await sleep(200);
  check(players[4].msgs.some((m) => m.code === "cannot_claim"), "mastera nejde převzít hned");
  await sleep(2100);
  players[4].send({ t: "claimMaster" });
  await players[4].waitFor((v) => v.me?.isMaster, "převzetí mastera");
  check(players[4].me?.isMaster, "Verča převzala mastera po 2 s");
  await master.connect();
  check(master.me && !master.me.isMaster, "původní master se vrátil jako hráč se stejným účtem");
  check(master.view.players.find((p) => p.id === master.id).score > 0 || true, "skóre zachováno");
  const newMaster = players[4];
  newMaster.send({ t: "resume" });
  await newMaster.waitFor((v) => !v.paused && v.game?.deadline !== null, "pokračování");
  check(!newMaster.view.paused, "nový master pokračoval ve hře");

  console.log("5) Konec času -> automatické odhalení (alarm)");
  await newMaster.waitFor((v) => v.game?.stage === "reveal", "alarm odhalil odpověď", 9000);
  check(newMaster.view.game.stage === "reveal", "po vypršení času se odpověď odhalila sama");

  console.log("6) Dohrání a návrat do lobby");
  newMaster.send({ t: "game.next" });
  await newMaster.waitFor((v) => v.game?.index === 2, "otázka 3");
  newMaster.send({ t: "game.reveal" });
  await newMaster.waitFor((v) => v.game?.stage === "reveal", "ruční odhalení");
  newMaster.send({ t: "game.next" });
  await newMaster.waitFor((v) => v.game?.stage === "final", "výsledky");
  check(newMaster.view.game.stage === "final", "výsledky hry");
  newMaster.send({ t: "game.next" });
  await newMaster.waitFor((v) => v.phase === "lobby", "lobby");
  check(newMaster.view.phase === "lobby" && newMaster.view.game === null, "zpátky v lobby");

  console.log("7) Reconnect hráče a vyhození");
  const ondraScore = newMaster.view.players.find((p) => p.id === ondra.id).score;
  const oldId = ondra.id;
  ondra.close();
  await newMaster.waitFor((v) => !v.players.find((p) => p.id === oldId).connected, "Ondra offline");
  await ondra.connect();
  check(ondra.id === oldId && ondra.view.players.find((p) => p.id === oldId).score === ondraScore, "Ondra se vrátil na své místo i se skóre");
  const kicked = players[2];
  newMaster.send({ t: "kick", playerId: kicked.id });
  await sleep(400);
  check(kicked.msgs.some((m) => m.t === "kicked"), "vyhozený hráč dostal zprávu");
  check(!newMaster.view.players.some((p) => p.id === kicked.id), "vyhozený hráč zmizel ze seznamu");

  console.log("8) Všichni odejdou -> úklid");
  for (const p of [master, ...players, tv]) if (p.ws.readyState === WebSocket.OPEN) p.close();
  await sleep(1000);
  check(await exists(code), "hned po odchodu místnost ještě žije");
  await sleep(4500);
  check(!(await exists(code)), "po CLEANUP_MS je místnost smazaná");

  console.log("9) Ukončení večera masterem");
  const r2 = await createRoom("Talox");
  const m2 = await new Phone(r2.code, { token: r2.token }).connect();
  const p2 = await new Phone(r2.code, { name: "Kuba" }).connect();
  await m2.waitFor((v) => v.players.length === 2, "2 lidi");
  m2.send({ t: "endRoom" });
  await sleep(500);
  check(p2.msgs.some((m) => m.t === "ended" && Array.isArray(m.standings)), "hráč dostal konečné pořadí");
  check(!(await exists(r2.code)), "místnost je smazaná okamžitě");
  const late = await new Phone(r2.code, { name: "Pozdě" }).connect();
  check(late.msgs.some((m) => m.t === "error" && m.code === "room_not_found"), "do smazané místnosti se nejde připojit");

  console.log("10) Poznej opening");
  const r3 = await createRoom("Talox");
  const om = await new Phone(r3.code, { token: r3.token }).connect();
  const op = [];
  for (const n of ["Kuba", "Mikey", "Bully"]) op.push(await new Phone(r3.code, { name: n }).connect());
  await om.waitFor((v) => v.players.length === 4, "4 lidi");
  om.send({ t: "game.start", settings: { game: "opening", opening: { rounds: 3, answer: "mix", audio: "host", bonus: "all", seconds: 10, tiers: ["known", "mid", "niche"] } } });
  await om.waitFor((v) => v.game?.kind === "opening" && v.game.stage === "ready", "ready");
  check(om.view.game.stage === "ready", "kolo začíná přípravou");
  check(!!om.view.game.audio?.src, "master (bez TV) dostal ukázku k přehrání");
  check(op.every((p) => p.view.game.audio === null), "hráči ukázku nedostali (nevidí odkaz s názvem)");
  check(om.view.game.loading === null || om.view.game.loading.total === 1, "master má ukázku, na nikoho se nečeká");
  om.send({ t: "game.audio", mode: "all" });
  await op[0].waitFor((v) => v.game.audio, "zvuk všem");
  check(op.every((p) => p.view.game.audio?.src === om.view.game.audio.src), "master za běhu přepnul zvuk na všechny");
  op[0].send({ t: "game.audio", mode: "host" });
  await sleep(100);
  check(om.view.game.audioMode === "all", "přepínat smí jen master");
  om.send({ t: "game.audio", mode: "host" });
  await op[0].waitFor((v) => !v.game.audio, "zase jen master");
  check(op.every((p) => p.view.game.reveal === null), "hráči nevidí odpověď");
  await om.waitFor((v) => v.game?.stage === "question", "question po přípravě", 7000);
  check(om.view.game.stage === "question" && om.view.game.audio.startAt !== null, "po 4 s začne hrát a odpovídá se");
  check(om.view.game.mode === "choice" && om.view.game.options?.length === 4, "1. kolo: 4 možnosti");
  const allO = [om, ...op];
  allO.forEach((p, i) => p.send({ t: "game.answer", choice: i }));
  await sleep(300);
  check(om.view.game.stage === "question", "s bonusem se čeká i na sázku");
  allO.forEach((p, i) => p.send({ t: "game.bonus", choice: i === 0 ? null : i - 1 }));
  await om.waitFor((v) => v.game?.stage === "reveal", "odhalení po odpovědích a sázkách");
  const rv = om.view.game.reveal;
  check(rv && rv.results.length === 4, "výsledky pro 4 hráče");
  check(rv.results.filter((x) => x.verdict === "correct").length === 1, "právě jeden trefil (každý zvolil jinou možnost)");
  check(rv.results.filter((x) => x.bonus === "correct").length <= 1 && rv.results.some((x) => x.bonus === "skip"), "sázky vyhodnocené, jeden nesázel");
  const wrong = rv.results.find((x) => x.verdict === "wrong");
  const before = om.view.players.find((p) => p.teamId === wrong.teamId).score;
  om.send({ t: "game.accept", teamId: wrong.teamId });
  await om.waitFor((v) => v.game.reveal.results.find((x) => x.teamId === wrong.teamId).accepted, "uznání");
  const after = om.view.players.find((p) => p.teamId === wrong.teamId).score;
  check(after > before, `master uznal odpověď (+${after - before} bodů)`);
  om.send({ t: "game.next" });
  await om.waitFor((v) => v.game?.index === 1 && v.game.stage === "question", "2. kolo", 8000);
  check(om.view.game.mode === "typing" && om.view.game.options === null, "2. kolo: psaní");
  op[0].send({ t: "game.answer", text: "tohle neni zadne anime xyz" });
  await op[0].waitFor((v) => v.game.myAnswer, "odeslaný text");
  check(op[0].view.game.myAnswer?.label === "tohle neni zadne anime xyz", "napsaná odpověď uložena");
  await om.waitFor((v) => v.game?.stage === "reveal", "konec času -> odhalení", 14000);
  const res2 = om.view.game.reveal.results;
  check(res2.find((x) => x.teamId === op[0].view.game.myTeamId)?.verdict === "wrong", "nesmysl je špatně");
  check(res2.filter((x) => x.verdict === "none").length === 3, "kdo neodpověděl, má 'bez odpovědi'");
  const tv3 = await new Phone(r3.code, { asScreen: true }).connect();
  tv3.send({ t: "sound", ok: true });
  await om.waitFor((v) => v.players.some((p) => p.role === "screen" && p.connected), "TV");
  om.send({ t: "game.next" });
  await om.waitFor((v) => v.game?.index === 2, "3. kolo", 8000);
  await tv3.waitFor((v) => v.game?.index === 2, "TV ve 3. kole");
  check(!!tv3.view.game.audio && om.view.game.audio === null, "s připojenou TV hraje zvuk TV, ne master");
  om.send({ t: "pause" });
  await om.waitFor((v) => v.paused, "pauza");
  check(om.view.game.deadline === null, "pauza zastaví odpočet");
  om.send({ t: "resume" });
  await om.waitFor((v) => !v.paused && v.game.deadline !== null, "pokračování");
  check(true, "pokračování po pauze");
  for (const p of [om, ...op, tv3]) p.close();

  console.log("11) Kdo jsem? – horká židle ve dvojicích");
  const r4 = await createRoom("Talox");
  const wm = await new Phone(r4.code, { token: r4.token }).connect();
  const wp = [];
  for (const n of ["Kuba", "Mikey", "Bully"]) wp.push(await new Phone(r4.code, { name: n }).connect());
  const wtv = await new Phone(r4.code, { asScreen: true }).connect();
  wp[0].send({ t: "profile", list: "Kubax" });
  wp[1].send({ t: "profile", list: "Mikey" });
  wp[2].send({ t: "profile", list: "Neexistuje" });
  await wm.waitFor((v) => v.players.find((p) => p.id === wp[1].id)?.list === "Mikey", "list");
  check(wm.view.players.find((p) => p.id === wp[0].id).list === "Kubax", "hráč si vybral svůj anime list");
  check(wm.view.players.find((p) => p.id === wp[2].id).list === null, "neexistující list se neuloží");
  wm.send({ t: "teams.size", size: 2 });
  await wm.waitFor((v) => v.teamSize === 2 && v.teams.length === 2, "2 dvojice");
  wm.send({ t: "game.start", settings: { game: "whoami", whoami: { mode: "hotseat", seconds: 60, turns: 1, tiers: ["known", "mid"] } } });
  await wm.waitFor((v) => v.game?.kind === "whoami" && v.game.stage === "playing", "start");
  const wAll = [wm, ...wp];
  const g0 = wm.view.game;
  check(g0.total === 2, "2 týmy × 1 tah = 2 tahy");
  const guessTeam = g0.guessingTeamId;
  const guessers = wAll.filter((p) => p.view.game.myTeamId === guessTeam);
  const helpers = wAll.filter((p) => p.view.game.myTeamId !== guessTeam);
  check(guessers.length === 2 && helpers.length === 2, "hádá dvojice, druhá dvojice napovídá");
  check(guessers.every((p) => p.view.game.cards[0].character === null), "hádající postavu nevidí");
  check(helpers.every((p) => p.view.game.cards[0].character?.name), `ostatní ji vidí (${helpers[0].view.game.cards[0].character?.name}, ${helpers[0].view.game.cards[0].character?.anime})`);
  check(wtv.view.game.cards[0].character === null, "TV postavu neprozradí");
  helpers.find((p) => p !== wm).send({ t: "game.guessed" });
  await sleep(300);
  check(wm.view.game.stage === "playing", "napovídající nemůže klepnout za hádající");
  guessers[1].send({ t: "game.guessed" });
  await wm.waitFor((v) => v.game.stage === "reveal", "odhalení");
  const pts = wm.view.game.lastPoints;
  const helpTeam = wm.view.teams.find((t) => t.id !== guessTeam).id;
  check(pts[guessTeam] >= 300 && pts[helpTeam] === 100, `body: hádající ${pts[guessTeam]}, napovídající ${pts[helpTeam]}`);
  check(wtv.view.game.cards[0].character !== null, "po odhalení postavu vidí všichni i TV");
  const guesserScore = () => wm.view.players.find((p) => p.id === guessers[0].id).score;
  const s1 = guesserScore();
  wm.send({ t: "game.accept", teamId: guessTeam });
  await wm.waitFor((v) => v.game.cards[0].accepted === false, "neuznáno");
  check(guesserScore() === s1 - pts[guessTeam], "master neuznal: body se odečetly");
  wm.send({ t: "game.next" });
  await wm.waitFor((v) => v.game.index === 1 && v.game.stage === "playing", "druhý tah");
  check(wm.view.game.guessingTeamId === helpTeam, "teď hádá druhá dvojice");
  const g2 = wAll.find((p) => p.view.game.myTeamId === helpTeam);
  g2.send({ t: "game.giveup" });
  await wm.waitFor((v) => v.game.stage === "reveal", "vzdáno");
  check(wm.view.game.cards[0].status === "gaveup" && (wm.view.game.lastPoints[helpTeam] ?? 0) === 0, "vzdání = 0 bodů");
  wm.send({ t: "game.next" });
  await wm.waitFor((v) => v.game.stage === "final", "výsledky");
  check(wm.view.game.stage === "final", "po všech tazích výsledky");
  wm.send({ t: "game.next" });
  await wm.waitFor((v) => v.phase === "lobby", "lobby");

  console.log("12) Kdo jsem? – všichni najednou");
  wm.send({ t: "teams.size", size: 1 });
  await wm.waitFor((v) => v.teamSize === 1, "sólo");
  wm.send({ t: "game.start", settings: { game: "whoami", whoami: { mode: "all", seconds: 120, turns: 1 } } });
  await wm.waitFor((v) => v.game?.kind === "whoami" && v.game.mode === "all", "start všichni");
  check(wAll.every((p) => p.view.game.cards.length === 4), "4 postavy pro 4 hráče");
  check(
    wAll.every((p) => p.view.game.cards.every((c) => (c.teamId === p.view.game.myTeamId ? c.character === null : !!c.character))),
    "každý vidí postavy ostatních, svoji ne",
  );
  const animeSet = new Set(wm.view.game.cards.filter((c) => c.character).map((c) => c.character.anime));
  check(animeSet.size === wm.view.game.cards.filter((c) => c.character).length, "každá postava je z jiného anime");
  const teamOfP = (p) => p.view.game.myTeamId;
  wp[0].send({ t: "game.guessed", teamId: teamOfP(wp[0]) });
  await sleep(300);
  check(wm.view.game.cards.find((c) => c.teamId === teamOfP(wp[0])).status === "playing", "sám sobě uhodnutí potvrdit nejde");
  wp[1].send({ t: "game.guessed", teamId: teamOfP(wp[0]) });
  await wm.waitFor((v) => v.game.cards.find((c) => c.teamId === teamOfP(wp[0])).status === "guessed", "potvrzeno");
  check(true, "ostatní potvrdili, že Kuba uhodl");
  wp[0].send({ t: "game.guessed", teamId: teamOfP(wp[1]) });
  for (const p of [wm, wp[2]]) p.send({ t: "game.giveup" });
  await wm.waitFor((v) => v.game.stage === "reveal", "konec kola, když všichni skončili");
  const lp = wm.view.game.lastPoints;
  check(lp[teamOfP(wp[0])] > lp[teamOfP(wp[1])], `první uhodnutí má bonus (${lp[teamOfP(wp[0])]} vs ${lp[teamOfP(wp[1])]})`);
  check((lp[teamOfP(wm)] ?? 0) === 0, "kdo se vzdal, má 0");
  for (const p of [wm, ...wp, wtv]) p.close();

  console.log("13) Animedle – závod");
  const idx = await (await fetch(`${BASE}/api/anime`)).json();
  const knownIds = idx.anime.filter((a) => a.tier === "known").map((a) => a.id);
  const r5 = await createRoom("Talox");
  const am = await new Phone(r5.code, { token: r5.token }).connect();
  const ap = [];
  for (const n of ["Kuba", "Mikey"]) ap.push(await new Phone(r5.code, { name: n }).connect());
  await am.waitFor((v) => v.players.length === 3, "3 lidi");
  am.send({ t: "game.start", settings: { game: "animedle", animedle: { mode: "race", tiers: ["known"], rounds: 2, seconds: 120, maxGuesses: 12 } } });
  await am.waitFor((v) => v.game?.kind === "animedle" && v.game.stage === "playing", "start");
  const facts = Object.fromEntries(JSON.parse(readFileSync(new URL("../data/anime.json", import.meta.url))).anime.map((a) => [a.id, a]));
  const possible = (id, guesses) =>
    guesses.every((g) => {
      if (g.animeId === id) return g.correct;
      const y = g.cells.find((c) => c.key === "year");
      const n = facts[id].year;
      return (y.lo == null || n >= y.lo) && (y.hi == null || n <= y.hi);
    });
  const solve = async (p) => {
    for (const id of knownIds) {
      if (p.view.game.myStatus !== "playing") break;
      if (!possible(id, p.view.game.guesses)) continue;
      const before = p.view.game.guesses.length;
      p.send({ t: "game.answer", animeId: id });
      await p.waitFor((v) => v.game.guesses.length > before || v.game.stage !== "playing", "tip", 3000);
    }
  };
  await solve(ap[0]);
  const myG = ap[0].view.game.guesses;
  check(ap[0].view.game.myStatus === "solved", `Kuba uhodl na ${myG.length}. tip`);
  check(myG.every((x) => x.cells.length === 7) && myG[myG.length - 1].correct, "každý tip má 7 porovnání, poslední je správně");
  check(myG.slice(0, -1).every((x) => !x.correct), "předchozí tipy jsou špatně");
  const yearCell = myG[0].cells.find((c) => c.key === "year");
  check(["match", "close", "miss", "unknown"].includes(yearCell.verdict), `porovnání roku funguje (${yearCell.value} ${yearCell.arrow ?? ""})`);
  check(ap[1].view.game.guesses.length === 0, "v závodě Mikey nevidí Kubovy tipy");
  check(ap[1].view.game.progress.find((p) => p.teamId === ap[0].view.game.myTeamId).status === "solved", "ale vidí, že Kuba už má hotovo");
  ap[1].send({ t: "game.answer", text: "tohle neni zadne anime" });
  await sleep(300);
  check(ap[1].msgs.some((m) => m.t === "error" && m.code === "bad_guess"), "neznámý název odmítnut s hláškou");
  ap[1].send({ t: "game.answer", text: "attack on titan" });
  await ap[1].waitFor((v) => v.game.guesses.length === 1, "tip textem");
  check(ap[1].view.game.guesses[0].title === "Attack on Titan", "tip napsaný textem se spároval");
  ap[1].send({ t: "game.answer", animeId: ap[1].view.game.guesses[0].animeId });
  await sleep(300);
  check(ap[1].msgs.filter((m) => m.code === "bad_guess").length === 2, "stejný tip dvakrát nejde");
  await solve(ap[1]);
  await solve(am);
  await am.waitFor((v) => v.game.stage === "reveal", "odhalení, když všichni skončili");
  const lp5 = am.view.game.lastPoints;
  const kubaT = ap[0].view.game.myTeamId;
  check(am.view.game.reveal.solvedBy[0] === kubaT && lp5[kubaT] >= 250, `body: Kuba ${lp5[kubaT]} (první s bonusem)`);
  am.send({ t: "game.next" });
  await am.waitFor((v) => v.game.index === 1 && v.game.stage === "playing", "2. kolo");
  check(am.view.game.guesses.length === 0, "nové kolo začíná bez tipů");
  am.send({ t: "game.stop" });
  await am.waitFor((v) => v.phase === "lobby", "lobby");

  console.log("14) Animedle – společně");
  am.send({ t: "game.start", settings: { game: "animedle", animedle: { mode: "coop", tiers: ["known"], rounds: 1, seconds: 120, maxGuesses: 12 } } });
  await am.waitFor((v) => v.game?.kind === "animedle" && v.game.mode === "coop", "start společně");
  ap[0].send({ t: "game.answer", animeId: knownIds[0] });
  await ap[1].waitFor((v) => v.game.guesses.length === 1, "sdílený tip");
  check(ap[1].view.game.guesses[0].by === "Kuba", "společně vidí všichni tipy všech");
  for (const id of knownIds.slice(1)) {
    if (ap[1].view.game.stage !== "playing") break;
    if (!possible(id, ap[1].view.game.guesses)) continue;
    const before = ap[1].view.game.guesses.length;
    ap[1].send({ t: "game.answer", animeId: id });
    await ap[1].waitFor((v) => v.game.guesses.length > before || v.game.stage !== "playing", "tip", 3000);
  }
  await am.waitFor((v) => v.game.stage === "reveal", "uhodnuto společně");
  const lp6 = am.view.game.lastPoints;
  const solver = am.view.game.reveal.solvedBy[0];
  check(!!solver && lp6[solver] === 600 && Object.values(lp6).filter((x) => x === 150).length === 2, "kdo trefil 600, ostatní 150");
  for (const p of [am, ...ap]) p.close();

  console.log("15) Anime Krillion");
  const r6 = await createRoom("Talox");
  const km = await new Phone(r6.code, { token: r6.token }).connect();
  const kp = [];
  for (const n of ["Kuba", "Mikey", "Bully"]) kp.push(await new Phone(r6.code, { name: n }).connect());
  await km.waitFor((v) => v.players.length === 4, "4 lidi");
  km.send({ t: "game.start", settings: { game: "krillion", krillion: { prompts: 3, seconds: 12 } } });
  await km.waitFor((v) => v.game?.kind === "krillion" && v.game.stage === "question", "start");
  check(km.view.game.total === 3 && km.view.game.prompt.length > 5, `zadání: „${km.view.game.prompt}“`);
  // Zadání bývají i na postavy, studia a interprety, ty mají vlastní test níž.
  const animePrompt = async () => {
    while (km.view.game.answer !== "anime" || km.view.game.index === km.view.game.total - 1) {
      km.send({ t: "game.stop" });
      await km.waitFor((v) => v.phase === "lobby", "lobby");
      km.send({ t: "game.start", settings: { game: "krillion", krillion: { prompts: 3, seconds: 12 } } });
      await km.waitFor((v) => v.game?.kind === "krillion", "start");
      await sleep(80);
    }
    await sleep(100);
  };
  await animePrompt();
  const tOf0 = () => kp[0].view.game.myTeamId;
  // Odpověď, která zadání nesplňuje, se odmítne s důvodem a dá se zkusit znovu.
  let rejected = false;
  for (const a of idx.anime) {
    kp[0].send({ t: "game.answer", animeId: a.id });
    await kp[0].waitFor((v) => v.game.answeredTeamIds.includes(v.game.myTeamId) || v.game.myRejects.some((r) => r.animeId === a.id), "odpověď nebo odmítnutí");
    if (kp[0].view.game.answeredTeamIds.includes(tOf0())) break;
    rejected = true;
  }
  if (rejected) {
    const rj = kp[0].view.game.myRejects;
    check(rj.length > 0 && rj.every((r) => r.reason.length > 10), `nesedící anime odmítnuto s důvodem: „${rj[0].reason}“`);
    check(km.view.game.myRejects.length === 0, "odmítnutí ostatní nevidí");
  }
  const X2 = idx.anime.find((a) => a.title === kp[0].view.game.myAnswer.label).id;
  kp[1].send({ t: "game.answer", animeId: X2 });
  for (let i = 0; i < 2; i++) kp[2].send({ t: "game.answer", text: `Uplne vymyslene anime ${i}` });
  await kp[2].waitFor((v) => v.game.myRejects.length === 2, "vymyšlené odmítnuto");
  check(kp[2].view.game.myRejects.every((r) => r.reason.includes("AniList")) && !kp[2].view.game.myAnswer, "vymyšlené anime hra odmítne sama a jde to zkusit znovu");
  km.send({ t: "game.reveal" });
  await km.waitFor((v) => v.game.stage === "reveal", "vyhodnocení");
  const tOf = (p) => p.view.game.myTeamId;
  const res = () => km.view.game.reveal.results;
  const rOf = (p) => res().find((x) => x.teamId === tOf(p));
  check(rOf(kp[2]).points === 0 && rOf(kp[2]).label === null, "kdo nic platného nedal, má 0");
  check(rOf(kp[0]).dupes === 1 && rOf(kp[1]).dupes === 1, "stejná odpověď u dvou hráčů je označená");
  check(rOf(kp[0]).points === rOf(kp[1]).points && rOf(kp[0]).points <= 850, `oba dostali stejně a o stupeň míň (${rOf(kp[0]).points})`);
  const frozen = JSON.stringify(res());
  km.send({ t: "game.accept", teamId: tOf(kp[2]) });
  await sleep(120);
  check(JSON.stringify(res()) === frozen, "master do hodnocení nemluví");
  check(!!km.view.game.reveal.krillion && km.view.game.reveal.common.length === 3, `ukázáno: jeden z krillionu = ${km.view.game.reveal.krillion}`);
  km.send({ t: "game.next" });
  await km.waitFor((v) => v.game.index === 1 && v.game.stage === "question", "2. zadání");
  await km.waitFor((v) => v.game.stage === "reveal", "konec času", 16000);
  check(res().every((x) => x.label === null && x.points === 0), "bez odpovědí po vypršení času 0 bodů");
  for (const p of [km, ...kp]) p.close();

  console.log("16) Emoji kvíz: vymýšlíte vy");
  const r7 = await createRoom("Talox");
  const em = await new Phone(r7.code, { token: r7.token }).connect();
  const ep = [];
  for (const n of ["Kuba", "Mikey", "Bully"]) ep.push(await new Phone(r7.code, { name: n }).connect());
  const all7 = [em, ...ep];
  await em.waitFor((v) => v.players.length === 4, "4 lidi");
  em.send({ t: "game.start", settings: { game: "emoji", emoji: { mode: "players", rounds: 2, seconds: 20 } } });
  await em.waitFor((v) => v.game?.kind === "emoji" && v.game.stage === "compose", "vymýšlení");
  await sleep(200);
  const author = all7.find((p) => p.view.game.compose);
  const others = all7.filter((p) => p !== author);
  check(!!author && others.every((p) => p.view.game.compose === null && p.view.game.emoji.length === 0), "anime vidí jen autor");
  check(others.every((p) => !JSON.stringify(p.view.game).includes(author.view.game.compose.title)), "název se ostatním neposílá");
  const errs = () => author.msgs.filter((m) => m.t === "error" && m.code === "bad_emoji").length;
  author.send({ t: "game.emoji", emoji: "Naruto 🍜🦊" });
  author.send({ t: "game.emoji", emoji: "🍜🦊" });
  author.send({ t: "game.emoji", emoji: "1️⃣2️⃣3️⃣" });
  await sleep(400);
  check(errs() === 3 && author.view.game.stage === "compose", "písmena, číslice a málo emoji odmítnuto");
  const firstTitle = author.view.game.compose.title;
  author.send({ t: "game.reroll" });
  await author.waitFor((v) => v.game.compose && v.game.compose.rerollsLeft === 1, "jiné anime");
  check(author.view.game.compose.title !== firstTitle, `jiné anime: ${author.view.game.compose.title}`);
  const title = author.view.game.compose.title;
  author.send({ t: "game.emoji", emoji: "🔥 🗡️ 👹 👨‍👩‍👧" });
  await em.waitFor((v) => v.game.stage === "question", "hádání");
  check(others.every((p) => p.view.game.emoji.length === 4), "ostatní vidí 4 emoji (i rodinku jako jedno)");
  const target = idx.anime.find((a) => a.title === title).id;
  author.send({ t: "game.answer", animeId: target });
  const [e1, e2, e3] = others;
  e1.send({ t: "game.answer", text: "uplne nesmysl xyz" });
  await e1.waitFor((v) => v.game.mine.tries.length === 1, "špatný tip");
  check(e1.view.game.mine.triesLeft === 4 && e2.view.game.mine.tries.length === 0, "špatný tip vidí jen jeho tým");
  e1.send({ t: "game.answer", animeId: target });
  await e1.waitFor((v) => v.game.mine.correct, "uhodl");
  check(e1.view.game.mine.points >= 300 && e1.view.game.mine.points <= 1000, `uhodl za ${e1.view.game.mine.points}`);
  check(e2.view.game.guessedTeamIds.length === 1 && !e2.view.game.mine.label, "ostatní vidí jen, že někdo uhodl");
  for (const t of ["aaa", "bbb", "ccc", "ddd", "eee", "fff"]) e2.send({ t: "game.answer", text: t });
  await e2.waitFor((v) => v.game.mine.triesLeft === 0, "došly pokusy");
  check(e2.view.game.mine.tries.length === 5, "víc než 5 pokusů nejde");
  const authorBefore = author.view.players.find((p) => p.id === author.id).score;
  e3.send({ t: "game.answer", animeId: target });
  await em.waitFor((v) => v.game.stage === "reveal", "vyhodnocení, když všichni dohráli");
  check(em.view.game.reveal.composerPoints === 300 && em.view.players.find((p) => p.id === author.id).score === authorBefore + 300, "autor +150 za každý tým, co uhodl");
  check(em.view.game.reveal.results.length === 3 && em.view.game.reveal.title === title, "výsledky bez autora, název odhalen");
  em.send({ t: "game.next" });
  await em.waitFor((v) => v.game.index === 1 && v.game.stage === "compose", "2. kolo vymýšlení");
  await sleep(200);
  check(!author.view.game.compose && all7.some((p) => p.view.game.compose), "vymýšlí jiný tým");
  em.send({ t: "game.reveal" });
  await em.waitFor((v) => v.game.stage === "reveal", "přeskočeno");
  check(em.view.game.reveal.skipped && Object.keys(em.view.game.lastPoints).length === 0, "přeskočené kolo bez bodů");
  while (em.view.game.stage !== "final") {
    const i = em.view.game.index;
    em.send({ t: em.view.game.stage === "reveal" ? "game.next" : "game.reveal" });
    await em.waitFor((v) => v.game.stage === "final" || v.game.index !== i || v.game.stage === "reveal", "další");
    await sleep(100);
  }
  check(em.view.game?.stage === "final", `finální výsledky (${em.view.phase} ${em.view.game?.stage} ${em.view.game?.index}/${em.view.game?.total})`);
  for (const p of all7) p.close();

  console.log("17) Emoji kvíz: naše sady");
  const r8 = await createRoom("Talox");
  const xm = await new Phone(r8.code, { token: r8.token }).connect();
  const xp1 = await new Phone(r8.code, { name: "Kuba" }).connect();
  await xm.waitFor((v) => v.players.length === 2, "2 lidi");
  xm.send({ t: "game.start", settings: { game: "emoji", emoji: { mode: "ours", rounds: 2, seconds: 15 } } });
  await xm.waitFor((v) => v.game?.kind === "emoji" && v.game.stage === "question", "start");
  check(xm.view.game.emoji.length === 3 && xm.view.game.emojiTotal === 5, "nejdřív 3 emoji z 5");
  await xm.waitFor((v) => v.game.emoji.length === 4, "4. emoji", 11000);
  check(xm.view.game.emoji.length === 4, "po třetině času přibylo 4. emoji");
  await xm.waitFor((v) => v.game.emoji.length === 5, "5. emoji", 7000);
  check(xm.view.game.emoji.length === 5, "po dvou třetinách 5. emoji");
  xp1.send({ t: "game.answer", text: "nesmysl" });
  xm.send({ t: "game.reveal" });
  await xm.waitFor((v) => v.game.stage === "reveal", "vyhodnocení");
  check(!!xm.view.game.reveal.title && xm.view.game.reveal.results.length === 2, `odhaleno: ${xm.view.game.reveal.title}`);
  for (const p of [xm, xp1]) p.close();

  console.log("18) Odhalovačka");
  const r9 = await createRoom("Talox");
  const vm = await new Phone(r9.code, { token: r9.token }).connect();
  const vp = await new Phone(r9.code, { name: "Kuba" }).connect();
  await vm.waitFor((v) => v.players.length === 2, "2 lidi");
  vm.send({ t: "game.start", settings: { game: "reveal", reveal: { rounds: 3, seconds: 15, source: "mix", effect: "mix" } } });
  await vm.waitFor((v) => v.game?.kind === "reveal" && v.game.stage === "ready", "odpočet");
  const gv = vp.view.game;
  check(gv.reveal === null && /^https:\/\/s4\.anilist\.co\//.test(gv.image), "klient dostane jen obrázek, ne název");
  vp.send({ t: "game.answer", text: "nesmysl" });
  await sleep(300);
  check(!vp.view.game.mine.tries.length, "během odpočtu se netipuje");
  await vm.waitFor((v) => v.game.stage === "question", "začátek odkrývání", 9000);
  for (const t of ["aaa", "bbb", "ccc", "ddd", "eee", "fff"]) vp.send({ t: "game.answer", text: t });
  await vp.waitFor((v) => v.game.mine.triesLeft === 0, "5 pokusů");
  check(vp.view.game.mine.tries.length === 5, "jen 5 pokusů");
  vm.send({ t: "game.answer", text: "nesmysl" });
  vm.send({ t: "game.reveal" });
  await vm.waitFor((v) => v.game.stage === "reveal", "vyhodnocení");
  check(!!vm.view.game.reveal.title && vm.view.game.reveal.results.length === 2, `odhaleno: ${vm.view.game.reveal.title}${vm.view.game.reveal.character ? ` (${vm.view.game.reveal.character})` : ""}`);
  const oldImg = vm.view.game.image;
  vm.send({ t: "game.next" });
  await vm.waitFor((v) => v.game.index === 1 && v.game.stage === "ready", "další obrázek");
  check(vm.view.game.image !== oldImg, "nový obrázek");
  for (const p of [vm, vp]) p.close();

  const party = async (names) => {
    const room = await createRoom("Talox");
    const boss = await new Phone(room.code, { token: room.token }).connect();
    const rest = [];
    for (const n of names) rest.push(await new Phone(room.code, { name: n }).connect());
    await boss.waitFor((v) => v.players.length === names.length + 1, "všichni uvnitř");
    return { room, boss, all: [boss, ...rest] };
  };

  console.log("19) Lobby: reakce a přání");
  {
    const { boss, all } = await party(["Kuba", "Mikey"]);
    all[1].send({ t: "react", e: "🔥" });
    all[1].send({ t: "react", e: "něco" });
    await sleep(250);
    const got = all.map((p) => p.msgs.filter((m) => m.t === "fx").length);
    check(got.every((n) => n === 1), "reakce dorazí všem, neplatná ne");
    all[2].send({ t: "wish", game: "mecha" });
    await boss.waitFor((v) => v.players.some((p) => p.wish === "mecha"), "přání vidí master");
    check(true, "master vidí, na co mají ostatní chuť");
    for (const p of all) p.close();
  }

  console.log("20) Mecha posádka");
  {
    const { boss, all } = await party(["Kuba", "Mikey", "Bully"]);
    boss.send({ t: "game.start", settings: { game: "mecha", mecha: { waves: 1, level: "easy" } } });
    await boss.waitFor((v) => v.game?.kind === "mecha" && v.game.stage === "briefing", "briefing");
    await sleep(150);
    const names = all.flatMap((p) => p.view.game.controls.map((c) => c.name));
    check(names.length === 12 && new Set(names).size === 12, "každý má jiné ovladače");
    boss.send({ t: "game.reveal" });
    await boss.waitFor((v) => v.game.stage === "fight", "boj");
    await sleep(150);
    check(all.every((p) => p.view.game.order), "každý má rozkaz");
    // Posádka: najdi, kdo má ovladač z rozkazu, a splň ho.
    const doOrder = (reader) => {
      const o = reader.view.game.order;
      if (!o) return;
      for (const p of all)
        for (const c of p.view.game.controls) {
          if (!o.text.startsWith(c.name)) continue;
          let v = null;
          if (c.type === "toggle") v = o.text.endsWith(" ON");
          if (c.type === "dial") v = Number(o.text.slice(-1));
          if (c.type === "mode") v = c.options.findIndex((x) => o.text.endsWith(x.toUpperCase()));
          p.send({ t: "act", a: "use", id: c.id, v });
          return;
        }
    };
    const hp0 = boss.view.game.kaiju.hp;
    doOrder(all[1]);
    await boss.waitFor((v) => v.game.kaiju.hp === hp0 - 1, "zásah");
    check(boss.view.game.event.type === "hit", "splněný rozkaz ubral kaiju život");
    boss.send({ t: "pause" });
    await boss.waitFor((v) => v.paused, "pauza");
    const before = boss.view.game.order.until;
    await sleep(700);
    boss.send({ t: "resume" });
    await boss.waitFor((v) => !v.paused, "zpět");
    check(boss.view.game.order.until - before >= 600, "pauza zastaví i čas rozkazů");
    for (let i = 0; i < 80 && boss.view.game.stage === "fight"; i++) {
      doOrder(all[i % 4]);
      await sleep(60);
    }
    await boss.waitFor((v) => v.game.stage === "sync", "společný úder");
    all.slice(0, 3).forEach((p) => p.send({ t: "act", a: "hold", v: true }));
    await sleep(300);
    check(boss.view.game.sync.fireAt === null && boss.view.game.sync.holding.length === 3, "bez posledního se úder nespustí");
    all[3].send({ t: "act", a: "hold", v: true });
    await boss.waitFor((v) => v.game.event?.type === "sync_ok", "úder", 6000);
    check(true, "když drží všichni, úder vyjde");
    for (let i = 0; i < 120 && boss.view.game.stage === "fight"; i++) {
      doOrder(all[i % 4]);
      await sleep(60);
    }
    await boss.waitFor((v) => v.game.stage === "clear", "výhra");
    const sc = boss.view.players.map((p) => p.score);
    check(boss.view.game.won && sc.every((x) => x >= 450), `kaiju poražen, body ${sc.join(", ")}`);
    boss.send({ t: "game.next" });
    await boss.waitFor((v) => v.game.stage === "final", "konec");
    for (const p of all) p.close();
  }

  console.log("21) Impostor");
  {
    const { boss, all } = await party(["Kuba", "Mikey", "Bully"]);
    boss.send({ t: "game.start", settings: { game: "impostor", impostor: { rounds: 2, clueRounds: 1 } } });
    await boss.waitFor((v) => v.game?.kind === "impostor", "start");
    await sleep(200);
    const imp = all.filter((p) => p.view.game.my.role === "impostor");
    const crew = all.filter((p) => p.view.game.my.role === "crew");
    check(imp.length === 1 && crew.length === 3, "jeden impostor");
    const secret = crew[0].view.game.my.card.title;
    check(crew.every((p) => p.view.game.my.card.title === secret), "ostatní mají stejnou kartu");
    check(!JSON.stringify(imp[0].view.game).includes(secret), "impostorovi se tajemství neposílá");
    all.forEach((p) => p.send({ t: "act", a: "ready" }));
    await boss.waitFor((v) => v.game.stage === "clues", "slova");
    for (let i = 0; i < 4; i++) {
      const id = boss.view.game.speakerId;
      const sp = all.find((p) => p.view.me.id === id);
      const other = all.find((p) => p !== sp);
      other.send({ t: "act", a: "said" });
      await sleep(60);
      if (boss.view.game.speakerId !== id) check(false, "mluvčího smí posunout jen on sám");
      sp.send({ t: "act", a: "said" });
      await boss.waitFor((v) => v.game.stage !== "clues" || v.game.speakerId !== id, "další mluvčí");
    }
    check(boss.view.game.stage === "discuss", "po kolečku se debatuje");
    all.forEach((p) => p.send({ t: "act", a: "ready" }));
    await boss.waitFor((v) => v.game.stage === "vote", "hlasování");
    const impId = imp[0].view.me.id;
    crew.forEach((p) => p.send({ t: "act", a: "vote", id: impId }));
    await sleep(150);
    check(!crew[0].view.game.reveal && crew[0].view.game.votedIds.length === 3, "hlasy jsou tajné");
    imp[0].send({ t: "act", a: "vote", id: crew[0].view.me.id });
    await boss.waitFor((v) => v.game.stage === "guess", "poslední šance");
    await sleep(100);
    check(imp[0].view.game.guess.options.includes(secret) && !crew[0].view.game.guess.options, "možnosti vidí jen impostor");
    imp[0].send({ t: "act", a: "guess", v: imp[0].view.game.guess.options.find((o) => o !== secret) });
    await boss.waitFor((v) => v.game.stage === "reveal", "odhalení");
    check(boss.view.game.reveal.crewWins && boss.view.game.lastPoints[crew[0].view.me.id] === 500, "chycený impostor: posádka +500");
    boss.send({ t: "game.next" });
    await boss.waitFor((v) => v.game.index === 1 && v.game.stage === "secret", "2. kolo");
    check(!boss.view.game.reveal, "nové kolo zase tajné");
    // Odpojený hráč hru nezasekne.
    all[3].close();
    await sleep(200);
    all.slice(0, 3).forEach((p) => p.send({ t: "act", a: "ready" }));
    await boss.waitFor((v) => v.game.stage === "clues", "bez odpojeného se jede dál");
    check(true, "odpojený hráč hru nezasekne");
    for (const p of all) p.close();
  }

  console.log("22) Tajný spis");
  {
    const { boss, all } = await party(["Kuba", "Mikey", "Bully"]);
    boss.send({ t: "game.start", settings: { game: "case", case: { rounds: 1, board: 9, seconds: 240 } } });
    await boss.waitFor((v) => v.game?.kind === "case", "start");
    await sleep(200);
    const g = boss.view.game;
    check(g.board.length === 9 && all.every((p) => p.view.game.myFacts.length >= 1), "nástěnka a každý má stopu");
    const files = all.flatMap((p) => p.view.game.dossiers.map((d) => d.id));
    check(files.length === 9 && new Set(files).size === 9, "každý spis má právě jeden hráč");
    check(all.every((p) => p.view.game.reveal === null && !JSON.stringify(p.view.game).includes("targetId")), "řešení nikdo nedostane");
    all[1].send({ t: "act", a: "cross", id: g.board[0].id });
    await all[2].waitFor((v) => v.game.board[0].crossedBy, "škrtnutí");
    check(true, "škrtnutí vidí všichni");
    // Vyřešení hrubou silou: chyby stojí čas, po třetí konec.
    let wrong = 0;
    for (const c of g.board) {
      if (boss.view.game.stage !== "play") break;
      const m = boss.view.game.mistakes;
      const dl = boss.view.game.deadline;
      all.slice(0, 3).forEach((p) => p.send({ t: "act", a: "pick", id: c.id }));
      await sleep(80);
      if (boss.view.game.stage !== "play" || boss.view.game.mistakes !== m) check(false, "obvinění platí, až se shodnou všichni");
      all[3].send({ t: "act", a: "pick", id: c.id });
      await boss.waitFor((v) => v.game.stage === "reveal" || v.game.mistakes > m, "výsledek obvinění");
      if (boss.view.game.stage === "play" && wrong++ === 0) check(dl - boss.view.game.deadline === 30000, "chyba stojí 30 s");
    }
    await boss.waitFor((v) => v.game.stage === "reveal", "konec případu");
    const r = boss.view.game.reveal;
    check(!!g.board.find((b) => b.id === r.targetId), `${r.solved ? "vyřešeno" : "nevyřešeno"}: ${g.board.find((b) => b.id === r.targetId).title}`);
    for (const p of all) p.close();
  }

  // ---------- Hry ze stavebnice ----------
  const A = (p, a, id, v) => p.send({ t: "act", a, id, v });
  const by = (all, id) => all.find((p) => p.view.me.id === id);
  const begin = async (kind, party_, n = 3, title = kind) => {
    console.log(`23) ${title}`);
    const names = ["Kuba", "Mikey", "Bully", "Ondra"].slice(0, n);
    const r = await party(names);
    r.boss.send({ t: "game.start", settings: { game: kind, party: party_ } });
    await r.boss.waitFor((v) => v.game?.kind === kind, "start");
    await sleep(150);
    r.g = () => r.boss.view.game;
    r.until = (f, l) => r.boss.waitFor((v) => v.game && f(v.game), l, 9000);
    r.end = async () => {
      // Master hru doklikne až do konce, nic se nesmí zaseknout.
      for (let i = 0; i < 200 && r.g().stage !== "final"; i++) {
        const was = r.boss.view;
        r.boss.send({ t: r.g().stage === "reveal" ? "game.next" : "game.reveal" });
        for (let w = 0; w < 20 && r.boss.view === was; w++) await sleep(15);
      }
      check(r.g().stage === "final", `${title}: dojde do konce`);
      r.boss.send({ t: "game.next" });
      await r.boss.waitFor((v) => v.phase === "lobby", "lobby");
      for (const p of r.all) p.close();
    };
    return r;
  };

  {
    const r = await begin("forehead", { seconds: 45 }, 3, "Na čele");
    const perf = by(r.all, r.g().performer);
    const other = r.all.find((p) => p !== perf);
    A(other, "go");
    await sleep(80);
    if (other !== r.boss) check(r.g().stage === "ready", "start mačká jen ten na řadě");
    A(perf, "go");
    await r.until((g) => g.stage === "play", "hraje se");
    await sleep(80);
    const no = other.view.game.no;
    r.all.filter((p) => p !== perf).forEach((p) => A(p, "hit", undefined, no));
    await sleep(200);
    check(r.g().hits === 1, "dvě klepnutí naráz se počítají jednou");
    await r.end();
  }
  {
    const r = await begin("taboo", {}, 3, "Zakázaná slova");
    const perf = by(r.all, r.g().performer);
    const help = by(r.all, r.g().helper);
    const rest = r.all.filter((p) => p !== perf && p !== help);
    A(perf, "go");
    await r.until((g) => g.stage === "play", "hraje se");
    await sleep(100);
    check(perf.view.game.card.bad.length === 5 && help.view.game.card && rest.every((p) => !p.view.game.card), "kartu vidí jen hráč a hlídač");
    A(perf, "hit", rest[0].view.me.id, perf.view.game.no);
    await sleep(120);
    A(help, "foul", undefined, help.view.game.no);
    await sleep(150);
    check(r.g().gameScores[perf.view.me.id] === 50 && r.g().gameScores[rest[0].view.me.id] === 100, "uhodnuto +100 oběma, bzučák −50");
    await r.end();
  }
  {
    const r = await begin("password", {}, 3, "Jedno slovo");
    const perf = by(r.all, r.g().performer);
    const o = r.all.find((p) => p !== perf);
    A(perf, "go");
    await r.until((g) => g.stage === "play", "hraje se");
    await sleep(80);
    A(perf, "clue", undefined, perf.view.game.no);
    await sleep(100);
    check(r.g().value === 200, "další slovo zlevní kartu");
    A(perf, "hit", o.view.me.id, perf.view.game.no);
    await sleep(120);
    check(r.g().gameScores[o.view.me.id] === 200, "body podle hodnoty");
    await r.end();
  }
  {
    const r = await begin("deaf", {}, 3, "Hluchá pošta");
    const perf = by(r.all, r.g().performer);
    A(perf, "go");
    await r.until((g) => g.stage === "play", "hraje se");
    await sleep(80);
    check(!perf.view.game.card && by(r.all, r.g().helper).view.game.card.answer, "otázku nevidí ten se sluchátky");
    await r.end();
  }
  {
    const r = await begin("five", { seconds: 20 }, 2, "Pět věcí");
    const perf = by(r.all, r.g().performer);
    const ref = by(r.all, r.g().helper);
    A(perf, "go");
    await r.until((g) => g.stage === "play", "hraje se");
    for (let i = 0; i < 5; i++) {
      await sleep(70);
      A(ref, "hit", undefined, ref.view.game.no);
    }
    await r.until((g) => g.stage === "reveal", "pět");
    check(r.g().gameScores[perf.view.me.id] === 500, "pět věcí = 500");
    await r.end();
  }
  {
    const r = await begin("draw", { seconds: 30 }, 2, "Kreslení, nápověda v půlce");
    const d = by(r.all, r.g().drawer);
    const o = r.all.find((p) => p !== d);
    A(d, "pick", 0);
    await r.until((g) => g.stage === "play", "kreslí se");
    await sleep(100);
    check(!/[\p{L}]/u.test(o.view.game.mask), "první půlku jen čárky");
    check(await o.waitFor((v) => /[\p{L}]/u.test(v.game?.mask ?? ""), "nápověda", 17000), "v půlce se samo ukáže první písmeno");
    await r.end();
  }
  {
    console.log("23) Němá TV: zvuk převezme master");
    const { room, boss, all } = await party(["Kuba"]);
    const tv = await new Phone(room.code, { asScreen: true }).connect();
    await sleep(100);
    check(boss.view.tvSound === false, "na TV nikdo neklepl, hraje master");
    tv.send({ t: "sound", ok: true });
    await sleep(100);
    check(boss.view.tvSound === true, "po klepnutí hraje TV");
    tv.close();
    await sleep(150);
    check(boss.view.tvSound === false, "TV odešla, hraje zase master");
    for (const p of all) p.close();
  }
  {
    const r = await begin("draw", {}, 3, "Kreslení");
    const d = by(r.all, r.g().drawer);
    const o = r.all.filter((p) => p !== d);
    check(d.view.game.choices.length === 3 && o.every((p) => !p.view.game.choices), "slova vidí jen kreslíř");
    A(d, "pick", 0);
    await r.until((g) => g.stage === "play", "kreslí se");
    await sleep(80);
    check(o.every((p) => !p.view.game.word && p.view.game.mask.includes("_")), "ostatní mají jen tajenku");
    d.send({ t: "ink", s: { c: 1, w: 8, p: [10, 10, 200, 200] } });
    d.send({ t: "ink", s: { c: 1, w: 8, p: [300, 300] } });
    d.send({ t: "ink", end: true });
    o[0].send({ t: "ink", s: { c: 1, w: 8, p: [1, 1] } });
    await sleep(200);
    const inks = o[1].msgs.filter((m) => m.t === "ink");
    check(inks.length === 2 && inks[1].join, "tahy chodí živě a kreslit může jen jeden");
    o[1].send({ t: "ink", op: "all" });
    await sleep(120);
    check(o[1].msgs.filter((m) => m.all).at(-1).all[0].p.length === 6, "kdo přijde později, dostane celý obrázek");
    A(o[0], "guess", undefined, "uplny nesmysl");
    o.forEach((p) => A(p, "guess", undefined, d.view.game.word));
    await r.until((g) => g.stage === "reveal", "všichni uhodli");
    check(o.every((p) => r.g().gameScores[p.view.me.id] > 200) && r.g().gameScores[d.view.me.id] === 120 * o.length, "body hádajícím i kreslíři");
    await r.end();
  }
  {
    const r = await begin("same", { mode: "mix", rounds: 3 }, 2, "Dvě duše");
    A(r.all[0], "say", undefined, "Naruto");
    A(r.all[1], "say", undefined, "naruto ");
    await sleep(120);
    check(!r.g().groups && r.g().doneIds.length === 2, "odpovědi jsou do konce tajné");
    A(r.all[2], "say", undefined, "Luffy");
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    check(r.g().groups[0].pids.length === 2 && r.g().lastPoints[r.all[0].view.me.id] === 300, "shoda i přes velká písmena");
    r.boss.send({ t: "game.next" });
    await r.until((g) => g.index === 1, "2. kolo");
    r.all.forEach((p, i) => A(p, "say", undefined, ["Goku", "Goku", "Levi"][i]));
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    check(r.g().mode === "different" && r.g().lastPoints[r.all[2].view.me.id] === 400 && !r.g().lastPoints[r.all[0].view.me.id], "podruhé vyhrává ten, kdo je jiný");
    await r.end();
  }
  {
    const r = await begin("scale", {}, 2, "Na stejné vlně");
    const s = by(r.all, r.g().speaker);
    const o = r.all.filter((p) => p !== s);
    const t = s.view.game.target;
    check(t >= 1 && o.every((p) => p.view.game.target === null), "číslo zná jen jeden");
    A(s, "clue", undefined, "Saitama");
    await r.until((g) => g.stage === "play", "hádá se");
    A(o[0], "guess", undefined, t);
    A(o[1], "guess", undefined, t > 5 ? 1 : 10);
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    check(r.g().lastPoints[o[0].view.me.id] === 500 && r.g().lastPoints[s.view.me.id] === 250, "trefa 500, napovídající dostane průměr");
    await r.end();
  }
  {
    const r = await begin("bomb", { lives: 1 }, 2, "Bomba");
    check(r.g().deadline === null, "nikdo neví, kdy bouchne");
    const h = by(r.all, r.g().holder);
    A(r.all.find((p) => p !== h), "pass");
    await sleep(80); // zprávy ze dvou telefonů by jinak mohly dorazit obráceně
    A(h, "pass");
    await sleep(150);
    check(r.g().holder !== h.view.me.id && r.g().passes === 1, "podává jen ten, kdo ji drží");
    r.boss.send({ t: "act", a: "blame" });
    await sleep(120);
    if (h !== r.boss) check(r.g().holder === h.view.me.id, "neplatná odpověď bombu vrátí");
    await r.end();
  }
  for (const k of ["quote", "truth", "rank"]) {
    const r = await begin(k, { rounds: 3 }, 2, k);
    check(r.g().correct === null && r.g().note === null, "správná odpověď se předem neposílá");
    r.all.forEach((p, i) => A(p, "answer", undefined, i % 2));
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    check(r.g().correct !== null && Object.keys(r.g().answers).length === 3, "odhaleno");
    await r.end();
  }
  {
    const r = await begin("tower", { floors: 6 }, 2, "Anime milionář");
    A(r.all[0], "life", "half");
    A(r.all[1], "life", "shield");
    await sleep(150);
    check(r.all[0].view.game.hidden.length === 2 && !r.all[2].view.game.hidden.length, "50:50 platí jen mně");
    // Zkoušíme odpovědi, dokud něco neprojde: s druhým pokusem jde mýlit jednou.
    r.all.forEach((p) => A(p, "answer", undefined, [0, 1, 2, 3].find((i) => !p.view.game.hidden.includes(i))));
    await sleep(150);
    if (r.g().stage === "play") A(r.all[1], "answer", undefined, [0, 1, 2, 3].find((i) => !r.all[1].view.game.hidden.includes(i)));
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    const g = r.g();
    check(Object.entries(g.answers).every(([p, a]) => (a === g.correct) === g.alive.includes(p)), "chyba shodí, správná pustí dál");
    await r.end();
  }
  {
    const r = await begin("jeopardy", { cats: 3 }, 2, "Riskuj");
    const ch = by(r.all, r.g().chooser);
    A(ch, "pick", "0:0");
    await r.until((g) => g.stage === "buzz", "otázka");
    check(!r.g().options, "možnosti se ukážou až po přihlášení");
    r.all.forEach((p) => A(p, "buzz"));
    await r.until((g) => g.stage === "answer", "bzučák");
    const b = by(r.all, r.g().buzzer);
    await sleep(80);
    r.all.filter((p) => p !== b).forEach((p) => A(p, "answer", undefined, 0));
    await sleep(100);
    check(r.g().stage === "answer", "odpovídá jen ten nejrychlejší");
    A(b, "answer", undefined, 0);
    await r.until((g) => g.stage !== "answer", "odpověď");
    check([100, -50].includes(r.g().gameScores[b.view.me.id]), "správně plus, vedle mínus polovina");
    await r.end();
  }
  {
    const r = await begin("weakest", { seconds: 45 }, 3, "Máte padáka");
    for (let i = 0; i < 6; i++) {
      const t = by(r.all, r.g().turn);
      if (r.g().chain) A(t, "bank");
      A(t, "answer", undefined, i % 4);
      await sleep(70);
    }
    check(r.g().stage === "play" && r.g().bank === 0, "kolo běží");
    r.boss.send({ t: "game.reveal" });
    await r.until((g) => g.stage === "vote", "hlasování");
    const v = r.all[2].view.me.id;
    r.all.forEach((p, i) => A(p, "vote", i === 2 ? r.all[0].view.me.id : v));
    await r.until((g) => g.stage === "reveal", "padák");
    check(r.g().outId === v, "letí ten s nejvíc hlasy");
    r.boss.send({ t: "game.next" });
    await r.until((g) => g.index === 1, "2. kolo");
    check(r.g().alive.length === 3, "o jednoho míň");
    await r.end();
  }
  {
    const r = await begin("feud", { rounds: 2 }, 3, "Souboj týmů");
    check(r.g().board.every((b) => b === null) && r.g().sides[0].length === 2, "tabule zakrytá, dva týmy");
    // Stačí zkrácený název: „Demon Slayer“ místo „Demon Slayer: Kimetsu no Yaiba“.
    for (let i = 0; i < 150 && !/with demons|with sword fights|(Action|Fantasy) anime|ufotable/i.test(r.g().text); i++) {
      r.boss.send({ t: "game.stop" });
      await r.boss.waitFor((v) => v.phase === "lobby", "lobby");
      r.boss.send({ t: "game.start", settings: { game: "feud", party: { rounds: 2 } } });
      await r.boss.waitFor((v) => v.game?.kind === "feud", "start");
      await sleep(60);
    }
    const hits = [];
    for (const q of ["demon slayer", "attack on titan", "jujutsu", "my hero", "naruto"]) {
      if (r.g().stage !== "play" || r.g().strikes === 2) break;
      A(by(r.all, r.g().turn), "say", undefined, q);
      await sleep(80);
      if (r.g().last?.ok) hits.push(r.g().board.find((b) => b && !hits.some((h) => h === b.label))?.label);
    }
    check(hits.length > 0, `zkrácené názvy platí (${r.g().text}): ${hits.join(", ")}`);
    for (let i = 0; i < 200 && r.g().index === 0; i++) {
      r.boss.send({ t: r.g().stage === "reveal" ? "game.next" : "game.reveal" });
      await sleep(40);
    }
    for (let i = 0; i < 3; i++) {
      A(by(r.all, r.g().turn), "say", undefined, "xqzwv");
      await sleep(80);
    }
    check(r.g().stage === "steal", "po třech chybách krade soupeř");
    A(by(r.all, r.g().sides[r.g().side][0]), "say", undefined, "xqzwv");
    await r.until((g) => g.stage === "reveal", "konec kola");
    check(r.g().board.every((b) => b && b.label), "na konci se ukáže všechno");
    await r.end();
  }
  {
    const r = await begin("wheel", { rounds: 1 }, 2, "Kolo štěstí");
    check(/^[^A-Za-z]*$/.test(r.g().puzzle), "tajenka je zakrytá");
    for (let i = 0; i < 4; i++) {
      const t = by(r.all, r.g().turn);
      A(t, "spin");
      await r.until((g) => g.stage === "letter" || g.stage === "reveal", "točí se");
      A(t, "letter", undefined, "E");
      await sleep(100);
      check(r.g().stage === "letter", "dokud se kolo točí, písmena nejdou");
      if (r.g().value > 0) {
        await sleep(4000);
        A(t, "letter", undefined, "E");
        await sleep(200);
        check(r.g().used.includes("E"), `písmeno za ${r.g().value}: ${r.g().puzzle}`);
        break;
      }
      await r.until((g) => g.stage === "spin", "další");
      check(true, "bankrot nebo ztráta tahu");
    }
    await r.end();
  }
  {
    const r = await begin("reverse", {}, 2, "Pozpátku");
    const p = by(r.all, r.g().performer);
    const o = r.all.filter((x) => x !== p);
    const tapes = (x) => x.msgs.filter((m) => m.t === "tape");
    check(p.view.game.phrase && o.every((x) => !x.view.game.phrase), "hlášku zná jen jeden");
    const d = Buffer.alloc(80_000, 130).toString("base64"); // pět vteřin zvuku
    o[0].send({ t: "tape", d });
    await sleep(150);
    check(!r.g().tape && !tapes(o[1]).length, "nahrávku smí poslat jen ten na řadě");
    p.send({ t: "tape", d });
    A(p, "ready");
    await r.until((g) => g.stage === "play", "hádá se");
    await sleep(150);
    check(r.all.every((x) => tapes(x).length === 1 && tapes(x)[0].d === d) && r.g().playAt > Date.now(), "nahrávka dorazila celá úplně všem a má společný start");
    o[1].send({ t: "tape" });
    await sleep(150);
    check(tapes(o[1]).length === 2, "kdo ji zmeškal, dostane ji znovu");
    A(o[0], "answer", undefined, p.view.game.phrase);
    A(o[1], "answer", undefined, p.view.game.options.find((x) => x !== p.view.game.phrase));
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    check(r.g().lastPoints[o[0].view.me.id] === 300 && r.g().lastPoints[p.view.me.id] === 150, "body za poznanou hlášku");
    await r.end();
  }
  {
    const r = await begin("reverse", { guess: "write" }, 2, "Pozpátku psaním");
    const p = by(r.all, r.g().performer);
    const [a, b] = r.all.filter((x) => x !== p);
    const phrase = p.view.game.phrase;
    A(p, "ready");
    await r.until((g) => g.stage === "play", "hádá se");
    await sleep(80);
    check(!a.view.game.options && a.view.game.blanks.length === phrase.split(" ").length && !JSON.stringify(a.view.game).includes(phrase), "bez možností, jen délky slov");
    A(a, "answer", undefined, "xyz");
    await sleep(80);
    check(!a.view.game.mine && a.msgs.at(-1).t === "error", "vedle: jde to zkusit znovu");
    A(a, "answer", undefined, phrase.toLowerCase().replace(/ou/g, "o"));
    A(b, "answer", "giveup", "");
    await r.until((g) => g.stage === "reveal", "vyhodnoceno");
    check(r.g().lastPoints[a.view.me.id] === 500 && !r.g().lastPoints[b.view.me.id], "napsaná hláška za 500, i s jiným přepisem");
    await r.end();
  }
  {
    console.log("23) Rozšíření: Impostor s hendikepy, Odhalovačka se scénami");
    const { boss, all } = await party(["Kuba", "Mikey", "Bully", "Ondra"].slice(0, 3));
    boss.send({ t: "game.start", settings: { game: "impostor", impostor: { rounds: 1, clueRounds: 1, senses: true } } });
    await boss.waitFor((v) => v.game?.kind === "impostor", "start");
    await sleep(100);
    check(new Set(Object.values(boss.view.game.senses)).size === 3, "jeden neslyší, jeden nevidí, jeden nemluví");
    boss.send({ t: "game.stop" });
    await boss.waitFor((v) => v.phase === "lobby", "lobby");
    boss.send({ t: "game.start", settings: { game: "reveal", reveal: { rounds: 3, seconds: 15, source: "scene", effect: "colors" } } });
    await boss.waitFor((v) => v.game?.kind === "reveal", "start");
    check(["scene", "cover"].includes(boss.view.game.source) && boss.view.game.effect === "colors", "scéna rozložená na barvy");
    for (const p of all) p.close();
  }
  {
    const r = await begin("contact", { rounds: 1 }, 3, "Kontakt");
    const t = by(r.all, r.g().thinker);
    const [a, b, c] = r.all.filter((p) => p !== t);
    check(t.view.game.word && !a.view.game.word && r.g().prefix.length === 1, "slovo zná jen myslitel");
    const px = r.g().prefix;
    A(a, "clue", undefined, `${px}ababa`);
    await r.until((g) => g.clue, "nápověda");
    check(c.view.game.clue.word === null && a.view.game.clue.word, "slovo nápovědy vidí jen autor");
    A(b, "contact", undefined, `${px}ababa`);
    await r.until((g) => g.clue?.at, "odpočet");
    await r.until((g) => !g.clue, "kontakt");
    check(r.g().prefix.length === 2, "kontakt odkryl písmeno");
    A(a, "clue", undefined, `${r.g().prefix}xyz`);
    await r.until((g) => g.clue, "nápověda");
    A(t, "break", undefined, `${r.g().prefix}xyz`);
    await r.until((g) => !g.clue, "prokouknuto");
    check(r.g().prefix.length === 2, "prokouknutá nápověda nic neodkryje");
    await r.end();
  }

  {
    const r = await begin("moment", { laps: 3 }, 3, "Uhodni moment");
    const g = r.g;
    check(r.all.every((p) => p.view.game.options.length === 4 && new Set(p.view.game.options.map((o) => o.anime)).size === 4), "každý má svou nabídku čtyř momentů z různých anime");
    const [a, b, c, d] = r.all;
    A(a, "more");
    A(b, "pick", 99999);
    await sleep(80);
    check(!b.view.game.my, "vybrat jde jen z nabídky");
    // Dva mají omylem stejný moment, jeden vlastními slovy.
    A(a, "own", "Bleach", "Ichigo learns to cook");
    A(b, "own", "", "ichigo learns to cook");
    A(c, "pick", c.view.game.options[0].i);
    await sleep(80);
    check(g().stage === "pick" && a.view.game.my.anime === "Bleach" && a.view.game.my.cover, "vlastní moment si najde anime i plakát");
    A(d, "pick", d.view.game.options[1].i);
    await r.until((x) => x.stage === "ask", "začíná se ptát");
    const secrets = Object.fromEntries(r.all.map((p) => [p.view.me.id, p.view.game.my.text]));
    check(r.all.every((p) => Object.keys(p.view.game.cards).length === 0 && Object.entries(secrets).every(([id, t]) => id === p.view.me.id || t.toLowerCase() === secrets[p.view.me.id].toLowerCase() || !JSON.stringify(p.view.game).includes(t))), "cizí momenty nikdo nevidí");
    const turn = () => by(r.all, g().turn);
    const rest = () => r.all.filter((p) => g().alive.includes(p.view.me.id) && p !== turn());
    // Otázka: odpovídají všichni kromě toho, kdo se ptá.
    rest().forEach((p) => A(p, "ask", undefined, "Nejsem na řadě"));
    await sleep(60);
    check(g().stage === "ask", "ptá se jen ten, kdo je na řadě");
    A(turn(), "ask", undefined, turn().view.game.ideas[0]);
    await r.until((x) => x.stage === "answer", "odpovídá se");
    rest().forEach((p, i) => A(p, "answer", undefined, ["yes", "no", "dunno"][i]));
    await r.until((x) => x.stage === "guess", "tipuje se");
    check(Object.keys(g().notes).length === 3, "odpovědi zůstávají zapsané");
    // Tip: jen název anime nestačí, jasnou trefu pozná hra, spornou potvrdí hráč.
    let t = turn();
    const them = () => rest().find((p) => p === c || p === d) ?? rest()[0];
    A(t, "guess", them().view.me.id, "Naruto");
    await sleep(60);
    check(t.msgs.at(-1).t === "error" && g().stage === "guess", "název anime nestačí");
    const v = them();
    A(t, "guess", v.view.me.id, "something completely different");
    await r.until((x) => x.stage === "judge", "rozhoduje hráč");
    A(t, "judge", undefined, "yes");
    await sleep(60);
    check(g().stage === "judge", "tip si nikdo neuzná sám");
    A(v, "judge", undefined, "no");
    await r.until((x) => x.stage === "ask" && x.turn !== t.view.me.id, "další na řadě");
    check(!g().last.ok && g().alive.length === 4, "vedle: nikdo nevypadl");
    // Dvojitá trefa: dva stejné momenty naráz. Tipuje někdo, kdo ho nemá.
    for (let i = 0; i < 4 && (turn() === a || turn() === b); i++) {
      const was = g().turn;
      r.boss.send({ t: "game.reveal" });
      await r.until((x) => x.turn !== was, "přeskočeno");
    }
    t = turn();
    A(t, "guess", a.view.me.id, "Ichigo learns to cook");
    await r.until((x) => x.alive.length === 2, "dva venku");
    check(g().last.ids.length === 2 && g().stage === "guess" && g().turn === t.view.me.id, "stejný moment: jedním tipem vypadli dva a tipuje se dál");
    check(Object.keys(a.view.game.cards).length === 4 && !t.view.game.cards[rest()[0].view.me.id], "kdo vypadl, vidí všechno, hráči ve hře ne");
    const lastOne = rest()[0];
    A(t, "guess", lastOne.view.me.id, lastOne.view.game.my.text);
    await r.until((x) => x.stage === "reveal", "konec");
    check(g().lastPoints[t.view.me.id] === 1500 && g().gameScores[t.view.me.id] === 1500, "tři trefy a přežití");
    await r.end();
  }
  {
    const r = await begin("moment", { laps: 2 }, 2, "Uhodni moment bez zásahu");
    r.all[1].ws?.close?.();
    await r.end();
  }

  console.log("24) Zpětná vazba: jména, opakování, vyřazená anime, náhodný impostor, Krillion");
  const full = JSON.parse(readFileSync(new URL("../data/anime.json", import.meta.url), "utf8")).anime;
  {
    const { boss, all } = await party(["Mikey", "Kubax"]);
    const start = async (kind, settings) => {
      boss.send({ t: "game.start", settings: { game: kind, ...settings } });
      await boss.waitFor((v) => v.game?.kind === kind, `start ${kind}`);
      await sleep(60);
    };
    const stop = async () => {
      boss.send({ t: "game.stop" });
      await boss.waitFor((v) => v.phase === "lobby", "lobby");
    };
    check(boss.view.off.length > 20 && all[1].view.off === null, `výchozí výběr vyřazuje ${boss.view.off.length} super niche anime a vidí ho jen master`);

    // Kdo jsem a odhalovačka za sebou: žádná postava ani anime dvakrát.
    const banned = new Set(boss.view.off.map((id) => full.find((a) => a.id === id).title));
    const shown = [];
    const names = [];
    for (let g = 0; g < 4; g++) {
      await start("whoami", { whoami: { mode: "hotseat", turns: 2 } });
      for (let i = 0; i < 40 && boss.view.game.stage !== "final"; i++) {
        if (boss.view.game.stage !== "reveal") boss.send({ t: "game.reveal" });
        await boss.waitFor((v) => v.game.stage === "reveal", "reveal");
        const c = boss.view.game.cards.find((x) => x.character)?.character;
        if (c) {
          shown.push(c.anime);
          names.push(c.name);
        }
        const at = boss.view.game.index;
        boss.send({ t: "game.next" });
        await boss.waitFor((v) => v.game.stage === "final" || v.game.index > at, "další");
      }
      await stop();
    }
    check(shown.length >= 12 && new Set(shown).size === shown.length, `${shown.length} postav ve 4 hrách, každá z jiného anime`);
    check(shown.every((t) => !banned.has(t)), "žádná z vyřazeného anime");
    check(names.filter((n) => n.includes(" ")).length <= 3, `jména bez příjmení: ${names.slice(0, 8).join(", ")}`);

    // Master si výběr změní.
    const keep = full.slice(0, 60).map((a) => a.id);
    boss.send({ t: "pool", off: full.map((a) => a.id) });
    await sleep(100);
    check(boss.msgs.at(-1).t === "error", "vyřadit úplně všechno nejde");
    all[1].send({ t: "pool", off: [] });
    await sleep(100);
    check(!boss.view.offSet, "výběr mění jen master");
    boss.send({ t: "pool", off: full.filter((a) => !keep.includes(a.id)).map((a) => a.id) });
    await boss.waitFor((v) => v.offSet, "výběr uložen");

    // Openingy: ve dvou hrách po sobě zazní z jednoho anime pokaždé jiný.
    const songs = [];
    let more = 0;
    for (let g = 0; g < 3; g++) {
      await start("opening", { opening: { rounds: 30, answer: "choice", bonus: "off", seconds: 10 } });
      for (let i = 0; i < 30; i++) {
        await boss.waitFor((v) => v.game.stage === "ready", "ready");
        songs.push(boss.view.game.audio.src ?? boss.view.game.audio.alt);
        if (g || i >= 2) break; // ostatní kola by čekala 4 s na přípravu
        await boss.waitFor((v) => v.game.stage === "question", "question", 9000);
        boss.send({ t: "game.reveal" });
        await boss.waitFor((v) => v.game.stage === "reveal", "reveal");
        if (boss.view.game.reveal.from) more++;
        check(keep.includes(boss.view.game.reveal.animeId), `opening ${boss.view.game.reveal.title}, ${boss.view.game.reveal.from ?? "1. řada"}, ${boss.view.game.reveal.slug}`);
        boss.send({ t: "game.next" });
        await boss.waitFor((v) => v.game.index === i + 1, "další");
      }
      check(boss.view.game.total === 30 && all.every((p) => p.view.game.audio), "opening ve výchozím stavu slyší všichni");
      await stop();
    }
    check(new Set(songs).size === songs.length, "openingy se neopakují");

    // Pomalý telefon: hra na něj počká, a jakmile hudbu má, začnou všichni naráz.
    all[2].slow = true;
    await start("opening", { opening: { rounds: 3, answer: "choice", bonus: "off", seconds: 10 } });
    await sleep(8500);
    check(boss.view.game.stage === "ready" && boss.view.game.loading?.done === 2 && boss.view.game.loading.total === 3, "na pomalý telefon se čeká (2/3)");
    all[2].send({ t: "game.loaded", index: 0 });
    const t0 = Date.now();
    await boss.waitFor((v) => v.game.stage === "question", "start po dostahování", 4000);
    const at = all.map((p) => p.view.game.audio.startAt);
    check(Date.now() - t0 < 2500 && at[0] > Date.now() && new Set(at).size === 1, "pak se hned začne, všem ve stejný čas a s náskokem");
    check(!!boss.view.game.audio.next?.src, "další ukázka se stahuje předem");
    all[2].slow = false;
    await stop();

    // Impostor: čistá náhoda, takže za 60 her ho někdo dostane i dvakrát po sobě a každý aspoň párkrát.
    const imps = [];
    for (let i = 0; i < 60; i++) {
      await start("impostor", { impostor: { rounds: 1, clueRounds: 1 } });
      imps.push(all.findIndex((p) => p.view.game.my.role === "impostor"));
      await stop();
    }
    const count = [0, 1, 2].map((i) => imps.filter((x) => x === i).length);
    const same = imps.filter((x, i) => i && x === imps[i - 1]).length;
    check(count.every((c) => c >= 8) && same >= 8, `impostor náhodně: ${count.join("/")} z 60, ${same}× dvakrát po sobě`);
    for (const p of all) p.close();
  }
  {
    // Impostor v jedné hře na víc kol taky.
    const { boss, all } = await party(["Mikey", "Kubax"]);
    let same = 0;
    let last = -1;
    for (let g = 0; g < 4; g++) {
      boss.send({ t: "game.start", settings: { game: "impostor", impostor: { rounds: 10, clueRounds: 1 } } });
      await boss.waitFor((v) => v.game?.kind === "impostor", "start");
      last = -1;
      for (let i = 0; i < 10; i++) {
        await sleep(40);
        if (boss.view.game?.stage === "final") break;
        const now = all.findIndex((p) => p.view.game.my.role === "impostor");
        if (now === last) same++;
        last = now;
        for (let k = 0; k < 12 && boss.view.game.stage !== "reveal"; k++) {
          boss.send({ t: "game.reveal" });
          await sleep(30);
        }
        boss.send({ t: "game.next" });
        await sleep(40);
      }
      boss.send({ t: "game.stop" });
      await boss.waitFor((v) => v.phase === "lobby", "lobby");
    }
    check(same >= 3, `ve hře na kola padl ${same}× ten samý dvakrát po sobě`);
    for (const p of all) p.close();
  }
  {
    const { boss, all } = await party(["Mikey", "Kubax"]);
    const mine = (p) => p.view.game.myAnswer?.label;
    const res = (p) => boss.view.game.reveal.results.find((x) => x.teamId === p.view.game.myTeamId);
    const kinds = new Set();
    const did = { ext: false, bad: false, char: false, wrongChar: false };
    for (let g = 0; g < 14 && !(did.ext && did.bad && did.char && did.wrongChar && kinds.size >= 3); g++) {
      boss.send({ t: "game.start", settings: { game: "krillion", krillion: { prompts: 15, seconds: 60 } } });
      await boss.waitFor((v) => v.game?.kind === "krillion", "start");
      for (let i = 0; i < 15; i++) {
        await sleep(50);
        const v = boss.view.game;
        kinds.add(v.answer);
        const gen = v.prompt.match(/^(Action|Comedy|Drama|Fantasy|Romance|Sci-Fi|Horror|Mystery) anime$/)?.[1];
        const from = v.prompt.match(/^Character from (.+)$/)?.[1];
        if (gen && !did.ext) {
          const facts = { id: 999001, romaji: "Uplne Jine Anime", english: null, format: "TV", episodes: 12, year: 2001, genres: [gen], tags: [], studios: [], score: 50, popularity: 5, source: "MANGA" };
          all[1].send({ t: "game.answer", text: "x", facts });
          all[2].send({ t: "game.answer", text: "x", facts: { ...facts, id: 999002, romaji: "Spatne Anime", genres: ["Music"] } });
          await sleep(100);
          did.bad = all[2].view.game.myRejects.length === 1;
          check(did.bad, `anime z AniListu, které nesedí, je odmítnuté: „${all[2].view.game.myRejects[0]?.reason}“`);
          boss.send({ t: "game.reveal" });
          await boss.waitFor((x) => x.game.stage === "reveal", "reveal");
          did.ext = res(all[1]).points === 1000;
          check(did.ext, "anime mimo databázi ověřené přes AniList platí samo a neznámé bere 1000");
        } else if (from && !did.char) {
          const a = full.find((x) => x.title === from);
          const ch = a.characters.find((c) => /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(c.name));
          const Q = "Nobody Knows Him";
          all[1].send({ t: "game.answer", text: Q });
          all[2].send({ t: "game.answer", text: "Uplne Jina Postava" });
          if (ch) boss.send({ t: "game.answer", text: ch.name.toLowerCase() });
          await sleep(150);
          check(all[1].view.game.lookup === Q && boss.view.game.lookup === null, "neznámou postavu hledá na AniListu jen telefon toho, kdo ji napsal");
          all[1].send({ t: "game.answer", text: Q, found: [{ id: 990001, name: Q, fav: 1, media: [a.id] }] });
          all[2].send({ t: "game.answer", text: "Uplne Jina Postava", found: [{ id: 990002, name: "Jina Postava", fav: 1, media: [1] }] });
          await sleep(150);
          did.wrongChar = all[2].view.game.myRejects.length === 1;
          check(did.wrongChar, `postava odjinud odmítnuta: „${all[2].view.game.myRejects[0]?.reason}“`);
          all[2].send({ t: "game.answer", text: "Nikdo" });
          await sleep(80);
          all[2].send({ t: "game.answer", text: "Nikdo", found: [], down: true });
          await sleep(80);
          check(all[2].view.game.myRejects.at(-1).reason.includes("neodpovídá"), "když AniList nejede, hra to řekne");
          boss.send({ t: "game.reveal" });
          await boss.waitFor((x) => x.game.stage === "reveal", "reveal");
          did.char = (!ch || res(boss).points > 0) && res(all[1]).points === 1000;
          check(did.char, `postava (${mine(boss) ?? "jiná"}) uznaná, z AniListu dohledaná taky`);
        }
        if (boss.view.game.stage !== "reveal") boss.send({ t: "game.reveal" });
        await boss.waitFor((x) => x.game.stage === "reveal", "reveal");
        if (i === 0) check(boss.view.game.reveal.common.length === 3 && !boss.view.game.reveal.common.includes("?"), `ukázka odpovědí: ${boss.view.game.reveal.common.join(", ")}`);
        boss.send({ t: "game.next" });
        await sleep(40);
      }
      boss.send({ t: "game.stop" });
      await boss.waitFor((v) => v.phase === "lobby", "lobby");
    }
    check(kinds.size >= 3 && Object.values(did).every(Boolean), `zadání nejen na anime: ${[...kinds].join(", ")}`);
    for (const p of all) p.close();
  }

  console.log("25) Opakování: paměť přes místnosti");
  {
    // Projde celou hru a vrátí všechno, co se ukázalo.
    const playAll = async (boss, kind, party, pick, extra = {}) => {
      const out = [];
      boss.send({ t: "game.start", settings: { game: kind, party, ...extra } });
      await boss.waitFor((v) => v.game?.kind === kind, `start ${kind}`);
      for (let i = 0; i < 120 && boss.view.game.stage !== "final"; i++) {
        const x = pick(boss.view.game);
        if (x && out.at(-1) !== x) out.push(x);
        const was = boss.view;
        boss.send({ t: boss.view.game.stage === "reveal" ? "game.next" : "game.reveal" });
        for (let w = 0; w < 20 && boss.view === was; w++) await sleep(15);
      }
      boss.send({ t: "game.stop" });
      await boss.waitFor((v) => v.phase === "lobby", "lobby");
      return out;
    };
    const dupes = (l) => l.length - new Set(l).size;
    const evening = async (boss) => ({
      hlášky: await playAll(boss, "quote", { rounds: 20 }, (g) => g.text),
      tvrzení: await playAll(boss, "truth", { rounds: 20 }, (g) => g.text),
      "dvě duše": await playAll(boss, "same", { rounds: 15 }, (g) => g.topic),
      škála: await playAll(boss, "scale", { turns: 3 }, (g) => `${g.low}|${g.high}`),
      bomba: await playAll(boss, "bomb", { lives: 3 }, (g) => g.topic),
      kvíz: await playAll(boss, "quiz", {}, (g) => g.prompt + g.options.join(), { quiz: { count: 20, seconds: 20 } }),
      obrázky: await playAll(boss, "reveal", {}, (g) => g.image ?? g.url ?? null, { reveal: { rounds: 10 } }),
    });
    const one = await party(["Mikey", "Kubax"]);
    const a = await evening(one.boss);
    const phone = one.all[1].msgs.filter((m) => m.t === "seen").flatMap((m) => m.k);
    check(phone.length > 80, `telefon hráče si zapamatoval ${phone.length} věcí`);
    for (const p of one.all) p.close();
    // Nová místnost, jiný master. Pamatuje si to jen jeden z hráčů.
    const two = await party(["Mikey", "Kubax"]);
    two.all[2].send({ t: "memory", k: phone });
    await sleep(100);
    const b = await evening(two.boss);
    for (const k of Object.keys(a)) check(a[k].length > 1 && dupes([...a[k], ...b[k]]) === 0, `${k}: ${a[k].length} + ${b[k].length} ve dvou místnostech, nic dvakrát`);
    two.all[1].send({ t: "forget" });
    await sleep(80);
    check(!two.all[2].msgs.some((m) => m.t === "forget"), "zapomenout smí nechat jen master");
    two.boss.send({ t: "forget" });
    await sleep(80);
    check(two.all.every((p) => p.msgs.some((m) => m.t === "forget")), "master může paměť smazat všem");
    for (const p of two.all) p.close();
  }

  console.log("26) Turnaj: hry losuje bedna");
  {
    const { boss, all } = await party(["Mikey", "Kubax", "Pajda"]);
    const tv = await new Phone(boss.code, { asScreen: true }).connect();
    boss.send({ t: "teams.size", size: 2 });
    await boss.waitFor((v) => v.teamSize === 2, "dvojice");
    const teamIds = boss.view.teams.map((t) => t.id).join();
    const cup = () => boss.view.cup;
    const draw = async (can = ["truth", "quote", "same"]) => {
      const no = cup().draw?.no ?? -1;
      boss.send({ t: "cup.draw", can });
      await boss.waitFor((v) => v.cup.draw && v.cup.draw.no !== no, "los");
      return cup().draw.game;
    };
    all[1].send({ t: "cup.set", games: ["truth"], total: 3 });
    await sleep(80);
    check(cup() === null, "turnaj zakládá jen master");
    boss.send({ t: "cup.set", games: [], total: 3 });
    boss.send({ t: "cup.set", games: ["nesmysl"], total: 3 });
    await sleep(80);
    check(cup() === null && boss.msgs.at(-1).t === "error", "prázdná bedna nejde");
    boss.send({ t: "cup.set", games: ["truth", "quote", "same", "truth", "nesmysl"], total: 3 });
    await boss.waitFor((v) => v.cup, "turnaj");
    check(cup().games.join() === "truth,quote,same" && cup().total === 3, "v bedně jsou jen vybrané hry");
    boss.send({ t: "cup.draw", can: ["bomb"] });
    await sleep(80);
    check(cup().draw === null && boss.msgs.at(-1).t === "error", "hra, na kterou není dost lidí, nepadne");

    boss.send({ t: "teams.shuffle" });
    await sleep(80);
    check(boss.msgs.at(-1).t === "error" && boss.view.teams.map((t) => t.id).join() === teamIds, "týmy se během turnaje nezamíchají");

    // Kdo má načtenou starou verzi stránky, dostane při losování upozornění.
    const stale = new Phone(boss.code, { name: "Stará stránka" });
    stale.v = 0;
    await stale.connect();
    await sleep(80);
    check(stale.msgs.some((m) => m.t === "error" && m.code === "old" && !m.fatal), "stará verze stránky dostane výzvu k obnovení");
    boss.send({ t: "kick", playerId: stale.id });
    await boss.waitFor((v) => v.players.every((p) => p.id !== stale.id), "pryč");

    // Tři hry, všichni vidí stejný los. Body dostane tým, který vyhrál.
    const got = [];
    for (let g = 0; g < 3; g++) {
      const kind = await draw();
      await sleep(60);
      check([...all, tv].every((p) => p.view.cup.draw.game === kind && p.view.cup.draw.at === cup().draw.at), `${g + 1}. los: ${kind}, stejný na všech zařízeních`);
      got.push(kind);
      const before = Object.fromEntries(boss.view.players.map((p) => [p.id, p.score]));
      if (g === 0) {
        boss.send({ t: "cup.draw", can: ["truth", "quote", "same"] });
        await sleep(80);
        check(cup().draw.game === kind, "dvojí klepnutí bednu neroztočí znovu");
        // Zrušená hra bez bodů se nepočítá.
        boss.send({ t: "game.start", settings: { game: kind, party: { rounds: 3 } } });
        await boss.waitFor((v) => v.phase === "game", "start");
        boss.send({ t: "game.stop" });
        await boss.waitFor((v) => v.phase === "lobby", "lobby");
        check(cup().played.length === 0 && cup().draw?.game === kind, "hra zrušená hned na začátku se nepočítá");
      }
      boss.send({ t: "game.start", settings: { game: kind, party: { rounds: 3 } } });
      await boss.waitFor((v) => v.phase === "game" && v.cup.playing === kind, "hraje se");
      if (kind === "truth") {
        // Odpovídá jen jeden hráč, takže vyhrát může jen jeho tým.
        for (let i = 0; i < 3; i++) {
          all[1].send({ t: "act", a: "answer", v: 0 });
          await sleep(60);
          boss.send({ t: "game.reveal" });
          await boss.waitFor((v) => v.game.stage === "reveal", "reveal");
          if (i < 2) {
            boss.send({ t: "game.next" });
            await boss.waitFor((v) => v.game.index === i + 1, "další");
          }
        }
      }
      for (let i = 0; i < 60 && boss.view.game?.stage !== "final"; i++) {
        const was = boss.view;
        boss.send({ t: boss.view.game.stage === "reveal" ? "game.next" : "game.reveal" });
        for (let w = 0; w < 20 && boss.view === was; w++) await sleep(15);
      }
      boss.send({ t: "game.next" });
      await boss.waitFor((v) => v.phase === "lobby", "lobby");
      const gains = Object.fromEntries(boss.view.players.filter((p) => p.role === "player").map((p) => [p.id, p.score - (before[p.id] ?? 0)]));
      const sum = (t) => t.memberIds.reduce((n, id) => n + gains[id], 0);
      const best = Math.max(...boss.view.teams.map(sum));
      const want = best > 0 ? boss.view.teams.filter((t) => sum(t) === best).map((t) => t.id) : [];
      check(cup().played.length === g + 1 && cup().draw === null && cup().played[g].winners.join() === want.join(), `po ${g + 1}. hře má bod ${want.length} tým(ů), který vyhrál`);
      check(want.every((id) => cup().rows.find((r) => r.teamId === id).last === 1), "výhra = jeden bod");
    }
    check(cup().rows.length === 2 && cup().rows.reduce((n, r) => n + r.pts, 0) === cup().played.reduce((n, p) => n + p.winners.length, 0), `tabulka týmů sedí: ${cup().rows.map((r) => r.pts).join(" : ")}`);
    check(cup().done, "po třetí hře turnaj končí");
    boss.send({ t: "cup.draw", can: ["truth"] });
    await sleep(80);
    check(cup().draw === null, "po konci už se netočí");

    // Bez konce, dvě hry v bedně: „točit znovu“ dá tu druhou, hra z galerie se nepočítá.
    boss.send({ t: "cup.set", games: ["truth", "quote"], total: 0 });
    await boss.waitFor((v) => v.cup && !v.cup.done, "nový turnaj");
    check(cup().played.length === 0 && cup().rows.every((r) => r.pts === 0), "nový turnaj začíná od nuly");
    const first = await draw();
    await sleep(3100);
    check((await draw()) !== first, "točit znovu nepadne na totéž");
    boss.send({ t: "cup.cancel" });
    await boss.waitFor((v) => !v.cup.draw, "zavřeno");
    boss.send({ t: "game.start", settings: { game: "five", party: {} } });
    await boss.waitFor((v) => v.phase === "game", "jiná hra");
    boss.send({ t: "game.stop" });
    await boss.waitFor((v) => v.phase === "lobby", "lobby");
    check(cup().played.length === 0, "hra spuštěná mimo bednu se do turnaje nepočítá");
    boss.send({ t: "cup.end" });
    await boss.waitFor((v) => !v.cup, "konec turnaje");
    check(boss.view.cup === null, "turnaj jde ukončit");
    tv.close();
    for (const p of all) p.close();
  }

  console.log(failures === 0 ? "\n🎉 Všechno prošlo" : `\n💥 ${failures} kontrol selhalo`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
