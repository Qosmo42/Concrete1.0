import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPage, exists } from './html.ts';
import { SITE } from '../../src/site.config.ts';

test('project page has the fixed layout and no demo for a write-up', () => {
  const html = readPage('dist-drafts', 'projects/example-writeup');
  for (const text of ['← All projects', 'Problem', 'Stack', 'Result', 'Write-up']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /class="demo"/);
});

test('drafts get no page in production', () => {
  assert.equal(exists('dist/projects/example-writeup/index.html'), false);
});

test('the old About address redirects to the homepage', () => {
  assert.equal(exists('dist/about/index.html'), false);
  const rules = readFileSync(new URL('../../dist/_redirects', import.meta.url), 'utf8').trim().split('\n');
  assert.deepEqual(rules, ['/about / 301', '/about/ / 301']);
});

test('404 page exists and links home', () => {
  const html = readFileSync(new URL('../../dist/404.html', import.meta.url), 'utf8');
  assert.match(html, /href="\/"/);
});

test('the CV downloads with the owner\'s name in the file name', () => {
  assert.equal(SITE.cvPath, '/Jakob-Huuse-CV-web.pdf');
  assert.ok(exists(`dist${SITE.cvPath}`), 'CV file is in the build');
});
