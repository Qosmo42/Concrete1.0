const https = require('https');
const fs = require('fs');
const path = require('path');

const MIRROR = path.join(__dirname, 'mirror');
const CERT = path.join(__dirname, 'cert.pem');
const KEY = path.join(__dirname, 'key.pem');
const MISSING = path.join(__dirname, 'missing-urls.txt');

const MIME = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.apng': 'image/apng',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.json': 'application/json',
  '.map': 'application/json',
  '.html': 'text/html',
  '.txt': 'text/plain'
};

function isFileUrl(url) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean).pop() || '';
    return seg.includes('.') && !u.pathname.endsWith('/');
  } catch { return false; }
}

function noteMissing(rawUrl) {
  try {
    const norm = rawUrl.split('#')[0].trim();
    if (!norm.startsWith('https://') || !isFileUrl(norm)) return;
    let body = [];
    try {
      body = fs.readFileSync(MISSING, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    } catch {}
    if (!body.includes(norm)) body.push(norm);
    fs.writeFileSync(MISSING, body.join('\n') + '\n');
  } catch {}
}

function touchAccess(file) {
  try {
    const now = new Date();
    fs.utimesSync(file, now, now);
  } catch {}
}

function serve() {
  const server = https.createServer({
    key: fs.readFileSync(KEY),
    cert: fs.readFileSync(CERT)
  }, (req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    const u = new URL(req.url, 'https://' + host);
    const file = path.join(MIRROR, host, decodeURIComponent(u.pathname));
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const full = 'https://' + host + u.pathname + u.search;
      console.log('404 ' + full);
      noteMissing(full);
      res.statusCode = 404;
      return res.end('not found: ' + u.pathname);
    }
    touchAccess(file);
    const isCombo = u.search.startsWith('??'); // combo requests like /path??a,b,c on some CDNs
    const mime = isCombo
      ? (u.search.includes('.css') ? 'text/css' : 'text/javascript')
      : (MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Content-Type', mime);
    res.end(fs.readFileSync(file));
  });
  server.on('error', e => {
    if (e.code === 'EADDRINUSE') {
      console.log('port 443 already in use - serve is running in another window, this instance exits.');
      process.exit(0);
    }
    console.error('serve error: ' + e.message);
    process.exit(1);
  });
  server.listen(443, () => {
    console.log('cdn-mirror serve on https://127.0.0.1:443');
    console.log('keep this window open, it shows 404s and file accesses.');
  });
}

if (process.argv[2] === 'serve') serve();
else console.log('usage: node mirror.js serve');