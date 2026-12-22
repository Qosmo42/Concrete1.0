// search Commons for a free-text query and print titles
// Run: node scripts/search-commons.mjs "JBJ induction cooktop"
const UA = 'HindustanEnterprisesSite/1.0 (product showcase; contact: site@example.com)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = process.argv.slice(2).join(' ');

for (let a = 0; a < 6; a++) {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=20&' +
    `gsrsearch=${encodeURIComponent('filetype:bitmap ' + q)}&prop=imageinfo&iiprop=url|mime|size`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (res.status === 429 || res.status === 503) {
    await sleep(6000 * (a + 1));
    continue;
  }
  const j = await res.json();
  if (j.error) {
    await sleep(6000 * (a + 1));
    continue;
  }
  const pages = Object.values(j.query?.pages ?? {});
  console.log(`query: "${q}" -> ${pages.length} results`);
  pages
    .map((p) => ({ t: p.title.replace(/^File:/, ''), i: p.imageinfo?.[0] }))
    .filter((r) => r.i && ['image/jpeg', 'image/png'].includes(r.i.mime))
    .forEach((r, n) => console.log(`  [${n}] ${r.t}  (${r.i.width}x${r.i.height})`));
  break;
}
