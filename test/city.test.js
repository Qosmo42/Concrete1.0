import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildingFor, buildCity, typologyFor, mixKeyFor, MATERIAL_FOR } from '../src/city.js';
import { buildWorld, FLOOR_H } from '../src/mapping.js';
import { sampleWorld } from '../src/data/sample.js';

const tile = (floors, extra = {}) => ({ date: '2026-03-04', x: 2, z: 1, floors, landmark: false, ...extra });
const mix = { sum: 10, shares: { commits: 0.5, pullRequests: 0.3, issues: 0.1, reviews: 0.1 }, dominant: 'commits' };

test('typology grows with storeys', () => {
  assert.deepEqual([0, 3, 10, 20, 45].map(typologyFor), ['park', 'low', 'mid', 'office', 'tower']);
});

test('a park has trees and no building parts', () => {
  const s = buildingFor(tile(0), mix);
  assert.equal(s.typology, 'park');
  assert.equal(s.parts.length, 0);
  assert.ok(s.trees.length >= 1);
});

test('buildings are deterministic and stay inside their lot', () => {
  for (const f of [2, 9, 20, 50]) {
    const a = buildingFor(tile(f), mix);
    assert.deepEqual(a, buildingFor(tile(f), mix));
    for (const p of a.parts) {
      assert.ok(Math.abs(p.x - 2) + p.w / 2 <= 0.5 + 1e-9, 'x inside lot');
      assert.ok(Math.abs(p.z - 1) + p.d / 2 <= 0.5 + 1e-9, 'z inside lot');
      assert.ok(p.h > 0 && p.y >= 0);
    }
  }
});

test('the facade height matches the storey count', () => {
  for (const f of [3, 9, 20, 50]) {
    const s = buildingFor(tile(f), mix);
    const facadeTop = Math.max(...s.parts.filter((p) => p.kind === 'facade').map((p) => p.y + p.h));
    assert.ok(Math.abs(facadeTop - (f * FLOOR_H + 0.05)) < 1e-9, `floors ${f}`);
  }
});

test('towers get aviation lights; landmarks get a spire', () => {
  assert.ok(buildingFor(tile(45), mix).aviation.length > 0);
  const lm = buildingFor(tile(45, { landmark: true }), mix);
  assert.ok(lm.spire && lm.spire.h > 0);
  assert.ok(lm.height > buildingFor(tile(45), mix).height);
});

test('materials follow the activity mix in proportion across a city', () => {
  const w = buildWorld(sampleWorld());
  const specs = buildCity(w).filter((s) => s.typology !== 'park');
  const glass = specs.filter((s) => s.material === 'glass').length / specs.length;
  assert.ok(Math.abs(glass - w.mix.shares.commits) < 0.15, `glass share ${glass}`);
  assert.equal(MATERIAL_FOR.commits, 'glass');
  assert.equal(mixKeyFor('2026-01-01', { sum: 0 }), 'commits');
});

test('details: masonry gets cornices, awnings stay inside the lot, parks mix tree species', () => {
  const brickMix = { sum: 1, shares: { commits: 0, pullRequests: 1, issues: 0, reviews: 0 }, dominant: 'pullRequests' };
  const s = buildingFor(tile(9), brickMix);
  assert.equal(s.material, 'brick');
  assert.ok(s.parts.some((p) => p.kind === 'trim'), 'cornice');
  for (const f of [2, 6, 9, 20]) {
    for (const p of buildingFor(tile(f, { dow: f % 7 }), mix).parts.filter((q) => q.kind === 'awning')) {
      assert.ok(Math.abs(p.z - 1) + p.d / 2 <= 0.5 + 1e-9, 'awning inside lot');
    }
  }
  assert.ok(buildingFor(tile(9), mix).tanks.length === 1, 'mid-rise water tower');
  assert.ok(buildingFor(tile(45), mix).antennas.length === 1, 'tower antenna');
  const w = buildWorld(sampleWorld());
  const kinds = new Set(buildCity(w).flatMap((sp) => sp.trees.map((t) => t.kind)));
  assert.deepEqual([...kinds].sort(), ['conifer', 'round']);
});
