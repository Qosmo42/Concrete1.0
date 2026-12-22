import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunAt, wrapHour, GOLDEN_HOUR, NIGHT } from '../src/sun.js';
import { pickTier, adaptTier, TIERS } from '../src/quality.js';

test('sun is highest at noon, on the horizon at 6 and 18, below at night', () => {
  assert.ok(Math.abs(sunAt(6).elevation) < 1e-9);
  assert.ok(Math.abs(sunAt(18).elevation) < 1e-9);
  assert.equal(Math.round(sunAt(12).elevation), 62);
  assert.ok(sunAt(0).elevation < 0 && sunAt(NIGHT).elevation < 0);
});

test('sun direction is a unit vector and rises east, sets west', () => {
  for (const h of [7, 12, 17]) assert.ok(Math.abs(Math.hypot(...sunAt(h).dir) - 1) < 1e-9);
  assert.ok(sunAt(7).dir[0] > 0 && sunAt(17).dir[0] < 0);
});

test('night and golden factors behave', () => {
  assert.equal(sunAt(12).night, 0);
  assert.equal(sunAt(NIGHT).night, 1);
  assert.ok(sunAt(GOLDEN_HOUR).golden > 0.5);
  assert.equal(sunAt(12).golden, 0);
  assert.equal(sunAt(NIGHT).sunIntensity, 0);
});

test('wrapHour handles negatives, overflow and junk', () => {
  assert.equal(wrapHour(25), 1);
  assert.equal(wrapHour(-1), 23);
  assert.equal(wrapHour('x'), GOLDEN_HOUR);
});

test('pickTier chooses by device hints', () => {
  assert.equal(pickTier({}), 'high');
  assert.equal(pickTier({ cores: 4 }), 'medium');
  assert.equal(pickTier({ coarsePointer: true, cores: 4, memoryGB: 3 }), 'low');
  assert.equal(pickTier({ coarsePointer: true, cores: 8, memoryGB: 8 }), 'medium');
  assert.ok(TIERS.high.ao && !TIERS.low.ao);
});

test('adaptTier steps down only on consistently slow frames', () => {
  const slow = Array(60).fill(40); const fast = Array(60).fill(10);
  assert.equal(adaptTier('high', slow), 'medium');
  assert.equal(adaptTier('low', slow), 'low');
  assert.equal(adaptTier('high', fast), 'high');
  assert.equal(adaptTier('high', slow.slice(0, 10)), 'high');
});
