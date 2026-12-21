import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Web se sestaví do dist/ a Worker (wrangler) ho servíruje jako statické soubory.
// Při lokálním vývoji běží Worker přes `wrangler dev` na portu 8787 a Vite na /api přeposílá.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", ws: true },
    },
  },
});
