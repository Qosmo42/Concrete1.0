const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MIRROR = path.join(__dirname, 'mirror');

function walk(dir, out) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); }
  return out;
}

function main() {
  if (!fs.existsSync(MIRROR)) { console.log('mirror not created yet: ' + MIRROR); return; }
  const files = walk(MIRROR, []).filter(f => /\.(js|css)$/i.test(f));
  let ok = 0, gunzip = 0, htmlBad = 0, empty = 0, badgz = 0;
  for (const f of files) {
    let buf; try { buf = fs.readFileSync(f); } catch { continue; }
    if (buf.length === 0) { empty++; console.log('EMPTY  ' + f); continue; }
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      try { const p = zlib.gunzipSync(buf); fs.writeFileSync(f, p); gunzip++; console.log('GUNZIP ' + f + '  (' + buf.length + ' -> ' + p.length + ')'); }
      catch (e) { badgz++; console.log('BADGZ  ' + f + '  (' + e.message + ')'); }
      continue;
    }
    if (buf.slice(0, 16).toString('utf8').trimStart().startsWith('<')) { htmlBad++; console.log('HTML!  ' + f + '  <- wrapper/truncation, redownload'); continue; }
    ok++;
  }
  console.log('');
  console.log('summary: ok=' + ok + ', gunzipped=' + gunzip + ', html-broken=' + htmlBad + ', bad-gzip=' + badgz + ', empty=' + empty + ', total js/css=' + files.length);
  if (htmlBad || badgz || empty) console.log('There is junk. Redownload these files via a single browser link or from a phone, place them into engine/mirror/<host>/<path>, then rerun verify-local.js.');
  else console.log('Locally clean. If the site is still broken, missing files are the cause - watch 404 in the serve window and click start.bat.');
}

main();