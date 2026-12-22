import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const analyze = path.join(root, 'scripts', 'analyze.mjs');
const document = path.join(root, 'benchmark', 'corpus', 'rule-review-116.md');

function analyzeInNewProcess() {
  const result = spawnSync(process.execPath, [analyze, '--file', document, '--lang', 'auto', '--json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  assert.ok([0, 1].includes(result.status), `CLI crashed (${result.status})\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

test('identical input yields deep-equal JSON across separate processes', () => {
  const first = analyzeInNewProcess();
  const second = analyzeInNewProcess();
  assert.deepEqual(second, first);

  // No wall-clock field may leak into the report; a gate that moves without cause is a bug.
  const walk = (value, keyPath) => {
    if (Array.isArray(value)) return value.forEach((item, index) => walk(item, `${keyPath}[${index}]`));
    if (value === null || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      assert.doesNotMatch(key, /^(?:timestamp|generatedAt|elapsed|duration|date|time)$/iu, `${keyPath}.${key}`);
      walk(child, `${keyPath}.${key}`);
    }
  };
  walk(first, 'report');
});

test('analyzer core and utilities use no wall clock or random source', async () => {
  const files = [];
  const visit = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.name.endsWith('.mjs')) files.push(file);
    }
  };
  for (const directory of ['scripts/core', 'scripts/utils']) await visit(path.join(root, directory));
  assert.ok(files.length > 0);
  for (const file of files) {
    assert.doesNotMatch(await readFile(file, 'utf8'), /Date\.now|Math\.random|performance\.now|new Date/, file);
  }
});
