// Preview the built static site locally on http://127.0.0.1:8795/ with the same security headers as production.
// Usage: node scripts/preview-static.mjs [--port 8795] [--dir dist]
// This is a local preview utility only — production hosting is GitHub Pages / Cloudflare Pages / Netlify / any static host.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const PORT = Number(process.env.PREVIEW_PORT || arg('port', 8795));
const DIR = path.resolve(arg('dir', path.join(ROOT, 'dist')));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

if (!fs.existsSync(path.join(DIR, 'index.html'))) { console.error('dist/index.html not found — run node scripts/export-static.mjs first.'); process.exit(1); }

const server = http.createServer((req, res) => {
  const host = String(req.headers.host || '');
  if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(host)) { res.writeHead(403); return res.end('Forbidden host'); }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400); return res.end('Bad request'); }
  if (pathname === '/') pathname = '/index.html';
  const file = path.normalize(path.join(DIR, pathname));
  if (!file.startsWith(DIR + path.sep) && file !== DIR) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    const h = { ...HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': pathname.startsWith('/data/') ? 'no-store' : 'no-cache' };
    res.writeHead(200, h);
    res.end(buf);
  });
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('Static preview: http://127.0.0.1:' + PORT + '/  (serving ' + DIR + ')');
  console.log('Equivalent production headers are applied (CSP, nosniff, frame deny, referrer, permissions).');
});
