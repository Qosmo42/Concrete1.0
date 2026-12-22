// Pre-deploy security & hygiene scan for the static build (dist/). Run after scripts/export-static.mjs.
// Usage: node scripts/security-check.mjs [--out dist]
// Exit code 0 = all checks passed; 1 = at least one FAIL.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const i = process.argv.indexOf('--out');
const DIST = path.resolve(i > 0 && process.argv[i + 1] ? process.argv[i + 1] : path.join(ROOT, 'dist'));

const results = [];
let failed = 0;
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!ok) failed++;
}

function walk(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push({ path: p, rel: path.relative(base, p).replace(/\\/g, '/'), size: fs.statSync(p).size });
  }
  return out;
}

if (!fs.existsSync(DIST)) {
  console.error('FAIL: dist folder not found at ' + DIST + ' — run node scripts/export-static.mjs first.');
  process.exit(1);
}
const files = walk(DIST);
const textExt = /\.(html|js|css|json|txt|svg|xml|webmanifest)$/i;
const textFiles = files.filter(f => textExt.test(f.rel));
const read = f => fs.readFileSync(f.path, 'utf8');

// 1. Secret / credential patterns (real token shapes only, to avoid false positives in model descriptions)
const SECRET_PATTERNS = [
  ['OpenRouter key', /sk-or-v1-[A-Za-z0-9]{24,}/],
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{24,}/],
  ['OpenAI key', /sk-proj-[A-Za-z0-9_-]{24,}/],
  ['Atlassian API token', /ATATT[A-Za-z0-9_=-]{20,}/],
  ['GitHub PAT (classic)', /ghp_[A-Za-z0-9]{30,}/],
  ['GitHub PAT (fine-grained)', /github_pat_[A-Za-z0-9_]{30,}/],
  ['AWS access key', /AKIA[0-9A-Z]{16}/],
  ['Slack token', /xox[baprs]-[A-Za-z0-9-]{10,}/],
  ['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Jira config object', /"apiToken"\s*:/],
  ['Generic bearer assignment', /(password|passwd|secret|api[_-]?key)\s*[:=]\s*["'][^"']{12,}["']/i],
];
let secretHits = [];
for (const f of textFiles) {
  const t = read(f);
  for (const [label, re] of SECRET_PATTERNS) {
    const m = t.match(re);
    if (m && f.rel !== 'data/snapshot.json') secretHits.push(`${f.rel}: ${label}`);
    // Snapshot holds public catalogue text only; still flag credential-prefixed tokens there.
    if (m && f.rel === 'data/snapshot.json' && ['OpenRouter key', 'Anthropic key', 'Atlassian API token', 'GitHub PAT (classic)', 'GitHub PAT (fine-grained)', 'AWS access key', 'Private key block'].includes(label)) secretHits.push(`${f.rel}: ${label}`);
  }
}
check('No secrets or API tokens in dist/', secretHits.length === 0, secretHits.length ? secretHits.slice(0, 5).join('; ') : `${textFiles.length} text files scanned`);

