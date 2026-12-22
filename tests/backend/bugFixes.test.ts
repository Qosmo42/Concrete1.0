import { describe, expect, it, vi } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { plainTextToAdf, type JiraClient } from '../../src/services/jiraClient';
import { summarizeRemoteError } from '../../src/services/remoteClient';
import { startAgentRun } from '../../src/services/runService';
import { getGatewayHealth } from '../../src/services/settingsService';
import type { JiraIssueContext } from '../../src/shared/types';

const SQUID_500_HTML = `<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dtd">
<html><head><title>ERROR: The requested URL could not be retrieved</title>
<style type="text/css">body { font-family: verdana,sans-serif; }</style></head>
<body><h1>ERROR</h1><p>The following error was encountered while trying to retrieve the URL: https://slopwatcher-remote.example.com/*</p>
<p>Unable to forward this request at this time.</p>
<p>Generated Sat, 19 Dec 2026 12:07:16 GMT by ip-10-21-3-38 (squid) <!-- ERR_CANNOT_FORWARD --></p></body></html>`;

function createFakeJira(issue: JiraIssueContext) {
  const postedComments: string[] = [];
  const jira: JiraClient = {
    async getIssueContext() {
      return issue;
    },
    async postIssueComment(_issueKey, bodyText) {
      postedComments.push(bodyText);
      return { commentId: `c-${postedComments.length}` };
    },
    async getCurrentUserPermissions() {
      return { permissions: { ADMINISTER: true } };
    },
    async getUserProfile(accountId) {
      return { accountId, displayName: 'Shivam Kumar' };
    },
  };
  return { jira, postedComments };
}

describe('QA Bug Regression Tests', () => {
  it('Bug #2: summarizes Squid HTML HTTP 500 errors without leaking raw HTML tags', () => {
    const summary = summarizeRemoteError(500, SQUID_500_HTML, 'getHealth');
    expect(summary).toContain('HTTP 500');
    expect(summary).toContain('ERR_CANNOT_FORWARD');
    expect(summary).not.toMatch(/<!DOCTYPE|<html|<style|<body/i);
    expect(summary.length).toBeLessThanOrEqual(240);
  });

  it('Bug #4: converts markdown deliverables into rich ADF v1 nodes without raw markers', () => {
    const markdown = [
      '## SlopWatcher Deliverable [Simulated]',
      '',
      'Prepared by **Claude** on Backing Model `gemini/gemini-2.5-flash`.',
      '',
      '### Proposed Steps',
      '1. **Analyze requirements**: inspect `src/app.ts`',
      '2. **Add tests**: cover edge cases',
      '',
      '- Check **budget** holds',
      '- Verify `Cost Basis` badge',
      '',
      '```diff',
      '+ const enabled = true;',
      '- const enabled = false;',
      '```',
    ].join('\n');

    const adf = plainTextToAdf(markdown);
    expect(adf.version).toBe(1);
    expect(adf.type).toBe('doc');

    const types = adf.content.map((node) => node.type);
    expect(types).toContain('heading');
    expect(types).toContain('orderedList');
    expect(types).toContain('bulletList');
    expect(types).toContain('codeBlock');

    const codeBlock = adf.content.find((node) => node.type === 'codeBlock') as {
      attrs?: { language?: string };
      content?: Array<{ text?: string }>;
    };
    expect(codeBlock?.attrs?.language).toBe('diff');
    expect(codeBlock?.content?.[0]?.text).toContain('+ const enabled = true;');

    const serialized = JSON.stringify(adf);
    expect(serialized).not.toContain('## ');
    expect(serialized).not.toContain('### ');
    expect(serialized).not.toContain('**Claude**');
    expect(serialized).not.toContain('```diff');
    expect(serialized).toContain('"type":"strong"');
    expect(serialized).toContain('"type":"code"');
  });

  it('Bug #1: falls back to Direct Gemini on live run when Forge Remote is unreachable (ERR_CANNOT_FORWARD)', async () => {
    const db = createMemorySql();
    const issue: JiraIssueContext = {
      issueKey: 'KAN-4',
      projectKey: 'KAN',
      summary: 'Add REST API Endpoints for Task CRUD (To-Do App)',
      description: 'Implement GET/POST/PATCH/DELETE /api/tasks.',
      comments: [],
    };
    const { jira, postedComments } = createFakeJira(issue);
    const geminiDirectRunner = vi.fn().mockResolvedValue({
      deliverable: '## Implementation Plan\n\nAdd **CRUD** routes for `/api/tasks`.',
      inputTokens: 420,
      outputTokens: 310,
      cachedTokens: 0,
      backingModel: 'gemini/gemini-2.5-flash',
      costBasis: 'estimated' as const,
    });

    const result = await startAgentRun(
      {
        db,
        jira,
        remoteClient: {
          async startRun() {
            throw new Error(summarizeRemoteError(500, SQUID_500_HTML, 'startRun'));
          },
          async getJobStatus() {
            throw new Error('should not poll');
          },
        },
        geminiDirectRunner,
        geminiApiKey: 'test-fake-key',
      },
      {
        cloudId: 'cloud-1',
        accountId: 'acc-1',
        actorName: 'Shivam Kumar',
        projectKey: 'KAN',
        issueKey: 'KAN-4',
      },
      {
        issueKey: 'KAN-4',
        projectKey: 'KAN',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      }
    );

    expect(result.ok).toBe(true);
    expect(result.run?.status).toBe('COMPLETED');
    expect(result.run?.reservedUsd).toBe(0);
    expect(result.spendEntry?.costBasis).toBe('estimated');
    expect(result.spendEntry?.backingModel).toBe('gemini/gemini-2.5-flash');
    expect(result.spendEntry?.inputTokens).toBe(420);
    expect(result.spendEntry?.outputTokens).toBe(310);
    expect(result.spendEntry?.costUsd).toBeGreaterThan(0);
    expect(geminiDirectRunner).toHaveBeenCalledTimes(1);
    expect(postedComments).toHaveLength(1);
    expect(postedComments[0]).toContain('[Estimated]');
  });

  it('Bug #1: getGatewayHealth reports direct_gemini with clean message when Remote fails and GEMINI_API_KEY is configured', async () => {
    const health = await getGatewayHealth(
      {
        async getHealth() {
          throw new Error(summarizeRemoteError(500, SQUID_500_HTML, 'getHealth'));
        },
      },
      { geminiApiKey: 'test-fake-key' }
    );

    expect(health.geminiConfigured).toBe(true);
    expect(health.status).toBe('degraded');
    expect(health.message).toContain('Direct Gemini');
    expect(health.message).not.toMatch(/<!DOCTYPE|<html|<style/i);
  });
});
