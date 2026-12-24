import { describe, expect, it } from 'vitest';
import {
  estimateTokens,
  formatTokens,
  measureToolTokens,
} from '../src/tokenizer.js';

describe('tokenizer', () => {
  it('returns 0 for empty string and positive counts for prose and JSON', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('Read a file from disk')).toBeGreaterThanOrEqual(4);
    expect(estimateTokens('Read a file from disk')).toBeLessThanOrEqual(10);
  });

  it('measures tool framing, description, and inputSchema tokens', () => {
    const simple = measureToolTokens({
      name: 'ping',
      description: 'Check server health.',
      inputSchema: { type: 'object', properties: {} },
    });

    const complex = measureToolTokens({
      name: 'create_pull_request_review',
      description:
        'Create a detailed pull request review with inline comments, event selection, and commit verification.',
      inputSchema: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner login' },
          repo: { type: 'string', description: 'Repository name' },
          pull_number: { type: 'number', description: 'Pull request number' },
          body: { type: 'string', description: 'Review summary body text' },
          event: {
            type: 'string',
            enum: ['APPROVE', 'REQUEST_CHANGES', 'COMMENT'],
          },
        },
        required: ['owner', 'repo', 'pull_number'],
      },
    });

    expect(simple.tokens).toBeGreaterThan(18);
    expect(complex.tokens).toBeGreaterThan(simple.tokens * 2);
    expect(complex.schemaBytes).toBeGreaterThan(simple.schemaBytes);
  });

  it('formats token counts cleanly across scales', () => {
    expect(formatTokens(420)).toBe('420');
    expect(formatTokens(1850)).toBe('1.85k');
    expect(formatTokens(34210)).toBe('34.2k');
    expect(formatTokens(1_250_000)).toBe('1.25M');
  });
});