// 2. Dangerous JS sinks (all dynamic markup is escaped through esc()/textContent helpers in app.js/charts.js)
let sinks = [];
for (const f of files.filter(f => f.rel.endsWith('.js'))) {
  const t = read(f);
  for (const re of [/\beval\s*\(/, /new\s+Function\s*\(/, /document\.write\s*\(/, /insertAdjacentHTML\s*\(/, /\bouterHTML\s*=/]) {
    if (re.test(t)) sinks.push(`${f.rel}: ${re}`);
  }
}
check('No eval / new Function / document.write / insertAdjacentHTML / outerHTML sinks', sinks.length === 0, sinks.length ? sinks.join('; ') : 'clean');
// Sanity: the HTML-escape helper and textContent tooltip builder exist in the shipped JS
const appSrc = read({ path: path.join(DIST, 'app.js') });
const chartsSrc = read({ path: path.join(DIST, 'charts.js') });
check('HTML escaping helper present and tooltips built with textContent', /function esc\(/.test(appSrc) && /textContent\s*=/.test(chartsSrc), 'esc() + textContent in charts.js');

// 3. CSP present in HTML (meta) and headers file
const index = read({ path: path.join(DIST, 'index.html') });
const cspMeta = (index.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
check('CSP meta tag present in index.html', /default-src 'self'/.test(cspMeta) && /object-src 'none'/.test(cspMeta) && /script-src 'self'/.test(cspMeta) && !/unsafe-eval/.test(cspMeta), cspMeta ? cspMeta.slice(0, 110) + '…' : 'missing');
check('CSP does not allow unsafe-eval or remote scripts', !/unsafe-eval/.test(cspMeta) && !/script-src[^;]*https?:/.test(cspMeta), 'script-src self only');

// 4. No inline scripts; all script tags use src and no inline event handlers
const scriptTags = index.match(/<script\b[^>]*>/gi) || [];
const inlineScripts = scriptTags.filter(t => !/\bsrc=/.test(t));
check('No inline <script> blocks in index.html', inlineScripts.length === 0, `${scriptTags.length} external script tag(s)`);
const inlineHandlers = (index.match(/\son[a-z]+\s*=\s*["']/gi) || []).length;
check('No inline event handlers (onclick=…) in index.html', inlineHandlers === 0, `${inlineHandlers} found`);

// 5. External links opened in a new tab use rel="noopener"
const indexBlank = (index.match(/target="_blank"/g) || []).length;
const indexRel = (index.match(/rel="noopener noreferrer"/g) || []).length;
const appJs = read({ path: path.join(DIST, 'app.js') });
const appBlank = (appJs.match(/target="_blank"/g) || []).length;
const appRel = (appJs.match(/rel="noopener noreferrer"/g) || []).length;
check('All target="_blank" links carry rel="noopener noreferrer"', indexBlank <= indexRel && appBlank <= appRel, `index ${indexBlank}/${indexRel}, app.js ${appBlank}/${appRel}`);

// 6. No mixed content: no http:// resource loads in HTML/config/CSS (SVG xmlns namespaces like http://www.w3.org/2000/svg are not requests)
const httpSrc = [];
const HTTP_RES = [/url\(\s*['"]?\s*http:\/\//i, /@import\s+(?:url\()?\s*['"]?http:\/\//i, /\bsrc\s*=\s*["']http:\/\//i, /\bhref\s*=\s*["']http:\/\//i];
for (const rel of ['index.html', 'config.js', 'styles.css']) {
  const p = path.join(DIST, rel);
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  if (HTTP_RES.some(re => re.test(t))) httpSrc.push(rel);
}
check('No http:// resource URLs in static HTML/CSS/config', httpSrc.length === 0, httpSrc.length ? httpSrc.join(', ') : 'all https or relative');

// 7. Static config sanity
const cfgJs = fs.existsSync(path.join(DIST, 'config.js')) ? read({ path: path.join(DIST, 'config.js') }) : '';
check('config.js switches the site to static snapshot mode', /static:\s*true/.test(cfgJs) && /\.\/data\/snapshot\.json/.test(cfgJs), cfgJs.replace(/\s+/g, ' ').slice(0, 110));

// 8. Security headers file for Cloudflare Pages / Netlify
const headersPath = path.join(DIST, '_headers');
const hdr = fs.existsSync(headersPath) ? read({ path: headersPath }) : '';
const requiredHeaders = ['Content-Security-Policy', 'X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy: no-referrer', 'Permissions-Policy', 'Strict-Transport-Security', 'frame-ancestors \'none\''];
const missingHeaders = requiredHeaders.filter(h => !hdr.includes(h));
check('_headers file includes CSP, nosniff, frame deny, referrer, permissions, HSTS', missingHeaders.length === 0 && hdr.length > 0, missingHeaders.length ? 'missing: ' + missingHeaders.join(', ') : 'all present');

// 9. Snapshot integrity
let snap = null;
try { snap = JSON.parse(read({ path: path.join(DIST, 'data', 'snapshot.json') })); } catch { /* handled below */ }
check('data/snapshot.json parses and contains a catalogue', Boolean(snap && Array.isArray(snap.models) && snap.models.length > 100 && snap.meta && snap.meta.static === true), snap ? `${snap.models.length} models · ${snap.meta.counts.platforms} platforms · static=${snap.meta.static}` : 'missing/invalid');

// 10. Required files present
const requiredFiles = ['index.html', 'styles.css', 'app.js', 'charts.js', 'favicon.svg', 'config.js', 'data/snapshot.json', '_headers', 'robots.txt', '404.html', '.nojekyll'];
const missingFiles = requiredFiles.filter(f => !fs.existsSync(path.join(DIST, f)));
check('All required static files present', missingFiles.length === 0, missingFiles.length ? 'missing: ' + missingFiles.join(', ') : `${files.length} files · ${(files.reduce((s, f) => s + f.size, 0) / 1024).toFixed(0)} KB`);

// 11. No source maps / dotenv / config files accidentally copied
const unwanted = files.filter(f => /(^|\/)(\.env|jira\.config|.*\.bak|.*\.map|server\.mjs|.*\.cmd|snapshot\.json\.tmp)/i.test(f.rel) && f.rel !== 'data/snapshot.json');
check('No server code, backups, .env or source maps in dist/', unwanted.length === 0, unwanted.length ? unwanted.map(f => f.rel).join(', ') : 'clean');

// 12. Security.txt / disclosure contact (optional advisory, not a failure if absent — reported as info)
const hasSecTxt = files.some(f => f.rel === '.well-known/security.txt');

// Report
console.log('Model Radar — pre-deploy security check (' + DIST + ')');
for (const r of results) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  —  ' + r.detail : ''}`);
console.log(`\n${results.filter(r => r.ok).length}/${results.length} checks passed` + (hasSecTxt ? '' : ' · tip: add /.well-known/security.txt with a contact before a public launch'));
process.exit(failed ? 1 : 0);
