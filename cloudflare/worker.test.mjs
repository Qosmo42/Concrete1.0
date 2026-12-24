import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import worker, { SECURITY_HEADERS } from './worker.js';
import { detectSystem } from '../site/system.js';
import { requirementPoints } from '../site/score.js';

const site = new URL('../site/', import.meta.url);
const pages = ['index.html', 'fit/index.html'].map((name) => ({
  base: new URL(name, site),
  html: readFileSync(new URL(name, site), 'utf8'),
}));
const env = { ASSETS: { fetch: async () => new Response('ok', { headers: { ETag: '"x"' } }) } };

test('adds the response headers and keeps the ones from the asset', async () => {
  const response = await worker.fetch(new Request('https://example.test/'), env);
  assert.equal(await response.text(), 'ok');
  assert.equal(response.headers.get('ETag'), '"x"');
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(response.headers.get(name), value);
});

test('accepts only reads', async () => {
  const response = await worker.fetch(new Request('https://example.test/', { method: 'POST' }), env);
  assert.equal(response.status, 405);
});

test('the pages work under their own content policy', () => {
  for (const { base, html } of pages) {
    assert.doesNotMatch(html, /<style|\sstyle=|\son\w+=|<script(?![^>]*\bsrc=)/);
    for (const [, path] of html.matchAll(/(?:src|href)="(\.\.?\/[^"#]*)/g)) assert.ok(existsSync(new URL(path, base)), path);
  }
});

test('every internal link has a target and every tab has a panel', () => {
  const [home, ...others] = pages.map(({ html }) => ({ html, ids: new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1])) }));
  for (const { html, ids } of [home, ...others]) {
    for (const [, id] of html.matchAll(/(?:href="#|aria-controls="|aria-labelledby=")([^"]+)"/g)) assert.ok(ids.has(id), id);
  }
  for (const { html } of others) {
    for (const [, id] of html.matchAll(/href="\.\.\/#([^"]+)"/g)) assert.ok(home.ids.has(id), id);
  }
});

test('recognizes each system, including phones that look like computers', () => {
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  assert.equal(detectSystem({ userAgent: windows }), 'windows');
  assert.equal(detectSystem({ userAgent: mac, maxTouchPoints: 0 }), 'mac');
  assert.equal(detectSystem({ userAgent: mac, maxTouchPoints: 5 }), 'phone');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 'linux');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel)' }), 'phone');
  assert.equal(detectSystem({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' }), 'phone');
  assert.equal(detectSystem({ userAgent: '' }), null);
});

test('the example score follows the program', () => {
  // tests/test_launchers_and_release.py checks the same numbers against fit_engine.py.
  const points = (total) => Array.from({ length: total + 1 }, (_, known) => requirementPoints(known, total));
  assert.deepEqual(points(5), [1, 10, 18, 27, 35, 44]);
  assert.deepEqual(points(6), [0, 8, 15, 22, 30, 38, 45]);
});
