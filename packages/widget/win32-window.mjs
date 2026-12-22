/**
 * Zero-dependency Windows Win32 Native Borderless Rounded ToolWindow Bridge launcher.
 * Pre-warms `win32-bridge.ps1` BEFORE Chrome spawns so we know the exact DIP work area
 * for `--window-position` (ZERO jump from top-left!) and immediately crop Chrome's frame!
 */
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_PS1 = path.join(__dirname, 'win32-bridge.ps1');

export function killProcessTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    try {
      execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
    } catch {}
  } else {
    try { process.kill(pid, 'SIGTERM'); } catch {}
  }
}

export class Win32WidgetBridge {
  constructor() {
    this.proc = null;
    this.ready = false;
    this.hwnd = null;
    this.realPid = 0;
    this._readyPromise = null;
    this._stopping = false;
  }

  isAlive() {
    return Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null);
  }

  /**
   * Phase 1: Pre-warm the Win32 C# bridge BEFORE spawning Chrome.
   * Resolves with `{ ok, workArea: { x, y, w, h } }` in logical DIPs (~250ms).
   */
  prepare({
    parentPid,
    titleNeedle = 'Pixel Office Mini',
    pos = 'top-center',
    width = 450,
    height = 285,
    pinned = true,
    onExit = null,
  }) {
    if (process.platform !== 'win32') {
      this._readyPromise = Promise.resolve({ ok: false, hwnd: null, realPid: 0 });
      return Promise.resolve({ ok: false, workArea: null });
    }
    this.stop();
    this._stopping = false;

    const safePos = pos === 'top-center' ? 'top-center' : 'top-right';
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-WindowStyle', 'Hidden',
      '-File', BRIDGE_PS1,
      '-ParentPid', String(parentPid || 0),
      '-ChildPid', '0',
      '-TitleNeedle', titleNeedle,
      '-Pos', safePos,
      '-Width', String(width),
      '-Height', String(height),
      '-Pinned', pinned ? '1' : '0',
    ];

    let resolveWarm;
    let resolveReady;
    const warmPromise = new Promise((r) => { resolveWarm = r; });
    this._readyPromise = new Promise((r) => { resolveReady = r; });

    let warmDone = false;
    let readyDone = false;
    let warmTimer = null;
    let readyTimer = null;
    const finishWarm = (val) => {
      if (!warmDone) {
        warmDone = true;
        if (warmTimer) { clearTimeout(warmTimer); warmTimer = null; }
        resolveWarm(val);
      }
    };
    const finishReady = (val) => {
      if (!readyDone) {
        readyDone = true;
        if (readyTimer) { clearTimeout(readyTimer); readyTimer = null; }
        resolveReady(val);
      }
    };

    const proc = spawn('powershell.exe', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = proc;

    let stderrBuf = '';
    proc.stderr?.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      if (stderrBuf.length > 4096) stderrBuf = stderrBuf.slice(-4096);
    });

    let buf = '';
    proc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith('WARM:')) {
          const nums = line.slice(5).split(',').map(Number);
          const workArea = nums.length === 4 && nums.every(Number.isFinite)
            ? { x: nums[0], y: nums[1], w: nums[2], h: nums[3] }
            : null;
          finishWarm({ ok: true, workArea });
        } else if (line.startsWith('READY:')) {
          const parts = line.split(':');
          this.hwnd = parts[1];
          this.realPid = Number(parts[3] || 0) || 0;
          this.ready = true;
          finishReady({ ok: true, hwnd: this.hwnd, realPid: this.realPid });
        } else if (line === 'NOT_FOUND') {
          console.error('[PixelOffice][win32-bridge] widget window not found before timeout');
          finishReady({ ok: false, hwnd: null, realPid: 0 });
        }
      }
    });

    proc.on('exit', (code) => {
      const wasReady = this.ready;
      const exitedRealPid = this.realPid;
      const wasStopping = this._stopping;
      if (stderrBuf.trim()) {
        console.error(`[PixelOffice][win32-bridge] stderr (exit ${code}):`, stderrBuf.trim());
      }
      if (this.proc === proc) {
        this.proc = null;
        this.ready = false;
        this.hwnd = null;
        this.realPid = 0;
      }
      finishWarm({ ok: false, workArea: null });
      finishReady({ ok: false, hwnd: null, realPid: 0 });
      if (wasReady && !wasStopping && typeof onExit === 'function') {
        try { onExit(exitedRealPid); } catch {}
      }
    });

    warmTimer = setTimeout(() => finishWarm({ ok: false, workArea: null }), 15000);
    readyTimer = setTimeout(() => finishReady({ ok: false, hwnd: null, realPid: 0 }), 25000);
    if (typeof warmTimer.unref === 'function') warmTimer.unref();
    if (typeof readyTimer.unref === 'function') readyTimer.unref();

    return warmPromise;
  }

  /** Phase 2: Hand Chrome's PID to the already-warm bridge and await window readiness. */
  attachChild(childPid) {
    if (process.platform !== 'win32') return Promise.resolve({ ok: false, hwnd: null });
    this.send(`child:${childPid || 0}`);
    return this._readyPromise || Promise.resolve({ ok: false, hwnd: null });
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
    this._stopping = true;
    if (this.proc) {
      try { this.proc.stdin?.write('quit\n'); } catch {}
      try { this.proc.kill(); } catch {}
      this.proc = null;
      this.ready = false;
      this.hwnd = null;
      this.realPid = 0;
    }
  }
}
