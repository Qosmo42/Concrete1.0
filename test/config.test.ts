import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/core/config.js';

function writeTempConfig(yaml: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ai-router-test-'));
  const path = join(dir, 'config.yaml');
  writeFileSync(path, yaml);
  return path;
}

describe('loadConfig', () => {
  it('loads a well-formed config with defaults applied', () => {
    const path = writeTempConfig(`
providers:
  - id: anthropic
    kind: anthropic
    apiKeyEnv: ANTHROPIC_API_KEY
routes:
  - match: '*'
    targets:
      - { provider: anthropic, model: claude-sonnet-4-5 }
`);
    const config = loadConfig(path);
    expect(config.port).toBe(8787); // default
    expect(config.retry.maxAttemptsPerTarget).toBe(2); // default
    expect(config.providers[0]?.id).toBe('anthropic');
  });

  it('throws a readable error for a missing file', () => {
    expect(() => loadConfig('/nonexistent/path/config.yaml')).toThrow(/Could not read config file/);
  });

  it('throws a readable error for invalid YAML', () => {
    const path = writeTempConfig('providers: [this is not: valid: yaml');
    expect(() => loadConfig(path)).toThrow(/not valid YAML/);
  });

  it('throws a readable error when required fields are missing', () => {
    const path = writeTempConfig('providers: []\n');
    expect(() => loadConfig(path)).toThrow(/is invalid/);
  });

  it('throws when a route references a provider id that does not exist', () => {
    const path = writeTempConfig(`
providers:
  - id: anthropic
    kind: anthropic
    apiKeyEnv: ANTHROPIC_API_KEY
routes:
  - match: '*'
    targets:
      - { provider: typo-id, model: claude-sonnet-4-5 }
`);
    expect(() => loadConfig(path)).toThrow(/unknown provider "typo-id"/);
  });
});
