/**
 * Standalone local server for Antigravity Pixel Office (zero external deps!)
 * Features true zero-latency Server-Sent Events (/api/stream) driven by OS fs.watch!
 * Exports createOfficeServer() so both `npm run dev` and the Always-on-Top Floating Widget share one backend.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { OfficeCollector } from '../core/collector.mjs';
import { RealtimeOfficeWatcher } from '../core/realtime-watcher.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const WEB_DIR = path.join(ROOT, 'packages', 'web');
const THEMES_DIR = path.join(ROOT, 'themes');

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

function sendJson(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveStatic(res, baseDir, relPath) {
  const safeRel = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(baseDir, safeRel);
  if (!full.startsWith(baseDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store, must-revalidate',
  });
  fs.createReadStream(full).pipe(res);
}

export function createOfficeServer({ widgetControl = null } = {}) {
  const collector = new OfficeCollector();
  const watcher = new RealtimeOfficeWatcher(collector);
  let lastReqKey = '';

  function buildSnapshot(searchParams) {
    const privacy = searchParams.get('privacy') === '1';
    const snap = collector.collect({
      conversationId: searchParams.get('conversationId') || null,
      mode: searchParams.get('mode') || 'resident',
      privacy,
      multiSession: searchParams.get('multiSession') === '1',
    });
    const childIds = (snap.actors || []).map((a) => a.conversationId).filter(Boolean);
    watcher.ensureConversationWatched(snap.conversationId, childIds);
    return { ...snap, rev: watcher.rev };
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const p = url.pathname;

    // Optional Desktop Floating Widget controls (only active when launched via launch-widget.mjs)
    if (p === '/api/widget/capabilities' && req.method === 'GET') {
      return sendJson(res, {
        nativeFrame: Boolean(widgetControl),
        drag: Boolean(widgetControl),
        resize: Boolean(widgetControl),
        pin: Boolean(widgetControl),
        snap: Boolean(widgetControl),
        close: Boolean(widgetControl),
        platform: process.platform,
        backend: widgetControl ? 'custom' : 'standalone',
      });
    }
    if (p === '/api/widget/snap' && req.method === 'POST') {
      const pos = url.searchParams.get('pos') === 'top-center' ? 'top-center' : 'top-right';
      const ok = widgetControl?.snap ? await widgetControl.snap(pos) : false;
      return sendJson(res, { ok, pos });
    }
    if (p === '/api/widget/pin' && req.method === 'POST') {
      const pinned = url.searchParams.get('pinned') !== '0';
      const ok = widgetControl?.pin ? await widgetControl.pin(pinned) : false;
      return sendJson(res, { ok, pinned });
    }

    // Real-time zero-latency Server-Sent Events push endpoint!
    if (p === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });

      const pushNow = () => {
        if (res.writableEnded) return;
        try {
          const snap = buildSnapshot(url.searchParams);
          res.write(`data: ${JSON.stringify(snap)}\n\n`);
        } catch {
          // ignore transient read hiccup
        }
      };

      pushNow();
      const unsub = watcher.subscribe(() => pushNow());
      const settleTimer = setInterval(pushNow, 2500);
      req.on('close', () => {
        unsub();
        clearInterval(settleTimer);
      });
      return;
    }

    if (p === '/api/office') {
      const revParam = Number(url.searchParams.get('rev') || 0);
      const reqKey = `${url.searchParams.get('conversationId') || ''}|${url.searchParams.get('mode') || 'resident'}|${url.searchParams.get('multiSession') || '0'}|${url.searchParams.get('privacy') || '0'}`;
      if (revParam > 0 && revParam === watcher.rev && reqKey === lastReqKey) {
        return sendJson(res, { unchanged: true, rev: watcher.rev });
      }
      lastReqKey = reqKey;
      return sendJson(res, buildSnapshot(url.searchParams));
    }

    if (p === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('/* standalone mode: no host sidecar preload */');
      return;
    }

    if (p === '/api/sessions') {
      return sendJson(res, { sessions: collector.listSessions(20) });
    }

    if (p === '/logo.png') {
      return serveStatic(res, path.join(ROOT, 'assets'), 'logo.png');
    }

    if (p.startsWith('/themes/')) {
      return serveStatic(res, THEMES_DIR, p.slice('/themes/'.length));
    }

    const webRel = p === '/' ? 'index.html' : p.slice(1);
    return serveStatic(res, WEB_DIR, webRel);
  });

  return {
    server,
    watcher,
    close() {
      watcher.stop();
      server.close();
    },
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const PORT = Number(process.env.PIXEL_OFFICE_PORT || 4173);
  const { server } = createOfficeServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Antigravity Pixel Office (SSE zero-latency) running at http://127.0.0.1:${PORT}/`);
  });
}
