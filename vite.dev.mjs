import { defineConfig } from "vite"; import path from "node:path";
export default defineConfig({ resolve: { alias: { "@": path.resolve("src") } }, server: { port: 5199 }, publicDir: "public" });
