import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const skipMessage = 'build demo dulu lewat npm run build:pages';
const excluded = new Set(['.git', '.pages-dist', '.wrangler', 'node_modules']);

// Node 18 defaults to TAP, newer versions to the spec reporter.
const skippedCount = (output) => Math.max(
  (output.match(/# SKIP/gu) ?? []).length,
  Number(output.match(/ℹ skipped (\d+)/u)?.[1] ?? 0),
);

test('build-dependent suites skip, not fail, when the demo artifact is missing', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'humanizer-preflight-'));
  try {
    const project = path.join(workspace, 'project');
    await cp(root, project, { recursive: true, filter: (source) => !excluded.has(path.basename(source)) });
    for (const [file, expectedSkips] of [['tests/consistency-test.mjs', 1], ['tests/demo-test.mjs', 4]]) {
      const result = spawnSync(process.execPath, [file], { cwd: project, encoding: 'utf8' });
      assert.equal(result.status, 0, `${file} must exit 0 with skips\n${result.stdout}\n${result.stderr}`);
      assert.equal(skippedCount(result.stdout), expectedSkips, `${file} skip count\n${result.stdout}`);
      assert.ok(result.stdout.includes(skipMessage), `${file} must name the build command`);
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
