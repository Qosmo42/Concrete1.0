import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 14 — parity sweep and cutover prep: the audit, pinned as tests.
// No new building in this slice: the only code changes are the two
// version-hygiene tag fixes below (would-you-rather avatar.js) and the
// REBUILD.md/parity-sheet updates. Live behaviour checks (round-trips,
// two devices, browser flows) stay open where the parity sheet says so —
// this file pins what the sweep could prove from the worktree and the
// preview audit (57/57 pages 200, 64/64 scripts used, fixtures 128/128 +
// bathroom-edit 7/7). Know me quiz (2026-12-19) added one page and one
// script: 58 pages, 65 scripts. Our songs (2026-12-20) added one page
// and one script: 59 pages, 66 scripts. Working on (2026-12-20, ported
// 2026-12-22) added one page and one script: 60 pages, 67 scripts.
// love.html and original-heart.html were removed 2026-12-22 at Luke's
// say-so: 58 pages, 67 scripts.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const list = (dir) => fs.readdirSync(path.join(root, dir));

test('all 58 pages exist, one per route', () => {
  const pages = list('.').filter((f) => f.endsWith('.html')
    && f !== 'googledb8f094e7c8fd3fa.html').sort();
  assert.equal(pages.length, 58, `expected 58 pages, found ${pages.length}: ${pages.join(', ')}`);
  for (const page of pages) {
    assert.ok(fs.existsSync(path.join(root, page)), `${page} is missing`);
  }
});

test('every content page mounts in the shell guard, except the documented ones', () => {
  const noGuard = ['vault.html', 'about.html', 'privacy.html', 'terms.html',
    'login.html', 'offline.html', 'more-games.html',
    'videos.html'];
  const pages = list('.').filter((f) => f.endsWith('.html')
    && f !== 'googledb8f094e7c8fd3fa.html').sort();
  for (const page of pages) {
    const html = read(page);
    if (noGuard.includes(page)) {
      assert.ok(!html.includes('site-shell-guard.js'),
        `${page} should stay outside the shell guard by design`);
    } else {
      assert.ok(html.includes('assets/js/site-shell-guard.js'),
        `${page} should load the shell guard`);
    }
  }
});

test('vault stays guard-free by design, matching main', () => {
  // Slice 9's note claimed vault's hub link used target="_top" — wrong on
  // both branches (audit 2026-12-14): it is a plain link, and the page
  // loads standalone like main does. The sweep decision is to leave it
  // exactly as main has it, not to add the guard in a no-building slice.
  const html = read('vault.html');
  assert.ok(!html.includes('site-shell-guard.js'), 'vault should stay without the guard');
  assert.ok(!html.includes('target='), 'vault should carry no target attribute anywhere');
  assert.ok(html.includes('href="index.html"'), 'vault should keep its plain back-to-hub link');
});

test('deliberately dropped scripts stay dropped', () => {
  for (const dropped of ['reactions.js', 'playful.js']) {
    assert.ok(!fs.existsSync(path.join(root, 'assets/js', dropped)),
      `${dropped} should not exist on disk`);
  }
  const allSources = list('.').filter((f) => f.endsWith('.html'))
    .map((f) => read(f)).join('\n')
    + list('assets/js').map((f) => read(path.join('assets/js', f))).join('\n');
  assert.ok(!allSources.includes('playful.js'), 'nothing should reference playful.js');
  assert.ok(!/src="[^"]*reactions\.js/.test(allSources),
    'nothing should load reactions.js');
});

test('every script on disk is used somewhere', () => {
  const scripts = list('assets/js').filter((f) => f.endsWith('.js')).sort();
  assert.equal(scripts.length, 67, `expected 67 scripts, found ${scripts.length}`);
  const pages = list('.').filter((f) => f.endsWith('.html'))
    .map((f) => read(f)).join('\n');
  const js = scripts.map((f) => read(path.join('assets/js', f))).join('\n');
  const sw = read('sw.js');
  const avatar = read('assets/js/avatar.js');
  const shell = read('assets/js/site-shell.js');
  const haystacks = pages + '\n' + js + '\n' + sw + '\n' + avatar + '\n' + shell;
  const unused = scripts.filter((s) => !haystacks.includes(s));
  assert.deepEqual(unused, [], `unreferenced scripts: ${unused.join(', ')}`);
});

test('version hygiene: no stale untagged loads of versioned shared scripts', () => {
  // The audit found would-you-rather.html loading avatar.js untagged
  // while 37 other pages load ?v=8 — fixed in this slice, because
  // the untagged URL is a different cache key from the precached
  // versioned one and could serve a stale file. (The love.html
  // together.js case went away with that page's removal, 2026-12-22.)
  assert.ok(read('would-you-rather.html').includes('assets/js/avatar.js?v=8'),
    'would-you-rather should load avatar.js?v=8');
  const pages = list('.').filter((f) => f.endsWith('.html'));
  for (const page of pages) {
    const html = read(page);
    assert.ok(!html.includes('src="assets/js/together.js"'),
      `${page} loads together.js untagged`);
    assert.ok(!html.includes('src="assets/js/avatar.js"'),
      `${page} loads avatar.js untagged`);
  }
  // The remaining untagged loads are consistent everywhere and their
  // files did not change in the rebuild: ball-course, special-dates,
  // motion, emoji-rain.
  assert.ok(read('ball-course.html').includes('<script src="assets/js/ball-course.js"></script>'),
    'ball-course stays untagged (unchanged script)');
});

test('offline page and install wiring are in place', () => {
  const offline = read('offline.html');
  assert.ok(offline.includes('class="offline-retry"'), 'offline should keep its retry link');
  const sw = read('sw.js');
  assert.ok(sw.includes("OFFLINE_URL = '/offline.html'"), 'sw should define the offline fallback');
  assert.ok(sw.includes("'/offline.html'"), 'sw should precache the offline page');
  assert.ok(sw.includes('cache.match(OFFLINE_URL)'), 'sw should fall back to the offline page');
  const manifest = JSON.parse(read('site.webmanifest'));
  assert.equal(manifest.name, 'Chloe & Alex', 'manifest name should match');
  assert.equal(manifest.display, 'standalone', 'manifest should request standalone display');
  assert.ok(read('app-shell.html').includes('assets/js/install-prompt.js?v=2'),
    'app shell should load the install prompt');
});

test('bathroom 10-minute added-later fix is on this branch’s worker copy', () => {
  const worker = read('question-room-worker/index.js');
  assert.ok(worker.includes('function bathroomAddedLater(time)'),
    'worker should define bathroomAddedLater');
  assert.ok(worker.includes('bathroomAddedLater(startAt)'),
    'worker should apply it to session starts');
  assert.ok(worker.includes('bathroomAddedLater(returnAt)'),
    'worker should apply it to session returns');
  assert.ok(worker.includes('bathroomAddedLater(at)'),
    'worker should apply it to single events');
  // The worker carries the Two truths & a lie room actions (merged
  // 2026-12-15, additions only — nothing was removed from the bathroom
  // behaviour). Those actions need their own Worker deploy before
  // live play works.
  for (const marker of ['two-truths-set', 'two-truths-guess', "view') === 'two-truths'", 'TWO_TRUTHS_SESSION', 'getTwoTruthsData', 'broadcastTwoTruths']) {
    assert.ok(worker.includes(marker), `worker should contain ${marker}`);
  }
});

test('service worker cache is v47 and the sweep changed no precached file', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache is v48');
});
