import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MATCH_TOKENS,
  QUESTIONS,
  hashString,
  pickQuestionForDate,
  perthToday,
  formatDateKey,
  dayNumber,
  dateKeyForDayNumber,
  defaultState,
  normalizeState,
  dayEntry,
  hasPicked,
  bothPicked,
  isMatch,
  totalMatches,
  matchStreak,
  historyEntries,
  pickedLine,
} from '../assets/js/would-you-rather.js';

test('a match earns 2 tokens each', function () {
  assert.equal(MATCH_TOKENS, 2);
});

test('question list is a full year, clean, and has no duplicates', function () {
  assert.equal(QUESTIONS.length, 365, 'expected a year of questions, got ' + QUESTIONS.length);
  const seen = new Set();
  for (const q of QUESTIONS) {
    assert.equal(typeof q.a, 'string', JSON.stringify(q));
    assert.equal(typeof q.b, 'string', JSON.stringify(q));
    assert.ok(q.a.trim().length >= 2, 'option A too short: ' + q.a);
    assert.ok(q.b.trim().length >= 2, 'option B too short: ' + q.b);
    assert.notEqual(q.a.trim().toLowerCase(), q.b.trim().toLowerCase(), 'same option twice: ' + q.a);
    const pair = q.a.trim().toLowerCase() + ' || ' + q.b.trim().toLowerCase();
    const flipped = q.b.trim().toLowerCase() + ' || ' + q.a.trim().toLowerCase();
    assert.ok(!seen.has(pair) && !seen.has(flipped), 'duplicate question: ' + pair);
    seen.add(pair);
  }
});

test('the same date always picks the same question, and a year walks the whole list with no repeats', function () {
  const first = pickQuestionForDate('2026-12-02');
  assert.deepEqual(pickQuestionForDate('2026-12-02'), first);
  assert.ok(first.index >= 0 && first.index < QUESTIONS.length);
  assert.equal(first.a, QUESTIONS[first.index].a);
  assert.equal(first.b, QUESTIONS[first.index].b);
  const seen = new Set();
  for (let d = 1; d <= 365; d++) {
    const date = new Date(Date.UTC(2026, 0, d));
    const key = date.toISOString().slice(0, 10);
    seen.add(pickQuestionForDate(key).index);
  }
  assert.equal(seen.size, 365, 'only ' + seen.size + ' distinct questions over a year');
});

test('hashString is stable', function () {
  assert.equal(hashString('2026-12-02'), hashString('2026-12-02'));
  assert.notEqual(hashString('2026-12-02'), hashString('2026-12-03'));
});

