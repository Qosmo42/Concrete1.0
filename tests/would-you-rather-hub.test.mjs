import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// Slice 3 moved the hub styles out of index.html into the bundle.
const bundle = fs.readFileSync(path.join(root, 'assets', 'css', 'site-bundle.css'), 'utf8');

test('the hub has a Would you rather side panel on the left, and a normal row so phones can still reach it', () => {
  assert.ok(html.includes('<aside class="wyr-side"'), 'hub has no Would you rather side panel');
  assert.ok(html.includes('id="wyrQuestion"'), 'panel has no question element');
  assert.ok(html.includes('id="wyrDate"'), 'panel has no date element');
  assert.ok(html.includes('id="wyrOptionA"'), 'panel has no option A button');
  assert.ok(html.includes('id="wyrOptionB"'), 'panel has no option B button');
  assert.ok(html.includes('id="wyrStatus"'), 'panel has no status line');
  assert.ok(html.includes('See today\'s question'), 'panel has no link to the Would you rather page');
  assert.equal(
    (html.match(/class="calm-row" href="would-you-rather\.html"/g) || []).length,
    1,
    'the hub has no normal Play row to Would you rather for phones'
  );
});

test('the hub loads the Would you rather script so the side panel works', () => {
  assert.ok(html.includes('assets/js/would-you-rather.js?v=3'), 'hub does not load would-you-rather.js');
});

test('the Would you rather panel is desktop only and sits in a left rail on wide screens', () => {
  assert.ok(bundle.includes('.page-hub .wyr-side { display: none;'), 'panel is not hidden by default (phones)');
  assert.ok(
    bundle.includes('grid-template-columns: 280px minmax(0, 1fr) 300px'),
    'hub has no three-column wide-screen layout'
  );
  assert.ok(
    bundle.includes('.page-hub .wyr-side { grid-column: 1;'),
    'panel is not placed in the left column'
  );
  assert.ok(
    bundle.includes('.page-hub .hub-side { grid-column: 3;'),
    'plant + week panels are not in the right column on wide screens'
  );
  assert.ok(
    html.indexOf('<aside class="wyr-side"') < html.indexOf('<aside class="plant-side"'),
    'panel is not before the plant panel in the hub layout'
  );
});
