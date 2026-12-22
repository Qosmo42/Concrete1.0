// Generates SVG product images into public/images/ for every product
// in data/products.js  ->  run with:  npm run images
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { products, getCategoryLabel } from '../data/products.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '..', 'public', 'images');
fs.mkdirSync(outDir, { recursive: true });

const emojiFor = (name) => {
  const n = name.toLowerCase();
  if (n.includes('television') || n.includes('tv')) return '📺';
  if (n.includes('soundbar') || n.includes('speaker')) return '🔊';
  if (n.includes('cctv') || n.includes('camera kit')) return '📷';
  if (n.includes('ceiling fan')) return '🌀';
  if (n.includes('cooler')) return '🌬️';
  if (n.includes('vacuum')) return '🧹';
  if (n.includes('purifier')) return '💧';
  if (n.includes('heater')) return '🔥';
  if (n.includes('mixer')) return '🍽️';
  if (n.includes('cooker')) return '🥄';
  if (n.includes('microwave')) return '🍽️';
  if (n.includes('kettle')) return '☕';
  if (n.includes('gas stove')) return '🍳';
  if (n.includes('smartphone')) return '📱';
  if (n.includes('power bank')) return '🔋';
  if (n.includes('charger')) return '⚡';
  if (n.includes('earbuds')) return '🎧';
  if (n.includes('cover')) return '🛡️';
  if (n.includes('solar')) return '☀️';
  if (n.includes('battery')) return '🔋';
  if (n.includes('ladder')) return '🪜';
  if (n.includes('container')) return '📦';
  if (n.includes('emergency')) return '💡';
  return '✨';
};

const escapeXml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// wrap long product names onto max 2 lines
const wrap = (text, max = 24) => {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) {
      if (cur) lines.push(cur.trim());
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur) lines.push(cur.trim());
  return lines.slice(0, 2);
};

for (const p of products) {
  const emoji = emojiFor(p.name);
  const category = getCategoryLabel(p.category);
  const lines = wrap(p.name);
  const nameMarkup = lines
    .map(
      (line, i) =>
        `<text x="400" y="${lines.length === 1 ? 470 : 452 + i * 44}" text-anchor="middle" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="34" font-weight="700" fill="#2b1b1b">${escapeXml(line)}</text>`
    )
    .join('\n  ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600" role="img" aria-label="${escapeXml(p.name)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#fdeaea"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#e53935"/>
      <stop offset="1" stop-color="#b71c1c"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <circle cx="700" cy="80" r="130" fill="#e53935" opacity="0.08"/>
  <circle cx="90" cy="540" r="150" fill="#e53935" opacity="0.08"/>
  <rect x="0" y="0" width="800" height="10" fill="url(#accent)"/>
  <rect x="40" y="330" width="720" height="4" rx="2" fill="#f2d7d7"/>
  <circle cx="400" cy="230" r="140" fill="#fdecec"/>
  <circle cx="400" cy="230" r="140" fill="none" stroke="#e53935" stroke-opacity="0.25" stroke-width="3"/>
  <text x="400" y="230" text-anchor="middle" dominant-baseline="central" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Segoe UI Symbol, sans-serif" font-size="150">${emoji}</text>
  ${nameMarkup}
  <g>
    <rect x="400" y="512" width="${Math.max(220, category.length * 15 + 60)}" height="46" rx="23" transform="translate(${-Math.max(220, category.length * 15 + 60) / 2},0)" fill="#e53935" opacity="0.12"/>
    <text x="400" y="542" text-anchor="middle" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="24" font-weight="600" fill="#c62828">${escapeXml(category)}</text>
  </g>
</svg>
`;
  fs.writeFileSync(path.join(outDir, p.image.split('/').pop()), svg, 'utf8');
}

console.log(`Generated ${products.length} images in public/images/`);
