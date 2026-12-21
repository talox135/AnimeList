import { CODE_ALPHABET, CODE_RE } from "../shared/protocol";
import { Room, type Env } from "./room";
import { animeIndex } from "./data";

export { Room };

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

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
