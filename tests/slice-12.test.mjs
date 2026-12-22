import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 12 — live and shared part 1: page/script wiring after the rework.
// Behaviour itself is pinned by watch-together.test.mjs,
// whiteboard-shapes.test.mjs and presence.test.mjs (music only); these
// tests pin that the reworked pages still load the same scripts, keep the
// same element IDs and talk to the same APIs. Sync model, settled in code:
// watch polls /api/watch-together (GitHub-backed queue, 5 s active / 15 s
// paused / 30 s idle); whiteboard polls /api/whiteboard every 2 s with
// strokes normalised 0–1. Neither uses a WebSocket or the Durable Object.
// presence.js is the Slice 2 shared-Spotify-music rewrite — nothing in it
// reports who is online; the "who is online" surface is the games page
// livePresence line (question-room WebSocket state message), reworked in
// Slice 11 as part of games.html.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = ['watch.html', 'whiteboard.html'];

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

test('watch page keeps its ids, queue and bumped script', () => {
  const html = read('watch.html');
  for (const id of ['nowPlayingMeta', 'nowPlayingTitle', 'watchAddButton',
    'watchAddInput', 'watchAddStatus', 'watchPlayer', 'watchQueue',
    'watchSyncNote', 'watchingAs']) {
    assert.ok(html.includes(`id="${id}"`), `watch is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/watch-together.js?v=3'),
    'watch should load watch-together.js?v=3');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'watch should load avatar.js?v=8');
  const js = read('assets/js/watch-together.js');
  assert.ok(js.includes("fetch('/api/watch-together'"), 'watch-together should poll /api/watch-together');
  assert.ok(js.includes('POLL_ACTIVE_MS = 5000'), 'watch-together should keep its 5 s active poll');
  assert.ok(js.includes('POLL_IDLE_MS = 30000'), 'watch-together should keep its 30 s idle poll');
  assert.ok(!js.includes('WebSocket'), 'watch-together should keep no WebSocket sync');
});

test('whiteboard page keeps its ids, tools and bumped script', () => {
  const html = read('whiteboard.html');
  for (const id of ['board', 'boardCounts', 'boardStatus', 'boardWrap',
    'clearBtn', 'colourPicker', 'colourRow', 'expandBtn', 'gridToggle',
    'sizeRow', 'toolRow', 'undoBtn']) {
    assert.ok(html.includes(`id="${id}"`), `whiteboard is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/whiteboard.js?v=6'),
    'whiteboard should load whiteboard.js?v=6');
  assert.ok(html.includes("from './assets/js/whiteboard-shapes.js?v=1'"),
    'whiteboard should import whiteboard-shapes.js?v=1');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'whiteboard should load avatar.js?v=8');
  const js = read('assets/js/whiteboard.js');
  assert.ok(js.includes('POLL_MS = 2000'), 'whiteboard should keep its 2 s poll');
  assert.ok(js.includes("fetch('/api/whiteboard'"), 'whiteboard should poll /api/whiteboard');
  assert.ok(!js.includes('var '), 'whiteboard should carry no var declarations after the rework');
  assert.ok(!js.includes('WebSocket'), 'whiteboard should keep no WebSocket sync');
});

test('presence stays music-only: no online reporting anywhere in it', () => {
  const js = read('assets/js/presence.js');
  assert.ok(js.includes('shared-music'), 'presence should keep the shared-music widget');
  // The header comment mentions the removed pill by name; the check is
  // that no code reads or renders online state.
  assert.ok(!js.includes('msg.online'), 'presence should not read online users from room state');
  assert.ok(!js.includes('is here'), 'presence should not render an online line');
  assert.ok(js.includes('spotify-playback'), 'presence should keep its playback sync messages');
  // The who-is-online surface lives on the games page, not here.
  const games = read('games.html');
  assert.ok(games.includes('id="livePresence"'), 'games should keep the livePresence line');
  assert.ok(games.includes("msg.online"), 'games should read online users from the room state message');
});

test('no service-worker cache bump: no precached Slice 12 script changed', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache is v48');
  assert.ok(!sw.includes('watch-together.js') && !sw.includes('whiteboard.js')
    && !sw.includes('whiteboard-shapes.js'),
    'no changed Slice 12 script should be precached');
  // presence.js IS precached (?v=3) but did not change in this slice.
  assert.ok(sw.includes("'/assets/js/presence.js?v=3'"),
    'precache should keep presence.js?v=3');
});
