// Sustituye __SITE_URL__ en la landing por el dominio real (SITE_URL o el de Vercel).
import { readFileSync, writeFileSync } from 'node:fs';

const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = (process.env.SITE_URL ?? (vercel ? `https://${vercel}` : 'http://localhost:4300')).replace(/\/$/, '');
for (const file of ['index.html', 'robots.txt', 'sitemap.xml', 'llms.txt']) {
  const path = `www/${file}`;
  writeFileSync(path, readFileSync(path, 'utf8').replaceAll('__SITE_URL__', site));
}
console.log(`SITE_URL = ${site}`);