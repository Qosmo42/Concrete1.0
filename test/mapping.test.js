import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalisedHeight, levelFor, heightFor, floorsFor, pickLandmarks, activityMix, buildWorld, blockPosition, lotOffset, PARK_H } from '../src/mapping.js';
import { computeStats } from '../src/stats.js';
import { sampleWorld } from '../src/data/sample.js';
import { normalize } from '../src/data/normalize.js';

test('quiet days are calm parks at level 0, not holes', () => {
  assert.equal(normalisedHeight(0, 10), 0);
  assert.equal(levelFor(0, 10), 0);
  assert.equal(floorsFor(0, 10), 0);
  assert.equal(heightFor(0, 10), PARK_H);
  assert.ok(heightFor(0, 10) > 0);
  assert.ok(heightFor(0, 10) < heightFor(1, 10));
});

test('storeys: at least 1 for any activity, ~40 at the p95 day, capped at 60', () => {
  assert.equal(floorsFor(1, 12) >= 1, true);
  assert.equal(floorsFor(12, 12), 40);
  assert.equal(floorsFor(1e6, 12), 60);
  let prev = 0;
  for (let c = 0; c <= 300; c++) { const f = floorsFor(c, 12); assert.ok(f >= prev); prev = f; }
});

test('height grows monotonically with count', () => {
  let prev = -Infinity;
  for (let c = 0; c <= 200; c++) {
    const h = heightFor(c, 12);
    assert.ok(h >= prev, `height dropped at ${c}`);
    prev = h;
  }
});

test('the p95 day reaches normalised height 1 and level 4; outliers are capped', () => {
  assert.equal(normalisedHeight(12, 12), 1);
  assert.equal(levelFor(12, 12), 4);
  assert.equal(normalisedHeight(1e6, 12), 1.6);
  assert.equal(levelFor(1, 12), 1);
});

test('levels cover 1..4 for a spread of active counts', () => {
  const seen = new Set([1, 2, 3, 5, 8, 12].map((c) => levelFor(c, 12)));
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4]);
});

test('a scale below 1 is treated as 1 (no division by zero)', () => {
  assert.ok(Number.isFinite(normalisedHeight(3, 0)));
});

test('landmarks: top 3 plus extreme days, capped at 7, in date order', () => {
  const days = Array.from({ length: 30 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, count: (i % 5) + 1 }));
  days[4].count = 100; days[20].count = 90; days[10].count = 80;
  const stats = computeStats(days);
  const lm = pickLandmarks(days, stats);
  assert.deepEqual(lm, ['2026-01-05', '2026-01-11', '2026-01-21']);
  assert.deepEqual(pickLandmarks(days.map((d) => ({ ...d, count: 0 })), stats), []);
});

test('activityMix shares sum to 1 and pick a dominant type', () => {
  const m = activityMix({ commits: 6, pullRequests: 2, issues: 1, reviews: 1 });
  assert.equal(m.dominant, 'commits');
  assert.ok(Math.abs(Object.values(m.shares).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(activityMix({}).dominant, null);
});

test('blocks follow a serpentine so consecutive weeks are neighbours', () => {
  for (let w = 0; w < 51; w++) {
    const a = blockPosition(w, 6); const b = blockPosition(w + 1, 6);
    const dCol = Math.abs(a.col - b.col); const dRow = Math.abs(a.row - b.row);
    assert.equal(dCol + dRow, 1, `week ${w} → ${w + 1}`);
  }
});

test('lots are distinct and inside the block (4 back, 3 front, 1 plaza)', () => {
  const seen = new Set();
  for (let s = 0; s < 8; s++) {
    const o = lotOffset(s);
    assert.ok(Math.abs(o.dx) <= 1.5 && Math.abs(o.dz) <= 0.5);
    seen.add(`${o.dx},${o.dz}`);
  }
  assert.equal(seen.size, 8);
});

test('buildWorld places every day on a lot in its week block with valid features', () => {
  const w = buildWorld(sampleWorld());
  assert.equal(w.tiles.length, w.stats.activeDays + w.stats.quietDays);
  assert.equal(w.weeks, 52);
  assert.equal(w.blocks.length, 54);
  assert.equal(w.blocks.filter((b) => b.isPark).length, 2);
  assert.ok(w.tiles.every((t) => t.dow >= 0 && t.dow < 7 && t.week < 52));
  const spots = new Set(w.tiles.map((t) => `${t.x.toFixed(3)},${t.z.toFixed(3)}`));
  assert.equal(spots.size, w.tiles.length, 'no two days share a lot');
  assert.ok(w.landmarks.length >= 3 && w.landmarks.length <= 7);
  assert.equal(w.tiles.filter((t) => t.currentStreak).length, w.stats.currentStreak.length);
  assert.equal(w.tiles.filter((t) => t.longestStreak).length, w.stats.longestStreak.length);
});

test('an all-quiet year builds without landmarks or streaks', () => {
  const w = buildWorld(normalize({ user: 'q', from: '2026-01-04', to: '2026-01-17', days: [] }));
  assert.equal(w.landmarks.length, 0);
  assert.equal(w.stats.currentStreak.length, 0);
  assert.ok(w.tiles.every((t) => t.level === 0));
});
