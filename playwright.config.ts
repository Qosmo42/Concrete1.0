import { defineConfig } from "@playwright/test";
const port = 3101;
const baseURL = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./e2e",
  timeout: 45000,
  workers: 2,
  use: { baseURL, reducedMotion: "reduce" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 840 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 375, height: 790 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: "npm start",
    env: { PORT: String(port), HOST: "127.0.0.1" },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
