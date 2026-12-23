import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, exists } from './html.ts';
import { PHOTOS, VIEWS } from '../../src/content/projects/acdc/viewer.ts';

const html = readPage('dist', 'projects/acdc');

test('every image in the ACDC viewer is in the build', () => {
  const images = [...html.matchAll(/<img\b[^>]*data-image=[^>]*>/g)].map((m) => m[0]);
  assert.equal(images.length, PHOTOS.length * VIEWS.length);
  for (const img of images) {
    const src = img.match(/\ssrc="([^"]+)"/)?.[1];
    assert.ok(src && exists(`dist${src}`), img);
  }
});

test('the ACDC page says the results are saved, and is not labelled a live demo', () => {
  assert.match(html, /saved results/);
  assert.doesNotMatch(html, /live demo/);
});
