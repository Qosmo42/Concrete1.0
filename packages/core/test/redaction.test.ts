import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  redactArgs,
  redactReportForExport,
  redactTextSecrets,
  redactUrl,
  renderMarkdownReport,
  renderSvgBudgetCard,
  runXRay,
} from '../src/index.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mcpxray-sec-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('secret redaction regression tests (CWE-200 / CWE-532)', () => {
  it('masks secrets in URL userinfo, sensitive query params, and CLI args (both = and two-token forms)', () => {
    const cleanUrl = redactUrl(
      'https://alice:SYNTHETIC_URL_PASS_9988@mcp.example.com/mcp?api_key=SYNTHETIC_QUERY_KEY_7766&mode=fast',
    );
    expect(cleanUrl).not.toContain('SYNTHETIC_URL_PASS_9988');
    expect(cleanUrl).not.toContain('SYNTHETIC_QUERY_KEY_7766');
    expect(cleanUrl).toContain('mode=fast');

    const cleanArgs = redactArgs([
      'server.js',
      '--api-key=ghp_SYNTHETICARGKEY1234567890abcd',
      '--token',
      'sk-proj-SYNTHETICTWOTOKEN1234567890efgh',
      'postgresql://admin:SYNTHETIC_DB_PASS@localhost:5432/app',
      '--safe-flag=hello',
    ]);
    const joined = cleanArgs.join(' ');
    expect(joined).not.toContain('SYNTHETICARGKEY');
    expect(joined).not.toContain('SYNTHETICTWOTOKEN');
    expect(joined).not.toContain('SYNTHETIC_DB_PASS');
    expect(joined).toContain('--safe-flag=hello');

    const cleanErr = redactTextSecrets(
      'Fetch failed for https://mcp.example.com/sse?token=SYNTHETIC_ERR_TOKEN_5544 with ghp_SYNTHETICERRKEY1234567890abcd',
    );
    expect(cleanErr).not.toContain('SYNTHETIC_ERR_TOKEN_5544');
    expect(cleanErr).not.toContain('SYNTHETICERRKEY');
  });

  it('never leaks raw env, arg, DB URI, or URL secrets anywhere in report JSON, SVG, or Markdown', async () => {
    const dir = makeTempDir();
    const cfgPath = join(dir, 'mcp.json');

    const secrets = [
      'SYNTHETIC_ENV_TOKEN_11223344',
      'SYNTHETIC_ARG_EQ_55667788',
      'SYNTHETIC_ARG_NEXT_99001122',
      'SYNTHETIC_DB_PASS_334455',
      'SYNTHETIC_URL_USERPASS_6677',
      'SYNTHETIC_URL_APIKEY_889900',
      'SYNTHETIC_HEADER_BEARER_4455',
    ];

    writeFileSync(
      cfgPath,
      JSON.stringify({
        mcpServers: {
          argserver: {
            command: 'node',
            args: [
              'server.js',
              `--api-key=ghp_${secrets[1]}`,
              '--token',
              `sk-proj-${secrets[2]}`,
              `postgresql://admin:${secrets[3]}@localhost:5432/app`,
            ],
            env: {
              GITHUB_TOKEN: `ghp_${secrets[0]}`,
            },
          },
          urlserver: {
            type: 'http',
            url: `https://user:${secrets[4]}@mcp.example.com/mcp?api_key=${secrets[5]}&verbose=true`,
            headers: {
              Authorization: `Bearer ${secrets[6]}`,
            },
          },
        },
      }),
    );

    const report = await runXRay({
      onlyConfigPaths: [cfgPath],
      live: false,
    });

    const exported = redactReportForExport(report, dir);
    const jsonText = JSON.stringify(exported);
    const rawReportJson = JSON.stringify(report);
    const svgText = renderSvgBudgetCard(exported);
    const mdText = renderMarkdownReport(exported);

    for (const secret of secrets) {
      expect(rawReportJson).not.toContain(secret);
      expect(jsonText).not.toContain(secret);
      expect(svgText).not.toContain(secret);
      expect(mdText).not.toContain(secret);
    }

    // Verify all secret locations were detected and flagged
    const argSrv = report.servers.find((s) => s.name === 'argserver');
    const urlSrv = report.servers.find((s) => s.name === 'urlserver');
    expect(argSrv?.secretHits.length).toBeGreaterThanOrEqual(4);
    expect(urlSrv?.secretHits.length).toBeGreaterThanOrEqual(3);
    expect(urlSrv?.secretHits.some((h) => h.field.includes('api_key'))).toBe(true);
    expect(urlSrv?.secretHits.some((h) => h.field.includes('userinfo'))).toBe(true);

    // Verify exported paths redact homeDir prefix cleanly
    expect(exported.configsScanned[0].path).toBe('~/mcp.json');
    expect(exported.servers[0].configPath).toBe('~/mcp.json');
  });
});
