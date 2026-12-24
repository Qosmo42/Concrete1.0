import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDemoReport } from '@mcpxray/core';
import { parseCliArgs, parseContextSize, runCli } from '../src/cli.js';
import { renderTerminalReport } from '../src/render.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('mcpxray CLI', () => {
  it('parses context window sizes and CLI flags', () => {
    expect(parseContextSize('128k')).toBe(128_000);
    expect(parseContextSize('1m')).toBe(1_000_000);
    expect(parseContextSize('200000')).toBe(200_000);

    const parsed = parseCliArgs(['--live', '--context', '128k', '--svg', 'out.svg']);
    expect(parsed.live).toBe(true);
    expect(parsed.contextWindow).toBe(128_000);
    expect(parsed.svgPath).toBe('out.svg');
  });

  it('renders terminal report with budget bar, servers, and findings', () => {
    const out = renderTerminalReport(createDemoReport(200_000), { color: false });
    expect(out).toContain('MCPXray');
    expect(out).toContain('github');
    expect(out).toContain('Top Heaviest Tools');
    expect(out).toContain('Audit Findings');
  });

  it('writes SVG card in --demo mode', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mcpxray-cli-'));
    tempDirs.push(dir);
    const svgOut = join(dir, 'card.svg');
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      const code = await runCli(['--demo', '--json', '--svg', svgOut]);
      expect(code).toBe(0);
    } finally {
      spy.mockRestore();
    }
    expect(existsSync(svgOut)).toBe(true);
    expect(readFileSync(svgOut, 'utf8')).toContain('<svg');
  });

  it('redacts arg and URL secrets from --json CLI output', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mcpxray-cli-sec-'));
    tempDirs.push(dir);
    const cfgPath = join(dir, 'mcp.json');
    const argSecret = 'SYNTHETIC_CLI_ARG_99887766';
    const urlSecret = 'SYNTHETIC_CLI_URL_55443322';

    writeFileSync(
      cfgPath,
      JSON.stringify({
        mcpServers: {
          argserver: {
            command: 'node',
            args: ['server.js', `--api-key=ghp_${argSecret}`],
          },
          urlserver: {
            type: 'http',
            url: `https://mcp.example.com/mcp?api_key=${urlSecret}`,
          },
        },
      }),
    );

    let captured = '';
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      captured += String(chunk);
      return true;
    });
    try {
      const code = await runCli(['--config', cfgPath, '--json']);
      expect(code).toBe(0);
    } finally {
      spy.mockRestore();
    }

    expect(captured).not.toContain(argSecret);
    expect(captured).not.toContain(urlSecret);
    expect(captured).toContain('secret-in-config');
  });
});
