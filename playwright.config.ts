import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Every run gets its own empty database. Workers inherit the variable, so the folder is made once.
const state = (process.env["CALLY_E2E_STATE"] ??= mkdtempSync(join(tmpdir(), "cally-e2e-")));
const port = Number(process.env["CALLY_E2E_PORT"] ?? 5184);
const on = `--config e2e/vite.config.ts --port ${port} --strictPort`;
// CALLY_E2E_BUILD=1 runs the same suite against the production build.
const serve = process.env["CALLY_E2E_BUILD"]
  ? `npx vite build --config e2e/vite.config.ts && npx vite preview ${on}`
  : `npx vite ${on}`;

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${port}`,
    locale: "en-GB",
    timezoneId: "Europe/London",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `npx wrangler d1 migrations apply DB --local --persist-to "${state}" && ${serve}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
