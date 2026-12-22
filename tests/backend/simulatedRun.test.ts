import { describe, expect, it } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { DEFAULT_PRICING_SNAPSHOTS, ensureSchema } from '../../src/db/migrations';
import { callbackHandler } from '../../src/resolvers/callbackHandler';
import { createResolvers, type ForgeResolverRequest } from '../../src/resolvers/index';
import { listAuditEvents } from '../../src/services/auditService';
import type { JiraClient } from '../../src/services/jiraClient';
import { computeEstimatedCostUsd } from '../../src/services/pricingService';
import type { JiraIssueContext, RunStartInput } from '../../src/shared/types';

function createFakeJiraClient(issue: JiraIssueContext) {
  const comments: Array<{ issueKey: string; bodyText: string }> = [];
  const client: JiraClient = {
    async getIssueContext(issueKey: string) {
      if (issueKey !== issue.issueKey) {
        throw new Error(`Unexpected issue key: ${issueKey}`);
      }
      return issue;
    },
    async postIssueComment(issueKey: string, bodyText: string) {
      comments.push({ issueKey, bodyText });
      return { commentId: `comment-${comments.length}` };
    },
    async getCurrentUserPermissions() {
      return { permissions: { ADMINISTER: false, ADMINISTER_PROJECTS: false } };
    },
    async getUserProfile(accountId: string) {
      return { accountId, displayName: 'Ada Lovelace' };
    },
  };
  return { client, comments };
}

function makeRequest<T>(payload: T, issueKey = 'PLAT-42', projectKey = 'PLAT'): ForgeResolverRequest<T> {
  return {
    payload,
    context: {
      cloudId: 'cloud-123',
      accountId: 'acc-ada',
      moduleKey: 'slopwatcher-issue-panel',
      extension: {
        type: 'jira:issuePanel',
        issue: { key: issueKey },
        project: { key: projectKey },
      },
    },
  };
}

const sampleIssue: JiraIssueContext = {
  issueKey: 'PLAT-42',
  issueId: '10042',
  projectKey: 'PLAT',
  summary: 'Add webhook retry backoff',
  description: 'Implement exponential backoff with jitter for outgoing webhook deliveries.',
  comments: [
    { id: 'c1', author: 'Grace', body: 'Cap retry delay at 60 seconds.' },
  ],
};

