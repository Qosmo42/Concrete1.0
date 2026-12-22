import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@agent-board/contracts": fileURLToPath(
        new URL("../../packages/contracts/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    // node:sqlite still prints an ExperimentalWarning on Node 22; keep test output clean.
    execArgv: ["--disable-warning=ExperimentalWarning"],
  },
});
