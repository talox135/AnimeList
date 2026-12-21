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
worker/games/        jednotlivé hry (zatím zkušební kvíz)
src/                 React web (mobil + TV režim)
scripts/sim.mjs      simulace party s několika "telefony"
```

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
