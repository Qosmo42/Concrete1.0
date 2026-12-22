import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Foundation slice (rebuild/site-v2, Slice 1): the app shell, shared styles,
// shared components and routing, rebuilt from scratch. These tests pin the
// new structure so a later slice cannot silently drift back to the old one.

const FOUNDATION_JS = [
  'assets/js/site-frame.js',
  'assets/js/site-shell.js',
  'assets/js/site-shell-guard.js',
  'assets/js/site-theme.js',
  'assets/js/dialog.js',
  'assets/js/last-known.js',
  'assets/js/request-cache.js',
  'assets/js/format-time.js',
];
const FOUNDATION_CSS = [
  'assets/css/theme.css',
  'assets/css/site-theme.css',
  'assets/css/site-polish.css',
  'assets/css/site-bundle.css',
];
const FOUNDATION_FILES = [...FOUNDATION_JS, ...FOUNDATION_CSS, 'app-shell.html', 'sw.js'];

test('rebuild docs exist on the branch', () => {
  for (const doc of [
    'REBUILD.md',
    'parity-sheet.md',
    'how-to-add-a-feature.md',
    'endpoint-store-map.md',
    'backup-restore-checklist.md',
  ]) {
    assert.ok(fs.existsSync(path.join(root, doc)), `${doc} is missing from the branch`);
  }
  const rebuild = read('REBUILD.md');
  for (const slice of ['Slice 0', 'Slice 1', 'Slice 2', 'Slice 14']) {
    assert.ok(rebuild.includes(slice), `REBUILD.md does not list ${slice}`);
  }
  assert.ok(rebuild.includes('One theme, one hub layout'), 'REBUILD.md lost the one-theme rule');
  assert.ok(rebuild.includes('How to add a feature'), 'REBUILD.md does not point at the feature pattern');
});

test('foundation files have no dark mode, no theme presets, no home layouts', () => {
  for (const file of FOUNDATION_FILES) {
    const source = read(file);
    for (const banned of [
      'darkMode', 'dark-mode', 'data-dark-mode',
      'couple-theme', 'couple-accent', 'data-couple-theme',
      'homeLayout', 'data-home-layout',
    ]) {
      assert.ok(!source.includes(banned), `${file} still mentions ${banned}`);
    }
  }
  // The old preset names must not survive in the theme files.
  for (const file of ['assets/js/site-theme.js', 'assets/css/site-theme.css', 'assets/css/theme.css']) {
    const source = read(file);
    for (const preset of ['midnight', 'lavender', 'sage', 'sunset']) {
      assert.ok(!source.includes(`"${preset}"`) && !source.includes(`'${preset}'`),
        `${file} still mentions the ${preset} preset`);
    }
  }
});

test('site-theme.js is display preferences only', () => {
  const source = read('assets/js/site-theme.js');
  for (const pref of ['textSize', 'reducedMotion', 'compactLayout']) {
    assert.ok(source.includes(pref), `site-theme.js lost the ${pref} preference`);
  }
  // Slice 2: the reaction line and the presence line are gone, so the
  // visibility flags they used must not be set any more.
  for (const gone of ['showReactions', 'showPresence']) {
    assert.ok(!source.includes(gone), `site-theme.js still sets ${gone}`);
  }
  for (const gone of ['preferences.theme', 'preferences.accent', 'preferences.homeLayout', 'preferences.darkMode']) {
    assert.ok(!source.includes(gone), `site-theme.js still reads ${gone}`);
  }
  assert.ok(source.includes('charlotte-theme'), 'site-theme.js lost the charlotte-theme postMessage');
});

test('shell, guard and frame keep their contract', () => {
  const shell = read('assets/js/site-shell.js');
  assert.ok(shell.includes('siteFrame'), 'site-shell.js lost the frame element');
  assert.ok(shell.includes('scheduleBouncyBallsPreload'), 'site-shell.js lost the balls preload');
  assert.ok(shell.includes('__bouncyBallsAutoEnable'), 'site-shell.js lost the balls auto-enable flag');
  assert.ok(shell.includes("ui-bouncy-balls.js?v=3"), 'site-shell.js lost the balls script version');
  assert.ok(shell.includes("'frame-ready'"), 'site-shell.js lost the frame-ready class');

  const guard = read('assets/js/site-shell-guard.js');
  assert.ok(guard.includes('/app-shell?page='), 'guard no longer redirects to /app-shell?page=');
  assert.ok(!guard.includes('app-shell.html?page='), 'guard still uses the old app-shell.html route');
  assert.ok(guard.includes("'/sw.js'") || guard.includes('"/sw.js"'), 'guard no longer registers /sw.js');

  const frame = read('assets/js/site-frame.js');
  assert.ok(frame.includes('site-page-ready'), 'site-frame.js lost the ready announce');
  assert.ok(frame.includes('location.replace('), 'site-frame.js lost location.replace');
  assert.ok(!frame.includes('setTimeout'), 'site-frame.js must not delay with setTimeout');

  const appShell = read('app-shell.html');
  assert.ok(appShell.includes('site-shell.js?v=16'), 'app-shell still loads the old site-shell.js');
  assert.ok(appShell.includes('site-theme.js?v=4'), 'app-shell still loads the old site-theme.js');
});

