/**
 * Zero-dependency pre-publish validator for APEX DROP 3D.
 * Verifies PNG magic bytes + IHDR dimensions, OG card byte budget,
 * PWA webmanifest validity, dist/index.html static social tags, and bundle size.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const EXPECTED_PNGS = [
  { file: 'favicon-16x16.png', width: 16, height: 16 },
  { file: 'favicon-32x32.png', width: 32, height: 32 },
  { file: 'apple-touch-icon.png', width: 180, height: 180 },
  { file: 'icon-192.png', width: 192, height: 192 },
  { file: 'icon-512.png', width: 512, height: 512 },
  { file: 'og-image.png', width: 1200, height: 630, maxBytes: 300 * 1024 },
];

const errors = [];
const notes = [];

function checkPng(spec) {
  const fullPath = path.join(PUBLIC_DIR, spec.file);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Missing required PNG: public/${spec.file}`);
    return;
  }
  const buf = fs.readFileSync(fullPath);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    errors.push(`Invalid PNG signature in public/${spec.file}`);
    return;
  }
  const chunkType = buf.subarray(12, 16).toString('ascii');
  if (chunkType !== 'IHDR') {
    errors.push(`Missing IHDR header in public/${spec.file}`);
    return;
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== spec.width || height !== spec.height) {
    errors.push(
      `Dimension mismatch in public/${spec.file}: expected ${spec.width}x${spec.height}, got ${width}x${height}`
    );
  }
  if (spec.maxBytes && buf.length > spec.maxBytes) {
    errors.push(
      `Size budget exceeded in public/${spec.file}: ${buf.length} bytes > ${spec.maxBytes} bytes (300 KB)`
    );
  }
  notes.push(`OK public/${spec.file} (${width}x${height}, ${(buf.length / 1024).toFixed(1)} KB)`);
}

for (const spec of EXPECTED_PNGS) {
  checkPng(spec);
}

// Validate public/site.webmanifest
const manifestPath = path.join(PUBLIC_DIR, 'site.webmanifest');
if (!fs.existsSync(manifestPath)) {
  errors.push('Missing public/site.webmanifest');
} else {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!manifest.name || !manifest.icons || !Array.isArray(manifest.icons) || manifest.icons.length === 0) {
      errors.push('public/site.webmanifest is missing required name or icons array.');
    } else {
      for (const icon of manifest.icons) {
        const cleanSrc = String(icon.src || '').replace(/^\.?\//, '');
        if (!cleanSrc || !fs.existsSync(path.join(PUBLIC_DIR, cleanSrc))) {
          errors.push(`site.webmanifest icon does not exist in public/: ${icon.src}`);
        }
      }
      notes.push(`OK public/site.webmanifest (${manifest.icons.length} icons verified)`);
    }
  } catch (err) {
    errors.push(`Invalid JSON in public/site.webmanifest: ${err.message}`);
  }
}

// Validate dist/index.html static OG / canonical / icon tags
const distHtmlPath = path.join(DIST_DIR, 'index.html');
if (!fs.existsSync(distHtmlPath)) {
  errors.push('Missing dist/index.html — run `npm run build` first.');
} else {
  const html = fs.readFileSync(distHtmlPath, 'utf8');
  const requiredPatterns = [
    { label: 'og:title', regex: /<meta\s+property="og:title"\s+content="[^"]+"/i },
    { label: 'og:description', regex: /<meta\s+property="og:description"\s+content="[^"]+"/i },
    { label: 'og:url', regex: /<meta\s+property="og:url"\s+content="[^"]+"/i },
    { label: 'og:image', regex: /<meta\s+property="og:image"\s+content="[^"]+"/i },
    { label: 'twitter:card', regex: /<meta\s+name="twitter:card"\s+content="summary_large_image"/i },
    { label: 'twitter:image', regex: /<meta\s+name="twitter:image"\s+content="[^"]+"/i },
    { label: 'canonical link', regex: /<link\s+rel="canonical"\s+href="[^"]+"/i },
    { label: 'favicon svg', regex: /<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href="[^"]+"/i },
    { label: 'manifest link', regex: /<link\s+rel="manifest"\s+href="[^"]+"/i },
  ];
  for (const check of requiredPatterns) {
    if (!check.regex.test(html)) {
      errors.push(`dist/index.html is missing required static tag: ${check.label}`);
    }
  }
  const placeholderMatches = html.match(/YOUR[_-]?DOMAIN|your-domain\.com|MY_APP_URL|example\.com/i);
  if (placeholderMatches) {
    errors.push(`dist/index.html contains placeholder URL text: "${placeholderMatches[0]}"`);
  }
  notes.push('OK dist/index.html contains required static OG, Twitter, canonical, and icon tags');
}

// Compute total dist/ bundle size
function getDirSize(dir) {
  if (!fs.existsSync(dir)) return { total: 0, files: 0, largest: { name: '', size: 0 } };
  let total = 0;
  let files = 0;
  let largest = { name: '', size: 0 };
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        const size = fs.statSync(full).size;
        total += size;
        files += 1;
        if (size > largest.size) {
          largest = { name: path.relative(dir, full), size };
        }
      }
    }
  }
  return { total, files, largest };
}

const distStats = getDirSize(DIST_DIR);
notes.push(
  `Bundle stats: ${distStats.files} files, ${(distStats.total / 1024).toFixed(1)} KB total (${(
    distStats.total /
    (1024 * 1024)
  ).toFixed(2)} MB); largest: ${distStats.largest.name} (${(distStats.largest.size / 1024).toFixed(1)} KB)`
);

for (const line of notes) console.log(`[verify:publish] ${line}`);
if (errors.length > 0) {
  for (const err of errors) console.error(`[verify:publish] ERROR: ${err}`);
  process.exit(1);
}
console.log('[verify:publish] All publish asset checks passed.');
