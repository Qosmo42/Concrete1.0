import { defineConfig } from "vite";
import { resolve } from "node:path";
import { mediaCache } from "./scripts/media-cache.js";
import { revealCounter } from "./scripts/reveal-server.js";

const origin = "https://grandtheftgta.com";
const media = "https://media.grandtheftgta.com";
const headers = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `img-src 'self' data: ${origin}`,
    `media-src 'self' ${origin} ${media}`,
    `connect-src 'self' ${origin} ws://127.0.0.1:* ws://localhost:*`,
    "manifest-src 'self'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
};

function attachLocalServices(server) {
  const directory = resolve(process.env.GTGTA_DATA_DIR ?? ".data");
  const counter = revealCounter(directory);
  const media = mediaCache(directory);
  server.middlewares.use(media.handle);
  server.middlewares.use(counter.handle);
  server.httpServer?.once("close", counter.close);
}

export default defineConfig({
  // CSS minification rounds the reference's low-opacity grain colors.
  build: { cssMinify: false },
  server: { port: 5174, strictPort: true, headers },
  preview: { port: 4176, headers },
  plugins: [
    {
      name: "local-services",
      configureServer: attachLocalServices,
      configurePreviewServer: attachLocalServices,
    },
  ],
});
