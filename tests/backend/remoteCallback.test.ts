import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { ensureSchema } from '../../src/db/migrations';
import {
  CALLBACK_SIGNATURE_HEADER,
  createCallbackHandler,
  verifyCallbackSignature,
} from '../../src/resolvers/callbackHandler';
import { createResolvers, type ForgeResolverRequest } from '../../src/resolvers/index';
import { listAuditEvents } from '../../src/services/auditService';
import type { JiraClient } from '../../src/services/jiraClient';
import { computeEstimatedCostUsd, getActivePricingSnapshot } from '../../src/services/pricingService';
import type { RemoteClient } from '../../src/services/remoteClient';
import type {
  JiraIssueContext,
  RemoteJobStatus,
  RemoteRunCallbackPayload,
  RemoteRunRequest,
  RunStartInput,
} from '../../src/shared/types';

const TEST_SECRET = 'test-callback-hmac-secret-do-not-leak';

function signBody(bodyJson: string, secret: string): string {
  const hex = crypto.createHmac('sha256', secret).update(bodyJson, 'utf8').digest('hex');
  return `sha256=${hex}`;
}

function createFakeJiraClient(issue: JiraIssueContext) {
  const comments: Array<{ issueKey: string; bodyText: string }> = [];
  const client: JiraClient = {
    async getIssueContext() {
      return issue;
    },
    async postIssueComment(issueKey: string, bodyText: string) {
      comments.push({ issueKey, bodyText });
      return { commentId: `c-${comments.length}` };
    },
    async getCurrentUserPermissions() {
      return { permissions: { ADMINISTER: true, ADMINISTER_PROJECTS: true } };
    },
    async getUserProfile(accountId: string) {
      return { accountId, displayName: 'Grace Hopper' };
    },
  };
  return { client, comments };
}

function createFakeRemoteClient(initialStatus: RemoteJobStatus['status'] = 'RUNNING') {
  const startRequests: RemoteRunRequest[] = [];
  let currentStatus: RemoteJobStatus = {
    remoteJobId: 'rjob-100',
    runId: 'pending',
    status: initialStatus,
    deliverable: null,
    errorMessage: null,
    usage: null,
    startedAt: '2026-04-01T12:00:00.000Z',
    completedAt: null,
  };

  const remoteClient: RemoteClient = {
    async startRun(req) {
      startRequests.push(req);
      currentStatus = {
        ...currentStatus,
        remoteJobId: `rjob-${startRequests.length}`,
        runId: req.runId,
      };
      return {
        remoteJobId: currentStatus.remoteJobId,
        status: 'RUNNING',
      };
    },
    async getJobStatus() {
      return currentStatus;
    },
  };

  return {
    remoteClient,
    startRequests,
    setJobStatus(next: RemoteJobStatus) {
      currentStatus = next;
    },
  };
}

