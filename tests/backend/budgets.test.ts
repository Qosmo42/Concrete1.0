import { describe, expect, it } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { ensureSchema } from '../../src/db/migrations';
import { createResolvers, type ForgeResolverRequest } from '../../src/resolvers/index';
import { listAuditEvents } from '../../src/services/auditService';
import {
  createBudget,
  deactivateBudget,
  evaluateBudgets,
  expireStaleRuns,
  listBudgets,
  updateBudget,
} from '../../src/services/budgetService';
import type { JiraClient } from '../../src/services/jiraClient';
import type { RemoteClient } from '../../src/services/remoteClient';
import { finalizeAgentRunFromRemote } from '../../src/services/runService';
import type { JiraIssueContext, RemoteRunRequest, RunStartInput } from '../../src/shared/types';

function createFakeJira(issue: JiraIssueContext): JiraClient {
  return {
    async getIssueContext() {
      return issue;
    },
    async postIssueComment() {
      return { commentId: 'c-1' };
    },
    async getCurrentUserPermissions() {
      return { permissions: { ADMINISTER: true, ADMINISTER_PROJECTS: true } };
    },
    async getUserProfile(accountId: string) {
      return { accountId, displayName: 'Ada Lovelace' };
    },
  };
}

function createFakeRemote() {
  const requests: RemoteRunRequest[] = [];
  let seq = 0;
  const remoteClient: RemoteClient = {
    async startRun(req) {
      requests.push(req);
      return { remoteJobId: `rjob-${++seq}`, status: 'RUNNING' };
    },
    async getJobStatus(remoteJobId) {
      return {
        remoteJobId,
        runId: 'unknown',
        status: 'RUNNING',
        deliverable: null,
        errorMessage: null,
        usage: null,
        startedAt: '2026-04-01T12:00:00.000Z',
        completedAt: null,
      };
    },
  };
  return { remoteClient, requests };
}

function makeRequest<T>(
  payload: T,
  overrides?: { cloudId?: string; accountId?: string; issueKey?: string; projectKey?: string }
): ForgeResolverRequest<T> {
  const issueKey = overrides?.issueKey ?? 'PLAT-10';
  const projectKey = overrides?.projectKey ?? 'PLAT';
  return {
    payload,
    context: {
      cloudId: overrides?.cloudId ?? 'cloud-1',
      accountId: overrides?.accountId ?? 'acc-ada',
      moduleKey: 'slopwatcher-issue-panel',
      extension: {
        type: 'jira:issuePanel',
        issue: { key: issueKey },
        project: { key: projectKey },
      },
    },
  };
}

const issue: JiraIssueContext = {
  issueKey: 'PLAT-10',
  projectKey: 'PLAT',
  summary: 'Enforce strict budgets',
  description: 'Verify budget caps across all four scopes.',
  comments: [],
};

