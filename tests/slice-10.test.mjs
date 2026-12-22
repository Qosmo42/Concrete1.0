import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 10 — roll-ups and hub fill-in: page/script wiring after the rework.
// Behaviour itself is pinned by hub-pins.test.mjs, next-up.test.mjs,
// on-this-day.test.mjs and secrets-journey.test.mjs; these tests pin that
// the reworked pages still load the same scripts, keep the same element IDs
// and talk to the same APIs, and that the hub is fully populated.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = ['achievements.html', 'stats.html', 'discoveries.html'];

test('every slice page loads the shared bundle once and no other shared sheet', () => {
  for (const page of pages) {
    const html = read(page);
    assert.equal(
      (html.match(/site-bundle\.css\?v=5/g) || []).length, 1,
      `${page} should load site-bundle.css?v=5 exactly once`,
    );
    assert.ok(!html.includes('assets/css/theme.css'), `${page} should not load theme.css`);
    assert.ok(!html.includes('assets/css/site-polish.css'), `${page} should not load site-polish.css directly`);
    assert.ok(!html.includes('assets/css/motion.css'), `${page} should not load motion.css directly`);
    assert.ok(!/dark|couple-theme|homeLayout/i.test(html), `${page} should carry no dark-mode/theme/layout code`);
  }
});

test('achievements page keeps its ids, badges and APIs', () => {
  const html = read('achievements.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'achievements should load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'achievements should load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'achievements should load stickers-overlay.js?v=4');
  for (const id of ['statsRow', 'earnedBadges', 'lockedBadges']) {
    assert.ok(html.includes(`id="${id}"`), `achievements is missing #${id}`);
  }
  // All 18 badges still defined, with the same ids and thresholds.
  // (The rework spaces the object literals: `id: 'first-note'`.)
  for (const id of ['first-note', 'note-10', 'note-50', 'first-photo', 'photo-10',
    'first-game', 'game-5', 'game-25', 'token-50', 'token-200', 'first-checkin',
    'safe-created', 'days-7', 'days-30', 'days-100', 'first-journal', 'first-mood',
    'mood-7']) {
    assert.ok(new RegExp(`id:\\s*'${id}'`).test(html), `achievements is missing the ${id} badge`);
  }
  assert.ok(html.includes("new Date('2025-02-11T00:00:00')"),
    'achievements should keep the same together-since date');
  for (const api of ['/api/notes', '/api/gallery', '/api/vault',
    '/api/question-room?view=playful-state', '/api/question-room?view=bathroom',
    '/api/question-room?view=journal']) {
    assert.ok(html.includes(api), `achievements should still use ${api}`);
  }
  assert.ok(html.includes('/api/question-room?view=mood&user='),
    'achievements should still fetch moods per user');
});

test('stats page keeps its ids, heatmap and APIs', () => {
  const html = read('stats.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'stats should load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'stats should load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'stats should load stickers-overlay.js?v=4');
  for (const id of ['statsGrid', 'heatmapSection', 'heatmapGrid',
    'milestonesSection', 'milestonesList']) {
    assert.ok(html.includes(`id="${id}"`), `stats is missing #${id}`);
  }
  assert.ok(html.includes("new Date('2025-02-11T00:00:00')"),
    'stats should keep the same together-since date');
  // Heatmap levels l1–l4 still defined.
  for (const level of ['l1', 'l2', 'l3', 'l4']) {
    assert.ok(html.includes(`.heatmap-cell.${level}`), `stats is missing heatmap level ${level}`);
  }
  for (const api of ['/api/notes', '/api/gallery', '/api/vault',
    '/api/question-room?view=playful-state', '/api/question-room?view=bathroom']) {
    assert.ok(html.includes(api), `stats should still use ${api}`);
  }
  // The playful-state fetch is made twice (tokens, then finds) — kept as-is.
  assert.equal(
    (html.match(/view=playful-state/g) || []).length, 2,
    'stats should keep both playful-state fetches',
  );
});

test('discoveries page keeps its ids and API', () => {
  const html = read('discoveries.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'discoveries should load avatar.js?v=8');
  assert.ok(html.includes('assets/js/format-time.js?v=1'), 'discoveries should load format-time.js?v=1');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'discoveries should load stickers-overlay.js?v=4');
  for (const id of ['chloeTokens', 'alexTokens', 'finds', 'empty']) {
    assert.ok(html.includes(`id="${id}"`), `discoveries is missing #${id}`);
  }
  assert.ok(html.includes('/api/question-room?view=playful-state'),
    'discoveries should still load playful-state');
  assert.ok(html.includes('href="bubble-pop.html"'),
    'discoveries should still link to bubble popping');
});

test('hub is fully populated and links the roll-up pages', () => {
  const html = read('index.html');
  for (const page of ['stats.html', 'achievements.html', 'discoveries.html']) {
    assert.ok(html.includes(`href="${page}"`), `hub should link to ${page}`);
  }
  // Every hub widget slot is present.
  for (const id of ['onThisDayCard', 'onThisDayBody', 'photoDayCard', 'photoDayCaption',
    'plantEmoji', 'plantName', 'plantStage', 'waterBtn', 'weekList',
    'wyrQuestion', 'wyrOptionA', 'wyrOptionB', 'nextUpOfflineNote']) {
    assert.ok(html.includes(`id="${id}"`), `hub is missing #${id}`);
  }
  assert.ok(html.includes('data-next-up="card"'), 'hub should keep the next-up card');
  // No hub navigation link points at the live site or any other external page.
  // (The preconnect/dns-prefetch <link> tags for ui-avatars.com and
  // googleapis.com are resource hints, not navigation — they are excluded.)
  for (const href of [...html.matchAll(/<a[^>]+href="([^"]+)"/g)].map((m) => m[1])) {
    assert.ok(!/^https?:\/\//.test(href), `hub links out to ${href}`);
  }
});

test('hub-pins is final: helpers, duplicate-key guard and hub wiring', () => {
  const js = read('assets/js/hub-pins.js');
  assert.ok(js.includes('wrappers.has(key)'), 'hub-pins has no duplicate-key guard');
  assert.ok(js.includes("PIN_STORAGE_KEY = 'charlotte-pinned-rows'"),
    'hub-pins should keep its storage key');
  assert.ok(read('index.html').includes('assets/js/hub-pins.js?v=4'),
    'hub should load hub-pins.js?v=4');
});

test('bumped Slice 10 scripts are wired in their pages', () => {
  assert.ok(read('index.html').includes('assets/js/journey.js?v=3'),
    'hub should load journey.js?v=3');
  assert.ok(read('index.html').includes('assets/js/on-this-day.js?v=4'),
    'hub should load on-this-day.js?v=4');
  assert.ok(read('index.html').includes('assets/js/next-up.js?v=7'),
    'hub should load next-up.js?v=7');
  assert.ok(read('calendar.html').includes('assets/js/next-up.js?v=7'),
    'calendar should load next-up.js?v=7');
  assert.ok(read('calendar.html').includes('assets/js/journey.js?v=3'),
    'calendar should load journey.js?v=3');
  for (const page of ['games.html', 'milestones.html', 'story.html']) {
    assert.ok(read(page).includes('assets/js/journey.js?v=3'),
      `${page} should load journey.js?v=3`);
  }
});

test('service worker cache was bumped and still precaches journey.js', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache should be v47 (precached journey.js changed)');
  assert.ok(sw.includes("'/assets/js/journey.js'"),
    'precache should keep the unversioned journey.js entry');
});
