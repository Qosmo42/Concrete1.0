import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const src = read('assets/js/stickers-overlay.js');
const sw = read('sw.js');

/* ---------------- File-level wiring ---------------- */

test('stickers-overlay normalises page keys so legacy .html placements render', () => {
  assert.match(src, /function normalisePageKey/, 'overlay should define normalisePageKey');
  assert.match(src, /normalisePageKey\(p\.page\) === pageKey/, 'placement filter should normalise the stored page key');
  assert.match(src, /const pageKey = normalisePageKey\(/, 'pageKey derivation should normalise the current page');
});

test('a failed sticker reload keeps the last-known stickers instead of wiping them', () => {
  assert.doesNotMatch(src, /catch \(e\) \{ owned = new Set\(\); imported = \[\]; placements = \[\]; \}/, 'load() catch should not wipe the loaded stickers');
});

test('clear-all on a page also clears the legacy .html form of that page', () => {
  assert.match(src, /sticker-clear-page', user, page: pageKey \+ '\.html'/, 'clearPage should also clear the legacy .html page key');
});

test('every page loads stickers-overlay.js?v=4 and the service worker precaches it', () => {
  assert.match(sw, /\/assets\/js\/stickers-overlay\.js\?v=4/, 'sw precache should list stickers-overlay.js?v=4');
  assert.match(sw, /CACHE_NAME = 'couples-v48'/, 'service worker cache is v48');
  const stale = [];
  for (const file of fs.readdirSync(root)) {
    if (!file.endsWith('.html')) continue;
    const html = read(file);
    if (html.includes('stickers-overlay.js?v=2')) stale.push(file + ' (v2)');
    if (/stickers-overlay\.js"(?!\\?v=)/.test(html) || /stickers-overlay\.js'><\/script>/.test(html)) stale.push(file + ' (unversioned)');
  }
  assert.deepEqual(stale, [], 'no page should load an old or unversioned stickers-overlay.js');
});

/* ---------------- Behaviour: vm sandbox with a stub DOM ---------------- */

function escapeText(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.style = {};
    this.dataset = {};
    this.attributes = {};
    this._classSet = new Set();
    this._listeners = {};
    this._text = '';
    this._html = null;
    this.classList = {
      add: (...c) => c.forEach((x) => this._classSet.add(x)),
      remove: (...c) => c.forEach((x) => this._classSet.delete(x)),
      contains: (c) => this._classSet.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !this._classSet.has(c) : !!force;
        if (on) this._classSet.add(c);
        else this._classSet.delete(c);
        return on;
      },
    };
  }

  get id() { return this.attributes.id || ''; }
  set id(v) { this.attributes.id = v; }

  get className() { return [...this._classSet].join(' '); }
  set className(v) { this._classSet = new Set(String(v || '').split(/\s+/).filter(Boolean)); }

  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v ?? ''); this.children = []; this._html = null; }

  get innerHTML() { return this._html !== null ? this._html : escapeText(this._text); }
  set innerHTML(html) {
    this._html = String(html);
    this.children = [];
    const tagRe = /<([a-z][a-z0-9]*)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*)\s*\/?>/gi;
    let m;
    while ((m = tagRe.exec(this._html)) !== null) {
      const el = new FakeElement(m[1]);
      const attrRe = /([a-zA-Z-]+)="([^"]*)"/g;
      let a;
      while ((a = attrRe.exec(m[2])) !== null) {
        if (a[1] === 'class') el.className = a[2];
        else if (a[1] === 'id') el.id = a[2];
        else if (a[1].startsWith('data-')) el.dataset[a[1].slice(5)] = a[2];
        else el.attributes[a[1]] = a[2];
      }
      this.appendChild(el);
    }
  }

  appendChild(child) { child.parent = this; this.children.push(child); return child; }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0 }; }
  contains(node) {
    let cur = node;
    while (cur) { if (cur === this) return true; cur = cur.parent; }
    return false;
  }

  _matches(selector) {
    const m = selector.match(/^\.([a-zA-Z0-9_-]+)(?:\[([a-zA-Z-]+)="([^"]*)"\])?$/);
    if (m) {
      if (!this._classSet.has(m[1])) return false;
      if (m[2]) return (this.attributes[m[2]] ?? this.dataset[m[2]] ?? '') === m[3];
      return true;
    }
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    return this.tagName === selector.toUpperCase();
  }

  querySelector(selector) {
    for (const child of this.children) {
      if (child._matches(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }

  querySelectorAll(selector, out = []) {
    for (const child of this.children) {
      if (child._matches(selector)) out.push(child);
      child.querySelectorAll(selector, out);
    }
    return out;
  }
}

function loadOverlay({ pathname, fetchImpl }) {
  const body = new FakeElement('body');
  const head = new FakeElement('head');
  const listeners = {};
  const documentStub = {
    readyState: 'complete',
    body,
    head,
    createElement: (tag) => new FakeElement(tag),
    getElementById: (id) => body.querySelector('#' + id) || head.querySelector('#' + id),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  };
  const sandbox = {
    console,
    location: { pathname, protocol: 'https:', host: 'couples-relationships.pages.dev' },
    document: documentStub,
    localStorage: {
      getItem: (k) => (k === 'charlotte-user' ? 'Alex' : null),
      setItem: () => {},
    },
    fetch: fetchImpl,
    getComputedStyle: () => ({ position: 'static' }),
    addEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    innerWidth: 1024,
    innerHeight: 768,
    scrollX: 0,
    scrollY: 0,
    WebSocket: class FakeWebSocket {
      static OPEN = 1;
      constructor() { this.readyState = 1; }
      send() {}
      close() {}
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return { sandbox, document: documentStub };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

function stickerData() {
  return {
    owned: [],
    stickers: [{ id: 's1', name: 'Cutie', dataUrl: 'data:image/png;base64,xxx' }],
    placements: [
      { id: 'p1', page: 'index.html', stickerId: 's1', kind: 'image', x: 100, y: 100 },
      { id: 'p2', page: 'index', stickerId: 's1', kind: 'image', x: 200, y: 200 },
      { id: 'p3', page: 'games', stickerId: 's1', kind: 'image', x: 300, y: 300 },
      { id: 'p4', stickerId: 's1', kind: 'image', x: 400, y: 400 },
    ],
  };
}

function placedIds(harness) {
  const layer = harness.document.getElementById('global-sticker-layer');
  assert.ok(layer, 'sticker layer should exist');
  return layer.querySelectorAll('.gplaced').map((el) => el.dataset.placementId).sort();
}

test('a sticker stored under index.html renders on the hub at /index', async () => {
  const data = stickerData();
  const h = loadOverlay({
    pathname: '/index',
    fetchImpl: async () => ({ ok: true, json: async () => data }),
  });
  await tick();
  await tick();
  assert.deepEqual(placedIds(h), ['p1', 'p2'], 'legacy index.html and current index placements should both render on the hub, and no other page’s stickers');
});

test('a failed reload keeps the stickers already on screen', async () => {
  const data = stickerData();
  let mode = 'ok';
  const h = loadOverlay({
    pathname: '/index',
    fetchImpl: async () => {
      if (mode === 'fail') throw new Error('offline');
      return { ok: true, json: async () => data };
    },
  });
  await tick();
  await tick();
  assert.deepEqual(placedIds(h), ['p1', 'p2'], 'stickers should load first');
  mode = 'fail';
  await h.sandbox.window.__refreshStickers();
  await tick();
  await tick();
  assert.deepEqual(placedIds(h), ['p1', 'p2'], 'a failed refresh (e.g. flaky connection) should leave the stickers on screen');
});
