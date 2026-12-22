import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// ---------- Slice 3 wiring: pages, scripts and the service worker ----------

test('the slice pages load the new scripts and the v5 bundle', () => {
  const hub = read('index.html');
  assert.ok(hub.includes('assets/js/hub-shell.js?v=1'), 'hub does not load hub-shell.js?v=1');
  assert.ok(hub.includes('assets/js/together.js?v=3'), 'hub does not load together.js?v=3');
  assert.ok(hub.includes('assets/js/hub-pins.js?v=4'), 'hub does not load hub-pins.js?v=4');
  assert.ok(hub.includes('assets/css/site-bundle.css?v=5'), 'hub does not load the v5 bundle');
  assert.ok(read('login.html').includes('assets/js/login.js?v=1'), 'login does not load login.js?v=1');
  assert.ok(read('login.html').includes('assets/css/site-bundle.css?v=5'), 'login does not load the v5 bundle');
  assert.ok(read('profile.html').includes('assets/js/settings.js?v=1'), 'settings does not load settings.js?v=1');
  assert.ok(read('profile.html').includes('assets/css/site-bundle.css?v=5'), 'settings does not load the v5 bundle');
  for (const page of ['about.html', 'privacy.html', 'terms.html', 'offline.html']) {
    assert.ok(read(page).includes('assets/css/site-bundle.css?v=5'), `${page} does not load the v5 bundle`);
  }
});

test('the service worker precaches the new slice files on cache v41', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"), 'service worker cache is v48');
  for (const entry of ['/assets/js/hub-shell.js?v=1', '/assets/js/login.js?v=1',
    '/assets/js/settings.js?v=1', '/assets/js/site-reminders.js?v=2',
    '/assets/js/together.js?v=3', '/assets/js/last-known.js?v=3',
    '/assets/js/avatar.js?v=8', '/assets/js/site-shell.js?v=16',
    '/assets/css/site-bundle.css?v=5']) {
    assert.ok(sw.includes(`'${entry}'`), `precache is missing ${entry}`);
  }
});

test('no slice page carries an inline <style> block any more', () => {
  for (const page of ['index.html', 'login.html', 'profile.html', 'about.html',
    'privacy.html', 'terms.html', 'offline.html']) {
    assert.ok(!read(page).includes('<style'), `${page} still has an inline <style> block`);
  }
});

// ---------- Hub shell: quiet banner + prefetch dedupe + hero pause ----------

function runHubShell() {
  const code = read('assets/js/hub-shell.js');
  const listeners = {};
  const createdLinks = [];
  const fakeDocument = {
    getElementById: () => null, // no quiet-banner elements: the fetch is skipped
    addEventListener: (type, handler) => { listeners[type] = handler; },
    querySelectorAll: () => [],
    createElement: (tag) => ({ tagName: tag, rel: '', href: '' }),
    head: { appendChild: (link) => createdLinks.push(link) },
  };
  const run = new Function('document', 'window', code); // eslint-disable-line no-new-func
  run(fakeDocument, {});
  return { listeners, createdLinks };
}

function mouseover(listeners, href) {
  const link = { getAttribute: (name) => (name === 'href' ? href : null) };
  listeners.mouseover({ target: { closest: () => link } });
}

test('hub-shell prefetches each link once, and skips anchors and outside links', () => {
  const { listeners, createdLinks } = runHubShell();
  assert.ok(typeof listeners.mouseover === 'function', 'hub-shell has no mouseover prefetch listener');
  mouseover(listeners, 'calendar.html');
  mouseover(listeners, 'calendar.html');
  mouseover(listeners, 'mood.html');
  assert.equal(createdLinks.length, 2, 'the same link was prefetched twice');
  assert.deepEqual(createdLinks.map((l) => l.href), ['calendar.html', 'mood.html']);
  assert.equal(createdLinks[0].rel, 'prefetch', 'prefetch link has the wrong rel');
  mouseover(listeners, '#top');
  mouseover(listeners, 'https://example.com/page');
  mouseover(listeners, 'mailto:someone@example.com');
  assert.equal(createdLinks.length, 2, 'an anchor or outside link was prefetched');
});

test('the quiet-days banner is wired to /api/apart and starts hidden', () => {
  const js = read('assets/js/hub-shell.js');
  assert.match(js, /fetch\('\/api\/apart'\)/, 'hub-shell does not fetch the quiet-days entries');
  assert.match(js, /banner\.hidden = false/, 'hub-shell never shows the quiet banner');
  assert.match(js, /visibilitychange/, 'hub-shell does not pause the hero when the tab hides');
  const hub = read('index.html');
  for (const id of ['quietBanner', 'quietLabel', 'quietDetail']) {
    assert.ok(hub.includes(`id="${id}"`), `hub is missing ${id}`);
  }
  assert.match(hub, /id="quietBanner"[^>]*hidden/, 'quiet banner does not start hidden');
  const bundle = read('assets/css/site-bundle.css');
  assert.ok(bundle.includes('.page-hub .quiet-banner'), 'bundle has no quiet-banner style');
});

