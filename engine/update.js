const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SITE_FILE = path.join(ROOT, 'site.txt');
const DOMAINS_FILE = path.join(ROOT, 'mirror-domains.txt');
const MIRROR = path.join(__dirname, 'mirror');
const MISSING = path.join(__dirname, 'missing-urls.txt');
const GHOSTS = path.join(__dirname, 'ghosts.txt');
const CURL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe');
const AGENT = new https.Agent({ keepAlive: false });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// DoH providers for node resolution. Add yours if needed, format: name -> URL builder.
const DOH_PROVIDERS = ['google', 'cloudflare'];
const DOH_URLS = {
  google: host => 'https://dns.google/resolve?name=' + host + '&type=A',
  cloudflare: host => 'https://cloudflare-dns.com/dns-query?name=' + host + '&type=A',
  yandex: host => 'https://dns.yandex.com/resolve?name=' + host + '&type=A'
};

const SKIP_PARSE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.apng', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm', '.wav', '.mp3']);

function readSite() {
  try {
    const s = fs.readFileSync(SITE_FILE, 'utf8').trim();
    if (/^https?:\/\//.test(s)) return s.replace(/\/+$/, '') + '/';
  } catch {}
  return '';
}
function readDomains() {
  const set = new Set();
  try {
    for (const l of fs.readFileSync(DOMAINS_FILE, 'utf8').split(/\r?\n/)) {
      const t = l.trim();
      if (!t || t.startsWith('#')) continue;
      set.add(t.toLowerCase());
    }
  } catch {}
  return set;
}
function readUrlList(file) {
  const out = [];
  const seen = new Set();
  try {
    for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const t = l.trim();
      if (!t || t.startsWith('#')) continue;
      if (!/^https:\/\//.test(t)) continue;
      if (!isFileUrl(t)) continue;
      if (seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
  } catch {}
  return out;
}
function writeUrlList(file, urls) {
  const uniq = [...new Set(urls)];
  fs.writeFileSync(file, uniq.length ? uniq.join('\n') + '\n' : '');
}

function isFileUrl(url) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean).pop() || '';
    return seg.includes('.') && !u.pathname.endsWith('/');
  } catch { return false; }
}
function hostOf(url) { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } }
function extOf(url) { try { return path.extname(new URL(url).pathname).toLowerCase(); } catch { return ''; } }
function localFile(url) { const u = new URL(url); return path.join(MIRROR, u.hostname, u.pathname); }

function extractUrls(text) {
  const re = /https:\/\/[a-z0-9.-]+\/[^"' )?#\s,;\\<>]+/gi;
  return [...new Set((text.match(re) || []))];
}

function jsonGet(url) {
  return new Promise((resolve, reject) => {
    const r = https.get(url, { headers: { accept: 'application/dns-json' }, agent: AGENT }, res => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('doh HTTP ' + res.statusCode)); }
      const c = []; res.on('data', x => c.push(x)); res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(c).toString('utf8'))); } catch (e) { reject(e); } }); res.on('error', reject);
    });
    r.setTimeout(8000, () => r.destroy(new Error('doh timeout')));
    r.on('error', reject);
  });
}
function dohRows(host, provider) {
  const build = DOH_URLS[provider];
  if (!build) return Promise.resolve([]);
  return jsonGet(build(host)).then(j => (j.Answer || []).filter(a => a.type === 1).map(a => a.data)).catch(() => []);
}
async function getIps(host) {
  const lists = await Promise.all(DOH_PROVIDERS.map(p => dohRows(host, p)));
  const seen = new Set(); const out = [];
  for (const list of lists) for (const ip of list) {
    if (/^\d+\.\d+\.\d+\.\d+$/.test(ip) && !/^127\./.test(ip) && !seen.has(ip)) { seen.add(ip); out.push(ip); }
  }
  return out;
}

function runCurl(args) {
  return new Promise(res => {
    const p = spawn(CURL, args, { windowsHide: true });
    let se = '';
    p.stderr.on('data', d => se += d);
    p.on('close', code => res({ code, stderr: se.trim() }));
    p.on('error', e => res({ code: -1, stderr: e.message }));
  });
}

async function curlFetch(url, dest) {
  const u = new URL(url);
  const host = u.hostname;
  const ips = await getIps(host);
  const attempts = ips.length ? ips : [null];
  const tmp = dest ? dest + '.part' : path.join(os.tmpdir(), 'qm-' + Date.now() + '-' + Math.random().toString(36).slice(2));
  let saw404 = false, sawOther = false, lastCode = 0, lastErr = '';

  for (const ip of attempts) {
    const args = ['-sS', '-f', '-L', '--connect-timeout', '15', '--max-time', '240', '--retry', '2', '--retry-delay', '1', '-o', tmp];
    if (ip) args.push('--resolve', host + ':443:' + ip);
    if (dest) args.push('--create-dirs');
    args.push(url);
    const { code, stderr } = await runCurl(args);
    if (code === 0) {
      let size = 0;
      try { size = fs.statSync(tmp).size; } catch {}
      if (size === 0) { try { fs.unlinkSync(tmp); } catch {} sawOther = true; lastCode = code; lastErr = 'empty body'; continue; }
      if (dest) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        try { fs.unlinkSync(dest); } catch {}
        fs.renameSync(tmp, dest);
        return { ok: true, size, ip };
      }
      const text = fs.readFileSync(tmp, 'utf8');
      try { fs.unlinkSync(tmp); } catch {}
      return { ok: true, text, ip };
    }
    try { fs.unlinkSync(tmp); } catch {}
    if (code === 22) saw404 = true; else sawOther = true;
    lastCode = code; lastErr = stderr || ('exit ' + code);
    await sleep(300);
  }

  if (saw404 && !sawOther) return { ok: false, http404: true, reason: 'HTTP 404 on all nodes' };
  return { ok: false, reason: 'curl exit ' + lastCode + ' ' + lastErr };
}

