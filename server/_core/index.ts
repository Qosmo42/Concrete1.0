import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { publicPlatformScript } from "./publicConfig";
import { registerApi } from "../api";

async function startServer() {
  const app = express();
  const server = createServer(app);
  registerApi(app);
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  if (process.env.NODE_ENV === "development") {
    // Vite and development-only plugins are not loaded by the production container.
    // A computed path keeps esbuild from inlining this development-only module.
    const devModule = "./" + "vite";
    const { setupVite } = await import(/* @vite-ignore */ devModule) as typeof import("./vite");
    await setupVite(app, server);
  } else {
    const publicDirectory = join(dirname(fileURLToPath(import.meta.url)), "public");
    app.use(express.static(publicDirectory, { index: false, maxAge: "1h" }));
    app.get("/404", (_req, res) => res.status(404).sendFile(join(publicDirectory, "index.html")));
    app.get("*", (_req, res) => res.sendFile(join(publicDirectory, "index.html")));
  }
  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed to start:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Bin-Truth listening on port ${port}`));
}
startServer().catch(() => { console.error("Server startup failed."); process.exit(1); });
