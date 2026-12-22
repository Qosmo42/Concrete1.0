// Build the deployable static website into dist/ (for GitHub Pages, Cloudflare Pages, Netlify, Vercel, S3…).
// It reuses the exact normaliser from server.mjs, so the static site shows the same catalogue as the local dashboard.
//
// Usage:
//   node scripts/export-static.mjs [--previous <previous-snapshot.json>] [--out <dir>]
// Env:
//   BUILD_INTERVAL_MINUTES  rebuild cadence shown in the UI (default 30)
//   OPENROUTER_URL / MODELSDEV_URL  override public sources (optional)
//
// Output: dist/index.html, styles.css, app.js, charts.js, favicon.svg, config.js (static mode),
//         data/snapshot.json, _headers (CSP + security headers for Cloudflare Pages/Netlify), robots.txt, .nojekyll

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMdIndex, buildCatalog, buildPlatforms, seedChanges, diffCatalogs, diffPlatforms } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const OPENROUTER_URL = process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1/models';
const MODELSDEV_URL = process.env.MODELSDEV_URL || 'https://models.dev/api.json';
const BUILD_INTERVAL_MINUTES = Math.max(5, Number(process.env.BUILD_INTERVAL_MINUTES || 30));
const COPY_FILES = ['index.html', 'styles.css', 'app.js', 'charts.js', 'favicon.svg'];

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}
const OUT_DIR = path.resolve(arg('out') || path.join(ROOT, 'dist'));
const PREV_FILE = arg('previous') ? path.resolve(arg('previous')) : null;

function readPrevious() {
  if (!PREV_FILE || !fs.existsSync(PREV_FILE)) return null;
  try {
    const stat = fs.statSync(PREV_FILE);
    if (!stat.size) return null;
    const j = JSON.parse(fs.readFileSync(PREV_FILE, 'utf8'));
    if (j && Array.isArray(j.models) && j.models.length) return j;
  } catch (e) { console.warn('[previous] ignored: ' + e.message); }
  return null;
}

async function fetchJson(url, label) {
  const t0 = Date.now();
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'model-radar-static-builder/1.0' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(label + ' HTTP ' + res.status);
  const data = await res.json();
  return { data, ms: Date.now() - t0 };
}

const HEADERS_FILE = `# Security headers for Cloudflare Pages and Netlify (GitHub Pages ignores this file; the CSP is also in index.html).
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), interest-cohort=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin
  X-DNS-Prefetch-Control: off

/index.html
  Cache-Control: public, max-age=0, must-revalidate

/
  Cache-Control: public, max-age=0, must-revalidate

/data/*
  Cache-Control: public, max-age=60, stale-while-revalidate=300

/*.js
  Cache-Control: public, max-age=300, must-revalidate

/*.css
  Cache-Control: public, max-age=300, must-revalidate

/favicon.svg
  Cache-Control: public, max-age=86400
`;

