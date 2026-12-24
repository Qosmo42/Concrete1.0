import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { introspectStdioServer, runXRay } from '../src/inspector.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mcpxray-insp-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('live stdio MCP introspection', () => {
  it('completes initialize + tools/list handshake against a real local stdio MCP server', async () => {
    const dir = makeTempDir();
    const mockScript = join(dir, 'mock-mcp.cjs');
    const configPath = join(dir, 'mcp.json');

    writeFileSync(
      mockScript,
      `
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: msg.id,
      result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'mock', version: '1.0.0' } }
    }) + '\\n');
  } else if (msg.method === 'tools/list') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        tools: [
          {
            name: 'read_file',
            description: 'Read UTF-8 file contents from disk.',
            inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }
          },
          {
            name: 'search_code',
            description: 'Search symbols and patterns across the repository.',
            inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } }, required: ['query'] }
          }
        ]
      }
    }) + '\\n');
  } else if (msg.method === 'resources/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { resources: [{ uri: 'file:///a' }] } }) + '\\n');
  } else if (msg.method === 'prompts/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { prompts: [] } }) + '\\n');
  }
});
`,
    );

    writeFileSync(
      configPath,
      JSON.stringify({
        mcpServers: {
          mockLocal: {
            command: process.execPath,
            args: [mockScript],
            env: {
              DEMO_SECRET_TOKEN: 'ghp_1234567890abcdefghijklmnop',
            },
          },
        },
      }),
    );

    const report = await runXRay({
      onlyConfigPaths: [configPath],
      live: true,
      timeoutMs: 4000,
    });

    expect(report.mode).toBe('live');
    expect(report.servers).toHaveLength(1);
    const srv = report.servers[0];
    expect(srv.status).toBe('ok');
    expect(srv.inspectionMode).toBe('live');
    expect(srv.isEstimated).toBe(false);
    expect(srv.tools).toHaveLength(2);
    expect(srv.resourcesCount).toBe(1);
    expect(srv.totalTokens).toBeGreaterThan(60);
    // Verify rawEnv is never leaked onto report servers
    expect('rawEnv' in srv).toBe(false);
    // Secret finding must be present and masked
    const secretFinding = report.findings.find(
      (f) => f.rule === 'secret-in-config',
    );
    expect(secretFinding).toBeDefined();
    expect(secretFinding?.detail).not.toContain('1234567890abcdef');
  });

  it('enforces timeout cleanly when a stdio MCP server hangs', async () => {
    const dir = makeTempDir();
    const hangScript = join(dir, 'hang-mcp.cjs');
    writeFileSync(hangScript, 'setInterval(() => {}, 10000);');

    const res = await introspectStdioServer(
      {
        id: 'test:hang',
        name: 'hanging',
        client: 'custom',
        clientLabel: 'Custom',
        configPath: join(dir, 'mcp.json'),
        configKey: 'mcpServers',
        enabled: true,
        transport: 'stdio',
        command: process.execPath,
        args: [hangScript],
        envKeys: [],
        secretHits: [],
      },
      350,
    );

    expect(res.status).toBe('timeout');
    expect(res.errorMessage).toContain('Timed out');
  });
});
