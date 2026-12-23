import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Cloudflare installs with a frozen lockfile; a stale lockfile fails the deploy before Astro runs.
test('pnpm-lock.yaml matches package.json (frozen install succeeds)', () => {
  const lockfile = process.env.LOCKFILE ?? 'pnpm-lock.yaml';
  const dir = mkdtempSync(join(tmpdir(), 'lockcheck-'));
  try {
    copyFileSync('package.json', join(dir, 'package.json'));
    copyFileSync(lockfile, join(dir, 'pnpm-lock.yaml'));
    execFileSync('pnpm', ['install', '--frozen-lockfile', '--lockfile-only', '--offline'], {
      cwd: dir,
      env: { ...process.env, CI: '1' },
      stdio: 'pipe',
    });
  } catch (error) {
    assert.fail(`frozen install failed: ${String((error as { stderr?: Buffer }).stderr ?? error)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
