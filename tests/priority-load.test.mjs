// Priority load: the first thing the user sees must be the site itself,
// not a blank page, and live widgets must show last-known values
// instantly instead of "Loading…" until the network answers.
//
// The load path is: shell -> framed page -> page scripts -> API fetches
// (each ~500ms+ TTFB). The shell used to paint blank, the framed page
// waited on the network for its widgets, and the together timer counted
// up from zero for 1.4s. These tests pin the priority-load behaviour so
// it cannot creep back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// ---------- Shell paints real structure instantly ----------

test('the shell draws a skeleton of the hub with inline CSS only', () => {
  const shell = read('app-shell.html');
  assert.ok(shell.includes('id="shellSkeleton"'), 'shell has no skeleton');
  assert.ok(shell.includes('aria-hidden="true"'), 'skeleton is not hidden from assistive tech');
  assert.ok(shell.includes('Our little universe'), 'skeleton has no hero title');
  assert.ok(shell.includes('sk-row'), 'skeleton has no content rows');
  // The skeleton sits before the iframe in the document, so the frame
  // paints above it and covers it when its content arrives.
  assert.ok(
    shell.indexOf('shellSkeleton') < shell.indexOf('id="siteFrame"'),
    'skeleton must come before the iframe'
  );
  // The skeleton is styled inline: it must paint with the shell HTML,
  // not wait on an external stylesheet.
  assert.ok(shell.includes('#shellSkeleton{'), 'skeleton has no inline CSS');
});

test('the shell hides the skeleton once the frame has painted', () => {
  const shell = read('app-shell.html');
  assert.ok(shell.includes('body.frame-ready #shellSkeleton{display:none}'), 'no rule hides the skeleton');
  const frame = read('assets/js/site-shell.js');
  assert.ok(frame.includes("document.body.classList.add('frame-ready')"), 'site-shell never marks the frame ready');
});

test('the shell stylesheets do not block first paint', () => {
  const shell = read('app-shell.html');
  const links = [...shell.matchAll(/<link rel="stylesheet"[^>]*>/g)].map(m => m[0]);
  assert.ok(links.length > 0, 'shell has no stylesheets at all');
  for (const link of links) {
    assert.ok(
      link.includes('media="print"') && link.includes("onload=\"this.media='all'\""),
      `render-blocking stylesheet in the shell: ${link}`
    );
  }
});

test('the shell registers the service worker immediately, not on load', () => {
  const shell = read('app-shell.html');
  assert.ok(shell.includes("navigator.serviceWorker.register('/sw.js')"), 'shell does not register the worker');
  assert.ok(
    !shell.includes("window.addEventListener('load'"),
    'shell still waits for window load before registering the worker'
  );
});

// ---------- Service worker: content pages paint from cache ----------

class FakeResponse {
  constructor(body = '', opts = {}) {
    this.body = body;
    this.status = opts.status || 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = { get: () => '' };
  }
  clone() { return new FakeResponse(this.body, { status: this.status }); }
}

function makeRequest(url, { mode = 'no-cors', accept = '' } = {}) {
  return {
    url,
    method: 'GET',
    mode,
    headers: { get: name => (name.toLowerCase() === 'accept' ? accept : '') }
  };
}

function loadServiceWorker(fetchImpl) {
  const listeners = {};
  const cachesByName = new Map();
  const puts = [];
  function openCache(name) {
    if (!cachesByName.has(name)) {
      const store = new Map();
      cachesByName.set(name, {
        store,
        match: req => Promise.resolve(store.get(typeof req === 'string' ? req : req.url)),
        put: (req, res) => { puts.push(typeof req === 'string' ? req : req.url); store.set(typeof req === 'string' ? req : req.url, res); return Promise.resolve(); },
        add: url => fetchImpl(url).then(res => { if (!res.ok) throw new Error('add failed: ' + url); store.set(url, res); }),
        addAll: urls => Promise.all(urls.map(u => cachesByName.get(name).add(u)))
      });
    }
    return Promise.resolve(cachesByName.get(name));
  }
  const sandbox = {
    console,
    URL,
    location: { origin: 'https://couples-relationships.pages.dev' },
    Response: FakeResponse,
    fetch: fetchImpl,
    caches: {
      open: openCache,
      keys: () => Promise.resolve([...cachesByName.keys()]),
      delete: name => { cachesByName.delete(name); return Promise.resolve(true); },
      match: req => {
        for (const c of cachesByName.values()) {
          const hit = c.store.get(typeof req === 'string' ? req : req.url);
          if (hit) return Promise.resolve(hit);
        }
        return Promise.resolve(undefined);
      }
    },
    self: {
      addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
      skipWaiting: () => {},
      clients: { claim: () => {} }
    }
  };
  sandbox.self = sandbox.self;
  const code = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { listeners, cachesByName, puts, sandbox };
}

