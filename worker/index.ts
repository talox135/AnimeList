import { CODE_ALPHABET, CODE_RE } from "../shared/protocol";
import { Room, type Env } from "./room";
import { animeIndex } from "./data";

export { Room };

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

// Náhradní obrázek, kdyby AniList zrovna nešel (a pro lokální testy bez internetu).
const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="690" viewBox="0 0 460 690">
<rect width="460" height="690" fill="#1b1740"/><circle cx="230" cy="250" r="150" fill="#ffcf3f"/>
<rect x="60" y="430" width="340" height="180" rx="30" fill="#ff4b3e"/><circle cx="180" cy="230" r="28" fill="#1b1740"/>
<circle cx="280" cy="230" r="28" fill="#1b1740"/><path d="M160 300 Q230 360 300 300" stroke="#1b1740" stroke-width="18" fill="none"/>
<rect x="0" y="640" width="460" height="50" fill="#59c8ff"/></svg>`;

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean); // ["api", "rooms", CODE, "ws"]

    if (parts[0] !== "api") return new Response("Not found", { status: 404 });

    // POST /api/rooms -> založí novou místnost a vrátí kód + token mastera
    if (parts[1] === "rooms" && parts.length === 2 && request.method === "POST") {
      let body: { name?: string; avatar?: string } = {};
      try {
        body = await request.json();
      } catch {
        /* prázdné tělo */
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode();
        const res = await env.ROOM.getByName(code).create(code, body.name ?? "", body.avatar ?? "");
        if (res.ok) return json({ code, token: res.token, playerId: res.playerId });
      }
      return json({ error: "Nepodařilo se vytvořit místnost, zkus to znovu." }, 503);
    }

    if (parts[1] === "rooms" && parts[2]) {
      const code = parts[2].toUpperCase();
      if (!CODE_RE.test(code)) return json({ error: "Neplatný kód" }, 400);
      const stub = env.ROOM.getByName(code);

      // GET /api/rooms/ABCD -> existuje?
      if (parts.length === 3 && request.method === "GET") {
        return json({ exists: await stub.exists() });
      }
      // GET /api/rooms/ABCD/img/NONCE -> obrázek pro Odhalovačku (přes nás, ať adresa neprozradí anime)
      if (parts[3] === "img" && parts[4] && parts.length === 5) {
        const src = await stub.imageFor(parts[4]);
        if (!src) return new Response("Not found", { status: 404 });
        let why = "";
        try {
          const res = await fetch(src, {
            headers: { "User-Agent": "Mozilla/5.0 (anime-silvestr party quiz)", Accept: "image/*" },
            cf: { cacheEverything: true, cacheTtl: 86400 },
          });
          if (res.ok) {
            return new Response(res.body, {
              headers: { "Content-Type": res.headers.get("Content-Type") ?? "image/jpeg", "Cache-Control": "private, max-age=3600" },
            });
          }
          why = `HTTP ${res.status}`;
        } catch (e) {
          why = String(e).slice(0, 200);
        }
        return new Response(PLACEHOLDER_SVG, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store", "X-Img-Error": why } });
      }
      // GET /api/rooms/ABCD/ws -> WebSocket do místnosti
      if (parts[3] === "ws" && parts.length === 4) {
        if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Expected WebSocket" }, 426);
        return stub.fetch(request);
      }
    }

    // GET /api/anime -> seznam anime pro našeptávač a nastavení her
    if (parts[1] === "anime" && parts.length === 2) {
      return Response.json(animeIndex(), { headers: { "Cache-Control": "public, max-age=300" } });
    }

    if (parts[1] === "health") return json({ ok: true });
    return json({ error: "Not found" }, 404);
  },
} satisfies ExportedHandler<Env>;
