import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// Slice 3 moved the hub styles out of index.html into the bundle.
const bundle = fs.readFileSync(path.join(root, 'assets', 'css', 'site-bundle.css'), 'utf8');

test('the plant has its own side section on the hub, not a row in Us', () => {
  assert.ok(html.includes('<aside class="plant-side"'), 'hub has no plant side section');
  assert.ok(html.includes('id="plantEmoji"'), 'plant panel has no emoji element');
  assert.ok(html.includes('id="plantStage"'), 'plant panel has no stage element');
  assert.ok(html.includes('id="waterBtn"'), 'plant panel has no water button');
  assert.ok(html.includes('id="plantProgressLabel"'), 'plant panel has no progress label');
  assert.ok(html.includes('id="wateredLine"'), 'plant panel has no watered line');
  assert.ok(html.includes('See our plant'), 'plant panel has no link to the plant page');
  assert.equal(
    (html.match(/class="calm-row" href="plant\.html"/g) || []).length,
    0,
    'the plant is still a row in the sections list'
  );
});

test('the hub loads the plant script so the side panel shows live state', () => {
  assert.ok(html.includes('assets/js/plant.js?v=2'), 'hub does not load plant.js');
});

test('the plant panel sits beside the sections on wide screens', () => {
  assert.ok(bundle.includes('.page-hub .calm-layout'), 'bundle has no calm-layout grid');
  assert.ok(
    bundle.includes('grid-template-columns: minmax(0, 1fr) 300px'),
    'side panel has no wide-screen column'
  );
  assert.ok(
    bundle.includes('.page-hub .hub-side { grid-column: 2;'),
    'side column is not placed beside the sections'
  );
  assert.ok(
    html.indexOf('<aside class="plant-side"') > html.indexOf('<div class="hub-side">'),
    'plant panel is not inside the side column'
  );
});

test('the hub links to the plant (the doors home that used to is gone)', () => {
  // Slice 3 removed the doors home; the one calm layout keeps the plant link.
  assert.ok(!html.includes('main-doors'), 'hub still has a doors home');
  assert.ok(html.includes('href="plant.html"'), 'hub has no plant link');
});
