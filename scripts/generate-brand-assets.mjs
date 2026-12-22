/**
 * Writes public/favicon.svg and public/og-image.svg from the single source of truth
 * in src/brand/logo.ts and src/brand/assets.ts.
 *
 * Run:
 *   npx tsx scripts/generate-brand-assets.mjs
 *
 * To rasterize binary PNGs at exact dimensions (16x16, 32x32, 180x180, 192x192,
 * 512x512, and 1200x630), open the app at /?brand=1 and use the one-click PNG
 * export buttons or run headless Chromium (playwright-cli) against /?brand=1.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAVICON_SVG, OG_IMAGE_SVG } from '../src/brand/assets.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(rootDir, 'public');

const faviconOut = path.join(publicDir, 'favicon.svg');
const ogOut = path.join(publicDir, 'og-image.svg');

writeFileSync(faviconOut, `${FAVICON_SVG}\n`, 'utf8');
writeFileSync(ogOut, `${OG_IMAGE_SVG}\n`, 'utf8');

console.log(`Wrote ${path.relative(rootDir, faviconOut)} (${FAVICON_SVG.length} chars)`);
console.log(`Wrote ${path.relative(rootDir, ogOut)} (${OG_IMAGE_SVG.length} chars)`);
