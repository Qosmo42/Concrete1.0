// Download JBJ induction candidate images for visual check
import fs from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const dir = 'C:/Program Files/KMSpico/temp/opencode/jbj';

fs.mkdirSync(dir, { recursive: true });

const list = [
  ['jbj-official-1.png', 'https://jbjappliances.com/img/product/1.png'],
  ['jbj-official-2.png', 'https://jbjappliances.com/img/product/2.png'],
  ['jbj-official-3.png', 'https://jbjappliances.com/img/product/3.png'],
  ['jbj-official-4.png', 'https://jbjappliances.com/img/product/4.png'],
  ['jbj-official-5.png', 'https://jbjappliances.com/img/product/5.png'],
  ['jbj-official-6.png', 'https://jbjappliances.com/img/product/6.png'],
  ['buibee-1.webp', 'https://buibee.com/cdn/shop/files/jbj-induction-cooker-buibee_1.webp?v=1773469756&width=1000'],
  ['buibee-2.webp', 'https://buibee.com/cdn/shop/files/jbj-induction-cooker-buibee_2.webp?v=1773469756&width=1000'],
  ['buibee-6.webp', 'https://buibee.com/cdn/shop/files/jbj-induction-cooker-buibee_6.webp?v=1773469756&width=1000'],
  ['zetacommerce-1.png', 'https://racewincommerce.com/storage/products/EcRZ9VjOtWapBurg4Vwu1jhr9kVpf2rqG61tex6Z.png'],
];

for (const [name, url] of list) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, referer: url, redirect: 'follow' });
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok || buf.length < 8000) {
      console.log(`FAIL ${name}: ${res.status} ${buf.length}b`);
      continue;
    }
    fs.writeFileSync(`${dir}/${name}`, buf);
    console.log(`OK   ${name}: ${buf.length}b (${res.headers.get('content-type')})`);
  } catch (e) {
    console.log(`FAIL ${name}: ${e.message}`);
  }
}