function onDiskComplete(url) {
  try {
    const f = localFile(url);
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return false;
    const st = fs.statSync(f);
    if (st.size === 0) return false;
    const h = fs.readFileSync(f).slice(0, 2);
    if (h[0] === 0x1f && h[1] === 0x8b) return false;
    return true;
  } catch { return false; }
}

async function main() {
  const site = readSite();
  const domains = readDomains();
  if (!site) { console.error('site.txt is empty or holds no URL. Fill in https://... of the site.'); process.exit(1); }
  if (!domains.size) { console.error('mirror-domains.txt is empty. Fill in the exact CDN subdomains of the site (not the API domain).'); process.exit(1); }

  const ghost = new Set(readUrlList(GHOSTS));
  const origMissing = readUrlList(MISSING);

  console.log('site: ' + site);
  console.log('swap domains: ' + [...domains].join(', '));
  console.log('ghosts (skipped silently): ' + ghost.size + ', missing on input: ' + origMissing.length);
  console.log('');

  const downloaded = new Set();
  const failNet = new Set();
  const newGhost = new Set();
  const seenHosts = new Set();
  const visited = new Set();
  const queue = [];

  function pushResource(url) {
    if (!isFileUrl(url)) return;
    const h = hostOf(url);
    if (!domains.has(h)) return;
    if (ghost.has(url) || newGhost.has(url)) return;
    if (visited.has(url)) return;
    visited.add(url);
    seenHosts.add(h);
    queue.push({ url, parseOnly: false });
  }

  visited.add(site);
  queue.push({ url: site, parseOnly: true });
  for (const u of origMissing) {
    if (isFileUrl(u) && domains.has(hostOf(u))) {
      if (ghost.has(u)) continue;
      if (visited.has(u)) continue;
      visited.add(u); seenHosts.add(hostOf(u));
      queue.push({ url: u, parseOnly: false });
    }
  }

  let processed = 0;
  while (queue.length) {
    const item = queue.shift();
    processed++;

    if (item.parseOnly) {
      const r = await curlFetch(item.url, null);
      if (!r.ok) { console.log('html fail: ' + r.reason + ' (starting from missing only)'); continue; }
      console.log('html ok (' + r.text.length + ' chars)' + (r.ip ? ' [ip ' + r.ip + ']' : ''));
      for (const u of extractUrls(r.text)) pushResource(u);
      continue;
    }

    const url = item.url;
    if (onDiskComplete(url)) { downloaded.add(url); console.log('have ' + url); continue; }

    const r = await curlFetch(url, localFile(url));
    if (r.ok) {
      downloaded.add(url);
      console.log('ok ' + url + ' (' + r.size + ' bytes)' + (r.ip ? ' [ip ' + r.ip + ']' : ''));
      const ext = extOf(url);
      if (!SKIP_PARSE.has(ext)) {
        let text = '';
        try { text = fs.readFileSync(localFile(url), 'utf8'); } catch {}
        for (const u of extractUrls(text)) pushResource(u);
      }
    } else if (r.http404) {
      newGhost.add(url);
      console.log('ghost+ ' + url + ' (404 on all nodes, will not retry)');
    } else {
      failNet.add(url);
      console.log('fail ' + url + ' -> ' + r.reason);
    }
    await sleep(80);
  }

  if (newGhost.size) {
    const g = new Set([...readUrlList(GHOSTS), ...newGhost]);
    writeUrlList(GHOSTS, [...g]);
  }

  const keepMissing = [...new Set([...origMissing, ...failNet])]
    .filter(u => !downloaded.has(u) && !ghost.has(u) && !newGhost.has(u));
  writeUrlList(MISSING, keepMissing);

  console.log('');
  console.log('summary: processed ' + processed + ', downloaded ' + downloaded.size + ', ghost+' + newGhost.size + ', network fails ' + failNet.size);
  console.log('hosts in mirror: ' + [...seenHosts].join(', '));
  console.log('missing for next run: ' + keepMissing.length + (keepMissing.length ? ' (lazy-layer pickup)' : ' (empty, graph closed)'));
  if (failNet.size) console.log('some fails are transient network errors or node rotation, they retry next run, these are not ghosts.');
}

main().catch(e => { console.error(e); process.exit(1); });