test('the doors layout and the eu.org banner are gone from the hub', () => {
  const hub = read('index.html');
  for (const gone of ['hero-doors', 'main-doors', 'euReminder', 'reminder-banner', 'doors-home']) {
    assert.ok(!hub.includes(gone), `hub still mentions ${gone}`);
  }
  const bundle = read('assets/css/site-bundle.css');
  for (const gone of ['#hero-doors', '#main-doors', '.reminder-banner', '#euReminder']) {
    assert.ok(!bundle.includes(gone), `bundle still styles ${gone}`);
  }
});

// ---------- Login: safeNext rejects open redirects ----------

function loadSafeNext() {
  const src = read('assets/js/login.js');
  const start = src.indexOf('function safeNext(value)');
  assert.ok(start !== -1, 'login.js has no safeNext');
  let depth = 0;
  let i = src.indexOf('{', start);
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}') { depth--; if (!depth) break; }
  }
  const body = src.slice(src.indexOf('{', start) + 1, i);
  return new Function('value', body); // eslint-disable-line no-new-func
}

test('login safeNext only allows same-site relative redirects', () => {
  const safeNext = loadSafeNext();
  assert.equal(safeNext(''), 'index.html');
  assert.equal(safeNext('calendar.html'), 'calendar.html');
  assert.equal(safeNext('calendar.html#2026-12-20'), 'calendar.html#2026-12-20');
  assert.equal(safeNext('/calendar.html'), '/calendar.html');
  assert.equal(safeNext('https://evil.example'), 'index.html');
  assert.equal(safeNext('//evil.example'), 'index.html');
  assert.equal(safeNext('/\\evil.example'), 'index.html');
  assert.equal(safeNext('calendar.html\\@evil.example'), 'index.html');
  assert.equal(safeNext('calendar.html\n'), 'index.html');
});

test('the login page has the ids login.js needs', () => {
  const html = read('login.html');
  assert.ok(html.includes('class="page-login"') || html.includes("class='page-login'"), 'login page lost the page-login class');
  for (const id of ['loginForm', 'loginBtn', 'username', 'password', 'error']) {
    assert.ok(html.includes(`id="${id}"`), `login page is missing ${id}`);
  }
});

// ---------- Settings: gap rules and ids ----------

test('the settings page has its back link, file label and script ids', () => {
  const html = read('profile.html');
  assert.ok(html.includes('class="button back-link"'), 'settings page lost the back link');
  assert.ok(html.includes('class="file-label"'), 'settings page lost the file label');
  assert.ok(!html.includes('class="top-bar"'), 'settings page still wraps the link in a top bar');
  for (const id of ['username', 'textSize', 'reducedMotion', 'compactLayout', 'playfulExtras',
    'reminderLeadDays', 'reminderTime', 'preferencesStatus', 'avatar', 'avatarInput',
    'saveAvatar', 'sharedAccountsList', 'addSharedAccount', 'saveSharedAccounts',
    'youtubeClientId', 'saveYoutubeClientId', 'logout']) {
    assert.ok(html.includes(`id="${id}"`), `settings page is missing ${id}`);
  }
});

test('the bundle carries the back-link and file-label rules the rewrite needs', () => {
  const bundle = read('assets/css/site-bundle.css');
  assert.match(bundle, /\.page-settings \.back-link \{[^}]*position: absolute;[^}]*top: 16px;[^}]*left: 16px;[^}]*z-index: 2;/,
    'bundle has no positioned .back-link rule');
  assert.match(bundle, /\.page-settings \.file-label \{[^}]*align-self: center;/,
    'bundle has no centred .file-label rule');
  assert.ok(bundle.includes('.page-login .card'), 'bundle has no login card style');
  assert.ok(bundle.includes('.page-settings .card'), 'bundle has no settings card style');
});

// ---------- Hub pins: duplicate-key guard ----------

