import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { PHOTOS, VIEWS, imageFile, imageAlt } from '../src/content/projects/acdc/viewer.ts';

test('every photo has an image for every view, and no image is left over', () => {
  const files = readdirSync(new URL('../src/content/projects/acdc/images/', import.meta.url));
  const expected = PHOTOS.flatMap((p) => VIEWS.map((v) => imageFile(p.id, v.id)));
  assert.deepEqual(files.sort(), expected.sort());
});

test('the alt text says what the photo shows and whose result it is', () => {
  const [photo] = PHOTOS;
  assert.equal(imageAlt(photo, VIEWS[0]), `${photo.alt}. Original photo.`);
  assert.equal(imageAlt(photo, VIEWS[5]), `${photo.alt}. Rust marked by YOLO26 trained on 200 images.`);
});
