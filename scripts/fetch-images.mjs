// Downloads REAL product photos from Wikimedia Commons **categories**
// (category membership = relevant, mostly modern product photos)
// into public/images/ and updates image paths in data/products.js
// Run:  node scripts/fetch-images.mjs            (all)
//       ONLY=1,2,7 node scripts/fetch-images.mjs (specific ids)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { products } from '../data/products.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const outDir = path.join(root, 'public', 'images');
const dataFile = path.join(root, 'data', 'products.js');
const UA = 'HindustanEnterprisesSite/1.0 (product showcase; contact: site@example.com)';

// candidate Commons categories per product (tried in order)
const CATEGORIES = {
  1: ['Flat-screen televisions', 'LCD television', 'Televisions'],
  2: ['Soundbars', 'Loudspeakers', 'Audio equipment'],
  3: ['Bluetooth speakers', 'Portable speakers', 'Speakers'],
  4: ['Closed-circuit television cameras', 'Surveillance cameras'],
  5: ['Ceiling fans', 'Electric fans'],
  6: ['Evaporative coolers', 'Air conditioners'],
  7: ['Vacuum cleaners', 'Hoovers'],
  8: ['Water purifiers', 'Water filters'],
  9: ['Electric heaters', 'Fan heaters', 'Space heaters'],
  10: ['Blenders (device)', 'Food processors', 'Mixers (appliance)'],
  11: ['Pressure cookers', 'Cookers (appliances)'],
  12: ['Microwave ovens', 'Ovens'],
  13: ['Electric kettles', 'Kettles'],
  14: ['Gas stoves', 'Stoves', 'Cooktops'],
  15: ['Smartphones', 'Mobile phones'],
  16: ['Power banks', 'Battery chargers'],
  17: ['USB power adapters', 'USB chargers', 'AC adapters'],
  18: ['In-ear headphones', 'Earbuds', 'Wireless headphones'],
  19: ['Mobile phone cases', 'Protective cases'],
  20: ['Photovoltaic panels', 'Solar panels'],
  21: ['Lead-acid batteries', 'Batteries'],
  22: ['Aluminium ladders', 'Ladders', 'Step ladders'],
  23: ['Food storage containers', 'Storage containers', 'Containers'],
  24: ['Emergency lights', 'Flashlights', 'Lanterns'],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const getJSON = async (url) => {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429 || res.status === 503) {
      await sleep(6000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`http ${res.status}`);
    const json = await res.json();
    if (json.error) {
      await sleep(6000 * (attempt + 1));
      continue;
    }
    return json;
  }
  throw new Error('rate limited');
};

const filesInCategory = async (cat) => {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&' +
    `cmtitle=${encodeURIComponent('Category:' + cat)}&cmtype=file&cmlimit=30`;
  const json = await getJSON(url);
  return (json.query?.categorymembers ?? []).map((m) => m.title);
};

const imageInfo = async (titles) => {
  if (!titles.length) return [];
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&' +
    'iiprop=url|mime|size&iiurlwidth=1000&titles=' +
    encodeURIComponent(titles.join('|'));
  const json = await getJSON(url);
  return Object.values(json.query?.pages ?? {})
    .map((p) => ({ title: p.title.replace(/^File:/, ''), info: p.imageinfo?.[0] }))
    .filter(
      (r) =>
        r.info &&
        ['image/jpeg', 'image/png'].includes(r.info.mime) &&
        r.info.thumburl &&
        r.info.width >= 700 &&
        r.info.height >= 450
    );
};

const score = (title, cat) => {
  const t = title.toLowerCase();
  let s = 0;
  if (/logo|diagram|chart|drawing|icon|map|sign|poster|cover|screenshot/.test(t)) s -= 50;
  if (/museum|historic|1900|1910|1920|1930|1940|1950|archive|patent|advertisement/.test(t)) s -= 30;
  if (/black|white|isolated|product|new|front|studio/.test(t)) s += 5;
  const tokens = cat.toLowerCase().split(/[\s()]+/).filter((w) => w.length > 3);
  s += tokens.filter((w) => t.includes(w)).length * 4;
  return s;
};

const download = async (url, dest) => {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 25000) throw new Error('too small');
  fs.writeFileSync(dest, buf);
  return buf.length;
};

const results = [];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null;

for (const p of products) {
  if (ONLY && !ONLY.includes(p.id)) continue;
  const slug = p.image.split('/').pop().replace(/\.(svg|jpg|png|jpeg)$/i, '');
  const dest = path.join(outDir, `${slug}.jpg`);
  try {
    let saved = null;
    for (const cat of CATEGORIES[p.id]) {
      const titles = await filesInCategory(cat);
      await sleep(900);
      const infos = await imageInfo(titles);
      await sleep(900);
      const ranked = infos.sort((a, b) => score(b.title, cat) - score(a.title, cat));
      for (const c of ranked.slice(0, 6)) {
        try {
          await download(c.info.thumburl, dest);
          saved = { title: c.title, cat };
          break;
        } catch {
          /* next */
        }
      }
      if (saved) break;
    }
    if (!saved) throw new Error('no image found in any category');
    results.push({ id: p.id, ok: true, slug, ...saved });
    console.log(`OK   ${String(p.id).padStart(2)}. ${p.name}\n      <- ${saved.title}  [${saved.cat}]`);
  } catch (e) {
    results.push({ id: p.id, ok: false, error: e.message });
    console.log(`FAIL ${String(p.id).padStart(2)}. ${p.name}: ${e.message}`);
  }
  await sleep(1200);
}

let src = fs.readFileSync(dataFile, 'utf8');
for (const r of results.filter((x) => x.ok)) {
  const p = products.find((x) => x.id === r.id);
  src = src.replace(`'${p.image}'`, `'/images/${r.slug}.jpg'`);
}
fs.writeFileSync(dataFile, src, 'utf8');

const ok = results.filter((r) => r.ok).length;
console.log(`\nDownloaded ${ok}/${ONLY ? ONLY.length : products.length} photos. data/products.js updated.`);
