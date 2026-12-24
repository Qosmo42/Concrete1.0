import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { withLocalServer } from './localFixture.mjs';
import { routeLocalAssets } from './routeLocalAssets.mjs';

export const artifacts = process.env.VERIFY_ARTIFACTS;

export async function withSnowScene(run) {
  if (artifacts) await mkdir(artifacts, { recursive: true });
  const executablePath = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    chromium.executablePath(),
  ].find((p) => p && existsSync(p));
  return withLocalServer(async ({ url }) => {
    const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist'] });
    const errors = [];
    async function load(tier = 'balanced', width = 1280, height = 720, options = {}) {
      const { baked = false, mainThread = false, ...settings } = options;
      const page = await browser.newPage({ viewport: { width, height }, ...settings });
      if (mainThread) {
        // Exercise the normal low-concurrency fallback without altering the game bundle.
        await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
      }
      await routeLocalAssets(page, url);
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' || /GL_INVALID|Shader Error/.test(m.text())) errors.push(m.text().slice(0, 420));
      });
      await page.goto(url + '/?autostart=1&unlockall=1&quality=' + tier + (baked ? '&baked=1' : ''), {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForFunction(() => window.__MAP_STUDIO__?.ready, null, { timeout: 145000 });
      await page.waitForTimeout(1700);
      await page.evaluate(() => {
        const m = (window.M = window.__MAP_STUDIO__);
        m.otherworld.setAutoSchedule(false);
        m.otherworld.setEnabled(false, { instant: true, silent: true });
        m.setPlayMode(false);
        m.setTimeHours(12.8);
        m.worldClock.setTimePaused(true);
        m.setWeather('clear', { immediate: true, lock: true });
      });
      await page.addStyleTag({
        content: 'body * { visibility:hidden !important } canvas { visibility:visible !important }',
      });
      return page;
    }
    try {
      return await run(load, errors);
    } finally {
      await browser.close();
    }
  });
}

export async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForFunction(() => M.snowSystem.stats.shelter.settled, null, { timeout: 20000 });
}
