const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const APP_FILE = path.join(ROOT, 'app.txt');

function readConfig() {
  let raw = '';
  try { raw = fs.readFileSync(APP_FILE, 'utf8'); } catch { return null; }

  const lines = raw
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'));

  if (!lines.length) return null;
  return {
    target: lines[0],
    processName: lines[1] || ''
  };
}

function psSingle(s) {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

function resolveLnk(lnk) {
  try {
    const cmd =
      '$sh = New-Object -ComObject WScript.Shell; ' +
      '$s = $sh.CreateShortcut(' + psSingle(lnk) + '); ' +
      'Write-Output $s.TargetPath';
    const encoded = Buffer.from(cmd, 'utf16le').toString('base64');
    const out = execSync('powershell -NoProfile -EncodedCommand ' + encoded, {
      windowsHide: true,
      maxBuffer: 1024 * 1024 * 5
    }).toString().trim();
    return out || '';
  } catch {
    return '';
  }
}

function looksLikeUrl(s) {
  return /^(https?:|mailto:|tel:|steam:|discord:|tg:|itms:|ms-appx:|ms-settings:|shell:)/i.test(s);
}

function parseTarget(raw) {
  raw = String(raw || '').trim();
  if (!raw) return null;

  if (/^"/.test(raw)) {
    const m = raw.match(/^"([^"]+)"\s*(.*)$/);
    if (m) {
      return {
        exe: m[1],
        args: m[2] ? m[2].split(/\s+/).filter(Boolean).map(stripQuotes) : []
      };
    }
  }

  const parts = raw.match(/(?:[^\s"]+|"[^"]*")+/g) || [raw];
  const first = stripQuotes(parts[0]);
  const rest = parts.slice(1).map(stripQuotes);

  if (first && fs.existsSync(first)) {
    return { exe: first, args: rest };
  }

  return { exe: raw, args: [] };
}

function stripQuotes(s) {
  return String(s).replace(/^"|"$/g, '');
}

function processNameFor(targetInfo, explicit) {
  if (explicit) return String(explicit).trim().toLowerCase();
  if (targetInfo && targetInfo.exe && fs.existsSync(targetInfo.exe)) {
    return path.basename(targetInfo.exe).toLowerCase();
  }
  return '';
}

function isRunning(processName) {
  if (!processName) return false;
  try {
    const out = execSync('tasklist /fo csv /nh', {
      windowsHide: true,
      maxBuffer: 1024 * 1024 * 20
    }).toString();

    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^"([^"]+)"/);
      if (m && m[1].toLowerCase() === processName) return true;
    }
  } catch {}
  return false;
}

function launchUrl(url) {
  const child = spawn('cmd.exe', [
    '/d',
    '/s',
    '/c',
    'start "" "' + String(url).replace(/"/g, '\\"') + '"'
  ], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  });
  child.unref();
}

function launchExe(exe, args, cwd) {
  const child = spawn(exe, args || [], {
    detached: true,
    stdio: 'ignore',
    cwd: cwd || path.dirname(exe),
    windowsHide: false
  });
  child.unref();
}

function main() {
  const cfg = readConfig();
  if (!cfg) {
    console.log('app.txt is empty or comment-only, not opening the app.');
    return;
  }

  let target = cfg.target;
  const explicitProcess = cfg.processName;

  if (looksLikeUrl(target)) {
    const proc = explicitProcess ? explicitProcess.toLowerCase() : '';
    if (proc && isRunning(proc)) {
      console.log('app already running: process ' + proc);
      return;
    }
    console.log('opening URL/protocol: ' + target);
    launchUrl(target);
    return;
  }

  if (/\.lnk$/i.test(target)) {
    const resolved = resolveLnk(target);
    if (!resolved) {
      console.error('could not resolve shortcut: ' + target);
      process.exit(1);
    }
    console.log('shortcut resolved to: ' + resolved);
    target = resolved;
  }

  const parsed = parseTarget(target);
  if (!parsed) {
    console.error('app.txt target is empty after parsing.');
    process.exit(1);
  }

  if (!parsed.exe || !fs.existsSync(parsed.exe)) {
    console.error('executable not found: ' + parsed.exe);
    console.error('in app.txt give a full path to .exe, .lnk, URL or add a second line with the process name.');
    process.exit(1);
  }

  const proc = processNameFor(parsed, explicitProcess);
  if (proc && isRunning(proc)) {
    console.log('app already running: process ' + proc);
    return;
  }

  console.log('launching app: ' + parsed.exe);
  launchExe(parsed.exe, parsed.args, path.dirname(parsed.exe));
}

main();