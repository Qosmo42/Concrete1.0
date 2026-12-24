// Subtitle cues straight from the page (the same table that burns them in) -> audio/cues.json, then
// every cue is measured: one line, never wider than the frame minus margins.
//   node <project>/tools/cues.mjs          (run from the library root)
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const LIB = process.env.LIB || process.cwd();
const { openDemo, closeServer } = await import(path.join(LIB, 'core/render/page.mjs'));
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { browser, page } = await openDemo(HERE);
const subs = await page.evaluate(() => {
  const c = document.createElement('canvas').getContext('2d');
  return window.SUBS.map(s => { c.font = '500 34px Osw'; c.letterSpacing = '1px'; return { ...s, we: c.measureText(s.en).width }; });
});
let bad = 0;
const cues = subs.map(s => { if (88 + s.we > 1860) { bad++; console.log('TOO WIDE', s.id, s.en); } return { t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), text: s.en }; });
fs.mkdirSync(path.join(HERE, 'audio'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'audio/cues.json'), JSON.stringify(cues, null, 1));
console.log('cues', cues.length, bad ? `${bad} too wide` : 'all one line');
await browser.close(); closeServer(); process.exit(bad ? 1 : 0);
