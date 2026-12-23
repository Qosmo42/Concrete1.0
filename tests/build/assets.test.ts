import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { findUnreferenced } from '../../src/lib/prune.ts';

const root = new URL('../../', import.meta.url);

function siteFiles(outDir: string): { pages: string[]; assets: Map<string, string> } {
  const pages: string[] = [];
  const walk = (dir: URL) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
      if (entry.isDirectory()) walk(url);
      else if (entry.name.endsWith('.html')) pages.push(readFileSync(url, 'utf8'));
    }
  };
  walk(new URL(`${outDir}/`, root));
  const assetDir = new URL(`${outDir}/_astro/`, root);
  const assets = new Map<string, string>();
  if (existsSync(assetDir)) {
    for (const name of readdirSync(assetDir)) assets.set(name, readFileSync(new URL(name, assetDir), 'latin1'));
  }
  return { pages, assets };
}

test('production build ships no asset that no page uses (draft demos stay unpublished)', () => {
  const { pages, assets } = siteFiles('dist');
  assert.deepEqual(findUnreferenced(pages, assets), []);
});

test('the drafts build keeps the assets its pages use', () => {
  const { pages, assets } = siteFiles('dist-drafts');
  assert.ok(assets.size > 0);
  assert.deepEqual(findUnreferenced(pages, assets), []);
});
