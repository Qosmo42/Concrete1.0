const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const MIRROR = path.join(__dirname, 'mirror');
const DOMAINS_FILE = path.join(ROOT, 'mirror-domains.txt');
const MISSING = path.join(__dirname, 'missing-urls.txt');
const GHOSTS = path.join(__dirname, 'ghosts.txt');

function readArg(name, fallback) {
  const hit = process.argv.find(a => a.startsWith('--' + name + '='));
  if (!hit) return fallback;
  return hit.split('=')[1];
}

const DAYS = Number(readArg('days', 30)) || 30;
const APPLY = process.argv.includes('--apply');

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

function hostOfUrl(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

function isFileUrl(url) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean).pop() || '';
    return seg.includes('.') && !u.pathname.endsWith('/');
  } catch { return false; }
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

function pruneList(file, domains) {
  if (!fs.existsSync(file)) return { before: 0, after: 0, removed: 0 };
  const old = readUrlList(file);
  const keep = old.filter(u => {
    if (!domains.size) return true;
    const h = hostOfUrl(u);
    return h && domains.has(h);
  });
  writeUrlList(file, keep);
  return { before: old.length, after: keep.length, removed: old.length - keep.length };
}

function walkFiles(dir, relBase, out) {
  out = out || [];
  relBase = relBase || '';
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }

  for (const e of ents) {
    const full = path.join(dir, e.name);
    const rel = relBase ? path.join(relBase, e.name) : e.name;
    if (e.isDirectory()) walkFiles(full, rel, out);
    else if (e.isFile()) {
      const host = rel.split(path.sep)[0].toLowerCase();
      out.push({ file: full, rel, host });
    }
  }
  return out;
}

function removeEmptyDirs(dir) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }

  for (const e of ents) {
    if (e.isDirectory()) removeEmptyDirs(path.join(dir, e.name));
  }

  if (dir === MIRROR) return;
  try {
    const left = fs.readdirSync(dir);
    if (!left.length) fs.rmdirSync(dir);
  } catch {}
}

function unlinkFile(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    try {
      fs.rmSync(file, { force: true });
      return true;
    } catch {
      return false;
    }
  }
}

function isGzip(buf) {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function looksHtmlWrapper(buf) {
  const head = buf.slice(0, 32).toString('utf8').trimStart();
  return head.startsWith('<');
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(2) + ' MB';
}

function main() {
  if (!fs.existsSync(MIRROR)) {
    console.log('mirror not created yet: ' + MIRROR);
    return;
  }

  const domains = readDomains();
  const now = Date.now();
  const cutoff = now - DAYS * 24 * 60 * 60 * 1000;

  let deletedJunk = 0;
  let deletedHost = 0;
  let deletedOld = 0;
  let deletedCorrupt = 0;
  let repairedGzip = 0;
  let failedGzip = 0;
  let deletedBytes = 0;
  let keptActive = 0;

  const files = walkFiles(MIRROR);

  for (const item of files) {
    let st;
    try { st = fs.statSync(item.file); } catch { continue; }
    if (!st.isFile()) continue;

    const name = path.basename(item.file).toLowerCase();
    let deleteNow = false;
    let reason = '';

    if (name.endsWith('.part') || st.size === 0) {
      deleteNow = true;
      reason = 'junk';
    } else if (domains.size && !domains.has(item.host)) {
      deleteNow = true;
      reason = 'host-not-configured';
    } else {
      let buf = null;
      if (/\.(js|css)$/i.test(name)) {
        try { buf = fs.readFileSync(item.file); } catch {}
      }

      if (buf && isGzip(buf)) {
        if (APPLY) {
          try {
            const plain = zlib.gunzipSync(buf);
            fs.writeFileSync(item.file, plain);
            repairedGzip++;
            continue;
          } catch {
            deleteNow = true;
            reason = 'bad-gzip';
          }
        } else {
          continue;
        }
      } else if (buf && looksHtmlWrapper(buf) && /\.(js|css)$/i.test(name)) {
        deleteNow = true;
        reason = 'corrupt-html-wrapper';
      }

      if (!deleteNow) {
        const lastUsed = st.atimeMs || st.mtimeMs || now;
        if (lastUsed < cutoff) {
          deleteNow = true;
          reason = 'old-unused';
        }
      }
    }

    if (!deleteNow) {
      keptActive++;
      continue;
    }

    if (reason === 'junk') deletedJunk++;
    else if (reason === 'host-not-configured') deletedHost++;
    else if (reason === 'old-unused') deletedOld++;
    else deletedCorrupt++;

    deletedBytes += st.size;

    if (APPLY) {
      if (!unlinkFile(item.file)) {
        console.error('could not delete: ' + item.file);
      }
    } else {
      console.log('would delete [' + reason + '] ' + item.rel);
    }
  }

  if (APPLY) {
    removeEmptyDirs(MIRROR);
  }

  const missingPrune = pruneList(MISSING, domains);
  const ghostPrune = pruneList(GHOSTS, domains);

  const totalDeleted = deletedJunk + deletedHost + deletedOld + deletedCorrupt;

  console.log('');
  console.log('mode: ' + (APPLY ? 'applied' : 'dry run, nothing deleted'));
  console.log('staleness threshold: ' + DAYS + ' days without access through the mirror');
  console.log('');
  console.log('deleted total: ' + totalDeleted + ' files, ' + formatBytes(deletedBytes));
  console.log('  junk .part/empty: ' + deletedJunk);
  console.log('  hosts outside mirror-domains.txt: ' + deletedHost);
  console.log('  old unused: ' + deletedOld);
  console.log('  broken js/css: ' + deletedCorrupt);
  console.log('  gunzipped: ' + repairedGzip);
  console.log('  bad gzip deleted: ' + failedGzip);
  console.log('  kept active files: ' + keptActive);
  console.log('');
  console.log('missing-urls.txt: was ' + missingPrune.before + ', now ' + missingPrune.after + ', removed ' + missingPrune.removed);
  console.log('ghosts.txt: was ' + ghostPrune.before + ', now ' + ghostPrune.after + ', removed ' + ghostPrune.removed);
  console.log('');
  console.log('If needed lazy files were deleted, they come back via 404 in the serve window and start.bat.');
}

main();