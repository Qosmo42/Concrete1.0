import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    channel: 'chrome',
    locale: 'es-AR',
    viewport: { width: 1440, height: 900 },
  },
  // Necesita la base de desarrollo arriba y sembrada (pnpm db:up && pnpm db:migrate && pnpm db:seed).
  webServer: [
    {
      command: 'pnpm --filter @plataforma/api dev',
      url: 'http://localhost:3000/salud',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @plataforma/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
