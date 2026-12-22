// Page test in a real browser: every kind, every character, every pose, a few surprises, at iPad and phone size.
// Needs Playwright once:  npm install  &&  npx playwright install chromium   (after that it works offline)
//   node tests/page.mjs            CHROME=/path/to/chrome node tests/page.mjs   to use a browser you already have
import { chromium, webkit } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const url = pathToFileURL(path.join(root, 'index.html')).href;
const engine = process.argv.includes('--webkit') ? webkit : chromium;          // WebKit is the engine behind Safari on the iPad
const browser = await engine.launch(process.env.CHROME && engine === chromium ? { executablePath: process.env.CHROME } : {});
const problems = [];

for (const [label, width, height] of [['iPad', 820, 1180], ['phone', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('pageerror', e => problems.push(`${label}: script error: ${e.message}`));
  page.on('requestfailed', r => problems.push(`${label}: could not load ${r.url()}`));
  await page.goto(url); await page.waitForTimeout(600);
  const kinds = await page.$$eval('#kind button', b => b.map(x => x.dataset.k));
  let shown = 0;
  for (const k of kinds) {
    await page.click(`#kind button[data-k="${k}"]`); await page.waitForTimeout(150);
    const cast = await page.$$eval('#cast button', b => b.length);
    for (let i = 0; i < cast; i++) {
      await page.locator('#cast button').nth(i).click(); await page.waitForTimeout(60);
      const poses = await page.$$eval('#poses button', b => b.length);
      for (let p = 0; p < poses; p++) {
        await page.locator('#poses button').nth(p).click(); await page.waitForTimeout(40);
        const ink = await page.$eval('#big canvas', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
        if (!ink) problems.push(`${label}: kind ${k}, character ${i}, pose ${p}: the preview is empty`); shown++;
      }
    }
    for (let i = 0; i < 4; i++) { await page.click('#shuffle'); await page.waitForTimeout(40); }
    for (const tab of await page.$$eval('.tabs [id^=tab-]', t => t.map(x => x.id))) { await page.click('#' + tab); await page.waitForTimeout(60); }
  }
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 0) problems.push(`${label}: the page is ${over} px too wide`);
  console.log(`${label}: ${kinds.length} kinds, ${shown} poses shown`);
  await page.close();
}
await browser.close();
for (const p of problems) console.log('  ' + p);
console.log(problems.length ? `${problems.length} problems` : 'no problems');
process.exit(problems.length ? 1 : 0);
