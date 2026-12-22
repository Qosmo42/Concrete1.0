/**
 * Reusable Borderless Native-Feel Floating Widget Manager.
 * Shared by BOTH:
 *   1. Antigravity Sidecar plugin (`sidecars/office_pane/main.mjs`):
 *      Antigravity opens -> borderless widget auto-opens!
 *      Antigravity exits or plugin disabled -> borderless widget auto-closes via kernel watchdog!
 *   2. Standalone CLI (`packages/widget/launch-widget.mjs`)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { killProcessTree, Win32WidgetBridge } from './win32-window.mjs';
import {
  ensureCompiledMacWidget,
  getMacWorkAreaDip,
  MacNativeWidgetShell,
  spawnUnixParentWatchdog,
} from './macos-window.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

export function findChromiumBinary() {
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const candidates = [
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    ];
    return candidates.find((p) => fs.existsSync(p)) || null;
  }
  if (process.platform === 'darwin') {
    const candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    ];
    return candidates.find((p) => fs.existsSync(p)) || null;
  }
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export class FloatingWidgetManager {
  constructor({
    collector,
    watcher,
    webDir,
    themesDir,
    defaultPos = 'top-center',
    width = 450,
    height = 285,
    pinned = true,
    onClose = null,
    getPreferredConv = null,
  }) {
    this.collector = collector;
    this.watcher = watcher;
    this.webDir = webDir;
    this.themesDir = themesDir;
    this.pos = defaultPos;
    this.defaultPos = defaultPos;
    this.width = width;
    this.height = height;
    this.pinned = pinned;
    this.collapsed = false;
    this.onClose = onClose;
    this.getPreferredConv = getPreferredConv;

    this.server = null;
    this.port = 0;
    this.child = null;
    this.realChildPid = 0;
    this._openingPromise = null;
    this._openGen = 0;
    this._disposed = false;
    this._lastReqKey = '';
    this.bridge = new Win32WidgetBridge();
    this.macShell = new MacNativeWidgetShell();
    this.capabilities = {
      nativeFrame: process.platform === 'win32',
      drag: process.platform === 'win32',
      resize: process.platform === 'win32',
      pin: process.platform === 'win32',
      snap: process.platform === 'win32',
      close: true,
      platform: process.platform,
      backend: process.platform === 'win32' ? 'win32-native' : 'chromium-fallback',
    };
    this.profileDir = path.join(os.homedir(), '.gemini', 'antigravity-pixel-office-widget-profile');
    this.pidFile = path.join(this.profileDir, 'widget.pid');
    this.workAreaFile = path.join(this.profileDir, 'workarea.json');
    this.assetCache = new Map();
  }

  isOpen() {
    return (
      this.macShell.isOpen() ||
      (this.bridge.isAlive() && this.bridge.ready) ||
      Boolean(this.child && !this.child.killed && this.child.exitCode === null)
    );
  }

  sendWidgetCommand(cmd) {
    if (this.macShell.isOpen()) return this.macShell.send(cmd);
    return this.bridge.send(cmd);
  }

  readStatic(fullPath) {
    if (!this.assetCache.has(fullPath)) {
      this.assetCache.set(fullPath, fs.readFileSync(fullPath));
    }
    return this.assetCache.get(fullPath);
  }

  buildSnapshot(searchParams) {
    const privacy = searchParams.get('privacy') === '1';
    const explicitConv = searchParams.get('conversationId') || null;
    const pref = (!explicitConv && typeof this.getPreferredConv === 'function')
      ? this.getPreferredConv()
      : null;
    const snap = this.collector.collect({
      conversationId: explicitConv,
      preferredConvId: pref?.convId || null,
      preferredConvAt: pref?.updatedAt || 0,
      mode: searchParams.get('mode') || 'resident',
      privacy,
      multiSession: searchParams.get('multiSession') === '1',
    });
    const childIds = (snap.actors || []).map((a) => a.conversationId).filter(Boolean);
    if (snap.conversationId) {
      this.watcher.ensureConversationWatched(snap.conversationId, childIds);
    }
    return { ...snap, rev: this.watcher.rev };
  }

  async ensureServer() {
    if (this.server) return this.port;
    const sendJson = (res, obj) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };

    this.server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const p = url.pathname;

      if (p === '/api/widget/capabilities' && req.method === 'GET') {
        return sendJson(res, this.capabilities);
      }
      if (p === '/api/widget/snap' && req.method === 'POST') {
        const pos = url.searchParams.get('pos') === 'top-center' ? 'top-center' : 'top-right';
        this.pos = pos;
        this.collapsed = false;
        const ok = this.sendWidgetCommand(`snap:${pos}`);
        return sendJson(res, { ok, pos });
      }
      if (p === '/api/widget/collapse' && req.method === 'POST') {
        const collapsed = url.searchParams.get('collapsed') === '1';
        this.collapsed = collapsed;
        const ok = this.sendWidgetCommand(`collapse:${collapsed ? '1' : '0'}`);
        return sendJson(res, { ok, collapsed });
      }
      if (p === '/api/widget/pin' && req.method === 'POST') {
        this.pinned = url.searchParams.get('pinned') !== '0';
        const ok = this.sendWidgetCommand(`pin:${this.pinned ? '1' : '0'}`);
        return sendJson(res, { ok, pinned: this.pinned });
      }
      if (p === '/api/widget/drag' && req.method === 'POST') {
        const ok = this.sendWidgetCommand('drag');
        return sendJson(res, { ok });
      }
      if (p === '/api/widget/resize' && req.method === 'POST') {
        const ok = this.sendWidgetCommand('resize');
        return sendJson(res, { ok });
      }
      if (p === '/api/widget/refit' && req.method === 'POST') {
        if (this.collapsed) return sendJson(res, { ok: true, collapsed: true });
        const vw = Math.round(Number(url.searchParams.get('vw') || 0));
        const vh = Math.round(Number(url.searchParams.get('vh') || 0));
        const cmd = (vw > 100 && vh > 80) ? `refit:${vw}:${vh}` : 'refit';
        const ok = this.sendWidgetCommand(cmd);
        return sendJson(res, { ok });
      }
      if (p === '/api/widget/close' && req.method === 'POST') {
        sendJson(res, { ok: true });
        setTimeout(() => this.closeWindow(), 20);
        return;
      }

      if (p === '/api/stream') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        const pushNow = () => {
          if (res.writableEnded) return;
          try {
            res.write(`data: ${JSON.stringify(this.buildSnapshot(url.searchParams))}\n\n`);
          } catch {}
        };
        pushNow();
        const unsub = this.watcher.subscribe(() => pushNow());
        const settle = setInterval(pushNow, 2500);
        req.on('close', () => {
          unsub();
          clearInterval(settle);
        });
        return;
      }

      if (p === '/api/office') {
        const revParam = Number(url.searchParams.get('rev') || 0);
        const reqKey = `${url.searchParams.get('conversationId') || ''}|${url.searchParams.get('mode') || 'resident'}|${url.searchParams.get('multiSession') || '0'}|${url.searchParams.get('privacy') || '0'}`;
        if (revParam > 0 && revParam === this.watcher.rev && reqKey === this._lastReqKey) {
          return sendJson(res, { unchanged: true, rev: this.watcher.rev });
        }
        this._lastReqKey = reqKey;
        return sendJson(res, this.buildSnapshot(url.searchParams));
      }

      if (p === '/api/sessions') {
        return sendJson(res, { sessions: this.collector.listSessions(20) });
      }

      if (p === '/preload.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end('/* widget mode: no host sidecar preload */');
        return;
      }

      let full = null;
      if (p === '/logo.png') {
        const webLogo = path.join(this.webDir, 'logo.png');
        const repoLogo = path.resolve(this.webDir, '..', '..', 'assets', 'logo.png');
        full = fs.existsSync(webLogo) ? webLogo : (fs.existsSync(repoLogo) ? repoLogo : null);
      } else if (p.startsWith('/themes/')) {
        const safeRel = path.normalize(p.slice('/themes/'.length)).replace(/^(\.\.[/\\])+/, '');
        full = path.join(this.themesDir, safeRel);
        if (!full.startsWith(this.themesDir)) full = null;
      } else {
        const rel = p === '/' ? 'index.html' : p.slice(1);
        const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
        full = path.join(this.webDir, safeRel);
        if (!full.startsWith(this.webDir)) full = null;
      }

      if (full && fs.existsSync(full) && !fs.statSync(full).isDirectory()) {
        const ext = path.extname(full).toLowerCase();
        if (p === '/' && url.searchParams.get('widget') === '1') {
          // Stamp final widget title directly in HTML so Edge never flashes a raw URL title!
          const html = this.readStatic(full).toString('utf8').replace(
            /<title>[\s\S]*?<\/title>/i,
            '<title>Pixel Office Mini</title>'
          );
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(html);
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.png' ? 'public, max-age=3600' : 'no-store',
        });
        res.end(this.readStatic(full));
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.port = this.server.address().port;
    return this.port;
  }

  cleanupStaleWidget() {
    try {
      if (!fs.existsSync(this.pidFile)) return;
      const oldPid = Number(fs.readFileSync(this.pidFile, 'utf8').trim());
      if (oldPid > 0) killProcessTree(oldPid);
      fs.unlinkSync(this.pidFile);
    } catch {}
  }

  loadCachedWorkArea() {
    try {
      if (!fs.existsSync(this.workAreaFile)) return null;
      const wa = JSON.parse(fs.readFileSync(this.workAreaFile, 'utf8'));
      if (wa && Number.isFinite(wa.w) && wa.w > 300 && Number.isFinite(wa.h) && wa.h > 200) return wa;
    } catch {}
    return null;
  }

  saveCachedWorkArea(wa) {
    if (!wa) return;
    try { fs.writeFileSync(this.workAreaFile, JSON.stringify(wa), 'utf8'); } catch {}
  }

  syncSavedWindowPlacement(targetRect, workArea) {
    // Edge & Chrome save `--app=http://127.0.0.1:PORT/` window bounds under `browser.app_window_placement`!
    // Clear stale placements AND pre-seed the exact target top-center/top-right bounds so Edge NEVER flashes at (0,0)!
    try {
      const prefPath = path.join(this.profileDir, 'Default', 'Preferences');
      if (!fs.existsSync(prefPath)) return;
      const json = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
      if (!json.browser || typeof json.browser !== 'object') json.browser = {};
      delete json.browser.window_placement;
      delete json.browser.window_placement_popup;
      delete json.browser.app_window_placement;
      if (targetRect && workArea) {
        const placement = {
          bottom: targetRect.y + targetRect.h,
          left: targetRect.x,
          maximized: false,
          right: targetRect.x + targetRect.w,
          top: targetRect.y,
          work_area_bottom: workArea.y + workArea.h,
          work_area_left: workArea.x,
          work_area_right: workArea.x + workArea.w,
          work_area_top: workArea.y,
        };
        json.browser.app_window_placement = {
          '127': { '0': { '0': { '1_/': placement } } },
        };
      }
      fs.writeFileSync(prefPath, JSON.stringify(json), 'utf8');
    } catch {}
  }

  async open({ pos = this.pos } = {}) {
    if (this._disposed) return { ok: false, aborted: true };
    if (this._openingPromise) return this._openingPromise;
    if (this.isOpen()) {
      this.sendWidgetCommand(`snap:${pos || this.pos}`);
      return { ok: true, alreadyOpen: true, port: this.port };
    }
    this._openingPromise = this._openImpl({ pos }).finally(() => {
      this._openingPromise = null;
    });
    return this._openingPromise;
  }

  async _openImpl({ pos = this.pos } = {}) {
    const gen = ++this._openGen;
    fs.mkdirSync(this.profileDir, { recursive: true });
    this.cleanupStaleWidget();

    // --- macOS Native Borderless Swift Shell (`NSPanel + WKWebView`, 0 Chromium overhead!) ---
    if (process.platform === 'darwin') {
      const [port, macBin] = await Promise.all([
        this.ensureServer(),
        ensureCompiledMacWidget(this.profileDir),
      ]);
      if (this._disposed || gen !== this._openGen) {
        return { ok: false, aborted: true };
      }
      if (macBin) {
        this.capabilities = {
          nativeFrame: true,
          drag: true,
          resize: true,
          pin: true,
          snap: true,
          close: true,
          platform: 'darwin',
          backend: 'macos-native',
        };
        const widgetUrl = `http://127.0.0.1:${port}/?widget=1`;
        const macRes = await this.macShell.launch({
          binaryPath: macBin,
          url: widgetUrl,
          parentPid: process.pid,
          pos,
          width: this.width,
          height: this.height,
          pinned: this.pinned,
          onExit: (exitedPid) => {
            try {
              if (fs.existsSync(this.pidFile) && fs.readFileSync(this.pidFile, 'utf8').trim() === String(exitedPid)) {
                fs.unlinkSync(this.pidFile);
              }
            } catch {}
            if (typeof this.onClose === 'function') this.onClose();
          },
        });
        if (this._disposed || gen !== this._openGen) {
          this.macShell.stop();
          return { ok: false, aborted: true };
        }
        if (macRes.ok && this.macShell.proc?.pid) {
          try { fs.writeFileSync(this.pidFile, String(this.macShell.proc.pid), 'utf8'); } catch {}
          return { ok: true, port, hwnd: macRes.hwnd, backend: 'macos-native' };
        }
        this.macShell.stop();
      }
    }

    const browser = findChromiumBinary();
    if (!browser) return { ok: false, error: 'No Chromium browser found' };

    const isWin = process.platform === 'win32';
    this.capabilities = {
      nativeFrame: isWin,
      drag: isWin,
      resize: isWin,
      pin: isWin,
      snap: isWin,
      close: true,
      platform: process.platform,
      backend: isWin ? 'win32-native' : 'chromium-fallback',
    };

    let closeNotified = false;
    const notifyClosedOnce = (matchPid) => {
      if (closeNotified || this._disposed || gen !== this._openGen) return;
      closeNotified = true;
      if (this.realChildPid && (!matchPid || this.realChildPid === matchPid)) {
        this.realChildPid = 0;
      }
      try {
        if (fs.existsSync(this.pidFile)) {
          const saved = fs.readFileSync(this.pidFile, 'utf8').trim();
          if (!matchPid || saved === String(matchPid)) {
            fs.unlinkSync(this.pidFile);
          }
        }
      } catch {}
      if (typeof this.onClose === 'function') this.onClose();
    };

    const [port, warmOrWa] = await Promise.all([
      this.ensureServer(),
      isWin
        ? this.bridge.prepare({
            parentPid: process.pid,
            titleNeedle: 'Pixel Office Mini',
            pos,
            width: this.width,
            height: this.height,
            pinned: this.pinned,
            onExit: (exitedRealPid) => notifyClosedOnce(exitedRealPid),
          })
        : (process.platform === 'darwin' ? getMacWorkAreaDip().then((wa) => ({ workArea: wa })) : Promise.resolve({ workArea: null })),
    ]);

    // Abort cleanly if closeWindow() or dispose() ran while bridge.prepare() was warming up!
    if (this._disposed || gen !== this._openGen) {
      this.bridge.stop();
      return { ok: false, aborted: true };
    }

    const workArea = warmOrWa?.workArea || this.loadCachedWorkArea() || { x: 0, y: 0, w: 1536, h: 864 };
    if (warmOrWa?.workArea) this.saveCachedWorkArea(warmOrWa.workArea);

    const widgetUrl = `http://127.0.0.1:${port}/?widget=1`;
    const launchW = this.width + (isWin ? 14 : 0);
    const launchH = this.height + (isWin ? 36 : 28);
    const targetPos = pos === 'top-right' ? 'top-right' : 'top-center';
    const initX = targetPos === 'top-center'
      ? Math.max(workArea.x, Math.round(workArea.x + (workArea.w - launchW) / 2))
      : Math.max(workArea.x, Math.round(workArea.x + workArea.w - launchW - 14));
    const initY = targetPos === 'top-center' ? workArea.y : workArea.y + 12;

    this.syncSavedWindowPlacement({ x: initX, y: initY, w: launchW, h: launchH }, workArea);

    const args = [
      `--app=${widgetUrl}`,
      `--user-data-dir=${this.profileDir}`,
      `--window-size=${launchW},${launchH}`,
      `--window-position=${initX},${initY}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-signin-promo',
      '--disable-background-mode',
      '--disable-component-update',
      '--disable-features=Translate,msEdgeAccountConsistency,msImplicitSignIn,msEdgeFirstRunExperience,msEdgeSidebarV2',
      '--force-dark-mode',
    ];
    if (isWin) {
      args.push('--edge-skip-compat-layer-relaunch');
      args.push('--disable-direct-composition');
    }

    const child = spawn(browser, args, {
      stdio: 'ignore',
      windowsHide: false,
    });
    this.child = child;
    this.realChildPid = child.pid || 0;

    try {
      fs.writeFileSync(this.pidFile, String(child.pid), 'utf8');
    } catch {}

    child.on('exit', () => {
      if (this.child === child) {
        this.child = null;
      }
      // On Windows, Edge may relaunch into a new main PID (e.g. compat-layer relaunch) and exit the initial process immediately.
      // Never kill the Win32 bridge while it is still finding or actively managing the real relaunched window!
      if (isWin && this.bridge.isAlive() && (!this.bridge.ready || (this.realChildPid && this.realChildPid !== child.pid))) {
        return;
      }
      if (!isWin || !this.bridge.isAlive()) {
        this.bridge.stop();
        notifyClosedOnce(child.pid);
      }
    });

    if (isWin) {
      const bridgeRes = await this.bridge.attachChild(child.pid);
      if (this._disposed || gen !== this._openGen) {
        if (bridgeRes.realPid) killProcessTree(bridgeRes.realPid);
        this.bridge.stop();
        return { ok: false, aborted: true };
      }
      if (bridgeRes.ok && bridgeRes.realPid > 0) {
        this.realChildPid = bridgeRes.realPid;
        try { fs.writeFileSync(this.pidFile, String(bridgeRes.realPid), 'utf8'); } catch {}
      } else if (!bridgeRes.ok && !this.child) {
        notifyClosedOnce(child.pid);
      }
      return { ok: true, port, hwnd: bridgeRes.hwnd, backend: 'win32-native' };
    }

    // macOS/Linux Chromium fallback: attach detached parent-exit watchdog so SIGKILL leaves zero orphans!
    spawnUnixParentWatchdog(process.pid, child.pid);
    return { ok: true, port, hwnd: null, backend: 'chromium-fallback' };
  }

  closeWindow() {
    this._openGen++;
    this.collapsed = false;
    this.macShell.stop();
    const realPid = this.realChildPid || this.bridge.realPid;
    this.realChildPid = 0;
    this.bridge.stop();
    if (this.child) {
      const pid = this.child.pid;
      this.child = null;
      killProcessTree(pid);
      if (realPid && realPid !== pid) {
        killProcessTree(realPid);
      }
    } else if (realPid) {
      killProcessTree(realPid);
    }
    try {
      if (fs.existsSync(this.pidFile)) fs.unlinkSync(this.pidFile);
    } catch {}
  }

  dispose() {
    this._disposed = true;
    this.closeWindow();
    if (this.server) {
      try { this.server.close(); } catch {}
      this.server = null;
    }
  }
}
