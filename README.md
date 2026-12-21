# Anime Silvestr 🎆

Anime party kvíz na mobil. Master založí místnost, ostatní se připojí kódem a hraje se několik anime her za sebou.

Běží na Cloudflare Workers + Durable Objects (jedna místnost = jeden Durable Object). Data místnosti se smažou, když všichni odejdou.

## Vývoj

```sh
npm install
npm run dev      # lokální vývoj
npm run build    # sestavení
npm run deploy   # nasazení přes Wrangler
```
