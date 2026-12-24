# Poznámky pro vývoj

- Ovládání, pravidla a hlášení jsou česky, herní obsah (hlášky, karty, zadání, otázky, žánry, názvy ovladačů) anglicky nebo v originále. Primárně mobil, TV režim na `/tv/KÓD`.
- Projekt používá **Wrangler** (`wrangler.jsonc`) + čistý Vite build do `dist/`. Nasazuje se přes Cloudflare Workers Builds (`npm run build`, `npx wrangler deploy`). Nepřidávat `cloudflare.config.ts`, ani `@cloudflare/vite-plugin` 2.x (ten Wrangler konfiguraci nečte).
- Server je autoritativní: správné odpovědi a skryté informace posílá `Room.viewFor()` jen tomu, kdo je smí vidět.
- Stav místnosti se ukládá jako JSON do SQLite tabulky `kv` po každé změně (`save()`), po hibernaci se načte v konstruktoru.
- Jeden alarm na místnost: `scheduleAlarm()` bere nejbližší z (konec kola, úklid prázdné místnosti, TTL).
- Vzhled: základ je `src/styles.css`, živá vrstva `src/party.css` (světy her přes `data-world`, přechody, společné hry). Zvuky a efekty jdou přes `src/fx.ts`, přechody mezi stavy hry řeší centrálně `src/components/Splash.tsx` (`useGameFx`). Každá animace musí respektovat `prefers-reduced-motion`.
- Jméno, barva, pravidla a ilustrace her jsou v `src/games.tsx`, nastavení v `src/screens/GameSettings.tsx`.
- Společné hry (mecha, impostor, case) hrají hráči, ne týmy: rozhraní je ve `worker/games/party.ts`, zpráva od klienta je `act`, body přes `give()`.
- Nová hra = soubor ve `worker/games/` (stav + view funkce), typy ve `shared/protocol.ts`, obrazovka v `src/screens/`.
- Po změně serveru spustit `npm run sim` proti `wrangler dev` (viz README).
- Hry ze stavebnice (`PartyKind` v protokolu): pravidla jako `PartyModule` (`worker/games/partykit.ts`), registrace v `worker/games/party.ts` (STARTERS + MODULES), tělo obrazovky v `src/party/` a zápis do `BODY` v `PartyScreen.tsx`, položka v `src/games.tsx` (`auto` = paleta odvozená z barvy, `settings` = formulář se složí sám). Texty jsou ve `worker/content.ts`.
- `game.reveal` musí každou hru dovést k `reveal`, aby master mohl vždycky skončit (hlídá to simulace „dojde do konce“).
- Zvuk: společné zvuky hraje obrazovka, jen když na ni někdo klepl (`view.tvSound`), jinak telefon mastera. Nahrávky z Pozpátku (`src/tape.ts`) chodí zprávou `tape` mimo stav místnosti.
- Výběr anime pro hry: vždycky přes `pool()` / `byPopularity()` / `freshAnime()` z `worker/data.ts` (respektuje vyřazená anime a co už dnes bylo), nikdy přímo `dataset.anime`. Co hra ukáže, označit přes `used()`. Celý `dataset` je jen na kontrolu odpovědí. `Room.enter()` musí běžet před vším, co může hru posunout.
- Vyřazená (super niche) anime: výchozí seznam je `data/vyrazene.json`, master si ho mění v lobby (záložka Anime).
- Jména postav jsou bez příjmení (`c.name`, výjimky ve `worker/names.ts`), celé jméno je `c.full`. Psané odpovědi porovnávat přes `namesOf(c)`.
- Impostor se losuje čistě náhodně, žádné střídání (hráči ho prokoukli).
- Dotazy na AniList dělá telefon (`src/anilist.ts`), ze serverů Cloudflare vrací 403.