describe('Ticket 03: Budgets, Budget Holds & Hard-Cap Enforcement', () => {
  it('supports CRUD across all 4 Budget Scopes and records Audit Events', async () => {
    const db = createMemorySql();
    const ctx = { cloudId: 'cloud-1', accountId: 'acc-ada', actorName: 'Ada Lovelace' };

    const issueBudget = await createBudget(db, ctx, {
      scope: 'issue',
      scopeKey: 'PLAT-10',
      limitUsd: 2,
    });
    const empBudget = await createBudget(db, ctx, {
      scope: 'employee',
      scopeKey: 'acc-ada',
      limitUsd: 10,
    });
    const agentBudget = await createBudget(db, ctx, {
      scope: 'agent',
      scopeKey: 'claude',
      limitUsd: 25,
    });
    const projBudget = await createBudget(db, ctx, {
      scope: 'project',
      scopeKey: 'PLAT',
      limitUsd: 50,
    });

    expect(issueBudget.warningThresholdPct).toBe(80);
    expect(empBudget.hardCap).toBe(true);
    expect(agentBudget.scope).toBe('agent');
    expect(projBudget.scope).toBe('project');

    expect(await listBudgets(db, 'cloud-1')).toHaveLength(4);

    const updated = await updateBudget(db, ctx, issueBudget.id, {
      limitUsd: 3,
      warningThresholdPct: 75,
      hardCap: false,
    });
    expect(updated?.limitUsd).toBe(3);
    expect(updated?.warningThresholdPct).toBe(75);
    expect(updated?.hardCap).toBe(false);

    const deactivated = await deactivateBudget(db, ctx, agentBudget.id);
    expect(deactivated?.isActive).toBe(false);
    expect(await listBudgets(db, 'cloud-1')).toHaveLength(3);
    expect(await listBudgets(db, 'cloud-1', { includeInactive: true })).toHaveLength(4);

    await expect(
      createBudget(db, ctx, { scope: 'project', scopeKey: 'PLAT', limitUsd: 0 })
    ).rejects.toThrow(/greater than 0/i);
    await expect(
      createBudget(db, ctx, { scope: 'project', scopeKey: 'PLAT', limitUsd: 10, warningThresholdPct: 120 })
    ).rejects.toThrow(/between 1 and 100/i);

    const events = await listAuditEvents(db, { cloudId: 'cloud-1' });
    const types = events.map((e) => e.eventType);
    expect(types).toContain('budget.created');
    expect(types).toContain('budget.updated');
    expect(types).toContain('budget.deactivated');
  });

  it('applies strictest-limit-wins across project/employee/issue scopes and propagates effectiveCeilingUsd to Remote', async () => {
    const db = createMemorySql();
    const { remoteClient, requests } = createFakeRemote();
    const { handlers } = createResolvers({
      db,
      jira: createFakeJira(issue),
      remoteClient,
      now: () => new Date('2026-04-15T10:00:00.000Z'),
    });

    await handlers.createBudget(makeRequest({ scope: 'project', scopeKey: 'PLAT', limitUsd: 50 }));
    await handlers.createBudget(makeRequest({ scope: 'employee', scopeKey: 'acc-ada', limitUsd: 10 }));
    await handlers.createBudget(makeRequest({ scope: 'issue', scopeKey: 'PLAT-10', limitUsd: 2 }));

    const evalRes = await evaluateBudgets(db, 'cloud-1', {
      accountId: 'acc-ada',
      agent: 'claude',
      projectKey: 'PLAT',
      issueKey: 'PLAT-10',
      nowIso: '2026-04-15T10:00:00.000Z',
    });

    expect(evalRes.allowed).toBe(true);
    expect(evalRes.effectiveCeilingUsd).toBe(2);
    expect(evalRes.applicableBudgets).toHaveLength(3);

    const startRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );

    expect(startRes.ok).toBe(true);
    expect(startRes.run?.effectiveCeilingUsd).toBe(2);
    expect(startRes.run?.reservedUsd).toBe(0.25);
    expect(requests).toHaveLength(1);
    expect(requests[0].effectiveCeilingUsd).toBe(2);
  });

  it('isolates Simulated runs from real Budget allocations and monthly UTC windows', async () => {
    const db = createMemorySql();
    await ensureSchema(db);
    const { remoteClient } = createFakeRemote();
    const { handlers } = createResolvers({
      db,
      jira: createFakeJira(issue),
      remoteClient,
      now: () => new Date('2026-04-15T10:00:00.000Z'),
    });

    await handlers.createBudget(makeRequest({ scope: 'issue', scopeKey: 'PLAT-10', limitUsd: 0.01 }));
    await handlers.createBudget(makeRequest({ scope: 'project', scopeKey: 'PLAT', limitUsd: 1.0 }));

    // Insert spend from previous UTC month (should NOT count against April monthly project budget)
    await db.execute(
      `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['spd-prev', 'run-prev', 'cloud-1', 'acc-ada', 'Ada', 'PLAT', 'PLAT-1', 'claude', 'gemini/gemini-2.5-flash', 1000, 500, 0, 0.99, 'actual', null, '2026-03-31T23:59:59.000Z']
    );

    // Run several Simulated runs on PLAT-10
    await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'claude-sonnet-4-20250514',
        deliverableStyle: 'diff',
        executionMode: 'simulated',
      })
    );

    const evalRes = await evaluateBudgets(db, 'cloud-1', {
      accountId: 'acc-ada',
      agent: 'claude',
      projectKey: 'PLAT',
      issueKey: 'PLAT-10',
      nowIso: '2026-04-15T10:00:00.000Z',
    });

    const issueStatus = evalRes.applicableBudgets.find((b) => b.budget.scope === 'issue')!;
    const projectStatus = evalRes.applicableBudgets.find((b) => b.budget.scope === 'project')!;
    expect(issueStatus.periodSpendUsd).toBe(0);
    expect(issueStatus.period).toBe('lifetime');
    expect(projectStatus.periodSpendUsd).toBe(0);
    expect(projectStatus.period).toBe('2026-04');
  });

  it('prevents concurrent runs from racing past a hard cap via Budget Holds and blocks with budget.blocked', async () => {
    const db = createMemorySql();
    const { remoteClient, requests } = createFakeRemote();
    const { handlers } = createResolvers({
      db,
      jira: createFakeJira(issue),
      remoteClient,
      now: () => new Date('2026-04-15T10:00:00.000Z'),
    });

    await handlers.createBudget(
      makeRequest({ scope: 'issue', scopeKey: 'PLAT-10', label: 'Tight Issue Cap', limitUsd: 0.4, hardCap: true })
    );

    // Run 1 reserves $0.25 (available was $0.40) -> effectiveCeilingUsd = 0.40
    // Run 2 reserves $0.15 (available is $0.15) -> effectiveCeilingUsd = 0.15
    // Run 3 sees $0.00 available -> BLOCKED!
    const [r1, r2, r3] = await Promise.all([
      handlers.startAgentRun(
        makeRequest<RunStartInput>({
          issueKey: 'PLAT-10',
          projectKey: 'PLAT',
          agent: 'claude',
          backingModel: 'gemini/gemini-2.5-flash',
          deliverableStyle: 'plan',
          executionMode: 'live',
        })
      ),
      handlers.startAgentRun(
        makeRequest<RunStartInput>({
          issueKey: 'PLAT-10',
          projectKey: 'PLAT',
          agent: 'claude',
          backingModel: 'gemini/gemini-2.5-flash',
          deliverableStyle: 'plan',
          executionMode: 'live',
        })
      ),
      handlers.startAgentRun(
        makeRequest<RunStartInput>({
          issueKey: 'PLAT-10',
          projectKey: 'PLAT',
          agent: 'claude',
          backingModel: 'gemini/gemini-2.5-flash',
          deliverableStyle: 'plan',
          executionMode: 'live',
        })
      ),
    ]);

    expect(r1.ok).toBe(true);
    expect(r1.run?.reservedUsd).toBe(0.25);
    expect(r1.run?.effectiveCeilingUsd).toBe(0.4);

    expect(r2.ok).toBe(true);
    expect(r2.run?.reservedUsd).toBe(0.15);
    expect(r2.run?.effectiveCeilingUsd).toBe(0.15);

    expect(r3.ok).toBe(false);
    expect(r3.errorCode).toBe('BUDGET_BLOCKED');
    expect(r3.blockingBudget?.budget.label).toBe('Tight Issue Cap');
    expect(requests).toHaveLength(2);
    expect(requests[0].effectiveCeilingUsd).toBe(0.4);
    expect(requests[1].effectiveCeilingUsd).toBe(0.15);

    const blockedEvents = await listAuditEvents(db, {
      cloudId: 'cloud-1',
      eventType: 'budget.blocked',
    });
    expect(blockedEvents).toHaveLength(1);
    expect(blockedEvents[0].summary).toContain('Tight Issue Cap');
  });

  it('expires stale RUNNING holds after 15 minutes, logs run.expired, and frees Budget capacity', async () => {
    const db = createMemorySql();
    const { remoteClient } = createFakeRemote();
    let currentTime = new Date('2026-04-15T10:00:00.000Z');
    const { handlers } = createResolvers({
      db,
      jira: createFakeJira(issue),
      remoteClient,
      now: () => currentTime,
    });

    await handlers.createBudget(
      makeRequest({ scope: 'issue', scopeKey: 'PLAT-10', limitUsd: 0.25, hardCap: true })
    );

    const firstRun = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );
    expect(firstRun.ok).toBe(true);
    expect(firstRun.run?.reservedUsd).toBe(0.25);

    // 5 minutes later, still held -> blocked
    currentTime = new Date('2026-04-15T10:05:00.000Z');
    const blockedRun = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );
    expect(blockedRun.ok).toBe(false);
    expect(blockedRun.errorCode).toBe('BUDGET_BLOCKED');

    // 16 minutes later -> stale hold automatically expires!
    currentTime = new Date('2026-04-15T10:16:00.000Z');
    const expiredList = await expireStaleRuns(db, 'cloud-1', currentTime.toISOString());
    expect(expiredList).toHaveLength(1);
    expect(expiredList[0].reservedUsdReleased).toBe(0.25);

    const expiredEvents = await listAuditEvents(db, {
      cloudId: 'cloud-1',
      eventType: 'run.expired',
    });
    expect(expiredEvents).toHaveLength(1);

    const status = await handlers.getAgentRunStatus(makeRequest({ runId: firstRun.run!.id }));
    expect(status?.run.status).toBe('EXPIRED');
    expect(status?.run.reservedUsd).toBe(0);

    // Capacity is now free again!
    const retryRun = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );
    expect(retryRun.ok).toBe(true);
  });

  it('emits budget.warning at soft warning threshold without blocking execution', async () => {
    const db = createMemorySql();
    await ensureSchema(db);
    const { remoteClient } = createFakeRemote();
    const { handlers } = createResolvers({
      db,
      jira: createFakeJira(issue),
      remoteClient,
      now: () => new Date('2026-04-15T10:00:00.000Z'),
    });

    await handlers.createBudget(
      makeRequest({
        scope: 'issue',
        scopeKey: 'PLAT-10',
        label: 'Warn Budget',
        limitUsd: 1.0,
        warningThresholdPct: 80,
        hardCap: true,
      })
    );

    // Existing spend of $0.85 (85% utilized >= 80% threshold, still $0.15 available)
    await db.execute(
      `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['spd-warn', 'run-warn', 'cloud-1', 'acc-ada', 'Ada', 'PLAT', 'PLAT-10', 'claude', 'gemini/gemini-2.5-flash', 5000, 1000, 0, 0.85, 'actual', null, '2026-04-15T09:00:00.000Z']
    );

    const panel = await handlers.getIssuePanelData(makeRequest({ issueKey: 'PLAT-10', projectKey: 'PLAT' }));
    expect(panel.warnings).toHaveLength(1);
    expect(panel.warnings[0].utilizationPct).toBe(85);

    const runRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );

    expect(runRes.ok).toBe(true);
    expect(runRes.run?.effectiveCeilingUsd).toBe(0.15);
    expect(runRes.warnings).toHaveLength(1);

    const warnEvents = await listAuditEvents(db, {
      cloudId: 'cloud-1',
      eventType: 'budget.warning',
    });
    expect(warnEvents).toHaveLength(1);
  });

  it('releases Budget Hold cleanly when a live run ends as CAPPED', async () => {
    const db = createMemorySql();
    const jira = createFakeJira(issue);
    const { remoteClient } = createFakeRemote();
    const deps = {
      db,
      jira,
      remoteClient,
      now: () => new Date('2026-04-15T10:00:00.000Z'),
    };
    const { handlers } = createResolvers(deps);

    await handlers.createBudget(
      makeRequest({ scope: 'issue', scopeKey: 'PLAT-10', limitUsd: 1.0, hardCap: true })
    );

    const startRes = await handlers.startAgentRun(
      makeRequest<RunStartInput>({
        issueKey: 'PLAT-10',
        projectKey: 'PLAT',
        agent: 'claude',
        backingModel: 'gemini/gemini-2.5-flash',
        deliverableStyle: 'plan',
        executionMode: 'live',
      })
    );
    expect(startRes.run?.reservedUsd).toBe(0.25);

    await finalizeAgentRunFromRemote(deps, {
      runId: startRes.run!.id,
      remoteJobId: startRes.run!.remoteJobId!,
      cloudId: 'cloud-1',
      status: 'CAPPED',
      deliverable: null,
      errorMessage: 'Capped at $0.25',
      usage: {
        inputTokens: 1000,
        outputTokens: 500,
        cachedTokens: 0,
        costUsd: 0.2,
        costBasis: 'actual',
        backingModel: 'gemini/gemini-2.5-flash',
      },
      completedAt: '2026-04-15T10:01:00.000Z',
    });

    const evalAfter = await evaluateBudgets(db, 'cloud-1', {
      accountId: 'acc-ada',
      agent: 'claude',
      projectKey: 'PLAT',
      issueKey: 'PLAT-10',
      nowIso: '2026-04-15T10:02:00.000Z',
    });
    const status = evalAfter.applicableBudgets[0];
    expect(status.activeHoldsUsd).toBe(0);
    expect(status.periodSpendUsd).toBe(0.2);
    expect(status.availableUsd).toBe(0.8);
  });
});
