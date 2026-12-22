import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// visual-test.html belongs to Codex. It is built too as soon as it exists.
const input = { main: resolve(import.meta.dirname, "index.html") };
if (existsSync(resolve(import.meta.dirname, "visual-test.html"))) {
  input.visualTest = resolve(import.meta.dirname, "visual-test.html");
}

export default defineConfig({
  build: {
    rolldownOptions: { input },
    // three.js alone is about 550 kB minified, so the default 500 kB warning always fires.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ["tests/**/*.test.js"],
    environment: "node",
  },
});
