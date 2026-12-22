import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 7 — mood, plant and care: page/script wiring after the rework.
// Behaviour itself is pinned by plant.test.mjs, plant-api.test.mjs,
// custom-moods-api.test.mjs, trackers.test.mjs and bathroom-edit.test.mjs;
// these tests pin that the reworked pages still load the same scripts,
// keep the same element IDs, and talk to the same APIs.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = ['mood.html', 'plant.html', 'bathroom.html', 'widgets.html'];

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

test('mood page keeps its ids, APIs and inline-style classes', () => {
  const html = read('mood.html');
  for (const id of ['logTitle', 'moodChoices', 'intensity', 'intensityValue', 'moodNote',
    'moodEntries', 'saveMood', 'moodStatus', 'customEmoji', 'customName', 'addCustomMood',
    'customMoodStatus', 'ownCustomMoods', 'calMonth', 'prevMonth', 'nextMonth', 'moodCal',
    'stats', 'partnerCheck', 'trend']) {
    assert.ok(html.includes(`id="${id}"`), `mood is missing #${id}`);
  }
  assert.ok(html.includes('/api/custom-moods'), 'mood should still use /api/custom-moods');
  assert.ok(html.includes('/api/question-room'), 'mood should still use the question room');
  assert.ok(html.includes("localStorage.getItem('charlotte-user')"), 'mood should still read charlotte-user');
  // The three static inline styles became classes in the rework.
  for (const cls of ['hero-eyebrow', 'mood-entries', 'save-row']) {
    assert.ok(html.includes(cls), `mood should use .${cls}`);
  }
  // All 13 built-in moods are still offered.
  assert.equal((html.match(/class="mood-btn"/g) || []).length, 13, 'mood should offer 13 built-in moods');
});

test('plant page keeps its ids and module load', () => {
  const html = read('plant.html');
  assert.ok(html.includes('<script type="module" src="assets/js/plant.js?v=2"></script>'),
    'plant should load plant.js?v=2 as a module (unchanged in Slice 7)');
  for (const id of ['previewNote', 'plantEmoji', 'plantName', 'plantStage', 'plantBlurb',
    'plantProgress', 'plantProgressLabel', 'waterBtn', 'wateredLine', 'plantStats',
    'plantStatus', 'renameForm', 'renameInput', 'renameBtn']) {
    assert.ok(html.includes(`id="${id}"`), `plant is missing #${id}`);
  }
});

test('bathroom page keeps its ids, form fields and bumped script tag', () => {
  const html = read('bathroom.html');
  assert.ok(html.includes('assets/js/bathroom.js?v=3'), 'bathroom should load bathroom.js?v=3');
  assert.ok(html.includes('assets/js/format-time.js?v=1'), 'bathroom should load format-time.js?v=1');
  for (const id of ['bathroomPeople', 'bathroomStatus', 'leaderboardCaption',
    'bathroomLeaderboard', 'leaderboardNote', 'bathroomLaterForm', 'bathroomLaterStatus',
    'bathroomEvents']) {
    assert.ok(html.includes(`id="${id}"`), `bathroom is missing #${id}`);
  }
  for (const period of ['day', 'month', 'year', 'all']) {
    assert.ok(html.includes(`data-leaderboard-period="${period}"`),
      `bathroom leaderboard is missing the ${period} tab`);
  }
  assert.ok(html.includes('name="startAt"'), 'later form should keep startAt');
  assert.ok(html.includes('name="returnAt"'), 'later form should keep returnAt');
  // One merged style block, and the .person p override still comes last.
  assert.equal((html.match(/<style>/g) || []).length, 1,
    'bathroom should have a single merged <style> block');
  const first = html.indexOf('min-height: 2.8em');
  const override = html.indexOf('min-height: 3.3em');
  assert.ok(first !== -1 && override !== -1 && first < override,
    'bathroom .person p override order changed');
});

test('bathroom script still talks to the same APIs', () => {
  const js = read('assets/js/bathroom.js');
  assert.ok(js.includes('/api/question-room'), 'bathroom.js should use the question room');
  assert.ok(js.includes('/api/profile?user='), 'bathroom.js should fetch profile photos');
  assert.ok(js.includes("localStorage.getItem('charlotte-user')"),
    'bathroom.js should still read charlotte-user');
});

test('widgets page keeps its ids and the precache cache was bumped', () => {
  const html = read('widgets.html');
  assert.ok(html.includes('id="install-command"'), 'widgets is missing #install-command');
  assert.ok(html.includes('id="installToggle"'), 'widgets is missing #installToggle');
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache is v48 (widgets.html is precached and changed)');
  assert.ok(sw.includes("'/widgets.html'"), 'widgets.html should stay precached');
});
