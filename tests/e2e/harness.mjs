import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const OUT = fileURLToPath(new URL('./output/', import.meta.url));
const CHROME = process.env.CHROME_PATH ?? [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync);

/** Serves dist/ on the configured preview port and opens it in a throwaway Chrome profile with the real GPU. */
export async function open({ headless = true, width = 1440, height = 900, dpr = 1, query = '?debug' } = {}) {
  if (!CHROME) throw new Error('Chrome not found; set CHROME_PATH');
  mkdirSync(OUT, { recursive: true });
  const server = await preview({ root, logLevel: 'error' });
  const url = server.resolvedUrls.local[0];
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless, defaultViewport: { width, height, deviceScaleFactor: dpr },
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--no-first-run', '--autoplay-policy=user-gesture-required', `--window-size=${width},${height + 90}`],
  });
  const page = await browser.newPage();
  const errors = [], external = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) errors.push(`${m.type()}: ${m.text().slice(0, 1500)}`); });
  page.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()); });
  await page.goto(url + query);
  const ready = () => page.waitForFunction(() => window.blackout?.game.state === 'title' && getComputedStyle(document.getElementById('loading')).visibility === 'hidden', { timeout: 90000 });
  return { page, browser, errors, external, ready, shot: (n) => page.screenshot({ path: `${OUT}${n}.png` }), close: async () => { await browser.close(); await server.close(); } };
}

/** Advances game time without waiting for it; the optional bot aims and fires. */
export const fastForward = (page, seconds, bot = false) => page.evaluate(async (secs, useBot) => {
  const g = window.blackout.game, dt = 1 / 60;
  for (let i = 0; i < secs * 60 && g.state !== 'results'; i++) {
    const s = g.sim;
    if (useBot && s && g.state === 'playing') {
      const pool = [...s.projectiles.missiles.filter((m) => m.age > 1), ...s.drones.drones.filter((d) => d.pos.length() < 420)];
      const t = pool.sort((a, b) => a.pos.length() - b.pos.length())[0];
      g.input.mouseFire = false;
      if (t) {
        const k = t.pos.length() / 1100, x = t.pos.x + t.vel.x * k, y = t.pos.y + t.vel.y * k - 76, z = t.pos.z + t.vel.z * k;
        s.aim.yaw += (Math.atan2(x, -z) - s.aim.yaw) * 0.22;
        s.aim.pitch += (Math.atan2(y, Math.hypot(x, z)) - s.aim.pitch) * 0.22;
        g.input.mouseFire = s.weapon.heat < 0.9 && !s.weapon.overheated;
      }
    }
    g.advance(dt);
    if (i % 30 === 0) await new Promise((r) => setTimeout(r));
  }
}, seconds, bot);
