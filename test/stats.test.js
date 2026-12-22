import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentStreak, longestStreak, computeStats, percentile } from '../src/stats.js';

const mk = (counts) => counts.map((count, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, count }));

test('current streak counts back from an active today', () => {
  const s = currentStreak(mk([1, 0, 2, 3, 4]));
  assert.deepEqual(s, { length: 3, start: '2026-01-03', end: '2026-01-05', includesToday: true });
});

test('an empty today does not break the current streak', () => {
  const s = currentStreak(mk([0, 1, 1, 0]));
  assert.deepEqual(s, { length: 2, start: '2026-01-02', end: '2026-01-03', includesToday: false });
});

test('empty today and empty yesterday mean the streak is over', () => {
  assert.equal(currentStreak(mk([5, 5, 0, 0])).length, 0);
});

test('streaks on empty and all-zero series are 0', () => {
  assert.equal(currentStreak([]).length, 0);
  assert.equal(currentStreak(mk([0])).length, 0);
  assert.equal(longestStreak(mk([0, 0, 0])).length, 0);
});

test('a single active today is a streak of 1', () => {
  assert.equal(currentStreak(mk([0, 0, 7])).length, 1);
});

test('longest streak finds the longest run, preferring the most recent tie', () => {
  assert.deepEqual(longestStreak(mk([1, 1, 0, 1, 1, 1, 0, 1])), { length: 3, start: '2026-01-04', end: '2026-01-06' });
  assert.deepEqual(longestStreak(mk([1, 1, 0, 1, 1])), { length: 2, start: '2026-01-04', end: '2026-01-05' });
  assert.equal(longestStreak(mk([1, 1, 1])).length, 3, 'run reaching the end counts');
});

test('computeStats totals, best day and quiet days', () => {
  const s = computeStats(mk([0, 3, 9, 9, 0, 1]));
  assert.equal(s.total, 22);
  assert.equal(s.activeDays, 4);
  assert.equal(s.quietDays, 2);
  assert.deepEqual(s.bestDay, { date: '2026-01-03', count: 9 });
});

test('percentile uses nearest-rank', () => {
  assert.equal(percentile([], 0.95), 0);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95), 10);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
});
