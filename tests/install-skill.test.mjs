import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the installed skill points to this checkout and never replaces an existing skill', async t => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'sv install '));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const target = path.join(workspace, 'skills', 'structure-viewer');
  const install = () => spawnSync(process.execPath, [path.join(root, 'scripts', 'install-skill.mjs'), '--dest', target], {
    cwd: workspace, encoding: 'utf8', windowsHide: true, timeout: 10000,
  });
  const first = install();
  assert.equal(first.status, 0, first.stderr);
  const file = path.join(target, 'SKILL.md');
  const skill = await readFile(file, 'utf8');
  const cli = path.join(root, 'tools', 'sv.mjs').replaceAll("'", "''");
  assert.ok(skill.includes(`$sv = '${cli}'`));
  assert.ok(!skill.includes('{{VIEWER_CLI}}'));
  const yaml = await readFile(path.join(target, 'agents', 'openai.yaml'), 'utf8');
  assert.match(yaml, /allow_implicit_invocation: true/);
  await writeFile(file, 'custom skill');
  const again = install();
  assert.equal(again.status, 1);
  assert.match(again.stderr, /未覆盖/);
  assert.equal(await readFile(file, 'utf8'), 'custom skill');
});
