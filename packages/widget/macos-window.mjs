/**
 * Zero-dependency macOS Native Borderless Floating Shell (`NSPanel` + `WKWebView`)
 * plus graceful `osascript` / `sh` fallback when `swiftc` is unavailable.
 *
 * Completely isolated from Windows (`win32-window.mjs` / `win32-bridge.ps1` are untouched).
 * On macOS:
 *   1. First launch compiles `macos-widget.swift` locally once into `<profileDir>/pixel-office-widget-mac`
 *      (ad-hoc local binary -> zero Apple Gatekeeper notarization popups, native Apple Silicon & Intel, ~0.1s launch!).
 *   2. If Xcode CLT (`swiftc`) is absent, falls back cleanly to Chromium `--app` positioned via macOS `osascript`
 *      real screen visibleFrame + detached Unix parent-exit watchdog (zero orphan windows on crash!).
 */
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SWIFT_SRC = path.join(__dirname, 'macos-widget.swift');

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, opts, (err, stdout, stderr) => {
      resolve({ ok: !err, err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/**
 * Compile and cache `macos-widget.swift` once per source hash (~1.5s first time, ~1ms cached thereafter).
 * Returns absolute binary path on success, or `null` if `swiftc` is not installed.
 */
export async function ensureCompiledMacWidget(profileDir) {
  if (process.platform !== 'darwin') return null;
  if (!fs.existsSync(SWIFT_SRC)) return null;

  try {
    fs.mkdirSync(profileDir, { recursive: true });
    const srcText = fs.readFileSync(SWIFT_SRC, 'utf8');
    const hash = crypto.createHash('sha256').update(srcText).digest('hex').slice(0, 16);
    const binPath = path.join(profileDir, 'pixel-office-widget-mac');
    const hashPath = path.join(profileDir, 'pixel-office-widget-mac.sha256');

    if (fs.existsSync(binPath) && fs.existsSync(hashPath)) {
      const savedHash = fs.readFileSync(hashPath, 'utf8').trim();
      if (savedHash === hash) return binPath;
    }

    const probe = await execFileAsync('swiftc', ['--version'], { timeout: 5000 });
    if (!probe.ok) return null;

    const tmpBin = `${binPath}.tmp-${process.pid}`;
    const comp = await execFileAsync(
      'swiftc',
      ['-O', '-framework', 'Cocoa', '-framework', 'WebKit', SWIFT_SRC, '-o', tmpBin],
      { timeout: 45_000 }
    );
    if (!comp.ok || !fs.existsSync(tmpBin)) {
      try { fs.unlinkSync(tmpBin); } catch {}
      return null;
    }
    fs.chmodSync(tmpBin, 0o755);
    fs.renameSync(tmpBin, binPath);
    fs.writeFileSync(hashPath, hash, 'utf8');
    return binPath;
  } catch {
    return null;
  }
}

/**
 * Read exact logical screen work area on macOS using built-in `osascript` (JXA, zero deps).
 * Converts Cocoa bottom-left coordinates into Chromium top-left screen coordinates.
 */
export async function getMacWorkAreaDip() {
  if (process.platform !== 'darwin') return null;
  const jxa = [
    "ObjC.import('AppKit');",
    'var s = $.NSScreen.mainScreen;',
    'if (!s) { ""; } else {',
    '  var f = s.frame; var v = s.visibleFrame;',
    '  var top = Math.round(f.size.height - (v.origin.y + v.size.height));',
    '  [Math.round(v.origin.x), Math.max(0, top), Math.round(v.size.width), Math.round(v.size.height)].join(",");',
    '}',
  ].join(' ');
  const res = await execFileAsync('osascript', ['-l', 'JavaScript', '-e', jxa], { timeout: 3000 });
  if (!res.ok) return null;
  const nums = res.stdout.trim().split(',').map(Number);
  if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 300 && nums[3] > 200) {
    return { x: nums[0], y: nums[1], w: nums[2], h: nums[3] };
  }
  return null;
}

/**
 * Detached POSIX parent-exit watchdog for Chromium fallback on macOS/Linux.
 * Guarantees zero orphan browser windows even if Antigravity crashes or receives SIGKILL.
 */
export function spawnUnixParentWatchdog(parentPid, childPid) {
  if (process.platform === 'win32' || !parentPid || !childPid) return null;
  const script =
    'while kill -0 "$1" 2>/dev/null && kill -0 "$2" 2>/dev/null; do sleep 1; done; ' +
    'if ! kill -0 "$1" 2>/dev/null && kill -0 "$2" 2>/dev/null; then ' +
    'kill -TERM "$2" 2>/dev/null; sleep 0.4; kill -KILL "$2" 2>/dev/null; fi';
  try {
    const wd = spawn('/bin/sh', ['-c', script, '_', String(parentPid), String(childPid)], {
      detached: true,
      stdio: 'ignore',
    });
    wd.unref();
    return wd;
  } catch {
    return null;
  }
}

export class MacNativeWidgetShell {
  constructor() {
    this.proc = null;
    this.ready = false;
  }

  isOpen() {
    return Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null);
  }

  async launch({
    binaryPath,
    url,
    parentPid,
    pos = 'top-center',
    width = 450,
    height = 285,
    pinned = true,
    onExit = null,
  }) {
    this.stop();
    const safePos = pos === 'top-right' ? 'top-right' : 'top-center';
    const args = [
      '--url', url,
      '--parent-pid', String(parentPid || process.pid),
      '--pos', safePos,
      '--width', String(width),
      '--height', String(height),
      '--pinned', pinned ? '1' : '0',
    ];

    const proc = spawn(binaryPath, args, {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.proc = proc;

    let done = false;
    let readyTimer = null;
    const readyPromise = new Promise((resolve) => {
      const finish = (val) => {
        if (done) return;
        done = true;
        if (readyTimer) { clearTimeout(readyTimer); readyTimer = null; }
        resolve(val);
      };

      let buf = '';
      proc.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line.startsWith('READY:')) {
            this.ready = true;
            finish({ ok: true, hwnd: line.slice(6) || 'macos-native' });
          }
        }
      });

      proc.on('error', () => {
        if (this.proc === proc) {
          this.proc = null;
          this.ready = false;
        }
        finish({ ok: false, hwnd: null });
      });

      proc.on('exit', () => {
        if (this.proc === proc) {
          this.proc = null;
          this.ready = false;
        }
        finish({ ok: false, hwnd: null });
        if (typeof onExit === 'function') onExit(proc.pid);
      });

      readyTimer = setTimeout(() => finish({ ok: this.isOpen(), hwnd: this.isOpen() ? 'macos-native' : null }), 8000);
      if (typeof readyTimer.unref === 'function') readyTimer.unref();
    });

    return readyPromise;
  }

  send(cmd) {
    if (!this.proc || !this.proc.stdin || this.proc.stdin.destroyed) return false;
    try {
      this.proc.stdin.write(`${cmd}\n`);
      return true;
    } catch {
      return false;
    }
  }

  stop() {
    if (this.proc) {
      const p = this.proc;
      this.proc = null;
      this.ready = false;
      try { p.stdin?.write('quit\n'); } catch {}
      try { p.kill('SIGTERM'); } catch {}
    }
  }
}