test('perthToday returns a YYYY-MM-DD date', function () {
  assert.match(perthToday(new Date('2026-12-01T20:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);
  // 20:00 UTC is 04:00 the next day in Perth.
  assert.equal(perthToday(new Date('2026-12-01T20:00:00Z')), '2026-12-02');
});

test('formatDateKey renders a friendly date', function () {
  assert.equal(formatDateKey('2026-12-02'), '2 Dec 2026');
  assert.equal(formatDateKey('junk'), 'junk');
});

test('dayNumber and dateKeyForDayNumber round-trip', function () {
  assert.equal(dateKeyForDayNumber(dayNumber('2026-12-02')), '2026-12-02');
  assert.equal(dayNumber('2026-12-03') - dayNumber('2026-12-02'), 1);
});

test('normalizeState drops junk and prunes days older than 120 days', function () {
  assert.deepEqual(normalizeState(null), { days: {} });
  assert.deepEqual(normalizeState({ days: 'nope' }), { days: {} });
  const raw = {
    days: {
      '2026-12-02': { Alex: 'a', Chloe: 'b' },
      '2026-12-01': { Alex: 'c', Chloe: 'a', Someone: 'a' },
      '2026-06-01': { Alex: 'a', Chloe: 'a' },
      'not-a-date': { Alex: 'a' },
      '2026-12-03': {},
    }
  };
  assert.deepEqual(normalizeState(raw, '2026-12-02'), {
    days: {
      '2026-12-02': { Alex: 'a', Chloe: 'b' },
      '2026-12-01': { Chloe: 'a' },
    }
  });
});

test('dayEntry, hasPicked, bothPicked and isMatch', function () {
  const state = defaultState();
  assert.equal(dayEntry(state, '2026-12-02'), null);
  assert.equal(hasPicked(null, 'Alex'), false);
  assert.equal(bothPicked(null), false);
  assert.equal(isMatch(null), false);
  state.days['2026-12-02'] = { Alex: 'a' };
  const entry = dayEntry(state, '2026-12-02');
  assert.equal(hasPicked(entry, 'Alex'), true);
  assert.equal(hasPicked(entry, 'Chloe'), false);
  assert.equal(bothPicked(entry), false);
  assert.equal(isMatch(entry), false);
  state.days['2026-12-02'] = { Alex: 'a', Chloe: 'a' };
  assert.equal(bothPicked(dayEntry(state, '2026-12-02')), true);
  assert.equal(isMatch(dayEntry(state, '2026-12-02')), true);
  state.days['2026-12-02'] = { Alex: 'a', Chloe: 'b' };
  assert.equal(isMatch(dayEntry(state, '2026-12-02')), false);
});

test('totalMatches counts only days both picked the same', function () {
  const state = {
    days: {
      '2026-11-29': { Alex: 'a', Chloe: 'a' },
      '2026-11-30': { Alex: 'a', Chloe: 'b' },
      '2026-12-01': { Alex: 'b' },
      '2026-12-02': { Alex: 'b', Chloe: 'b' },
    }
  };
  assert.equal(totalMatches(state), 2);
  assert.equal(totalMatches(defaultState()), 0);
});

test('matchStreak counts consecutive matched days back from today', function () {
  const matched = (day) => ({ [day]: { Alex: 'a', Chloe: 'a' } });
  // Today and yesterday matched, the day before was a mismatch.
  let state = {
    days: {
      ...matched('2026-12-02'),
      ...matched('2026-12-01'),
      '2026-11-30': { Alex: 'a', Chloe: 'b' },
    }
  };
  assert.equal(matchStreak(state, '2026-12-02'), 2);
  // Today not answered yet: the streak starts from yesterday.
  state = {
    days: {
      '2026-12-02': { Alex: 'a' },
      ...matched('2026-12-01'),
      ...matched('2026-11-30'),
    }
  };
  assert.equal(matchStreak(state, '2026-12-02'), 2);
  // A gap breaks the streak.
  state = {
    days: {
      ...matched('2026-12-02'),
      ...matched('2026-12-01'),
      ...matched('2026-11-29'),
    }
  };
  assert.equal(matchStreak(state, '2026-12-02'), 2);
  // One matched day only.
  state = { days: matched('2026-12-02') };
  assert.equal(matchStreak(state, '2026-12-02'), 1);
  assert.equal(matchStreak(defaultState(), '2026-12-02'), 0);
});

test('historyEntries lists past days newest first, capped', function () {
  const state = {
    days: {
      '2026-11-28': { Alex: 'a', Chloe: 'b' },
      '2026-11-30': { Alex: 'a', Chloe: 'a' },
      '2026-12-01': { Alex: 'b', Chloe: 'b' },
      '2026-12-02': { Alex: 'a', Chloe: 'a' },
    }
  };
  const all = historyEntries(state, '2026-12-02', 7);
  assert.deepEqual(all.map((e) => e.date), ['2026-12-01', '2026-11-30', '2026-11-28']);
  assert.equal(historyEntries(state, '2026-12-02', 2).length, 2);
  assert.deepEqual(historyEntries(defaultState(), '2026-12-02'), []);
});

test('pickedLine describes each waiting state', function () {
  assert.match(pickedLine(null, 'Alex'), /first/);
  assert.match(pickedLine({ Alex: 'a' }, 'Alex'), /waiting for Chloe/);
  assert.match(pickedLine({ Chloe: 'b' }, 'Alex'), /already picked/);
  assert.match(pickedLine({ Alex: 'a', Chloe: 'a' }, 'Alex'), /matched/);
  assert.match(pickedLine({ Alex: 'a', Chloe: 'b' }, 'Alex'), /Opposites/);
});