async function main() {
  const started = Date.now();
  console.log('Model Radar static export');
  console.log('  OpenRouter : ' + OPENROUTER_URL);
  console.log('  models.dev : ' + MODELSDEV_URL);
  console.log('  Output     : ' + OUT_DIR);

  const [orRes, mdRes] = await Promise.allSettled([fetchJson(OPENROUTER_URL, 'OpenRouter'), fetchJson(MODELSDEV_URL, 'models.dev')]);

  if (orRes.status !== 'fulfilled') {
    console.error('FATAL: OpenRouter catalog unavailable: ' + (orRes.reason && orRes.reason.message || orRes.reason));
    process.exit(1);
  }
  const orList = Array.isArray(orRes.value.data) ? orRes.value.data : (orRes.value.data && Array.isArray(orRes.value.data.data) ? orRes.value.data.data : null);
  if (!orList || !orList.length) { console.error('FATAL: OpenRouter returned an unexpected payload.'); process.exit(1); }

  let mdIndex = null;
  const nowIso = new Date().toISOString();
  const sources = {
    openrouter: { ok: true, ms: orRes.value.ms, count: orList.length, fetchedAt: nowIso, error: null },
    modelsdev: { ok: false, ms: null, count: 0, fetchedAt: null, error: null },
  };
  if (mdRes.status === 'fulfilled') {
    mdIndex = buildMdIndex(mdRes.value.data);
    if (mdIndex.modelCount > 0) sources.modelsdev = { ok: true, ms: mdRes.value.ms, count: mdIndex.modelCount, providers: mdIndex.providerCount, fetchedAt: nowIso, error: null };
    else { mdIndex = null; sources.modelsdev.error = 'Empty catalog'; }
  } else {
    sources.modelsdev.error = String(mdRes.reason && mdRes.reason.message || mdRes.reason).slice(0, 200);
    console.warn('[models.dev] unavailable, continuing without enrichment: ' + sources.modelsdev.error);
  }

  const built = buildCatalog(orList, mdIndex);
  const platforms = buildPlatforms(mdIndex ? mdRes.value.data : {}, built.models);

  const prev = readPrevious();
  let changes;
  let previousAt = null;
  if (prev) {
    previousAt = prev.meta && prev.meta.fetchedAt || null;
    const diff = diffCatalogs(prev.models, built.models, nowIso).concat(diffPlatforms(prev.platforms || [], platforms, nowIso));
    changes = diff.concat(prev.meta && Array.isArray(prev.meta.changes) ? prev.meta.changes : []).slice(0, 120);
  } else {
    changes = seedChanges(built.models);
  }

  const counts = {
    models: built.models.length,
    labs: built.labs.length,
    variants: built.variantCount,
    rawOpenRouter: sources.openrouter.count,
    rawModelsDev: sources.modelsdev.count,
    providersModelsDev: mdIndex ? mdIndex.providerCount : 0,
    platforms: platforms.length,
    platformCategories: platforms.reduce((acc, p) => { acc[p.category] = (acc[p.category] || 0) + 1; return acc; }, { router: 0, cloud: 0, 'first-party': 0 }),
    platformsListedModels: platforms.reduce((s, p) => s + p.listed, 0),
    platformLinks: platforms.reduce((s, p) => s + p.matched, 0),
    benchmarkCoverage: {
      artificialAnalysis: built.models.filter(m => m.benchmarks && m.benchmarks.aa).length,
      designArena: built.models.filter(m => m.benchmarks && m.benchmarks.designArena).length,
    },
  };

  const snapshot = {
    meta: {
      app: 'Model Radar',
      version: 1,
      static: true,
      versionId: nowIso + '#' + Date.now().toString(36),
      fetchedAt: nowIso,
      lastAttemptAt: nowIso,
      nextRefreshAt: Date.now() + BUILD_INTERVAL_MINUTES * 60000,
      refreshMinutes: BUILD_INTERVAL_MINUTES,
      refreshing: false,
      lastError: null,
      consecutiveFailures: 0,
      sources,
      counts,
      changes,
      build: { previousSnapshotAt: previousAt, builtAt: nowIso, intervalMinutes: BUILD_INTERVAL_MINUTES, generator: 'scripts/export-static.mjs' },
    },
    models: built.models,
    labs: built.labs,
    platforms,
  };

  // --- write dist ---
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT_DIR, 'data'), { recursive: true });
  for (const f of COPY_FILES) {
    const src = path.join(PUBLIC_DIR, f);
    if (!fs.existsSync(src)) throw new Error('Missing public file: ' + f);
    fs.copyFileSync(src, path.join(OUT_DIR, f));
  }
  fs.writeFileSync(path.join(OUT_DIR, 'config.js'), `// Generated by scripts/export-static.mjs — static website configuration.\nwindow.RADAR_CONFIG = {\n  static: true,\n  dataUrl: './data/snapshot.json',\n  snapshotIntervalMinutes: ${BUILD_INTERVAL_MINUTES},\n};\n`);
  fs.writeFileSync(path.join(OUT_DIR, 'data', 'snapshot.json'), JSON.stringify(snapshot));
  fs.writeFileSync(path.join(OUT_DIR, '_headers'), HEADERS_FILE);
  fs.writeFileSync(path.join(OUT_DIR, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  fs.writeFileSync(path.join(OUT_DIR, '404.html'), fs.readFileSync(path.join(PUBLIC_DIR, 'index.html')));
  fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '');

  const snapBytes = fs.statSync(path.join(OUT_DIR, 'data', 'snapshot.json')).size;
  const totalBytes = fs.readdirSync(OUT_DIR, { withFileTypes: true }).reduce((sum, e) => {
    if (e.isFile()) return sum + fs.statSync(path.join(OUT_DIR, e.name)).size;
    if (e.isDirectory()) return sum + fs.readdirSync(path.join(OUT_DIR, e.name)).reduce((s2, f) => s2 + fs.statSync(path.join(OUT_DIR, e.name, f)).size, 0);
    return sum;
  }, 0);
  const newChanges = changes.filter(c => c.at === nowIso).length;
  console.log(`  Catalogue  : ${built.models.length} models · ${built.labs.length} labs · ${built.variantCount} variants · ${platforms.length} platforms`);
  console.log(`  Changes    : ${newChanges} new this build` + (prev ? ` (diffed against snapshot from ${previousAt})` : ' (no previous snapshot — seeded from newest listings)'));
  console.log(`  Snapshot   : ${(snapBytes / 1024).toFixed(0)} KB JSON · dist total ${(totalBytes / 1024).toFixed(0)} KB · built in ${Date.now() - started} ms -> ${OUT_DIR}`);
}

main().catch(err => { console.error('FATAL: ' + (err && err.stack || err)); process.exit(1); });
