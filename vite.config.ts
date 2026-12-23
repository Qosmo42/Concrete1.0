import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: new URL("src/popup/popup.html", import.meta.url).pathname,
        background: new URL("src/background/index.ts", import.meta.url).pathname,
        content: new URL("src/content/index.ts", import.meta.url).pathname,
        pageHook: new URL("src/injected/pageHook.ts", import.meta.url).pathname
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]"
      }
    }
  }
});