function makeRequest<T>(payload: T, issueKey = 'PLAT-99', projectKey = 'PLAT'): ForgeResolverRequest<T> {
  return {
    payload,
    context: {
      cloudId: 'cloud-abc',
      accountId: 'acc-grace',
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
  issueKey: 'PLAT-99',
  issueId: '10099',
  projectKey: 'PLAT',
  summary: 'Add circuit breaker to billing API',
  description: 'Protect downstream payment calls with a rolling failure threshold.',
  comments: [],
};

describe('Ticket 02: Forge Remote live execution & HMAC callback reconciliation', () => {
  it('starts a live Agent Run immediately as RUNNING with remoteJobId and forwards workspacePath and callbackUrl', async () => {
    const db = createMemorySql();
    await ensureSchema(db);
    await db.execute(
      `INSERT INTO app_settings (setting_key, cloud_id, setting_value, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      ['workspace:cloud-abc:PLAT', 'cloud-abc', '/repos/platform', 'acc-grace', '2026-04-01T10:00:00.000Z']
    );

    const { client, comments } = createFakeJiraClient(sampleIssue);
    const { remoteClient, startRequests } = createFakeRemoteClient();
    const { handlers } = createResolvers({
      db,
      jira: client,
      remoteClient,
      callbackUrl: 'https://forge.example/callback',
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });

    const result = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-99',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        instructions: 'Include fallback metrics.',
        executionMode: 'live',
      })
    );

    expect(result.ok).toBe(true);
    expect(result.run?.status).toBe('RUNNING');
    expect(result.run?.remoteJobId).toBe('rjob-1');
    expect(result.run?.reservedUsd).toBe(0.25);
    expect(result.spendEntry).toBeNull();
    expect(comments).toHaveLength(0);

    expect(startRequests).toHaveLength(1);
    expect(startRequests[0].workspacePath).toBe('/repos/platform');
    expect(startRequests[0].callbackUrl).toBe('https://forge.example/callback');
    expect(startRequests[0].executionMode).toBe('live');

    const events = await listAuditEvents(db, { cloudId: 'cloud-abc', issueKey: 'PLAT-99' });
    expect(events.map((e) => e.eventType)).toEqual(['run.started']);
  });

  it('rejects missing or invalid HMAC-SHA256 signatures with HTTP 401 and never logs secrets', async () => {
    const db = createMemorySql();
    const { client } = createFakeJiraClient(sampleIssue);
    const callback = createCallbackHandler({ db, jira: client }, { secret: TEST_SECRET });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const body = JSON.stringify({ runId: 'run-1', cloudId: 'cloud-abc', status: 'COMPLETED' });

    const missing = await callback({ body, headers: {} });
    expect(missing.statusCode).toBe(401);

    const badSig = await callback({
      body,
      headers: { [CALLBACK_SIGNATURE_HEADER]: `sha256=${'0'.repeat(64)}` },
    });
    expect(badSig.statusCode).toBe(401);

    const tampered = await callback({
      body: JSON.stringify({ runId: 'run-TAMPERED', cloudId: 'cloud-abc', status: 'COMPLETED' }),
      headers: { [CALLBACK_SIGNATURE_HEADER]: signBody(body, TEST_SECRET) },
    });
    expect(tampered.statusCode).toBe(401);

    expect(verifyCallbackSignature(body, signBody(body, TEST_SECRET), TEST_SECRET)).toBe(true);
    expect(missing.body).not.toContain(TEST_SECRET);
    expect(badSig.body).not.toContain(TEST_SECRET);

    for (const call of [...warnSpy.mock.calls, ...errorSpy.mock.calls]) {
      expect(call.join(' ')).not.toContain(TEST_SECRET);
    }
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('finalizes a live run with Actual cost, posts Jira comment, and logs run.completed', async () => {
    const db = createMemorySql();
    const { client, comments } = createFakeJiraClient(sampleIssue);
    const { remoteClient } = createFakeRemoteClient();
    const deps = {
      db,
      jira: client,
      remoteClient,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    };
    const { handlers } = createResolvers(deps);
    const callback = createCallbackHandler(deps, { secret: TEST_SECRET });

    const startRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-99',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'diff',
        executionMode: 'live',
      })
    );
    const runId = startRes.run!.id;

    const payload: RemoteRunCallbackPayload = {
      runId,
      remoteJobId: 'rjob-1',
      cloudId: 'cloud-abc',
      status: 'COMPLETED',
      deliverable: 'diff --git a/billing.ts b/billing.ts\n+// circuit breaker',
      errorMessage: null,
      usage: {
        inputTokens: 2000,
        outputTokens: 800,
        cachedTokens: 400,
        costUsd: 0.004215,
        costBasis: 'actual',
        backingModel: 'gemini/gemini-2.5-flash',
      },
      completedAt: '2026-04-01T12:01:30.000Z',
    };
    const body = JSON.stringify(payload);
    const res = await callback({
      body,
      headers: { [CALLBACK_SIGNATURE_HEADER.toLowerCase()]: signBody(body, TEST_SECRET) },
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, alreadyFinalized: false });

    const spendRows = db.getTable('spend_entries');
    expect(spendRows).toHaveLength(1);
    expect(spendRows[0].cost_basis).toBe('actual');
    expect(spendRows[0].cost_usd).toBe(0.004215);

    const runRows = db.getTable('agent_runs');
    expect(runRows[0].status).toBe('COMPLETED');
    expect(runRows[0].reserved_usd).toBe(0);
    expect(runRows[0].jira_comment_posted).toBe(1);

    expect(comments).toHaveLength(1);
    expect(comments[0].bodyText).toContain('[Actual]');
    expect(comments[0].bodyText).toContain('$0.004215 USD');

    const events = await listAuditEvents(db, { cloudId: 'cloud-abc', issueKey: 'PLAT-99' });
    expect(events.map((e) => e.eventType).sort()).toEqual(['run.completed', 'run.started']);
  });

  it('computes Estimated cost from active Pricing Snapshot when gateway costUsd is null', async () => {
    const db = createMemorySql();
    const { client, comments } = createFakeJiraClient(sampleIssue);
    const { remoteClient } = createFakeRemoteClient();
    const deps = {
      db,
      jira: client,
      remoteClient,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    };
    const { handlers } = createResolvers(deps);
    const callback = createCallbackHandler(deps, { secret: TEST_SECRET });

    const startRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-99',
        projectKey: 'PLAT',
        agent: 'codex',
        backingModel: 'gemini/gemini-2.5-pro',
        deliverableStyle: 'review',
        executionMode: 'live',
      })
    );
    const runId = startRes.run!.id;

    const payload: RemoteRunCallbackPayload = {
      runId,
      remoteJobId: 'rjob-1',
      cloudId: 'cloud-abc',
      status: 'COMPLETED',
      deliverable: 'Review complete.',
      errorMessage: null,
      usage: {
        inputTokens: 10000,
        outputTokens: 2500,
        cachedTokens: 4000,
        costUsd: null,
        costBasis: 'estimated',
        backingModel: 'gemini/gemini-2.5-pro',
      },
      completedAt: '2026-04-01T12:02:00.000Z',
    };
    const body = JSON.stringify(payload);
    const res = await callback({
      body,
      headers: { [CALLBACK_SIGNATURE_HEADER]: signBody(body, TEST_SECRET) },
    });
    expect(res.statusCode).toBe(200);

    const snapshot = (await getActivePricingSnapshot(db, 'gemini/gemini-2.5-pro'))!;
    const expectedUsd = computeEstimatedCostUsd(10000, 2500, 4000, snapshot);

    const spendRows = db.getTable('spend_entries');
    expect(spendRows).toHaveLength(1);
    expect(spendRows[0].cost_basis).toBe('estimated');
    expect(spendRows[0].cost_usd).toBe(expectedUsd);
    expect(spendRows[0].pricing_snapshot_id).toBe(snapshot.id);
    expect(comments[0].bodyText).toContain('[Estimated]');
  });

  it('is strictly idempotent across duplicate callbacks, concurrent callbacks, and status polling', async () => {
    const db = createMemorySql();
    const { client, comments } = createFakeJiraClient(sampleIssue);
    const { remoteClient, setJobStatus } = createFakeRemoteClient();
    const deps = {
      db,
      jira: client,
      remoteClient,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    };
    const { handlers } = createResolvers(deps);
    const callback = createCallbackHandler(deps, { secret: TEST_SECRET });

    const startRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-99',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );
    const runId = startRes.run!.id;

    const payload: RemoteRunCallbackPayload = {
      runId,
      remoteJobId: 'rjob-1',
      cloudId: 'cloud-abc',
      status: 'COMPLETED',
      deliverable: 'Final deliverable',
      errorMessage: null,
      usage: {
        inputTokens: 1200,
        outputTokens: 500,
        cachedTokens: 0,
        costUsd: 0.001,
        costBasis: 'actual',
        backingModel: 'gemini/gemini-2.5-flash',
      },
      completedAt: '2026-04-01T12:01:00.000Z',
    };
    setJobStatus({
      remoteJobId: 'rjob-1',
      runId,
      status: 'COMPLETED',
      deliverable: payload.deliverable,
      errorMessage: null,
      usage: payload.usage,
      startedAt: '2026-04-01T12:00:00.000Z',
      completedAt: payload.completedAt,
    });

    const body = JSON.stringify(payload);
    const headers = { [CALLBACK_SIGNATURE_HEADER]: signBody(body, TEST_SECRET) };

    // Fire callback twice concurrently + poll concurrently
    const [res1, res2, pollRes] = await Promise.all([
      callback({ body, headers }),
      callback({ body, headers }),
      handlers.getAgentRunStatus(makeRequest({ runId })),
    ]);

    expect(res1.statusCode).toBe(200);
    expect(res2.statusCode).toBe(200);
    const alreadyFlags = [JSON.parse(res1.body).alreadyFinalized, JSON.parse(res2.body).alreadyFinalized];
    expect(alreadyFlags.some((f) => f === true)).toBe(true);
    expect(pollRes?.run.status).toBe('COMPLETED');

    // Also poll once more after callback
    const pollAfter = await handlers.getAgentRunStatus(makeRequest({ runId }));
    expect(pollAfter?.run.status).toBe('COMPLETED');

    expect(db.getTable('spend_entries')).toHaveLength(1);
    expect(comments).toHaveLength(1);
    const completedEvents = (await listAuditEvents(db, { cloudId: 'cloud-abc', eventType: 'run.completed' }));
    expect(completedEvents).toHaveLength(1);
  });

  it('records CAPPED runs with run.capped Audit Event, releases Budget Hold, and preserves partial spend', async () => {
    const db = createMemorySql();
    const { client, comments } = createFakeJiraClient(sampleIssue);
    const { remoteClient } = createFakeRemoteClient();
    const deps = {
      db,
      jira: client,
      remoteClient,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    };
    const { handlers } = createResolvers(deps);
    const callback = createCallbackHandler(deps, { secret: TEST_SECRET });

    const startRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-99',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'claude-sonnet-4-20250514',
        deliverableStyle: 'diff',
        executionMode: 'live',
      })
    );
    const runId = startRes.run!.id;

    const payload: RemoteRunCallbackPayload = {
      runId,
      remoteJobId: 'rjob-1',
      cloudId: 'cloud-abc',
      status: 'CAPPED',
      deliverable: null,
      errorMessage: 'Exceeded Effective Ceiling of $0.25',
      usage: {
        inputTokens: 10000,
        outputTokens: 5000,
        cachedTokens: 0,
        costUsd: 0.249,
        costBasis: 'actual',
        backingModel: 'claude-sonnet-4-20250514',
      },
      completedAt: '2026-04-01T12:03:00.000Z',
    };
    const body = JSON.stringify(payload);
    const res = await callback({
      body,
      headers: { [CALLBACK_SIGNATURE_HEADER]: signBody(body, TEST_SECRET) },
    });
    expect(res.statusCode).toBe(200);

    const runRow = db.getTable('agent_runs')[0];
    expect(runRow.status).toBe('CAPPED');
    expect(runRow.reserved_usd).toBe(0);
    expect(runRow.error_message).toBe('Exceeded Effective Ceiling of $0.25');

    const spendRows = db.getTable('spend_entries');
    expect(spendRows).toHaveLength(1);
    expect(spendRows[0].cost_usd).toBe(0.249);
    expect(spendRows[0].cost_basis).toBe('actual');

    expect(comments).toHaveLength(0);
    const events = await listAuditEvents(db, { cloudId: 'cloud-abc', eventType: 'run.capped' });
    expect(events).toHaveLength(1);
  });
});