async function dispatchFetch(harness, request) {
  let responsePromise = null;
  const event = { request, respondWith: p => { responsePromise = p; } };
  for (const fn of harness.listeners.fetch || []) fn(event);
  assert.ok(responsePromise, 'fetch handler did not call respondWith');
  return responsePromise;
}

const swCacheName = read('sw.js').match(/CACHE_NAME = '(couples-v\d+)'/)[1];

test('a repeat visit paints the cached page instantly and revalidates it', async () => {
  const fresh = new FakeResponse('<h1>fresh games</h1>');
  const h = loadServiceWorker(() => Promise.resolve(fresh));
  const cache = await h.sandbox.caches.open(swCacheName);
  await cache.put('https://couples-relationships.pages.dev/games', new FakeResponse('<h1>cached games</h1>'));
  const res = await dispatchFetch(h, makeRequest('https://couples-relationships.pages.dev/games', { mode: 'navigate', accept: 'text/html' }));
  assert.equal(res.body, '<h1>cached games</h1>', 'navigation did not serve the cached page first');
  await new Promise(resolve => setTimeout(resolve, 0));
  const updated = await cache.match('https://couples-relationships.pages.dev/games');
  assert.equal(updated.body, '<h1>fresh games</h1>', 'background revalidation did not write the fresh page');
});

test('a first visit still fetches the page from the network', async () => {
  const fresh = new FakeResponse('<h1>fresh calendar</h1>');
  const h = loadServiceWorker(() => Promise.resolve(fresh));
  const res = await dispatchFetch(h, makeRequest('https://couples-relationships.pages.dev/calendar', { mode: 'navigate', accept: 'text/html' }));
  assert.equal(res.body, '<h1>fresh calendar</h1>');
});

// ---------- The together timer shows the true value at once ----------

test('the together timer renders final values, with no count-up from zero', () => {
  const src = read('assets/js/together.js');
  assert.ok(!src.includes('show(item, 0)'), 'timer still builds from zero');
  assert.ok(!src.includes('requestAnimationFrame'), 'timer still counts up over time');
  assert.ok(!src.includes('1400'), 'timer still has the 1.4s count-up length');
  assert.ok(!src.includes('innerHTML'), 'timer still rebuilds its cells as HTML');
  assert.ok(src.includes('num.textContent = format(unit, timeFor(unit, time))'),
    'timer does not render final values into its cells');
});

// ---------- Last-known values: the helper and its users ----------

test('the last-known helper exposes read, write, loadJson and fetchShared', () => {
  const src = read('assets/js/last-known.js');
  assert.ok(src.includes('window.ChloeLastKnown'), 'helper does not publish itself');
  for (const name of ['read:', 'write:', 'fetchShared:', 'loadJson:']) {
    assert.ok(src.includes(name), `helper is missing ${name}`);
  }
  assert.ok(src.includes('charlotte-last-known:'), 'helper has no storage prefix');
  assert.ok(src.includes('inflight'), 'helper does not dedupe in-flight fetches');
});

test('the plant renders its saved state first and saves fresh state', () => {
  const src = read('assets/js/plant.js');
  assert.ok(src.includes('var localState = loadLocal();'), 'plant does not read its saved state at startup');
  assert.ok(src.indexOf('render();') < src.indexOf('loadState();'), 'plant does not render before its live fetch');
  assert.ok(src.includes('saveLocal();'), 'plant does not save fresh state for next load');
  assert.ok(src.includes('plantOfflineNote'), 'plant has no offline note');
});

test('the week panel and the countdown share one cached calendar fetch', () => {
  for (const file of ['assets/js/calendar-hub.js', 'assets/js/next-up.js']) {
    const src = read(file);
    assert.ok(src.includes('ChloeLastKnown'), `${file} does not use the last-known helper`);
    assert.ok(src.includes("loadJson('/api/calendar', 'calendar-events'"), `${file} does not load the cached calendar`);
  }
  assert.ok(read('index.html').includes('id="weekOfflineNote"'), 'week panel has no offline note');
  assert.ok(read('index.html').includes('id="nextUpOfflineNote"'), 'countdown has no offline note');
});

