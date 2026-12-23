const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const HOSTS = 'C:\\Windows\\System32\\drivers\\etc\\hosts';
const DOMAINS_FILE = path.join(ROOT, 'mirror-domains.txt');
const MARK_OPEN = '# >>> cdn-mirror-tool';
const MARK_CLOSE = '# <<< cdn-mirror-tool';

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

function isLoopback(addr) {
  const a = (addr || '').toLowerCase();
  return /^127\./.test(a) || a === 'localhost' || a === '::1' || a === '[::1]';
}

// host from a hosts line, if the line is about one of our domains
function ourHostInLine(line, domains) {
  const t = line.trim();
  if (!t || t.startsWith('#')) return null;
  const parts = t.split(/[\s\t]+/);
  const host = (parts[1] || '').toLowerCase();
  if (domains.has(host)) return { addr: parts[0], host };
  return null;
}

function detectMode(lines, domains) {
  const hasMarker = lines.some(l => l.includes(MARK_OPEN));
  if (hasMarker) return 'mirror';
  for (const l of lines) {
    const e = ourHostInLine(l, domains);
    if (e && isLoopback(e.addr)) return 'mirror';
  }
  return 'live';
}

function buildMirrorBlock(domains) {
  return [...domains].map(h => '127.0.0.1 ' + h);
}

function stripOurStuff(lines, domains) {
  const out = [];
  let inBlock = false;
  for (const l of lines) {
    const t = l.trim();
    if (t.includes(MARK_OPEN)) { inBlock = true; continue; }
    if (t.includes(MARK_CLOSE)) { inBlock = false; continue; }
    if (inBlock) continue;
    if (ourHostInLine(l, domains)) continue;
    out.push(l);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out;
}

function writeHosts(text) {
  try { fs.writeFileSync(HOSTS, text); }
  catch (e) { console.error('cannot write hosts (' + e.code + '). needs an administrator run.'); process.exit(1); }
}

function main() {
  const domains = readDomains();
  if (!domains.size) { console.error('mirror-domains.txt is empty, nothing to swap or revert by the list.'); process.exit(1); }

  let lines = [];
  try { lines = fs.readFileSync(HOSTS, 'utf8').split(/\r?\n/); }
  catch (e) { console.error('cannot read hosts: ' + e.message); process.exit(1); }

  const arg = (process.argv[2] || '').toLowerCase();
  const cur = detectMode(lines, domains);
  const target = (arg === 'mirror' || arg === 'live') ? arg : (cur === 'mirror' ? 'live' : 'mirror');

  const base = stripOurStuff(lines, domains);

  if (target === 'mirror') {
    const block = buildMirrorBlock(domains);
    const out = base.concat('', MARK_OPEN + ' (mirror)', ...block, MARK_CLOSE).join('\r\n') + '\r\n';
    writeHosts(out);
    console.log('was: ' + cur + '  ->  now: mirror');
    console.log('swapping hosts:');
    for (const l of block) console.log('  ' + l);
  } else {
    const out = base.join('\r\n') + '\r\n';
    writeHosts(out);
    console.log('was: ' + cur + '  ->  now: live (our domain lines removed)');
    console.log('site hosts now go through real DNS.');
  }
}

main();