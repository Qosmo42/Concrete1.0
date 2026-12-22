import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const projectRoot = '..';
const projectModule = (...segments) => new URL([projectRoot, ...segments].join('/'), import.meta.url);
let root = decodeURIComponent(projectModule().pathname);
if (/^\/[A-Za-z]:/u.test(root)) root = root.slice(1);
root = path.resolve(root);
const hook = path.join(root, 'hooks', 'pre-commit.mjs');
const hookWrapper = path.join(root, 'hooks', 'pre-commit');

const PASS_TEXT = 'It runs locally. Eight lexical packs ship. The browser playground keeps analysis on the client, and the command line reads text from files or standard input.';
const FAIL_TEXT = 'It is important to note that it runs locally. In conclusion, delve into the tapestry of robust seamless leveraging.';

const git = (args, cwd) => spawnSync('git', args, { cwd, encoding: 'utf8' });

async function makeRepo() {
  const dir = await mkdtemp(path.join(tmpdir(), 'hl-hook-'));
  assert.equal(git(['init', '-q'], dir).status, 0);
  git(['config', 'user.email', 'hook@example.test'], dir);
  git(['config', 'user.name', 'Hook Test'], dir);
  git(['config', 'core.hooksPath', path.join(root, 'hooks').replace(/\\/gu, '/')], dir);
  return dir;
}

async function stage(dir, name, text) {
  const file = path.join(dir, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  assert.equal(git(['add', name], dir).status, 0);
}

const commit = (dir, env) => spawnSync('git', ['commit', '-m', 'test'], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });

test('the staged hook blocks a document that fails', async () => {
  const dir = await makeRepo();
  try {
    await stage(dir, 'draft.md', FAIL_TEXT);
    const run = commit(dir);
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /humanizer-lint: draft\.md: status FAIL/u);
    assert.equal(git(['log', '--oneline'], dir).stdout.trim(), '', 'blocked commit must not be created');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the staged hook passes clean documents and ignores other extensions', async () => {
  const dir = await makeRepo();
  try {
    await stage(dir, 'sub dir/notes.md', PASS_TEXT);
    await stage(dir, 'script.js', FAIL_TEXT);
    const run = commit(dir);
    assert.equal(run.status, 0, run.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the staged hook honours HUMANIZER_MIN_SCORE', async () => {
  const dir = await makeRepo();
  try {
    await stage(dir, 'draft.md', PASS_TEXT);
    const run = commit(dir, { HUMANIZER_MIN_SCORE: '101' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /score 100 < 101/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the shell entry point runs under POSIX sh', async () => {
  const dir = await makeRepo();
  try {
    await stage(dir, 'draft.md', FAIL_TEXT);
    const blocked = spawnSync('sh', [hookWrapper], { cwd: dir, encoding: 'utf8' });
    assert.equal(blocked.status, 1, blocked.stderr);
    assert.match(blocked.stderr, /humanizer-lint: draft\.md/u);
    await stage(dir, 'draft.md', PASS_TEXT);
    const clean = spawnSync('sh', [hookWrapper], { cwd: dir, encoding: 'utf8' });
    assert.equal(clean.status, 0, clean.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the hook runs the same when invoked directly by Node', async () => {
  const dir = await makeRepo();
  try {
    await stage(dir, 'draft.md', FAIL_TEXT);
    const blocked = spawnSync(process.execPath, [hook], { cwd: dir, encoding: 'utf8' });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /draft\.md/u);
    await stage(dir, 'draft.md', PASS_TEXT);
    const clean = spawnSync(process.execPath, [hook], { cwd: dir, encoding: 'utf8' });
    assert.equal(clean.status, 0, clean.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
