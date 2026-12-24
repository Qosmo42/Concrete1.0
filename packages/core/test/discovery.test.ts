import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectSecretsInServerConfig,
  discoverMcpConfigs,
  maskSecret,
  parseJsonc,
  redactPath,
} from '../src/discovery.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mcpxray-disc-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('discovery and JSONC parsing', () => {
  it('strips line/block comments and trailing commas without breaking URLs', () => {
    const raw = `{
      // Remote MCP endpoint
      "mcpServers": {
        "context7": {
          "url": "https://mcp.context7.com/mcp", /* trailing comma next */
        },
      }
    }`;
    const parsed = parseJsonc(raw) as {
      mcpServers: { context7: { url: string } };
    };
    expect(parsed.mcpServers.context7.url).toBe('https://mcp.context7.com/mcp');
  });

  it('detects real secrets while ignoring env placeholders', () => {
    const hits = detectSecretsInServerConfig(
      {
        GITHUB_TOKEN: 'ghp_1234567890abcdefghijklmnop',
        SAFE_REF: '${env:OPENAI_API_KEY}',
        PLACEHOLDER: 'YOUR_API_KEY_HERE',
        DB_URL: 'postgresql://admin:supersecretpass@localhost:5432/app',
      },
      ['--token=sk-proj-abcdefghijklmnopqrstuvwxyz1234'],
    );

    expect(hits).toHaveLength(3);
    for (const hit of hits) {
      expect(hit.maskedPreview).toContain('****');
      expect(hit.maskedPreview).not.toContain('supersecretpass');
      expect(hit.maskedPreview).not.toContain('1234567890abcdef');
    }
    expect(maskSecret('short')).toBe('****');
  });

  it('discovers configs across multiple clients and detects broken paths and disabled servers', () => {
    const home = makeTempDir();
    const ws = makeTempDir();

    mkdirSync(join(home, '.cursor'), { recursive: true });
    mkdirSync(join(ws, '.vscode'), { recursive: true });
    mkdirSync(join(home, '.gemini', 'antigravity', 'mcp', 'local_tool'), {
      recursive: true,
    });

    writeFileSync(
      join(home, '.cursor', 'mcp.json'),
      JSON.stringify({
        mcpServers: {
          brokenSrv: {
            command: 'node',
            args: [join(home, 'does-not-exist.cjs')],
          },
        },
        _disabled_mcpServers: {
          pausedSrv: {
            command: 'npx',
            args: ['-y', '@example/mcp'],
          },
        },
      }),
    );

    writeFileSync(
      join(ws, '.vscode', 'mcp.json'),
      JSON.stringify({
        servers: {
          remoteDocs: {
            type: 'http',
            url: 'https://docs.example.com/mcp',
          },
        },
      }),
    );

    const res = discoverMcpConfigs({
      homeDir: home,
      platform: 'linux',
      env: { XDG_CONFIG_HOME: join(home, '.config') },
      workspaceDirs: [ws],
    });

    expect(res.configsScanned).toHaveLength(2);
    expect(res.servers).toHaveLength(3);

    const broken = res.servers.find((s) => s.name === 'brokenSrv');
    expect(broken?.enabled).toBe(true);
    expect(broken?.brokenPath).toContain('does-not-exist.cjs');

    const paused = res.servers.find((s) => s.name === 'pausedSrv');
    expect(paused?.enabled).toBe(false);

    const remote = res.servers.find((s) => s.name === 'remoteDocs');
    expect(remote?.transport).toBe('http');
    expect(redactPath(join(home, '.cursor', 'mcp.json'), home)).toBe(
      '~/.cursor/mcp.json',
    );
  });
});
