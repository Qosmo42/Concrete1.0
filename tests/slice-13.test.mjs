import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 13 — live and shared part 2: page/script wiring after the rework.
// Behaviour itself is pinned by four-in-a-row.test.mjs,
// four-in-a-row-live.test.mjs and story.test.mjs; these tests pin that the
// reworked pages still load the same scripts, keep the same element IDs and
// talk to the same APIs. Settled in code: story is SOLO and READ-ONLY (it
// only GETs timeline, calendar, mood and gallery) — no two-device check
// applies; four-in-a-row is the live one (question-room WebSocket,
// LIVE_SESSION 2000-01-03). The worker's storage keys and state shape are
// untouched — client only.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = ['question-night.html', 'four-in-a-row.html', 'story.html'];

test('every slice page loads the shared bundle once and no other shared sheet', () => {
  // story.html is self-styled by design (Slice 2) — it loads no shared
  // sheet, so it is checked separately below.
  for (const page of ['question-night.html', 'four-in-a-row.html']) {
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

test('story stays self-styled by design: no shared sheet', () => {
  const html = read('story.html');
  assert.ok(!html.includes('site-bundle.css'), 'story should load no shared sheet (self-styled by design)');
  assert.ok(!/dark|couple-theme|homeLayout/i.test(html), 'story should carry no dark-mode/theme/layout code');
});

test('question-night keeps its ids, room protocol and draft keys', () => {
  const html = read('question-night.html');
  for (const id of ['bankCount', 'connectionStatus', 'count-chloe',
    'count-alex', 'drawButton', 'drawMoreButton', 'historyPanel',
    'presence-chloe', 'presence-alex', 'questionBank', 'questionForm',
    'questionHistory', 'readyButton', 'roomMessage', 'sessionPanel',
    'sessionQuestions']) {
    assert.ok(html.includes(`id="${id}"`), `question-night is missing #${id}`);
  }
  // WebSocket room protocol, unchanged: state/refresh/ping/ready messages,
  // add/draw/answer/delete actions, per-user draft keys.
  for (const token of ["'state'", "'refresh'", "'ping'", "'ready'",
    "action: 'add'", "action: 'draw'", "action: 'answer'",
    "charlotte-question-draft:", "charlotte-answer-draft:"]) {
    assert.ok(html.includes(token), `question-night lost ${token}`);
  }
  assert.ok(html.includes('/api/question-room?user='),
    'question-night should open the question-room socket');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'question-night should load avatar.js?v=8');
});

test('four-in-a-row page keeps its ids and bumped live script', () => {
  const html = read('four-in-a-row.html');
  for (const id of ['chloeWins', 'fourAgain', 'fourBoard',
    'fourColourChloe', 'fourColourAlex', 'fourConfetti', 'fourDropRow',
    'fourResetTally', 'fourStatus', 'fourTurn', 'alexWins', 'tokenCount']) {
    assert.ok(html.includes(`id="${id}"`), `four-in-a-row is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/four-in-a-row.js?v=5'),
    'four-in-a-row should load four-in-a-row.js?v=5');
  const js = read('assets/js/four-in-a-row.js');
  assert.ok(js.includes("LIVE_SESSION = '2000-01-03'"),
    'four-in-a-row should keep its live session date');
  assert.ok(js.includes("action: 'four-in-a-row-colour'"),
    'four-in-a-row should keep its colour action');
  assert.ok(js.includes("action: 'playful-award'"),
    'four-in-a-row should keep its token award');
  assert.ok(js.includes('/api/question-room?view=four-in-a-row'),
    'four-in-a-row should keep its state view');
  assert.ok(!js.includes('var '), 'four-in-a-row should carry no var declarations after the rework');
});

test('story page keeps its ids and bumped solo script', () => {
  const html = read('story.html');
  for (const id of ['story-count', 'story-days', 'story-share', 'story-status',
    'story-timeline']) {
    assert.ok(html.includes(`id="${id}"`), `story is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/story.js?v=3'),
    'story should load story.js?v=3');
  const js = read('assets/js/story.js');
  assert.ok(js.includes("TOGETHER_SINCE_KEY = '2025-02-11'"),
    'story should keep its together-since key');
  for (const api of ['/api/timeline', '/api/calendar', '/api/gallery']) {
    assert.ok(js.includes(api), `story should still read ${api}`);
  }
  assert.ok(js.includes('/api/question-room?view=mood'),
    'story should still read both partners’ moods');
  assert.ok(!js.includes('WebSocket'), 'story should keep no live sync (solo, read-only)');
  assert.ok(!js.includes('var '), 'story should carry no var declarations after the rework');
});

test('no service-worker cache bump: no precached Slice 13 script changed', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache is v48');
  assert.ok(!sw.includes('four-in-a-row.js') && !sw.includes('story.js'),
    'no Slice 13 script should be precached');
});
