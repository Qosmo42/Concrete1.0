import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hub = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const games = fs.readFileSync(path.join(root, 'games.html'), 'utf8');

test('the hub links Two truths & a lie from the Play section', () => {
  const play = hub.slice(hub.indexOf('>Play<'));
  assert.ok(play.includes('href="two-truths.html"'), 'hub Play section has no two-truths link');
  assert.ok(play.includes('Two truths'), 'hub Play section has no Two truths title');
});

test('the hub and games page count sixteen games', () => {
  assert.ok(hub.includes('All sixteen games in one place'), 'hub still says fifteen games');
  assert.ok(games.includes('All sixteen games in one place'), 'games page still says fifteen games');
});

test('the games page token bar links to Two truths & a lie', () => {
  assert.ok(games.includes('href="two-truths.html"'), 'games token bar has no two-truths link');
});
