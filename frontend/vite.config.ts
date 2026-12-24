import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development the React app talks to FastAPI through this proxy, so the login cookie is
// same-origin and no CORS or cookie tweaks are needed.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { "/api": process.env.VITE_API_URL ?? "http://127.0.0.1:8000" } },
});
