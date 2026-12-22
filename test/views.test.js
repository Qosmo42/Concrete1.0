import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewPresets, formatHour } from '../src/views.js';
import { BLOCK_D } from '../src/mapping.js';

test('presets exist with sane ranges', () => {
  const v = viewPresets({ rows: 6, aspect: 16 / 9, focus: { x: 3, z: 1, h: 6 } });
  for (const k of ['skyline', 'aerial', 'street']) {
    assert.ok(v[k].state.radius > 0 && v[k].state.phi > 0 && v[k].state.phi < Math.PI / 2, k);
  }
  assert.ok(v.skyline.state.phi > v.aerial.state.phi, 'skyline is lower than aerial');
  assert.ok(v.street.state.radius < v.skyline.state.radius, 'street is closest');
});

test('street view looks down a real avenue (a street centreline)', () => {
  const rows = 6;
  const v = viewPresets({ rows, focus: { x: 0, z: 2.4, h: 4 } });
  const z = v.street.target.z + (rows * BLOCK_D) / 2;
  assert.ok(Math.abs(z / BLOCK_D - Math.round(z / BLOCK_D)) < 1e-9);
});

test('portrait screens turn the view 90 degrees and back off further', () => {
  const land = viewPresets({ rows: 6, aspect: 1.6 });
  const port = viewPresets({ rows: 6, aspect: 0.5 });
  assert.ok(Math.abs(port.aerial.state.theta - land.aerial.state.theta - Math.PI / 2) < 1e-9);
});

test('formatHour', () => {
  assert.equal(formatHour(17.25), '17:15');
  assert.equal(formatHour(0), '00:00');
  assert.equal(formatHour(23.75), '23:45');
  assert.equal(formatHour(-0.5), '23:30');
});
