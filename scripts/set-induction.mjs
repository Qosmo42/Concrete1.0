// Set induction cooktop image to a JBJ induction cooker product photo
import fs from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const dest = 'public/images/induction-cooktop.jpg';

const candidates = [
  'https://buibee.com/cdn/shop/files/jbj-induction-cooker-buibee_6.webp?v=1773469756&width=1200',
  'https://buibee.com/cdn/shop/files/jbj-induction-cooker-buibee_1.webp?v=1773469756&width=1200',
  'https://buibee.com/cdn/shop/files/jbj-induction-cooker-buibee_3.webp?v=1773469756&width=1200',
  'https://jbjappliances.com/img/product/3.png',
];

for (const url of candidates) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://buibee.com/' }, redirect: 'follow' });
    const buf = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.startsWith('image/') || buf.length < 20000) {
      console.log(`skip ${url} -> ${res.status} ${type} ${buf.length}b`);
      continue;
    }
    // save with correct extension-based content (all are jpeg/png browsers sniff anyway)
    const ext = type.includes('png') ? '.png' : '.jpg';
    const finalPath = ext === '.jpg' ? dest : dest.replace(/\.jpg$/, '.png');
    fs.writeFileSync(finalPath, buf);
    console.log(`SAVED ${finalPath} <- ${url} (${type}, ${buf.length}b)`);
    break;
  } catch (e) {
    console.log(`skip ${url} -> ${e.message}`);
  }
}
