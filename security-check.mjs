// Model Radar v4 — source-tree security guard (run before committing or deploying the server).
// Usage: node security-check.mjs
// Complements scripts/security-check.mjs (which scans the built static site in dist/).
// This is a lightweight review gate, not a substitute for dependency/container/external penetration testing.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

const files = ['server.mjs', 'public/index.html', 'public/app.js', 'public/charts.js', 'public/styles.css', 'scripts/export-static.mjs'];
const texts = new Map(files.filter(exists).map(f => [f, read(f)]));

const secretPatterns = [
  ['OpenRouter key', /sk-or-v1-[A-Za-z0-9_-]{24,}/],
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{24,}/],
  ['Google API key', /AIza[0-9A-Za-z_-]{35}/],
  ['Atlassian API token', /ATATT[A-Za-z0-9_=-]{20,}/],
  ['GitHub PAT (classic)', /ghp_[A-Za-z0-9]{30,}/],
  ['GitHub PAT (fine-grained)', /github_pat_[A-Za-z0-9_]{30,}/],
  ['AWS access key', /AKIA[0-9A-Z]{16}/],
  ['Slack token', /xox[baprs]-[A-Za-z0-9-]{10,}/],
  ['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

const results = [];
function check(name, fn) {
  try {
    const ok = fn();
    results.push({ name, ok: ok !== false, detail: ok === true ? '' : String(ok) });
  } catch (e) {
    results.push({ name, ok: false, detail: e.message });
  }
}

check('no hardcoded local key path', () => {
  const bad = texts.get('server.mjs').includes('test-kilo-openrouter');
  return bad ? 'hardcoded local key path found' : true;
});

check('no key files or .env present', () => {
  for (const f of ['openrouter.key', '.env']) if (exists(f)) return f + ' exists (keep it out of git/deploy)';
  return true;
});

check('.gitignore excludes keys/env, data and dist', () => {
  const g = read('.gitignore');
  const missing = ['openrouter.key', '.env', 'data/', 'dist/'].filter(s => !g.includes(s));
  return missing.length ? 'missing: ' + missing.join(', ') : true;
});

check('no API keys or tokens in client/source files', () => {
  for (const [f, t] of texts) {
    for (const [label, re] of secretPatterns) if (re.test(t)) return label + ' pattern in ' + f;
  }
  return true;
});

check('AI assistant fully removed (no ai.js, /api/ai endpoint, key handling or AI links)', () => {
  if (exists('public/ai.js')) return 'public/ai.js still exists';
  const all = [...texts.entries()].map(([f, t]) => [f, t]).concat([[ 'public/index.html', texts.get('public/index.html') || '' ]]);
  for (const [f, t] of all) {
    for (const needle of ['/api/ai', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'AI_RATE_MAX', 'AI_MODEL', "import('./ai.js')", 'ai.js']) {
      if (t.includes(needle)) return needle + ' still referenced in ' + f;
    }
  }
  const exp = texts.get('scripts/export-static.mjs') || '';
  if (/ai\.js/.test(exp)) return 'export-static.mjs references ai.js';
  return true;
});

check('no eval / new Function / document.write / insertAdjacentHTML in client code', () => {
  for (const f of ['public/app.js', 'public/charts.js']) {
    const t = texts.get(f) || '';
    for (const re of [/\beval\s*\(/, /new\s+Function\s*\(/, /document\.write\s*\(/, /insertAdjacentHTML\s*\(/]) {
      if (re.test(t)) return f + ' contains ' + re;
    }
  }
  return true;
});

check('all script tags in index.html are local (no remote scripts, no inline scripts)', () => {
  const t = texts.get('public/index.html') || '';
  const srcs = [...t.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m => m[1]);
  if (srcs.some(s => /^(https?:)?\/\//i.test(s))) return 'remote script: ' + srcs.join(', ');
  const inline = [...t.matchAll(/<script\b[^>]*>/gi)].filter(m => !/\bsrc=/.test(m[0]));
  return inline.length ? 'inline <script> block found' : true;
});

check('CSP present in index.html meta and server headers', () => {
  const idx = texts.get('public/index.html') || '';
  const srv = texts.get('server.mjs') || '';
  for (const needle of ["default-src 'self'", "object-src 'none'", "script-src 'self'", 'Content-Security-Policy']) {
    if (!idx.includes(needle)) return 'index.html missing: ' + needle;
  }
  if (/unsafe-eval/.test(idx)) return 'index.html CSP allows unsafe-eval';
  for (const needle of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Cross-Origin-Opener-Policy']) {
    if (!srv.includes(needle)) return 'server.mjs missing: ' + needle;
  }
  return true;
});

check('rate limiting, refresh cooldown and same-origin guard present', () => {
  const t = texts.get('server.mjs');
  for (const needle of ['REFRESH_RATE_MAX', 'REFRESH_COOLDOWN_MS', 'isSameOrigin', 'ALLOWED_HOSTS', 'Retry-After', 'rateLimit(']) {
    if (!t.includes(needle)) return 'missing: ' + needle;
  }
  return true;
});

check('no wildcard CORS headers', () => {
  const t = texts.get('server.mjs') || '';
  if (/Access-Control-Allow-Origin/i.test(t)) return 'Access-Control-Allow-Origin present in server.mjs';
  return true;
});

check('no runtime dependencies (no dependency tree to audit)', () => {
  const pkg = JSON.parse(read('package.json'));
  const deps = Object.keys(pkg.dependencies || {}).length + Object.keys(pkg.devDependencies || {}).length;
  return deps === 0 ? true : deps + ' dependencies declared';
});

check('endpoint security tests and static build/preview tools present', () =>
  exists('security-test.mjs') && exists('scripts/export-static.mjs') && exists('scripts/security-check.mjs') && exists('scripts/preview-static.mjs'));

let failed = 0;
for (const r of results) {
  if (r.ok) console.log('PASS  ' + r.name);
  else { failed++; console.log('FAIL  ' + r.name + (r.detail ? ' - ' + r.detail : '')); }
}
console.log('\n' + (results.length - failed) + '/' + results.length + ' source security checks passed.');
process.exit(failed ? 1 : 0);
