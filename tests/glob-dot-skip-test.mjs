import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const parentDirectory = '..';
const { runAnalyzeCli } = await import(new URL([parentDirectory, 'scripts', 'analyze.mjs'].join('/'), import.meta.url));

const SLOP = 'It is important to note that we delve into the tapestry of robust seamless leveraging.';

test('glob expansion skips dot-directories but keeps explicit paths', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'humanizer-glob-'));
  try {
    await mkdir(path.join(root, '.hidden'));
    await writeFile(path.join(root, '.hidden', 'secret.md'), SLOP);
    await writeFile(path.join(root, 'top.md'), 'It runs locally. Eight lexical packs ship.');
    await writeFile(path.join(root, 'second.md'), 'Local tool. No network calls.');

    let output = '';
    let error = '';
    const io = { cwd: root, stdout: (s) => { output += s; }, stderr: (s) => { error += s; } };

    assert.equal(await runAnalyzeCli([path.join(root, '**', '*.md'), '--json'], io), 0, error);
    const globRows = JSON.parse(output);
    assert.deepEqual(globRows.map((row) => path.relative(root, row.file)).sort(), ['second.md', 'top.md']);

    output = '';
    error = '';
    assert.equal(await runAnalyzeCli([path.join(root, '.hidden', 'secret.md'), '--json'], io), 1, error);
    assert.ok(JSON.parse(output).violations.length > 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
