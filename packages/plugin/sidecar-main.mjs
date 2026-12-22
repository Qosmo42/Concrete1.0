/**
 * Antigravity Sidecar UI backend for Pixel Office (SIDECAR_UI_ENTRYPOINT_AUX_PANE).
 * - Automatically opens the borderless native-feel Pixel Office Mini window when Antigravity starts!
 * - Automatically closes it instantaneously when Antigravity exits or disables the plugin!
 * - Also serves the native Antigravity Aux Pane sidecar UI sharing the exact same O(delta) watcher.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp, Response } from 'sidecar_sdk';
import { OfficeCollector } from './core/collector.mjs';
import { RealtimeOfficeWatcher } from './core/realtime-watcher.mjs';
import { FloatingWidgetManager } from './widget/widget-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, 'web');
const THEMES_DIR = path.join(__dirname, 'themes');
const SPRITES_DIR = path.join(THEMES_DIR, 'kairosoft-retro', 'sprites');
const PROPS_DIR = path.join(THEMES_DIR, 'kairosoft-retro', 'props');

const app = new SidecarApp();
const collector = new OfficeCollector();
const watcher = new RealtimeOfficeWatcher(collector);

const hostConvState = {
  convId: app.config?.conversationId || '',
  updatedAt: 0,
};

const widgetManager = new FloatingWidgetManager({
  collector,
  watcher,
  webDir: WEB_DIR,
  themesDir: THEMES_DIR,
  defaultPos: process.env.PIXEL_OFFICE_WIDGET_POS === 'top-right' ? 'top-right' : 'top-center',
  width: 450,
  height: 285,
  pinned: true,
  getPreferredConv: () => (hostConvState.convId ? hostConvState : null),
});

// Lazy in-memory static asset cache (reads each HTML/JS/CSS/PNG from disk at most once!)
const assetCache = new Map();
function readCached(fullPath, encoding) {
  if (!assetCache.has(fullPath)) {
    assetCache.set(fullPath, encoding ? fs.readFileSync(fullPath, encoding) : fs.readFileSync(fullPath));
  }
  return assetCache.get(fullPath);
}

// On-demand watcher lifecycle: wakes immediately when sidebar or widget opens, auto-sleeps after 30s idle!
const SIDECAR_IDLE_SLEEP_MS = 30_000;
let lastClientAt = 0;
let unsubWatcher = null;
let idleSleepTimer = null;

function touchClientActivity() {
  lastClientAt = Date.now();
  if (!unsubWatcher) {
    unsubWatcher = watcher.subscribe(() => {});
  }
  if (!idleSleepTimer) {
    idleSleepTimer = setInterval(() => {
      if (!widgetManager.isOpen() && unsubWatcher && Date.now() - lastClientAt > SIDECAR_IDLE_SLEEP_MS) {
        unsubWatcher();
        unsubWatcher = null;
        clearInterval(idleSleepTimer);
        idleSleepTimer = null;
      }
    }, 10_000);
    if (typeof idleSleepTimer.unref === 'function') idleSleepTimer.unref();
  }
}

app.page('/', () => {
  touchClientActivity();
  return readCached(path.join(WEB_DIR, 'index.html'), 'utf8');
});

const TEXT_ASSETS = [
  ['/styles.css', path.join(WEB_DIR, 'styles.css'), 'text/css'],
  ['/bundle.js', path.join(WEB_DIR, 'bundle.js'), 'application/javascript'],
  ['/app.mjs', path.join(WEB_DIR, 'app.mjs'), 'application/javascript'],
  ['/engine/iso.mjs', path.join(WEB_DIR, 'engine', 'iso.mjs'), 'application/javascript'],
  ['/engine/astar.mjs', path.join(WEB_DIR, 'engine', 'astar.mjs'), 'application/javascript'],
  ['/engine/map-kairosoft.mjs', path.join(WEB_DIR, 'engine', 'map-kairosoft.mjs'), 'application/javascript'],
  ['/engine/furniture-draw.mjs', path.join(WEB_DIR, 'engine', 'furniture-draw.mjs'), 'application/javascript'],
  ['/engine/social-director.mjs', path.join(WEB_DIR, 'engine', 'social-director.mjs'), 'application/javascript'],
  ['/engine/renderer.mjs', path.join(WEB_DIR, 'engine', 'renderer.mjs'), 'application/javascript'],
];

for (const [route, fullPath, contentType] of TEXT_ASSETS) {
  if (!fs.existsSync(fullPath)) continue;
  app.api(route, () => new Response(readCached(fullPath, 'utf8'), { contentType }), 'GET');
}

const LOGO_PNG = path.join(WEB_DIR, 'logo.png');
if (fs.existsSync(LOGO_PNG)) {
  app.api('/logo.png', () => new Response(readCached(LOGO_PNG), {
    contentType: 'image/png',
    headers: { 'Cache-Control': 'public, max-age=3600' },
  }), 'GET');
}

for (const [dir, prefix] of [[SPRITES_DIR, '/themes/kairosoft-retro/sprites'], [PROPS_DIR, '/themes/kairosoft-retro/props']]) {
  try {
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.png') && !file.endsWith('.json')) continue;
      const full = path.join(dir, file);
      const contentType = file.endsWith('.png') ? 'image/png' : 'application/json; charset=utf-8';
      app.api(`${prefix}/${file}`, () =>
        new Response(readCached(full), {
          contentType,
          headers: { 'Cache-Control': 'public, max-age=3600' },
        }), 'GET');
    }
  } catch {
    // asset dir missing
  }
}

let lastForcedRefresh = 0;
let lastReqKey = '';

app.api('/api/office', (data = {}) => {
  touchClientActivity();
  const privacy = data.privacy === '1' || data.privacy === 'true';
  const isHostConv = data.hostConv === '1' || data.hostConv === 'true';
  const requestedConv = typeof data.conversationId === 'string' ? data.conversationId.trim() : '';
  const convId = requestedConv || (isHostConv ? (app.config?.conversationId || '') : '');
  // Only enforce strictConv (returning 0-token standby for brand-new empty chats) when we actually have a real conversationId!
  const strictConv = isHostConv && Boolean(convId);
  if (convId && convId !== hostConvState.convId) {
    hostConvState.convId = convId;
    hostConvState.updatedAt = Date.now();
    watcher.bump('host_conv');
  }
  const mode = data.mode || 'resident';
  const multiSession = data.multiSession === '1' || data.multiSession === 'true';
  const reqKey = `${convId || ''}|${strictConv ? 1 : 0}|${mode}|${multiSession ? 1 : 0}|${privacy ? 1 : 0}`;
  const clientRev = Number(data.rev || 0);
  const now = Date.now();
  // Fast O(1) short-circuit when fs.watch saw no disk change, same query key, and < 2.5s elapsed
  if (clientRev > 0 && clientRev === watcher.rev && reqKey === lastReqKey && now - lastForcedRefresh < 2500) {
    return { unchanged: true, rev: watcher.rev };
  }
  lastForcedRefresh = now;
  lastReqKey = reqKey;
  const snap = collector.collect({
    conversationId: convId || null,
    strictConv,
    mode,
    privacy,
    multiSession,
  });
  const childIds = (snap.actors || []).map((a) => a.conversationId).filter(Boolean);
  if (snap.conversationId) {
    watcher.ensureConversationWatched(snap.conversationId, childIds);
  }
  return { ...snap, rev: watcher.rev };
}, 'GET');

app.api('/api/sessions', () => {
  touchClientActivity();
  return { sessions: collector.listSessions(20) };
}, 'GET');

// Allows reopening or closing the borderless floating widget right from the Sidecar Aux Pane!
app.api('/api/widget/toggle', async () => {
  touchClientActivity();
  if (widgetManager.isOpen()) {
    widgetManager.closeWindow();
    return { open: false };
  }
  const res = await widgetManager.open({ pos: widgetManager.defaultPos });
  return { open: Boolean(res.ok) };
}, 'POST');

// Clean shutdown hooks when Antigravity exits or disables the plugin
let autoLaunchTimer = null;
function cleanupOnExit() {
  if (autoLaunchTimer) {
    clearTimeout(autoLaunchTimer);
    autoLaunchTimer = null;
  }
  widgetManager.dispose();
  watcher.stop();
}
process.on('SIGINT', () => { cleanupOnExit(); process.exit(0); });
process.on('SIGTERM', () => { cleanupOnExit(); process.exit(0); });
process.on('exit', cleanupOnExit);

app.run();

// Auto-launch the borderless native-feel floating window tied 1:1 to Antigravity's lifecycle!
if (process.env.PIXEL_OFFICE_NO_WIDGET !== '1') {
  autoLaunchTimer = setTimeout(() => {
    autoLaunchTimer = null;
    widgetManager.open().catch((err) => {
      console.error('[PixelOffice] auto widget launch failed:', err?.message || err);
    });
  }, 600);
}