test('photo of the day shows the saved pick and shares its gallery fetch', () => {
  const src = read('assets/js/photo-of-the-day.js');
  assert.ok(src.includes("LK.read('photo-of-the-day')"), 'photo does not read its saved pick');
  assert.ok(src.includes('fetchShared'), 'photo does not share its gallery fetch');
  assert.ok(src.includes("LK.write('photo-of-the-day'"), 'photo does not save its pick');
  assert.ok(src.includes('last saved'), 'photo has no "last saved" note');
});

test('would-you-rather renders its saved picks before the live fetch', () => {
  const src = read('assets/js/would-you-rather.js');
  assert.ok(src.includes('var localState = loadLocal();'), 'wyr does not read its saved state at startup');
  assert.ok(src.indexOf('render();') < src.indexOf('loadState();'), 'wyr does not render before its live fetch');
  assert.ok(src.includes('wyrOfflineNote'), 'wyr has no offline note');
});

test('the look-back card shows its saved pick and shares its fetches', () => {
  const src = read('assets/js/on-this-day.js');
  assert.ok(src.includes("LK.read('on-this-day')"), 'look-back does not read its saved pick');
  assert.ok(src.includes('fetchShared'), 'look-back does not share its fetches');
  assert.ok(src.includes("LK.write('on-this-day'"), 'look-back does not save its pick');
  assert.ok(src.includes('last-known-note'), 'look-back has no offline note');
});

test('the token badge shows the saved balance and caches awards', () => {
  const src = read('assets/js/surprises.js');
  assert.ok(src.includes("loadJson('/api/question-room?view=playful-state', 'playful-tokens'"), 'badge does not load the cached balance');
  assert.ok(src.includes("LK.write('playful-tokens'"), 'badge does not cache awards');
  assert.ok(src.includes('tokenOfflineNote'), 'badge has no offline note');
  const games = read('games.html');
  assert.ok(games.includes('id="tokenOfflineNote"'), 'games page has no token offline note');
  assert.ok(games.includes('last-known.js?v=3'), 'games page does not load the helper before its token script');
});

// ---------- The hub never shows "Loading…" where a value will land ----------

test('the hub shows skeleton bars, not "Loading…" text, in its live slots', () => {
  const html = read('index.html');
  for (const text of [
    'Loading our plant…', 'Loading this week…', "Loading today's photo…",
    'Loading our next date', "Loading today's question…",
    'Looking back at past years…', 'Counting our days together…', 'Counting down…'
  ]) {
    assert.ok(!html.includes(text), `hub still shows placeholder text: ${text}`);
  }
  assert.ok(html.includes('skel-bar'), 'hub has no skeleton bars');
  for (const id of ['plantOfflineNote', 'weekOfflineNote', 'nextUpOfflineNote', 'wyrOfflineNote']) {
    assert.ok(html.includes(`id="${id}"`), `hub is missing offline note ${id}`);
  }
  assert.ok(html.includes('last-known.js?v=3'), 'hub does not load the last-known helper');
});

// ---------- Version bumps: changed files are actually fetched fresh ----------

test('every changed script is version-bumped in its page and the precache', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"), 'service worker cache was not bumped to v39');
  for (const entry of [
    '/assets/js/site-shell.js?v=16', '/assets/js/together.js?v=3',
    '/assets/js/surprises.js?v=4', '/assets/js/avatar.js?v=8', '/assets/js/last-known.js?v=3'
  ]) {
    assert.ok(sw.includes(`'${entry}'`), `precache is missing ${entry}`);
  }
  assert.ok(read('app-shell.html').includes('site-shell.js?v=16'), 'shell still loads the old site-shell.js');
  const hub = read('index.html');
  for (const ref of [
    'together.js?v=3', 'next-up.js?v=7', 'photo-of-the-day.js?v=3', 'on-this-day.js?v=4',
    'plant.js?v=2', 'calendar-hub.js?v=4', 'would-you-rather.js?v=3', 'avatar.js?v=8'
  ]) {
    assert.ok(hub.includes(ref), `hub still loads the old ${ref}`);
  }
  assert.ok(read('assets/js/avatar.js').includes('last-known.js?v=3'), 'avatar does not load the helper');
  assert.ok(read('assets/js/avatar.js').includes('surprises.js?v=4'), 'avatar does not load surprises.js?v=4');
});
