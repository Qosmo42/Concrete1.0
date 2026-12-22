// List file titles inside given Commons categories
// Run: node scripts/list-category.mjs "Flat-screen televisions" "Power banks" ...
import { products } from '../data/products.js';

const UA = 'HindustanEnterprisesSite/1.0 (product showcase; contact: site@example.com)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const getJSON = async (url) => {
  for (let a = 0; a < 6; a++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429 || res.status === 503) {
      await sleep(6000 * (a + 1));
      continue;
    }
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = await res.json();
    if (j.error) {
      await sleep(6000 * (a + 1));
      continue;
    }
    return j;
  }
  throw new Error('rate limited');
};

const cats = process.argv.slice(2);

for (const cat of cats) {
  console.log(`\n=== Category:${cat}`);
  try {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=categorymembers&' +
      `gcmtitle=${encodeURIComponent('Category:' + cat)}&gcmtype=file&gcmlimit=40&` +
      'prop=imageinfo&iiprop=url|mime|size';
    const j = await getJSON(url);
    const pages = Object.values(j.query?.pages ?? {});
    const rows = pages
      .map((pg) => ({ t: pg.title.replace(/^File:/, ''), i: pg.imageinfo?.[0] }))
      .filter((r) => r.i && ['image/jpeg', 'image/png'].includes(r.i.mime) && r.i.width >= 700 && r.i.height >= 450);
    if (!rows.length) console.log('  (empty / no suitable images)');
    rows.forEach((r, n) => console.log(`  [${n}] ${r.t}  (${r.i.width}x${r.i.height})`));
  } catch (e) {
    console.log('  ERROR ' + e.message);
  }
  await sleep(1400);
}
