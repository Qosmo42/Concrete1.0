// The Home Assistant page: going a month back or ahead.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { firstOfMonth, fromInput, inMonth, toInput, weekday } = await import(new URL('../custom_components/dustbunny/frontend/format.js', import.meta.url));
const move = (from, step) => toInput(inMonth(fromInput(from), step));

test('a month further keeps the weekday', () => {
  assert.equal(move('2027-01-02', 1), '2027-02-06'); // first Saturday
  assert.equal(move('2026-12-26', 1), '2027-01-23'); // fourth Saturday, into a new year
  assert.equal(move('2027-01-30', 1), '2027-02-27'); // no fifth Saturday, so the last
  assert.equal(move('2027-01-02', -1), '2026-12-05');
  assert.equal(move('2028-01-29', 1), '2028-02-26'); // leap year
});

test('every step lands in the next month, on the same weekday', () => {
  for (let day = fromInput('2026-12-01'); day < fromInput('2029-01-01'); day++) {
    for (const step of [-1, 1]) {
      const other = inMonth(day, step);
      assert.equal(weekday(other), weekday(day));
      assert.equal(firstOfMonth(other), firstOfMonth(day, step));
    }
  }
});