test('service worker precache agrees with the pages', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"), 'service worker cache is not v39');
  const pairs = [
    ['app-shell.html', 'site-shell.js?v=16', '/assets/js/site-shell.js?v=16'],
    ['app-shell.html', 'site-theme.js?v=4', '/assets/js/site-theme.js?v=4'],
    ['index.html', 'last-known.js?v=3', '/assets/js/last-known.js?v=3'],
    ['games.html', 'last-known.js?v=3', '/assets/js/last-known.js?v=3'],
    ['assets/js/avatar.js', 'site-theme.js?v=4', '/assets/js/site-theme.js?v=4'],
    ['assets/js/avatar.js', 'last-known.js?v=3', '/assets/js/last-known.js?v=3'],
  ];
  for (const [page, ref, precache] of pairs) {
    assert.ok(read(page).includes(ref), `${page} does not load ${ref}`);
    assert.ok(sw.includes(`'${precache}'`), `precache is missing ${precache}`);
  }
});

test('site-bundle.css is the concatenation of its four sources', () => {
  const bundle = read('assets/css/site-bundle.css');
  assert.ok(bundle.includes('theme.css'), 'bundle header does not name theme.css');
  assert.ok(bundle.includes('site-polish.css'), 'bundle header does not name site-polish.css');
  assert.ok(bundle.includes('site-theme.css'), 'bundle header does not name site-theme.css');
  assert.ok(bundle.includes('motion.css'), 'bundle header does not name motion.css');
  // Distinctive rules from each source must be present.
  assert.ok(bundle.includes('--accent: #2c6e92;'), 'bundle lost the theme.css accent token');
  assert.ok(bundle.includes('[data-text-size="large"]'), 'bundle lost the display-preference rules');
  assert.ok(bundle.includes('@keyframes settle-in'), 'bundle lost the motion keyframes');
  // The body after the header comment is exactly the four sources,
  // LF-normalised with trailing blank lines stripped, one blank line apart.
  const body = bundle.slice(bundle.indexOf('*/') + 2);
  const parts = ['assets/css/theme.css', 'assets/css/site-polish.css', 'assets/css/site-theme.css', 'assets/css/motion.css']
    .map((rel) => read(rel).replace(/\r\n/g, '\n').replace(/\n+$/, ''));
  assert.equal(body, `\n${parts.join('\n\n')}\n`, 'bundle body is not the four sources concatenated');
});

test('shared helpers keep their public API', () => {
  assert.ok(read('assets/js/dialog.js').includes('window.siteDialog'), 'dialog.js lost window.siteDialog');
  for (const method of ['alert', 'confirm', 'prompt', 'choice']) {
    assert.ok(read('assets/js/dialog.js').includes(method), `dialog.js lost siteDialog.${method}`);
  }
  const lastKnown = read('assets/js/last-known.js');
  assert.ok(lastKnown.includes('window.ChloeLastKnown'), 'last-known.js lost window.ChloeLastKnown');
  for (const method of ['read', 'write', 'fetchShared', 'loadJson']) {
    assert.ok(lastKnown.includes(method), `last-known.js lost ChloeLastKnown.${method}`);
  }
  assert.ok(lastKnown.includes('charlotte-last-known:'), 'last-known.js lost its storage prefix');
  assert.ok(read('assets/js/request-cache.js').includes('window.requestCache'), 'request-cache.js lost window.requestCache');
  const formatTime = read('assets/js/format-time.js');
  assert.ok(formatTime.includes('formatTime12h'), 'format-time.js lost formatTime12h');
  assert.ok(formatTime.includes('formatDateTime12h'), 'format-time.js lost formatDateTime12h');
  assert.ok(formatTime.includes('en-AU'), 'format-time.js lost the en-AU day-first dates');
});
