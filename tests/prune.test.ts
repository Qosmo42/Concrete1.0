import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findUnreferenced } from '../src/lib/prune.ts';

test('keeps assets referenced from pages, directly or through other assets', () => {
  const pages = ['<script src="/_astro/page.abc.js"></script>'];
  const assets = new Map([
    ['page.abc.js', 'import "./chunk.def.js"'],
    ['chunk.def.js', 'fetch("/_astro/model.123.bin")'],
    ['model.123.bin', ''],
    ['Demo.orphan.js', 'console.log(1)'],
  ]);
  assert.deepEqual(findUnreferenced(pages, assets), ['Demo.orphan.js']);
});

test('an orphan that references a used file is still an orphan', () => {
  const pages = ['<link href="/_astro/site.css">'];
  const assets = new Map([['site.css', ''], ['draft.js', 'import "./site.css"']]);
  assert.deepEqual(findUnreferenced(pages, assets), ['draft.js']);
});
