// List candidate Commons file titles for given product ids
// Run: node scripts/find-candidates.mjs 1,4,8,9,11,14,16,17,20,22
import { products } from '../data/products.js';

const UA = 'HindustanEnterprisesSite/1.0 (product showcase; contact: site@example.com)';

const QUERIES = {
  1: 'flat screen LED television',
  4: 'dome CCTV camera',
  16: 'power bank portable charger',
  17: 'travel adapter charger USB',
  22: 'step ladder household',
  23: 'plastic food storage containers',
  24: 'LED emergency light lamp',
};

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

const ids = (process.argv[2] || '').split(',').map(Number).filter(Boolean);

for (const id of ids) {
  const p = products.find((x) => x.id === id);
  const q = QUERIES[id];
  console.log(`\n=== ${id}. ${p.name}   (query: "${q}")`);
  try {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=16&' +
      `gsrsearch=${encodeURIComponent('filetype:bitmap ' + q)}&prop=imageinfo&iiprop=url|mime|size`;
    const j = await getJSON(url);
    const pages = Object.values(j.query?.pages ?? {});
    pages
      .map((pg) => ({ t: pg.title.replace(/^File:/, ''), i: pg.imageinfo?.[0] }))
      .filter((r) => r.i && ['image/jpeg', 'image/png'].includes(r.i.mime) && r.i.width >= 700 && r.i.height >= 450)
      .forEach((r, n) => console.log(`  [${n}] ${r.t}  (${r.i.width}x${r.i.height})`));
  } catch (e) {
    console.log('  ERROR ' + e.message);
  }
  await sleep(1500);
}
