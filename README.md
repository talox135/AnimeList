# Anime Silvestr 🎆

Anime party kvíz na mobil, ve stylu Kahootu. Master založí místnost, ostatní se připojí 4písmenným kódem nebo přes QR a hraje se několik anime her za sebou. Notebook nebo TV se může připojit jako velká obrazovka.

## Jak to funguje

- **Cloudflare Workers** servírují web (`dist/`) i API (`/api/*`).
- **Durable Object `Room`** = jedna místnost. Drží stav hry, WebSockety všech hráčů a časovače (alarm).
- Každé zařízení má v prohlížeči tajný token, takže se po výpadku nebo zamčení telefonu vrátí na své místo i se skóre.
- Když vypadne master, hra se pozastaví. Po `CLAIM_MS` může roli převzít někdo jiný.
- Když odejdou úplně všichni, místnost se po `CLEANUP_MS` smaže. Tlačítko „Ukončit večer“ ji smaže hned a po 24 h se smaže vždy.

## Struktura

```
shared/protocol.ts   typy zpráv mezi serverem a webem
worker/index.ts      API: založení místnosti, WebSocket do místnosti
worker/room.ts       Durable Object místnosti (připojení, master, pauza, úklid)
worker/teams.ts      týmy: sólo/dvojice/trojice, míchání se zámky, ruční přesuny
worker/games/        jednotlivé hry
src/                 React web (mobil + TV režim)
scripts/sim.mjs      simulace party s několika "telefony"
```

## Anime listy a dataset

- Každý člověk má svůj list v `data/lists/<Jméno>.txt`: jeden název anime na řádek (čísla na začátku nevadí, řádky s `#` se ignorují).
- **Přidání nového člověka:** na GitHubu *Add file → Create new file*, název `data/lists/Jmeno.txt`, vložit list a *Commit*. GitHub Action **Anime dataset** pak sama spáruje anime s AniListem a AnimeThemes (pár minut) a nahraje `data/anime.json`. Cloudflare web potom nasadí znovu.
- Co se s čím spárovalo, je v `data/REPORT.md` (⚠️ = k ověření, ❌ = nenalezeno). Špatné párování se opraví v `data/overrides.json`: `"název z listu": AniList ID` (číslo z adresy anilist.co/anime/ID), nebo `null` = přeskočit.
- **Vyřazená anime** se do her samy nevybírají: výchozí seznam je v `data/vyrazene.json`, master si ho upraví v lobby (záložka Anime, pamatuje si to jeho mobil).
- Openingy se berou i z dalších řad (My Hero Academia má všechny), dataset si je dohledá sám.
- Obtížnost podle počtu lidí, kteří anime viděli: **niche** = 1, **střední** = 2–3, **známé** = 4 a víc (`shared/anime.ts`).

## Vývoj

```sh
npm install
npm run build
npm run dev:worker   # Worker + web na http://localhost:8787
npm run dev:web      # (volitelně) Vite s hot reloadem, /api přeposílá na 8787
```

Test celé party (Worker musí běžet a v `.dev.vars` mít `CLEANUP_MS=4000` a `CLAIM_MS=2000`):

```sh
npm run sim
```

## Nasazení (Cloudflare Workers Builds)

1. Cloudflare dashboard → **Workers & Pages** → **Create application** → **GitHub** → vybrat repozitář `AnimeList`.
2. Název Workeru: **`anime-silvestr`** (musí sedět s `name` ve `wrangler.jsonc`).
3. Build command: `npm run build` · Deploy command: `npx wrangler deploy`.
4. **Save and Deploy**. Každý další push do `main` se nasadí sám.

## Společné hry (hlavně se u nich mluví)

- **Mecha posádka** (`worker/games/mecha.ts`): každý má na telefonu jiné ovladače, rozkaz ale vidí někdo jiný. Názvy ovladačů a rozkazů jsou v seznamech nahoře v souboru.
- **Impostor** (`worker/games/impostor.ts`): všichni vidí stejné tajemství, jen impostor ne (nebo má podobné a neví to).
- **Tajný spis** (`worker/games/case.ts`): stopy a spisy jsou rozdělené mezi hráče, řešení je vždycky právě jedno.

### Turnaj

Master ho založí v lobby: rozdělí týmy, zvolí počet her a co je v bedně. Každou hru pak vylosuje bedna, která se točí na všech mobilech i na TV naráz. Hry se můžou opakovat. Bod má tým, který hru vyhrál (nebo jde bodovat umístění), na konci se ukáže vítězný tým.

### Hry ze stavebnice

Dalších 20 her (Uhodni moment, Na čele, Zakázaná slova, Jedno slovo, Kreslení, Kontakt, Na stejné vlně, Bomba, Pět věcí, Dvě duše, Hluchá pošta, Pozpátku, Dokonči hlášku, Pravda nebo lež, Žebříček, Anime milionář, Riskuj, Máte padáka, Souboj týmů, Kolo štěstí) stojí na společném základu:

- **Jazyk:** ovládání a pravidla jsou česky, herní obsah (hlášky, karty, témata, otázky, žánry) anglicky nebo v originále.
- **Texty** (zakázaná slova, hlášky, témata, škály) jsou v `worker/content.ts`. Stačí připsat řádek.
- **Otázky** do Milionáře, Riskuj a Padáka se skládají samy z datasetu ve `worker/questions.ts`, takže s novým anime listem přibydou i otázky.
- **Pravidla** jsou ve `worker/games/{stage,draw,match,bomb,trivia,shows,boards,voices}.ts`, pomocné funkce v `partykit.ts`, seznam her v `party.ts`.
- **Obrazovky** jsou v `src/party/` (`talk.tsx`, `shows.tsx`, rám `PartyScreen.tsx`). Na TV běží stejná obrazovka, jen se sama zvětší.
- **Pozpátku** potřebuje mikrofon v telefonu. Nahrávka (mono 16 kHz, nejvýš 6 s) se pošle do místnosti zprávou `tape`, všem se pustí naráz a s místností se smaže.

## Emoji kvíz: vlastní sady

Sady emoji jsou v `data/emoji.json` (klíč = AniList ID z `data/anime.json`, `e` = 3–5 emoji oddělených mezerou).
První tři se ukážou hned, čtvrté a páté postupně, takže na konec patří ty nejnápovědnější. Po úpravě se web sám znovu nasadí.
