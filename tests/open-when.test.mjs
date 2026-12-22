import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPEN_WHEN_LETTERS,
  storageKeyFor,
  loadOpened,
  saveOpened,
  markOpened,
  unmarkOpened,
  shouldMarkOpened,
  openedCount,
  formatOpenedDate,
} from '../assets/js/open-when-letters.js';

function fakeStorage(initial) {
  var store = new Map(Object.entries(initial || {}));
  return {
    getItem: function (key) { return store.has(key) ? store.get(key) : null; },
    setItem: function (key, value) { store.set(key, String(value)); },
    removeItem: function (key) { store.delete(key); },
  };
}

test('built-in letters are empty shells for Alex to fill in', function () {
  assert.equal(OPEN_WHEN_LETTERS.length, 8);
  var ids = new Set();
  OPEN_WHEN_LETTERS.forEach(function (letter) {
    assert.match(letter.id, /^[a-z0-9-]+$/, 'kebab-case id: ' + letter.id);
    assert.ok(!ids.has(letter.id), 'duplicate id: ' + letter.id);
    ids.add(letter.id);
    assert.ok(letter.emoji, 'emoji for ' + letter.id);
    assert.ok(letter.title.startsWith('Open when'), 'title for ' + letter.id);
    // Shells only: empty body and nothing written yet, so Alex can
    // write each one in his own words from the site.
    assert.deepEqual(letter.body, [], 'shell body must be empty: ' + letter.id);
    assert.equal(letter.written, '', 'shell written must be empty: ' + letter.id);
  });
});

test('opened state is per user and survives a round trip', function () {
  var storage = fakeStorage();
  assert.equal(storageKeyFor('Alex'), 'open-when-opened:Alex');
  assert.notEqual(storageKeyFor('Alex'), storageKeyFor('Chloe'));
  assert.deepEqual(loadOpened(storage, 'Alex'), {});
  var when = new Date(2026, 10, 28, 0, 5, 0);
  var opened = markOpened({}, 'miss-me', when);
  assert.equal(openedCount(opened), 1);
  saveOpened(storage, 'Alex', opened);
  var loaded = loadOpened(storage, 'Alex');
  assert.equal(loaded['miss-me'], when.toISOString());
  assert.deepEqual(loadOpened(storage, 'Chloe'), {});
  // Marking again replaces the date, it does not add a second entry.
  var again = markOpened(loaded, 'miss-me', new Date(2026, 10, 29, 9, 0, 0));
  assert.equal(openedCount(again), 1);
});

test('sealing a letter back up removes its opened mark', function () {
  var when = new Date(2026, 10, 28, 0, 5, 0);
  var opened = markOpened(markOpened({}, 'miss-me', when), 'cant-sleep', when);
  var sealed = unmarkOpened(opened, 'miss-me');
  assert.deepEqual(Object.keys(sealed), ['cant-sleep']);
  // The original map is untouched — unmark returns a new map.
  assert.equal(openedCount(opened), 2);
  // Sealing a letter that was never opened changes nothing.
  assert.deepEqual(unmarkOpened(sealed, 'miss-me'), sealed);
  assert.deepEqual(unmarkOpened({}, 'miss-me'), {});
  // A sealed letter can be opened again afterwards.
  assert.equal(openedCount(markOpened(sealed, 'miss-me', when)), 2);
});

test('only non-Alex opens break the seal', function () {
  assert.equal(shouldMarkOpened('Chloe'), true);
  assert.equal(shouldMarkOpened('guest'), true);
  assert.equal(shouldMarkOpened('Alex'), false);
});

test('a resealed letter looks closed again after a save/load round trip', function () {
  var storage = fakeStorage();
  var when = new Date(2026, 10, 28, 0, 5, 0);
  var opened = markOpened({}, 'miss-me', when);
  saveOpened(storage, 'Chloe', opened);
  assert.equal(openedCount(loadOpened(storage, 'Chloe')), 1);
  var sealed = unmarkOpened(loadOpened(storage, 'Chloe'), 'miss-me');
  saveOpened(storage, 'Chloe', sealed);
  assert.deepEqual(loadOpened(storage, 'Chloe'), {});
});

test('corrupt stored data starts fresh instead of breaking the page', function () {
  var storage = fakeStorage({ 'open-when-opened:Alex': 'not json{{' });
  assert.deepEqual(loadOpened(storage, 'Alex'), {});
  var arrayStorage = fakeStorage({ 'open-when-opened:Alex': '["miss-me"]' });
  assert.deepEqual(loadOpened(arrayStorage, 'Alex'), {});
});

test('opened dates format en-AU short', function () {
  var noon = new Date(2026, 10, 28, 12, 0, 0);
  assert.equal(formatOpenedDate(noon.toISOString()), '28 Nov 2026');
  assert.equal(formatOpenedDate('garbage'), 'garbage');
});
