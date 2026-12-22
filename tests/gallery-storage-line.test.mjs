// The gallery footer ("Our gallery has N photos saved in Google Photos…")
// is a plain source-level check: gallery.js runs against the DOM at import
// time, so the counting rule is pinned here the way the roster-scan wiring
// tests pin theirs — by reading the source.
//
// Regression: a photo deleted in Google Photos stays registered until its
// URL fails to resolve, when it is marked gone and drops out of the grid.
// The footer kept counting it, so the gallery showed "1 photos saved in
// Google Photos" with an empty grid after the test photo was deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('gallery footer does not count photos that are gone', () => {
  const gallery = read('assets/js/gallery.js');
  const start = gallery.indexOf('function updateStorageUsage()');
  assert.notEqual(start, -1, 'updateStorageUsage should exist in gallery.js');
  const end = gallery.indexOf('\n}\n', start);
  const body = gallery.slice(start, end);
  assert.ok(
    body.includes("photo.provider === 'google-photos' && !photo.gone"),
    'the Google Photos count should leave out gone photos',
  );
  assert.ok(
    body.includes("photo.provider !== 'google-photos' && !photo.gone"),
    'the older-memories count should leave out gone photos too',
  );
});

test('gallery footer counts a photo the same way the grid shows it', () => {
  const gallery = read('assets/js/gallery.js');
  // The grid already hides gone photos; the footer must use the same rule,
  // or the two disagree the moment a photo is deleted outside the site.
  assert.ok(
    gallery.includes('.filter(photo => !photo.gone'),
    'the grid should hide gone photos',
  );
  const start = gallery.indexOf('function updateStorageUsage()');
  const body = gallery.slice(start, gallery.indexOf('\n}\n', start));
  assert.ok(body.includes('!photo.gone'), 'the footer should hide gone photos too');
});