describe('Ticket 01: Forge bootstrap & Simulated Agent Run', () => {
  it('initializes schema idempotently and seeds default Pricing Snapshots', async () => {
    const db = createMemorySql();
    await ensureSchema(db);
    await ensureSchema(db);

    const rows = db.getTable('pricing_snapshots');
    expect(rows).toHaveLength(DEFAULT_PRICING_SNAPSHOTS.length);
    const models = rows.map((r) => String(r.backing_model)).sort();
    expect(models).toEqual([
      'claude-sonnet-4-20250514',
      'gemini/gemini-2.5-flash',
      'gemini/gemini-2.5-pro',
      'gemini/gemini-3.5-flash',
      'gemini/gemini-3.5-flash-lite',
      'gpt-4.1',
    ]);

    // Enforces single-statement SQL invariant (ADR-0001)
    await expect(db.execute('SELECT 1 FROM pricing_snapshots; SELECT 2 FROM budgets')).rejects.toThrow(
      /multi-statement/i
    );
  });

  it('loads Issue Panel data with context and active Pricing Snapshots', async () => {
    const db = createMemorySql();
    const { client } = createFakeJiraClient(sampleIssue);
    const { handlers } = createResolvers({ db, jira: client });

    const data = await handlers.getIssuePanelData(
      makeRequest({ issueKey: 'PLAT-42', projectKey: 'PLAT' })
    );

    expect(data.issue.issueKey).toBe('PLAT-42');
    expect(data.issue.summary).toBe('Add webhook retry backoff');
    expect(data.issue.comments).toHaveLength(1);
    expect(data.role).toBe('Member');
    expect(data.runs).toHaveLength(0);
    expect(data.spendEntries).toHaveLength(0);
    expect(data.activeModels).toHaveLength(DEFAULT_PRICING_SNAPSHOTS.length);
  });

  it('executes a Simulated Agent Run end-to-end, records ledger & audit events, and posts Jira comment', async () => {
    const db = createMemorySql();
    const { client, comments } = createFakeJiraClient(sampleIssue);
    let seq = 0;
    const { handlers } = createResolvers({
      db,
      jira: client,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
      idFactory: () => `test-${++seq}`,
    });

    const input: RunStartInput = {
      issueKey: 'PLAT-42',
      projectKey: 'PLAT',
      agent: 'claude',
      backingModel: 'gemini/gemini-2.5-flash',
      deliverableStyle: 'diff',
      instructions: 'Keep max delay configurable via env.',
      executionMode: 'simulated',
    };

    const result = await handlers.startAgentRun(makeRequest(input));
    expect(result.ok).toBe(true);
    expect(result.run).not.toBeNull();
    expect(result.spendEntry).not.toBeNull();

    const run = result.run!;
    const spend = result.spendEntry!;

    expect(run.status).toBe('COMPLETED');
    expect(run.executionMode).toBe('simulated');
    expect(run.agent).toBe('claude');
    expect(run.backingModel).toBe('gemini/gemini-2.5-flash');
    expect(run.jiraCommentPosted).toBe(true);
    expect(run.deliverable).toContain('Simulated Code Diff');
    expect(run.deliverable).toContain('Keep max delay configurable via env.');

    expect(spend.costBasis).toBe('simulated');
    expect(spend.runId).toBe(run.id);
    expect(spend.agent).toBe('claude');
    expect(spend.backingModel).toBe('gemini/gemini-2.5-flash');
    expect(spend.inputTokens).toBeGreaterThan(0);
    expect(spend.outputTokens).toBeGreaterThan(0);
    expect(spend.cachedTokens).toBeGreaterThan(0);

    // Verify cost matches the active Pricing Snapshot formula
    const snapshot = (await handlers.getIssuePanelData(makeRequest({}))).activeModels.find(
      (m) => m.backingModel === 'gemini/gemini-2.5-flash'
    )!;
    expect(spend.costUsd).toBe(
      computeEstimatedCostUsd(spend.inputTokens, spend.outputTokens, spend.cachedTokens, snapshot)
    );

    // Verify Jira comment includes deliverable, token breakdown, Backing Model, USD cost, and [Simulated]
    expect(comments).toHaveLength(1);
    expect(comments[0].issueKey).toBe('PLAT-42');
    expect(comments[0].bodyText).toContain('[Simulated]');
    expect(comments[0].bodyText).toContain('Backing Model: gemini/gemini-2.5-flash');
    expect(comments[0].bodyText).toContain(`${spend.inputTokens} input`);
    expect(comments[0].bodyText).toContain(`${spend.outputTokens} output`);
    expect(comments[0].bodyText).toContain(`${spend.cachedTokens} cached`);
    expect(comments[0].bodyText).toContain(`$${spend.costUsd.toFixed(6)} USD`);

    // Verify append-only Audit Events
    const events = await listAuditEvents(db, { cloudId: 'cloud-123', issueKey: 'PLAT-42' });
    expect(events.map((e) => e.eventType).sort()).toEqual(['run.completed', 'run.started']);

    // Verify getAgentRunStatus returns the run and spend entry
    const status = await handlers.getAgentRunStatus(makeRequest({ runId: run.id }));
    expect(status?.run.status).toBe('COMPLETED');
    expect(status?.spendEntry?.id).toBe(spend.id);

    // Verify Issue Panel reload surfaces the persisted history
    const reloaded = await handlers.getIssuePanelData(
      makeRequest({ issueKey: 'PLAT-42', projectKey: 'PLAT' })
    );
    expect(reloaded.runs).toHaveLength(1);
    expect(reloaded.spendEntries).toHaveLength(1);
    expect(reloaded.spendEntries[0].costBasis).toBe('simulated');
  });

  it('returns REMOTE_NOT_CONFIGURED when Live mode lacks a RemoteClient and HTTP 401 for unsigned callbacks', async () => {
    const db = createMemorySql();
    const { client, comments } = createFakeJiraClient(sampleIssue);
    const { handlers } = createResolvers({ db, jira: client });

    const liveResult = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-42',
        projectKey: 'PLAT',
        agent: 'codex',
        backingModel: 'gpt-4.1',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );

    expect(liveResult.ok).toBe(false);
    expect(liveResult.errorCode).toBe('REMOTE_NOT_CONFIGURED');
    expect(db.getTable('agent_runs')).toHaveLength(0);
    expect(comments).toHaveLength(0);

    const callbackRes = await callbackHandler();
    expect(callbackRes.statusCode).toBe(401);
  });
});
