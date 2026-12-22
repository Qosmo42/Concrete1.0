// Find JBJ induction cooktop product image URLs from official/reseller pages
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

const pages = [
  'https://jbjappliances.com/product.html',
  'https://jbjappliances.com/',
  'https://buibee.com/products/jbj-m17-2000w-automatic-induction-cooktop-with-touch-panel',
  'https://homestop.co.in/products/jbj-induction-cooktop-high-power-electric-stove-with-smart-touch-control',
  'https://zetacommerce.in/products/5611',
];

for (const url of pages) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    const html = await res.text();
    const imgs = [...html.matchAll(/(?:src|href|data-src|content)\s*=\s*["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/gi)]
      .map((m) => m[1])
      .filter((u) => !/logo|icon|favicon|sprite/i.test(u));
    console.log(`\n### ${url} -> ${res.status} (${html.length} bytes)`);
    console.log([...new Set(imgs)].slice(0, 30).join('\n'));
  } catch (e) {
    console.log(`\n### ${url} -> ERROR ${e.message}`);
  }
}
