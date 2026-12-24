import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

const isCI = Boolean(process.env.CI);
const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ||
  (isCI ? 'http://127.0.0.1:4173' : 'http://192.168.1.3:3002');

export default defineConfig({
  // All E2E tests are inside components/tests
  testDir: './components/tests',

  // ONLY files with .spec.ts or .test.ts are treated as test files.
  // stagetest.ts is explicitly included below.
  testMatch: [
    '**/*.spec.ts',
    '**/*.test.ts',
    '**/stagetest.ts',
  ],

  fullyParallel: false,

  workers: 1,

  retries: 0,

  timeout: 120000,

  expect: {
    timeout: 15000,
  },

  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: 'playwright-report',
        open: 'never',
      },
    ],
  ],

  // In CI, spin up `vite preview` against the already-built dist/ bundle.
  // Skipped when PLAYWRIGHT_BASE_URL is set (e.g. pointing at a live staging URL).
  ...(isCI && !process.env.PLAYWRIGHT_BASE_URL
    ? {
      webServer: {
        command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: false,
        timeout: 60000,
      },
    }
    : {}),

  use: {
    baseURL,

    // Headless in CI; headed locally for debugging
    headless: isCI,

    screenshot: 'only-on-failure',

    video: 'retain-on-failure',

    trace: 'retain-on-failure',

    viewport: {
      width: 1440,
      height: 900,
    },
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
});