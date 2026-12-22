import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGES,
  stageFor,
  daysGrowing,
  perthToday,
  defaultState,
  normalizeState,
  hasWateredToday,
  wateredLine
} from '../assets/js/plant.js';

test('stages start at a seed and end at a sunflower', () => {
  assert.equal(STAGES[0].emoji, '🌱');
  assert.equal(STAGES[0].name, 'A tiny seed');
  assert.equal(STAGES[STAGES.length - 1].emoji, '🌻');
  assert.equal(STAGES[STAGES.length - 1].name, 'Tall and sunny');
  for (let i = 1; i < STAGES.length; i++) {
    assert.ok(STAGES[i].at > STAGES[i - 1].at, 'stage thresholds rise');
  }
});

test('stageFor maps waters to the right stage and next stage', () => {
  assert.equal(stageFor(0).stage.name, 'A tiny seed');
  assert.equal(stageFor(0).next.name, 'First sprout');
  assert.equal(stageFor(0).progress, 0);
  assert.equal(stageFor(1).stage.name, 'First sprout');
  assert.equal(stageFor(2).stage.name, 'First sprout');
  assert.equal(stageFor(2).progress, 0.5);
  assert.equal(stageFor(3).stage.name, 'Little leaves');
  assert.equal(stageFor(6).stage.name, 'Growing strong');
  assert.equal(stageFor(10).stage.name, 'First buds');
  assert.equal(stageFor(15).stage.name, 'In full bloom');
  assert.equal(stageFor(25).stage.name, 'Tall and sunny');
  assert.equal(stageFor(25).next, null);
  assert.equal(stageFor(25).progress, 1);
  assert.equal(stageFor(100).stage.name, 'Tall and sunny');
  assert.equal(stageFor(-3).stage.name, 'A tiny seed');
});

test('daysGrowing counts whole days since planting', () => {
  assert.equal(daysGrowing('2026-12-01', '2026-12-01'), 0);
  assert.equal(daysGrowing('2026-12-01', '2026-12-02'), 1);
  assert.equal(daysGrowing('2026-12-01', '2026-12-11'), 10);
  assert.equal(daysGrowing('2026-12-01', '2026-11-30'), 0);
  assert.equal(daysGrowing('not-a-date', '2026-12-02'), 0);
});

test('perthToday returns a YYYY-MM-DD date in Perth', () => {
  // 2026-12-01 00:30 UTC is still 2026-11-30 in Perth (UTC+8 is ahead,
  // so 00:30 UTC = 08:30 Perth the same day; pick a time that differs).
  const late = new Date('2026-11-30T15:00:00Z'); // 23:00 Perth, 30 Nov
  assert.equal(perthToday(late), '2026-11-30');
  const early = new Date('2026-11-30T17:00:00Z'); // 01:00 Perth, 1 Dec
  assert.equal(perthToday(early), '2026-12-01');
  assert.match(perthToday(), /^\d{4}-\d{2}-\d{2}$/);
});

test('normalizeState fills gaps and drops junk', () => {
  const state = normalizeState({ name: 'Fernie', totalWaters: 'lots', lastWatered: { Alex: '2026-12-01', Bob: '2026-12-01' }, log: [{ by: 'Alex', at: '2026-12-01T00:00:00Z' }, 'junk'] }, '2026-12-01');
  assert.equal(state.name, 'Fernie');
  assert.equal(state.totalWaters, 0);
  assert.deepEqual(state.lastWatered, { Alex: '2026-12-01' });
  assert.equal(state.log.length, 1);
  assert.deepEqual(normalizeState(null, '2026-12-01'), defaultState('2026-12-01'));
  assert.deepEqual(normalizeState('nope', '2026-12-01'), defaultState('2026-12-01'));
});

test('hasWateredToday and wateredLine report each person', () => {
  const state = { ...defaultState('2026-12-01'), lastWatered: { Alex: '2026-12-01' } };
  assert.equal(hasWateredToday(state, 'Alex', '2026-12-01'), true);
  assert.equal(hasWateredToday(state, 'Chloe', '2026-12-01'), false);
  assert.equal(hasWateredToday(state, 'Alex', '2026-12-02'), false);
  assert.match(wateredLine(state, '2026-12-01'), /Alex watered today/);
  const both = { ...state, lastWatered: { Alex: '2026-12-01', Chloe: '2026-12-01' } };
  assert.match(wateredLine(both, '2026-12-01'), /Both of you watered today/);
  const none = defaultState('2026-12-01');
  assert.match(wateredLine(none, '2026-12-01'), /Nobody has watered yet today/);
});
