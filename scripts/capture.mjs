#!/usr/bin/env node
// CI-only: render the 3D city to JPEG images for the README.
// Needs Playwright, which is installed only inside the GitHub Action
// (`npm i --no-save playwright@1.66.1`). It is not a project dependency.
//
//   node scripts/capture.mjs <siteDir> <outDir>
//
// If WebGL can't start in the runner, it falls back to a screenshot of the
// README SVG, so the published image is never missing.

import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const [siteDir = '_site', outDir = '_site/renders'] = process.argv.slice(2);
const ROOT = resolve(siteDir);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(ROOT, p));
    if (!f.startsWith(ROOT + sep) || !(await stat(f)).isFile()) throw new Error('nf');
    res.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' });
    res.end(await readFile(f));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const { chromium } = await import('playwright');
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
await mkdir(outDir, { recursive: true });

const shots = [
  { name: 'isleforge-day', time: 17.5 },
  { name: 'isleforge-night', time: 21 },
];
let failures = 0;
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 840 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[page] ${m.text()}`); });
  const out = join(outDir, `${s.name}.jpg`);
  try {
    await page.goto(`${base}/web/?capture&quality=high&view=skyline&time=${s.time}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__isleforgeReady === true, null, { timeout: 240000 });
    // The canvas fills the viewport in capture mode and nothing animates any more.
    await page.screenshot({ path: out, type: 'jpeg', quality: 86, timeout: 180000, animations: 'disabled' });
    console.log(`rendered ${out}`);
  } catch (err) {
    failures++;
    console.log(`3D render failed for ${s.name} (${err.message.split('\n')[0]}); using the SVG instead`);
    const svg = s.time >= 20 ? 'isleforge-nightfall.svg' : 'isleforge-dawn.svg';
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.goto(`${base}/assets/${svg}`);
    await page.screenshot({ path: out, type: 'jpeg', quality: 90 });
  }
  await page.close();
}
await browser.close();
server.close();
console.log(failures ? `done with ${failures} fallback image(s)` : 'done');
