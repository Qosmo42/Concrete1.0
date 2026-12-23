import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage } from './html.ts';

const scriptSrcs = (html: string) => new Set([...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]));

test('the snake page carries its demo and label', () => {
  const html = readPage('dist-drafts', 'projects/example-snake');
  assert.match(html, /snake-canvas/);
  assert.match(html, /Game · live demo/);
});

test('the homepage never loads the snake demo', () => {
  const home = readPage('dist-drafts', '');
  assert.doesNotMatch(home, /snake-canvas/);
  const homeSrcs = scriptSrcs(home);
  const writeupSrcs = scriptSrcs(readPage('dist-drafts', 'projects/example-writeup'));
  const snakeOnly = [...scriptSrcs(readPage('dist-drafts', 'projects/example-snake'))].filter((s) => !writeupSrcs.has(s));
  assert.deepEqual(snakeOnly.filter((s) => homeSrcs.has(s)), []);
  assert.doesNotMatch(home, /createGame|TICK_MS/);
});

test('with two types the homepage shows All, Games and Write-ups filters', () => {
  const home = readPage('dist-drafts', '');
  assert.match(home, /data-filter="all"[^>]*>All</);
  assert.match(home, /data-filter="game"[^>]*>Games</);
  assert.match(home, /data-filter="writeup"[^>]*>Write-ups</);
});
