import test from 'node:test';
import assert from 'node:assert/strict';
import {
  perthToday,
  perthDateOf,
  defaultState,
  normalizeState,
  hugsOnDay,
  hugsFromOnDay,
  lastHug,
  lastHugFrom,
  hugStreak,
  waitingHugs,
  friendlyAgo
} from '../assets/js/hugs.js';

// Midday Perth is 04:00 UTC, so these timestamps land on the same
// Perth date as their calendar date.
const hug = (by, day) => ({ by, at: `${day}T04:00:00.000Z` });

test('default state starts empty', () => {
  assert.deepEqual(defaultState(), { totalHugs: 0, log: [] });
});

test('normalizeState fills gaps and caps the log', () => {
  assert.deepEqual(normalizeState(null), { totalHugs: 0, log: [] });
  assert.deepEqual(normalizeState({ totalHugs: 3 }), { totalHugs: 3, log: [] });
  assert.equal(normalizeState({ totalHugs: -2 }).totalHugs, 0);
  const long = Array.from({ length: 250 }, (_, i) => hug('Alex', '2026-12-05'));
  assert.equal(normalizeState({ totalHugs: 250, log: long }).log.length, 200);
  const mixed = normalizeState({ totalHugs: 2, log: [hug('Alex', '2026-12-05'), { by: 'Alex' }, 'nope', null] });
  assert.equal(mixed.log.length, 1);
});

test('perthDateOf maps an ISO timestamp to its Perth date', () => {
  assert.equal(perthDateOf('2026-12-05T20:00:00.000Z'), '2026-12-06');
  assert.equal(perthDateOf('2026-12-05T04:00:00.000Z'), '2026-12-05');
  assert.equal(perthDateOf('not a date'), '');
  assert.equal(perthToday(new Date('2026-12-05T20:00:00.000Z')), '2026-12-06');
});

test('hugsOnDay and hugsFromOnDay count by Perth date', () => {
  const state = {
    totalHugs: 4,
    log: [hug('Alex', '2026-12-05'), hug('Chloe', '2026-12-05'), hug('Alex', '2026-12-04'), hug('Chloe', '2026-12-06')]
  };
  assert.equal(hugsOnDay(state, '2026-12-05'), 2);
  assert.equal(hugsOnDay(state, '2026-12-04'), 1);
  assert.equal(hugsOnDay(state, '2026-12-03'), 0);
  assert.equal(hugsFromOnDay(state, 'Alex', '2026-12-05'), 1);
  assert.equal(hugsFromOnDay(state, 'Chloe', '2026-12-05'), 1);
  assert.equal(hugsFromOnDay(state, 'Chloe', '2026-12-04'), 0);
  assert.equal(hugsOnDay(null, '2026-12-05'), 0);
});

test('lastHug finds the most recent hug from anyone', () => {
  const state = {
    totalHugs: 3,
    log: [hug('Chloe', '2026-12-04'), hug('Alex', '2026-12-05'), hug('Chloe', '2026-12-05')]
  };
  assert.equal(lastHug(state).by, 'Chloe');
  assert.equal(lastHug(state).at, '2026-12-05T04:00:00.000Z');
  assert.equal(lastHug(defaultState()), null);
  assert.equal(lastHug(null), null);
});

test('lastHugFrom finds the most recent hug from one person', () => {
  const state = {
    totalHugs: 3,
    log: [hug('Chloe', '2026-12-04'), hug('Alex', '2026-12-05'), hug('Chloe', '2026-12-05')]
  };
  assert.equal(lastHugFrom(state, 'Chloe').at, '2026-12-05T04:00:00.000Z');
  assert.equal(lastHugFrom(state, 'Alex').at, '2026-12-05T04:00:00.000Z');
  assert.equal(lastHugFrom(state, 'Nobody'), null);
  assert.equal(lastHugFrom(defaultState(), 'Alex'), null);
});

test('hugStreak counts consecutive hug days back from today', () => {
  const three = {
    totalHugs: 3,
    log: [hug('Alex', '2026-12-04'), hug('Chloe', '2026-12-05'), hug('Alex', '2026-12-06')]
  };
  assert.equal(hugStreak(three, '2026-12-06'), 3);
  // Nobody hugged today yet: the streak still counts from yesterday.
  assert.equal(hugStreak(three, '2026-12-07'), 3);
  // A gap breaks the streak.
  const gappy = {
    totalHugs: 3,
    log: [hug('Alex', '2026-12-03'), hug('Chloe', '2026-12-05'), hug('Alex', '2026-12-06')]
  };
  assert.equal(hugStreak(gappy, '2026-12-06'), 2);
  // No hug today or yesterday: no streak.
  assert.equal(hugStreak(gappy, '2026-12-08'), 0);
  assert.equal(hugStreak(defaultState(), '2026-12-06'), 0);
  // One hug ever is a one-day streak.
  assert.equal(hugStreak({ totalHugs: 1, log: [hug('Alex', '2026-12-06')] }, '2026-12-06'), 1);
});

test('waitingHugs only returns the other person’s hugs since last seen', () => {
  const state = {
    totalHugs: 4,
    log: [
      hug('Chloe', '2026-12-04'),
      hug('Alex', '2026-12-05'),
      { by: 'Chloe', at: '2026-12-05T10:00:00.000Z' },
      { by: 'Chloe', at: '2026-12-05T12:00:00.000Z' }
    ]
  };
  const waiting = waitingHugs(state, 'Alex', '2026-12-05T08:00:00.000Z');
  assert.equal(waiting.length, 2);
  assert.equal(waiting[0].at, '2026-12-05T10:00:00.000Z');
  // My own hugs never wait for me.
  assert.equal(waitingHugs(state, 'Chloe', '2026-12-05T08:00:00.000Z').length, 0);
  // No last-seen time: nothing is called waiting.
  assert.equal(waitingHugs(state, 'Alex', '').length, 0);
  assert.equal(waitingHugs(state, 'Alex', null).length, 0);
});

test('friendlyAgo describes how long ago a hug was', () => {
  const now = new Date('2026-12-06T12:00:00.000Z');
  assert.equal(friendlyAgo('2026-12-06T11:59:30.000Z', now), 'just now');
  assert.equal(friendlyAgo('2026-12-06T11:59:00.000Z', now), 'a minute ago');
  assert.equal(friendlyAgo('2026-12-06T11:30:00.000Z', now), '30 minutes ago');
  assert.equal(friendlyAgo('2026-12-06T11:00:00.000Z', now), 'an hour ago');
  assert.equal(friendlyAgo('2026-12-06T09:00:00.000Z', now), '3 hours ago');
  assert.equal(friendlyAgo('2026-12-05T12:00:00.000Z', now), 'yesterday');
  assert.equal(friendlyAgo('2026-12-03T12:00:00.000Z', now), '3 days ago');
  assert.equal(friendlyAgo('not a date', now), '');
});
