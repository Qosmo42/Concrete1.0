import { defineConfig } from "vite";
export default defineConfig({
  build: { outDir: "release/public", emptyOutDir: true },
  esbuild: { jsx: "automatic" },
});