test('hub-pins skips a second row that shares a pin key', () => {
  const js = read('assets/js/hub-pins.js');
  assert.ok(js.includes('wrappers.has(key)'), 'hub-pins has no duplicate-key guard');
  const hub = read('index.html');
  // The Next up card and the Calendar row both point at calendar.html,
  // so they must not share a pin key.
  assert.ok(hub.includes('data-pin-id="next-up"'), 'Next up card lost its own pin id');
  const calendarRows = hub.match(/<a class="calm-row[^>]*href="calendar\.html"[^>]*>/g) || [];
  assert.equal(calendarRows.length, 2, 'expected two calm rows linking to calendar.html');
  const keys = calendarRows.map((row) => (row.match(/data-pin-id="([^"]+)"/) || [])[1] || 'calendar.html');
  assert.equal(new Set(keys).size, 2, 'two hub rows share one pin key');
});

// ---------- Together: cells built once, text updated ----------

function runTogether() {
  const code = read('assets/js/together.js');
  const intervals = [];
  const children = [];
  const makeSpan = () => ({
    className: '', dataset: {}, textContent: '', children: [],
    append(...kids) { kids.forEach((k) => this.children.push(k)); },
  });
  // The hub ships a skeleton bar inside the target; the build must clear it.
  children.push({ className: 'skel-bar skel-together', dataset: {}, textContent: '', children: [] });
  const target = {
    classList: { remove() {} },
    children,
    appendChild(child) { children.push(child); },
    replaceChildren() { children.length = 0; },
  };
  const fakeDocument = {
    querySelectorAll: () => [target],
    createElement: () => makeSpan(),
  };
  const run = new Function('document', 'setInterval', code); // eslint-disable-line no-new-func
  run(fakeDocument, (fn, ms) => { intervals.push({ fn, ms }); return 1; });
  return { intervals, children };
}

test('together.js builds its cells once and updates only their text', () => {
  const { intervals, children } = runTogether();
  assert.equal(children.length, 4, 'together.js did not build four unit cells');
  assert.ok(!children.some((c) => c.className.includes('skel-bar')),
    'together.js left the skeleton bar in the counter');
  assert.deepEqual(children.map((c) => c.dataset.unit), ['days', 'hours', 'minutes', 'seconds']);
  for (const cell of children) {
    assert.equal(cell.children.length, 2, 'a together cell is missing its num/label spans');
    assert.equal(cell.children[0].className, 'num');
    assert.equal(cell.children[1].className, 'label');
  }
  const start = new Date(2025, 1, 11, 0, 0, 0).getTime();
  const expectedDays = String(Math.floor((Date.now() - start) / 86400000));
  assert.equal(children[0].children[0].textContent, expectedDays, 'the days cell shows the wrong count');
  assert.equal(children[0].children[1].textContent, 'days', 'the days label is wrong');
  assert.equal(intervals.length, 1, 'together.js does not tick on one interval');
  assert.equal(intervals[0].ms, 1000, 'together.js does not tick every second');
  // A tick must not rebuild the cells.
  intervals[0].fn();
  assert.equal(children.length, 4, 'a tick rebuilt the together cells');
});

// ---------- Site reminders: styles in the bundle, quiet failure modes ----------

test('site-reminders no longer injects its own styles — the bundle carries them', () => {
  const js = read('assets/js/site-reminders.js');
  assert.ok(!js.includes("createElement('style')"), 'site-reminders still injects a <style> block');
  assert.ok(!js.includes('#special-date-reminder{'), 'site-reminders still carries the banner CSS');
  const bundle = read('assets/css/site-bundle.css');
  assert.ok(bundle.includes('#special-date-reminder'), 'bundle has no reminder-banner style');
  assert.ok(bundle.includes('@media (max-width: 900px)'), 'bundle lost the reminder banner breakpoint');
  assert.ok(bundle.includes('.special-date-icon'), 'bundle has no reminder icon style');
});

test('site-reminders still checks after a failed preferences fetch, and never throws on notify', () => {
  const js = read('assets/js/site-reminders.js');
  assert.match(js, /\.catch\(\(\) => \{ check\(\); \}\)/, 'a failed preferences fetch no longer runs a check');
  assert.match(js, /try \{\s*new Notification/, 'the notification is not wrapped in try/catch');
  assert.match(js, /CHLOE_ALEX_SPECIAL_DATES/, 'site-reminders lost the special-dates read');
  assert.match(js, /BANNER_MIN_DAYS = 7/, 'site-reminders lost the seven-day banner window');
});

// ---------- Fidget balls: the pill clears the music button ----------

test('the fidget-balls toggle sits left of the music button', () => {
  const shell = read('assets/js/site-shell.js');
  assert.ok(shell.includes("right: '78px'"), 'the balls toggle was not moved to right: 78px');
  assert.ok(shell.includes("bottom: '18px'"), 'the balls toggle lost bottom: 18px');
});

// ---------- Legal and offline pages ----------

test('the legal pages keep one theme colour and the offline retry is a plain link', () => {
  for (const page of ['privacy.html', 'terms.html']) {
    const html = read(page);
    assert.equal((html.match(/#0d2c44/g) || []).length, 1, `${page} does not have exactly one #0d2c44 theme colour`);
  }
  const offline = read('offline.html');
  assert.ok(offline.includes('<a class="offline-retry" href="">'), 'offline page lost the plain retry link');
  assert.ok(!offline.includes('onclick'), 'offline retry still uses an onclick handler');
  assert.ok(offline.includes('class="page-offline"'), 'offline page lost the page-offline class');
});
