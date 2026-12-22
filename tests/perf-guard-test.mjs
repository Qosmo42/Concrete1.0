import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const parent = '..';
const projectModule = (...segments) => new URL([parent, ...segments].join('/'), import.meta.url);
const { analyzeText } = await import(projectModule('scripts', 'analyze.mjs'));
const { sanitizeMarkdownWithMap } = await import(projectModule('scripts', 'utils', 'sanitizer-mapped.mjs'));
const fixture = await readFile(path.join(root, 'tests', 'fixtures', 'human-sample-en.txt'), 'utf8');
const documentOfSize = (bytes) => fixture.repeat(Math.ceil(bytes / fixture.length)).slice(0, bytes);

// Nominal budgets are 1 s for 12 KB and 5 s for 1 MB; the assertion allows 2x for runner variance.
test('analyzer stays inside the 12 KB and 1 MB time budgets', () => {
  for (const [label, size, budgetMs] of [['12 KB', 12 * 1024, 2000], ['1 MB', 1024 * 1024, 10000]]) {
    const started = performance.now();
    const report = analyzeText(documentOfSize(size), { language: 'en' });
    const elapsed = performance.now() - started;
    assert.ok(report.metrics.sentenceCount > 100, `${label}: analysis did not run`);
    assert.ok(elapsed < budgetMs, `${label}: ${elapsed.toFixed(1)} ms exceeds the ${budgetMs} ms budget (nominal limit with 2x runner tolerance)`);
    console.log(`perf guard ${label}: ${elapsed.toFixed(1)} ms (budget ${budgetMs} ms)`);
  }
});

// Intl.Segmenter is quadratic on this input before Node 22 (31 s for 250 KB on Node 20),
// so timing the full analyzer would measure ICU, not the bounded link regex this guard protects.
test('markdown-link sanitizer stays linear on unpaired bracket input', () => {
  const input = `${'['.repeat(100000)}${'a'.repeat(50000)}${']'.repeat(100000)}\n`;
  const started = performance.now();
  const { text, map } = sanitizeMarkdownWithMap(input);
  const elapsed = performance.now() - started;
  assert.equal(map.length, text.length, 'the sanitized map must cover every output character');
  assert.ok(elapsed < 10000, `${elapsed.toFixed(1)} ms exceeds the 10000 ms budget for 100k unpaired brackets`);
  console.log(`perf guard unpaired brackets: ${elapsed.toFixed(1)} ms (budget 10000 ms)`);
  const report = analyzeText(input.slice(0, 2000), { language: 'en' });
  assert.ok(report.schemaVersion >= 1 && typeof report.status === 'string' && Number.isFinite(report.score) && Array.isArray(report.violations), 'analysis must produce a valid report');
});
