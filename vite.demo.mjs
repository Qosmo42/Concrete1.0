// Losse demo van dezelfde winkel, zonder server: npm run build:demo -> demo-dist/
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
const model = { name: "model-als-json", closeBundle() { const dir = path.resolve("demo-dist/models"); for (const n of fs.readdirSync(dir).filter((x) => x.endsWith(".glb"))) { const f = path.join(dir, n); fs.writeFileSync(f.replace(/glb$/, "json"), JSON.stringify({ glb: fs.readFileSync(f).toString("base64") })); fs.rmSync(f); } } };
export default defineConfig({
  root: "demo", base: "./", publicDir: "../public", plugins: [react(), model], resolve: { alias: { "@": path.resolve("src") } },
  define: { "process.env.NEXT_PUBLIC_SITE_URL": '"https://iibxng.nl"', "process.env.VERCEL_PROJECT_PRODUCTION_URL": "undefined", "process.env.NEXT_PUBLIC_ALLOW_INDEXING": "undefined" },
  build: { outDir: "../demo-dist", emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
