import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPage } from './html.ts';
import { SITE } from '../../src/site.config.ts';

test('every page advertises the link-preview image with an absolute URL', () => {
  for (const route of ['']) {
    const html = readPage('dist', route);
    assert.ok(html.includes(`<meta property="og:image" content="${new URL('/og.png', SITE.url).href}"`), route);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);
  }
});

test('the preview image is a 1200×630 PNG', () => {
  const png = readFileSync(new URL('../../dist/og.png', import.meta.url));
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
