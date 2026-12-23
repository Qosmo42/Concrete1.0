import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/** Stamps dist/sw.js and writes dist/version.json on every build, so each deploy self-updates. */
function buildStamp(): Plugin {
  let outDir = "dist";
  return {
    name: "dayzero-build-stamp",
    apply: "build",
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir);
    },
    closeBundle() {
      let sha = "local";
      try {
        sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
      } catch {
        /* not a git checkout */
      }
      const version = `dayzero-${sha}-${Date.now()}`;
      const sw = resolve(outDir, "sw.js");
      if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, "utf8").replaceAll("__BUILD_VERSION__", version));
      writeFileSync(resolve(outDir, "version.json"), JSON.stringify({ version }) + "\n");
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), buildStamp()],
});
