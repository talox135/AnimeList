# Poznámky pro vývoj

- UI i texty jsou česky. Primárně mobil, TV režim na `/tv/KÓD`.
- Projekt používá **Wrangler** (`wrangler.jsonc`) + čistý Vite build do `dist/`. Nasazuje se přes Cloudflare Workers Builds (`npm run build`, `npx wrangler deploy`). Nepřidávat `cloudflare.config.ts`, ani `@cloudflare/vite-plugin` 2.x (ten Wrangler konfiguraci nečte).
- Server je autoritativní: správné odpovědi a skryté informace posílá `Room.viewFor()` jen tomu, kdo je smí vidět.
- Stav místnosti se ukládá jako JSON do SQLite tabulky `kv` po každé změně (`save()`), po hibernaci se načte v konstruktoru.
- Jeden alarm na místnost: `scheduleAlarm()` bere nejbližší z (konec kola, úklid prázdné místnosti, TTL).
- Nová hra = soubor ve `worker/games/` (stav + view funkce), typy ve `shared/protocol.ts`, obrazovka v `src/screens/`.
- Po změně serveru spustit `npm run sim` proti `wrangler dev` (viz README).
