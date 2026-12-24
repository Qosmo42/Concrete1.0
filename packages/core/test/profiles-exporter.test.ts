import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDemoReport } from '../src/demo.js';
import { renderMarkdownReport, renderSvgBudgetCard } from '../src/exporter.js';
import {
  applyProfile,
  getBackupPath,
  loadProfiles,
  restoreConfigBackup,
  saveProfile,
  toggleServerInConfig,
} from '../src/profiles.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mcpxray-prof-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('profiles and switchboard', () => {
  it('toggles servers non-destructively with automatic backup and restore', () => {
    const dir = makeTempDir();
    const cfg = join(dir, 'mcp.json');
    const initial = {
      mcpServers: {
        github: { command: 'npx', args: ['-y', '@mcp/github'], env: { FOO: 'bar' } },
        postgres: { command: 'npx', args: ['-y', '@mcp/postgres'] },
      },
    };
    writeFileSync(cfg, JSON.stringify(initial, null, 2));

    const off = toggleServerInConfig(cfg, 'github', false);
    expect(off.changed).toBe(true);
    expect(existsSync(getBackupPath(cfg))).toBe(true);

    const afterOff = JSON.parse(readFileSync(cfg, 'utf8'));
    expect(afterOff.mcpServers.github).toBeUndefined();
    expect(afterOff._disabled_mcpServers.github.env.FOO).toBe('bar');

    const on = toggleServerInConfig(cfg, 'github', true);
    expect(on.changed).toBe(true);
    const afterOn = JSON.parse(readFileSync(cfg, 'utf8'));
    expect(afterOn.mcpServers.github.env.FOO).toBe('bar');
    expect(afterOn._disabled_mcpServers).toBeUndefined();

    // Restore from backup cleanly
    expect(restoreConfigBackup(cfg)).toBe(true);
  });

  it('saves, loads, and applies named profiles', () => {
    const dir = makeTempDir();
    const cfg = join(dir, 'mcp.json');
    const profilesPath = join(dir, 'profiles.json');
    writeFileSync(
      cfg,
      JSON.stringify({
        mcpServers: {
          github: { command: 'npx', args: ['a'] },
          playwright: { command: 'npx', args: ['b'] },
          deadwood: { command: 'node', args: ['c'] },
        },
      }),
    );

    const profile = {
      name: 'Minimal',
      description: 'Disable heavy servers',
      createdAt: new Date().toISOString(),
      disabledByConfig: {
        [cfg]: ['github', 'playwright'],
      },
    };

    saveProfile(profile, profilesPath);
    const loaded = loadProfiles(profilesPath);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe('Minimal');

    const applied = applyProfile(loaded[0]);
    expect(applied.errors).toHaveLength(0);
    expect(applied.updatedConfigs).toContain(cfg);

    const parsed = JSON.parse(readFileSync(cfg, 'utf8'));
    expect(Object.keys(parsed.mcpServers)).toEqual(['deadwood']);
    expect(Object.keys(parsed._disabled_mcpServers).sort()).toEqual([
      'github',
      'playwright',
    ]);
  });
});

describe('demo report, diagnostics, and exporters', () => {
  it('generates realistic demo report with duplicate tool and secret findings', () => {
    const report = createDemoReport(200_000);
    expect(report.servers.length).toBeGreaterThanOrEqual(7);
    expect(report.summary.totalTokens).toBeGreaterThan(5_000);
    expect(report.findings.some((f) => f.rule === 'secret-in-config')).toBe(true);
    expect(report.findings.some((f) => f.rule === 'duplicate-tool')).toBe(true);
    expect(report.findings.some((f) => f.rule === 'heavy-server')).toBe(true);

    const svg = renderSvgBudgetCard(report);
    expect(svg).toContain('<svg');
    expect(svg).toContain('MCPXray');
    expect(svg).toContain('github');
    expect(svg).not.toContain('C:\\Users');
    expect(svg).not.toContain('ghp_1234');

    const md = renderMarkdownReport(report);
    expect(md).toContain('# MCPXray Context Budget Report');
    expect(md).toContain('| `github` |');
  });
});
