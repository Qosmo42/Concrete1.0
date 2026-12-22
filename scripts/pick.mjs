// Download SPECIFIC Commons files for products by exact File title
// Run: node scripts/pick.mjs "1=Best LED TV 2020.jpg" "4=CP Plus CCTV camera.jpg" ...
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { products } from '../data/products.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const outDir = path.join(root, 'public', 'images');
const dataFile = path.join(root, 'data', 'products.js');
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

const args = process.argv.slice(2).map((a) => {
  const i = a.indexOf('=');
  return { id: Number(a.slice(0, i)), title: a.slice(i + 1) };
});

let src = fs.readFileSync(dataFile, 'utf8');
let ok = 0;

for (const { id, title } of args) {
  const p = products.find((x) => x.id === id);
  if (!p) {
    console.log(`SKIP unknown id ${id}`);
    continue;
  }
  const slug = p.image.split('/').pop().replace(/\.(svg|jpg|png|jpeg)$/i, '');
  const dest = path.join(outDir, `${slug}.jpg`);
  try {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&' +
      'iiprop=url|mime|size&iiurlwidth=1200&titles=' +
      encodeURIComponent('File:' + title);
    const j = await getJSON(url);
    const page = Object.values(j.query?.pages ?? {})[0];
    const info = page?.imageinfo?.[0];
    if (!info?.thumburl) throw new Error('file not found: ' + title);
    const res = await fetch(info.thumburl, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    if (!res.ok) throw new Error('download http ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 25000) throw new Error('file too small');
    fs.writeFileSync(dest, buf);
    src = src.replace(`'${p.image}'`, `'/images/${slug}.jpg'`);
    ok++;
    console.log(`OK   ${id}. ${p.name}  <- ${title}  (${buf.length} bytes)`);
  } catch (e) {
    console.log(`FAIL ${id}. ${p.name}: ${e.message}`);
  }
  await sleep(1200);
}

fs.writeFileSync(dataFile, src, 'utf8');
console.log(`\n${ok}/${args.length} images updated.`);
