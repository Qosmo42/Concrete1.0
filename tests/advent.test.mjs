import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADVENT_YEAR,
  DOOR_COUNT,
  SURPRISES,
  GRID_ORDER,
  surpriseForDay,
  isDoorUnlocked,
  isToday,
  doorOpensLabel,
  doorState,
  normalizeOpened,
  openDoor,
  totalTokens,
} from '../assets/js/advent.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the calendar has one surprise for every day of December', function () {
  assert.equal(ADVENT_YEAR, 2026);
  assert.equal(DOOR_COUNT, 25);
  assert.equal(SURPRISES.length, 25);
  const days = SURPRISES.map(function (s) { return s.day; }).sort(function (a, b) { return a - b; });
  assert.deepEqual(days, Array.from({ length: 25 }, function (_, i) { return i + 1; }));
});

test('every surprise is well formed', function () {
  const kinds = new Set(['tokens', 'note', 'do', 'game']);
  for (const s of SURPRISES) {
    assert.ok(kinds.has(s.kind), 'bad kind on day ' + s.day);
    assert.ok(typeof s.title === 'string' && s.title.trim().length >= 2, 'short title on day ' + s.day);
    assert.ok(typeof s.text === 'string' && s.text.trim().length >= 10, 'short text on day ' + s.day);
    assert.ok(s.text.length <= 200, 'text too long on day ' + s.day);
    if (s.kind === 'tokens') {
      assert.ok(Number.isInteger(s.tokens) && s.tokens > 0, 'bad token amount on day ' + s.day);
      assert.equal(s.link, undefined, 'token door should not link anywhere: day ' + s.day);
    } else if (s.kind === 'game') {
      assert.ok(typeof s.link === 'string' && s.link.endsWith('.html'), 'game door needs a page link: day ' + s.day);
      assert.ok(fs.existsSync(path.join(root, s.link)), 'game door links to a missing page: ' + s.link);
    } else {
      assert.equal(s.link, undefined, 'note/do door should not link anywhere: day ' + s.day);
    }
  }
});

test('token doors add up to a modest total', function () {
  assert.equal(totalTokens(), 40);
  for (const s of SURPRISES) {
    if (s.kind === 'tokens') assert.ok(s.tokens <= 10, 'one door gives too much: day ' + s.day);
  }
});

test('no surprise mentions kissing', function () {
  for (const s of SURPRISES) {
    assert.ok(!/kiss/i.test(s.title + ' ' + s.text), 'kissing mention on day ' + s.day);
  }
});

test('the grid order scrambles the doors but keeps all 25', function () {
  assert.equal(GRID_ORDER.length, 25);
  const sorted = [...GRID_ORDER].sort(function (a, b) { return a - b; });
  assert.deepEqual(sorted, Array.from({ length: 25 }, function (_, i) { return i + 1; }));
  assert.notDeepEqual(GRID_ORDER, Array.from({ length: 25 }, function (_, i) { return i + 1; }));
});

test('doors unlock on their day in December', function () {
  const dec2 = new Date(2026, 11, 2);
  assert.equal(isDoorUnlocked(1, dec2), true);
  assert.equal(isDoorUnlocked(2, dec2), true);
  assert.equal(isDoorUnlocked(3, dec2), false);
  assert.equal(isDoorUnlocked(25, dec2), false);
  assert.equal(isDoorUnlocked(25, new Date(2026, 11, 25)), true);
  assert.equal(isDoorUnlocked(25, new Date(2026, 11, 26)), true);
});

test('every door stays locked before December and open after Christmas', function () {
  assert.equal(isDoorUnlocked(1, new Date(2026, 10, 30)), false);
  assert.equal(isDoorUnlocked(25, new Date(2026, 10, 30)), false);
  assert.equal(isDoorUnlocked(1, new Date(2027, 0, 5)), true);
  assert.equal(isDoorUnlocked(25, new Date(2027, 0, 5)), true);
  assert.equal(isDoorUnlocked(0, new Date(2026, 11, 25)), false);
  assert.equal(isDoorUnlocked(26, new Date(2026, 11, 25)), false);
  assert.equal(isDoorUnlocked(3, 'not a date'), false);
});

test('today is only today', function () {
  const dec3 = new Date(2026, 11, 3);
  assert.equal(isToday(3, dec3), true);
  assert.equal(isToday(4, dec3), false);
  assert.equal(isToday(3, new Date(2026, 11, 4)), false);
});

test('a locked door says when it opens', function () {
  assert.equal(doorOpensLabel(3, new Date(2026, 11, 2)), 'Opens tomorrow');
  assert.equal(doorOpensLabel(5, new Date(2026, 11, 2)), 'Opens in 3 days');
  assert.equal(doorOpensLabel(5, new Date(2026, 10, 30)), 'Opens 5 December');
});

test('door state is locked, ready or opened', function () {
  const dec3 = new Date(2026, 11, 3);
  assert.equal(doorState(4, dec3, []), 'locked');
  assert.equal(doorState(3, dec3, []), 'ready');
  assert.equal(doorState(3, dec3, [3]), 'opened');
  assert.equal(doorState(1, dec3, [1, 2]), 'opened');
});

test('saved opens are cleaned up', function () {
  assert.deepEqual(normalizeOpened([3, 1, 3, 99, 0, 'two']), [1, 3]);
  assert.deepEqual(normalizeOpened('[2, 5]'), [2, 5]);
  assert.deepEqual(normalizeOpened('junk'), []);
  assert.deepEqual(normalizeOpened(null), []);
  assert.deepEqual(normalizeOpened({}), []);
});

test('opening a door only works once it is unlocked', function () {
  const dec3 = new Date(2026, 11, 3);
  assert.deepEqual(openDoor([], 3, dec3), [3]);
  assert.deepEqual(openDoor([3], 3, dec3), [3]);
  assert.deepEqual(openDoor([], 4, dec3), []);
  assert.deepEqual(openDoor([1], 2, dec3), [1, 2]);
});

test('the page loads the site dialog and its own script', function () {
  const html = fs.readFileSync(path.join(root, 'advent.html'), 'utf8');
  assert.ok(html.includes('rel="manifest"'), 'advent page has no manifest link');
  assert.ok(html.includes('theme-color'), 'advent page has no theme-color');
  assert.ok(html.includes('assets/js/dialog.js'), 'advent page does not load dialog.js');
  assert.ok(html.includes('assets/js/advent.js?v=2'), 'advent page does not load advent.js');
  assert.ok(html.includes('id="adventGrid"'), 'advent page has no door grid');
});

test('the hub links to the advent calendar once', function () {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal(
    (html.match(/class="calm-row" href="advent\.html"/g) || []).length,
    1,
    'the hub should link to the advent calendar exactly once'
  );
  assert.ok(html.includes('Advent calendar'), 'hub link has no Advent calendar title');
});

test('surpriseForDay finds each door', function () {
  for (let day = 1; day <= 25; day++) {
    const s = surpriseForDay(day);
    assert.ok(s, 'no surprise for day ' + day);
    assert.equal(s.day, day);
  }
  assert.equal(surpriseForDay(26), null);
});
