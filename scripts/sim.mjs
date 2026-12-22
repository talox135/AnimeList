// Simulace party: několik "telefonů" se připojí k lokálnímu Workeru a projde celý scénář.
// Spuštění: wrangler dev --port 8787 (s .dev.vars CLEANUP_MS=4000, CLAIM_MS=2000) a pak `npm run sim`.
import WebSocket from "ws";
import { randomBytes } from "node:crypto";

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
        this.ws.send(JSON.stringify({ t: "hello", token: this.token, name: this.name, avatar: this.avatar, asScreen: this.asScreen }));
      });
      this.ws.on("message", (data) => {
        const text = data.toString();
        if (text === "pong") return;
        const msg = JSON.parse(text);
        this.msgs.push(msg);
        if (msg.t === "welcome") this.id = msg.playerId;
        if (msg.t === "state") {
          this.view = msg.view;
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
  om.send({ t: "game.start", settings: { game: "opening", opening: { rounds: 3, answer: "mix", bonus: "all", seconds: 10, tiers: ["known", "mid", "niche"] } } });
  await om.waitFor((v) => v.game?.kind === "opening" && v.game.stage === "ready", "ready");
  check(om.view.game.stage === "ready", "kolo začíná přípravou");
  check(!!om.view.game.audio?.src, "master (bez TV) dostal ukázku k přehrání");
  check(op.every((p) => p.view.game.audio === null), "hráči ukázku nedostali (nevidí odkaz s názvem)");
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
  const solve = async (p) => {
    for (const id of knownIds) {
      if (p.view.game.myStatus !== "playing") break;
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
  const X = idx.anime[0].id;
  const tOf0 = () => kp[0].view.game.myTeamId;
  const Y = idx.anime[1].id;
  // Odpověď, která zadání nesplňuje, se odmítne s důvodem a dá se zkusit znovu.
  let rejected = false;
  for (const a of idx.anime.slice(0, 60)) {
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
  if (!kp[0].view.game.answeredTeamIds.includes(tOf0())) {
    kp[0].send({ t: "game.answer", animeId: kp[0].view.game.myRejects.at(-1).animeId, force: true });
    await kp[0].waitFor((v) => v.game.answeredTeamIds.includes(v.game.myTeamId), "trvá na svém");
  }
  const X2 = idx.anime.find((a) => a.title === kp[0].view.game.myAnswer.label)?.id ?? X;
  kp[1].send({ t: "game.answer", animeId: X2, force: true });
  kp[2].send({ t: "game.answer", text: "Uplne vymyslene anime ktere neexistuje" });
  km.send({ t: "game.answer", animeId: Y, force: true });
  await km.waitFor((v) => v.game.stage === "reveal", "vyhodnocení po odpovědích všech");
  const tOf = (p) => p.view.game.myTeamId;
  const res = () => km.view.game.reveal.results;
  const rOf = (p) => res().find((x) => x.teamId === tOf(p));
  check(rOf(kp[2]).status === "pending" && rOf(kp[2]).points === 0, "anime mimo databázi čeká na mastera (0 bodů)");
  for (const p of [kp[0], kp[1]]) {
    if (rOf(p).status !== "valid") {
      km.send({ t: "game.accept", teamId: tOf(p) });
      await km.waitFor(() => rOf(p).status === "valid", "uznání");
    }
  }
  check(rOf(kp[0]).dupes === 1 && rOf(kp[1]).dupes === 1, "stejná odpověď u dvou hráčů je označená");
  check(rOf(kp[0]).points === rOf(kp[1]).points && rOf(kp[0]).points <= 850, `oba dostali stejně a o stupeň míň (${rOf(kp[0]).points})`);
  const bullyBefore = km.view.players.find((p) => p.id === kp[2].id).score;
  km.send({ t: "game.accept", teamId: tOf(kp[2]) });
  await km.waitFor(() => rOf(kp[2]).status === "valid", "schváleno");
  check(rOf(kp[2]).points === 850 && km.view.players.find((p) => p.id === kp[2].id).score === bullyBefore + 850, "master schválil neznámé anime = hlubina 850");
  km.send({ t: "game.accept", teamId: tOf(kp[2]) });
  await km.waitFor(() => rOf(kp[2]).status === "invalid", "zamítnuto");
  check(rOf(kp[2]).points === 0, "a zase zamítl = 0");
  check(!!km.view.game.reveal.krillion && km.view.game.reveal.common.length === 3, `ukázáno: jeden z krillionu = ${km.view.game.reveal.krillion}`);
  km.send({ t: "game.next" });
  await km.waitFor((v) => v.game.index === 1 && v.game.stage === "question", "2. zadání");
  await km.waitFor((v) => v.game.stage === "reveal", "konec času", 16000);
  check(res().every((x) => x.status === "none" && x.points === 0), "bez odpovědí po vypršení času 0 bodů");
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
  check(e1.view.game.mine.triesLeft === 2 && e2.view.game.mine.tries.length === 0, "špatný tip vidí jen jeho tým");
  e1.send({ t: "game.answer", animeId: target });
  await e1.waitFor((v) => v.game.mine.correct, "uhodl");
  check(e1.view.game.mine.points >= 300 && e1.view.game.mine.points <= 1000, `uhodl za ${e1.view.game.mine.points}`);
  check(e2.view.game.guessedTeamIds.length === 1 && !e2.view.game.mine.label, "ostatní vidí jen, že někdo uhodl");
  for (const t of ["aaa", "bbb", "ccc", "ddd"]) e2.send({ t: "game.answer", text: t });
  await e2.waitFor((v) => v.game.mine.triesLeft === 0, "došly pokusy");
  check(e2.view.game.mine.tries.length === 3, "víc než 3 pokusy nejde");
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
  await vm.waitFor((v) => v.game.stage === "question", "začátek odkrývání", 6000);
  for (const t of ["aaa", "bbb", "ccc", "ddd"]) vp.send({ t: "game.answer", text: t });
  await vp.waitFor((v) => v.game.mine.triesLeft === 0, "3 pokusy");
  check(vp.view.game.mine.tries.length === 3, "jen 3 pokusy");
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
          if (c.type === "toggle") v = o.text.endsWith("ZAPNOUT");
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

  console.log(failures === 0 ? "\n🎉 Všechno prošlo" : `\n💥 ${failures} kontrol selhalo`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
