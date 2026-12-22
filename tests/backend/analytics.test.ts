import { describe, expect, it } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { ensureSchema } from '../../src/db/migrations';
import {
  getAnalyticsSummary,
  getEmployeeRankings,
  getTaskSpendTable,
} from '../../src/services/analyticsService';
import { createBudget } from '../../src/services/budgetService';
import type { AgentType, CostBasis, ExecutionMode, RunStatus } from '../../src/shared/types';

const CLOUD_ID = 'cloud-analytics-1';
const NOW_ISO = '2026-04-15T12:00:00.000Z';

interface SeedRunAndSpend {
  id: string;
  accountId: string;
  actorName: string;
  projectKey: string;
  issueKey: string;
  agent: AgentType;
  backingModel: string;
  executionMode?: ExecutionMode;
  status: RunStatus;
  expiresAt?: string;
  createdAt: string;
  spend?: {
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    costUsd: number;
    costBasis: CostBasis;
  };
}

async function seedRecord(db: ReturnType<typeof createMemorySql>, item: SeedRunAndSpend) {
  await ensureSchema(db);
  const executionMode: ExecutionMode =
    item.executionMode ?? (item.spend?.costBasis === 'simulated' ? 'simulated' : 'live');
  const expiresAt = item.expiresAt ?? '2026-04-15T12:15:00.000Z';
  const completedAt = item.status === 'RUNNING' ? null : item.createdAt;

  await db.execute(
    `INSERT INTO agent_runs (
      id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model,
      deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd,
      effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at,
      created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      CLOUD_ID,
      item.accountId,
      item.actorName,
      item.projectKey,
      item.issueKey,
      item.agent,
      item.backingModel,
      'plan',
      'Test instructions',
      executionMode,
      item.status,
      executionMode === 'live' ? `rjob-${item.id}` : null,
      item.status === 'RUNNING' ? 0.25 : 0,
      null,
      item.status === 'COMPLETED' ? 'Done' : null,
      item.status === 'FAILED' ? 'Boom' : null,
      0,
      expiresAt,
      item.createdAt,
      completedAt,
    ]
  );

  if (item.spend) {
    await db.execute(
      `INSERT INTO spend_entries (
        id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent,
        backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis,
        pricing_snapshot_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `spd-${item.id}`,
        item.id,
        CLOUD_ID,
        item.accountId,
        item.actorName,
        item.projectKey,
        item.issueKey,
        item.agent,
        item.backingModel,
        item.spend.inputTokens,
        item.spend.outputTokens,
        item.spend.cachedTokens,
        item.spend.costUsd,
        item.spend.costBasis,
        null,
        item.createdAt,
      ]
    );
  }
}

async function seedDataset(db: ReturnType<typeof createMemorySql>) {
  await ensureSchema(db);

  // Ada: PLAT-1 (actual, claude, sonnet-4), PLAT-2 (estimated, codex, gpt-4.1)
  await seedRecord(db, {
    id: 'run-1',
    accountId: 'acc-ada',
    actorName: 'Ada Lovelace',
    projectKey: 'PLAT',
    issueKey: 'PLAT-1',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514', // input 3.0, cached 0.3 => delta 2.7/M
    status: 'COMPLETED',
    createdAt: '2026-04-10T10:00:00.000Z',
    spend: {
      inputTokens: 100_000,
      outputTokens: 50_000,
      cachedTokens: 200_000, // savings = 200_000 * 2.7 / 1M = 0.54
      costUsd: 4.5,
      costBasis: 'actual',
    },
  });

  await seedRecord(db, {
    id: 'run-2',
    accountId: 'acc-ada',
    actorName: 'Ada Lovelace',
    projectKey: 'PLAT',
    issueKey: 'PLAT-2',
    agent: 'codex',
    backingModel: 'gpt-4.1', // input 2.0, cached 0.5 => delta 1.5/M
    status: 'CAPPED',
    createdAt: '2026-04-11T14:00:00.000Z',
    spend: {
      inputTokens: 80_000,
      outputTokens: 20_000,
      cachedTokens: 100_000, // savings = 100_000 * 1.5 / 1M = 0.15
      costUsd: 2.5,
      costBasis: 'estimated',
    },
  });

  // Grace: CORE-1 (actual, claude, unknown model so cache savings gracefully 0)
  await seedRecord(db, {
    id: 'run-3',
    accountId: 'acc-grace',
    actorName: 'Grace Hopper',
    projectKey: 'CORE',
    issueKey: 'CORE-1',
    agent: 'claude',
    backingModel: 'custom/unpriced-model',
    status: 'COMPLETED',
    createdAt: '2026-04-11T18:00:00.000Z',
    spend: {
      inputTokens: 50_000,
      outputTokens: 10_000,
      cachedTokens: 50_000,
      costUsd: 3.0,
      costBasis: 'actual',
    },
  });

  // Alan: Simulated run on PLAT-3 (must be excluded by default!)
  await seedRecord(db, {
    id: 'run-sim',
    accountId: 'acc-alan',
    actorName: 'Alan Turing',
    projectKey: 'PLAT',
    issueKey: 'PLAT-3',
    agent: 'codex',
    backingModel: 'gemini/gemini-2.5-flash',
    executionMode: 'simulated',
    status: 'COMPLETED',
    createdAt: '2026-04-12T09:00:00.000Z',
    spend: {
      inputTokens: 500_000,
      outputTokens: 100_000,
      cachedTokens: 100_000,
      costUsd: 9.99,
      costBasis: 'simulated',
    },
  });

  // Active non-expired RUNNING run (live)
  await seedRecord(db, {
    id: 'run-active',
    accountId: 'acc-ada',
    actorName: 'Ada Lovelace',
    projectKey: 'PLAT',
    issueKey: 'PLAT-4',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    executionMode: 'live',
    status: 'RUNNING',
    expiresAt: '2026-04-15T12:10:00.000Z',
    createdAt: '2026-04-15T11:58:00.000Z',
  });

  // Stale expired RUNNING run (should be auto-expired, NOT counted in activeRunsCount)
  await seedRecord(db, {
    id: 'run-stale',
    accountId: 'acc-grace',
    actorName: 'Grace Hopper',
    projectKey: 'CORE',
    issueKey: 'CORE-2',
    agent: 'codex',
    backingModel: 'gpt-4.1',
    executionMode: 'live',
    status: 'RUNNING',
    expiresAt: '2026-04-15T11:50:00.000Z',
    createdAt: '2026-04-15T11:35:00.000Z',
  });

  // Budgets: Ada employee budget $8 (spend $7 + hold $0.25 = $7.25 => 90.63% warning!)
  await createBudget(
    db,
    { cloudId: CLOUD_ID, accountId: 'acc-admin', actorName: 'Admin' },
    { scope: 'employee', scopeKey: 'acc-ada', limitUsd: 8, warningThresholdPct: 80 },
    { now: () => new Date(NOW_ISO) }
  );
  // Grace employee budget $50 (spend $3 => 6% ok)
  await createBudget(
    db,
    { cloudId: CLOUD_ID, accountId: 'acc-admin', actorName: 'Admin' },
    { scope: 'employee', scopeKey: 'acc-grace', limitUsd: 50, warningThresholdPct: 80 },
    { now: () => new Date(NOW_ISO) }
  );
  // PLAT project budget $6 (spend $7 + hold $0.25 = $7.25 => exhausted!)
  await createBudget(
    db,
    { cloudId: CLOUD_ID, accountId: 'acc-admin', actorName: 'Admin' },
    { scope: 'project', scopeKey: 'PLAT', limitUsd: 6, warningThresholdPct: 80 },
    { now: () => new Date(NOW_ISO) }
  );
}

describe('analyticsService', () => {
  it('excludes simulated entries by default while still reporting totalSimulatedSpendUsd', async () => {
    const db = createMemorySql();
    await seedDataset(db);

    const summary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      { startDate: '2026-04-01', endDate: '2026-04-30' },
      { role: 'Admin', accountId: 'acc-admin' },
      { nowIso: NOW_ISO }
    );

    expect(summary.totalRealSpendUsd).toBe(10); // 4.5 + 2.5 + 3.0
    expect(summary.totalSimulatedSpendUsd).toBe(9.99);
    expect(summary.activeRunsCount).toBe(1); // run-active only; run-stale expired
    expect(summary.totalRunsCount).toBe(5); // run-1, run-2, run-3, run-active, run-stale (excludes run-sim)
    expect(summary.totalInputTokens).toBe(230_000);
    expect(summary.totalOutputTokens).toBe(80_000);
    expect(summary.totalCachedTokens).toBe(350_000);
    expect(summary.estimatedCacheSavingsUsd).toBe(0.69); // 0.54 + 0.15 + 0
    expect(summary.activeBudgetAlertsCount).toBe(2); // acc-ada warning + PLAT exhausted

    // byDate excludes simulated date 2026-04-12
    expect(summary.byDate.map((d) => d.date)).toEqual(['2026-04-10', '2026-04-11']);
    expect(summary.byDate.every((d) => d.simulatedUsd === 0)).toBe(true);
    expect(summary.byDate[1]).toEqual({
      date: '2026-04-11',
      actualUsd: 3,
      estimatedUsd: 2.5,
      simulatedUsd: 0,
      totalUsd: 5.5,
    });

    // byCostBasis omits simulated when includeSimulated is false
    expect(summary.byCostBasis.map((b) => b.costBasis)).toEqual(['actual', 'estimated']);
    expect(summary.byAgent).toHaveLength(2);
    expect(summary.byProject.map((p) => p.projectKey)).toEqual(['PLAT', 'CORE']);
  });

  it('includes simulated entries in charts and breakdowns when includeSimulated is true', async () => {
    const db = createMemorySql();
    await seedDataset(db);

    const summary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      { startDate: '2026-04-01', endDate: '2026-04-30', includeSimulated: true },
      { role: 'Admin', accountId: 'acc-admin' },
      { nowIso: NOW_ISO }
    );

    expect(summary.totalRealSpendUsd).toBe(10); // real spend stays isolated
    expect(summary.totalSimulatedSpendUsd).toBe(9.99);
    expect(summary.totalRunsCount).toBe(6);
    expect(summary.totalInputTokens).toBe(730_000);
    expect(summary.byDate.map((d) => d.date)).toEqual(['2026-04-10', '2026-04-11', '2026-04-12']);
    expect(summary.byDate[2].simulatedUsd).toBe(9.99);
    expect(summary.byCostBasis.map((b) => b.costBasis)).toEqual(['actual', 'estimated', 'simulated']);
    // gemini-2.5-flash: input 0.15, cached 0.0375 => delta 0.1125/M * 100k = 0.01125
    expect(summary.estimatedCacheSavingsUsd).toBe(0.70125);
  });

  it('applies date, project, agent, backingModel, costBasis, and status filters accurately', async () => {
    const db = createMemorySql();
    await seedDataset(db);

    const summary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      {
        startDate: '2026-04-11',
        endDate: '2026-04-11',
        projectKey: 'PLAT',
        agent: 'codex',
        backingModel: 'gpt-4.1',
        costBasis: 'estimated',
        status: 'CAPPED',
      },
      { role: 'Admin', accountId: 'acc-admin' },
      { nowIso: NOW_ISO }
    );

    expect(summary.totalRealSpendUsd).toBe(2.5);
    expect(summary.totalRunsCount).toBe(1);
    expect(summary.byBackingModel).toEqual([
      { backingModel: 'gpt-4.1', spendUsd: 2.5, runsCount: 1, tokens: 200_000 },
    ]);

    const rows = await getTaskSpendTable(db, CLOUD_ID, { status: 'CAPPED' });
    expect(rows).toHaveLength(1);
    expect(rows[0].runId).toBe('run-2');
    expect(rows[0].status).toBe('CAPPED');

    const simBlocked = await getTaskSpendTable(db, CLOUD_ID, {
      costBasis: 'simulated',
      includeSimulated: false,
    });
    expect(simBlocked).toEqual([]);

    const simIncluded = await getTaskSpendTable(db, CLOUD_ID, {
      costBasis: 'simulated',
      includeSimulated: true,
    });
    expect(simIncluded).toHaveLength(1);
    expect(simIncluded[0].runId).toBe('run-sim');
    expect(simIncluded[0].status).toBe('COMPLETED');
  });

  it('scopes Member summary/table to own rows and returns only own row with true peer rank', async () => {
    const db = createMemorySql();
    await seedDataset(db);

    const memberScope = { role: 'Member' as const, accountId: 'acc-grace' };

    const summary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      {},
      memberScope,
      { nowIso: NOW_ISO }
    );
    expect(summary.totalRealSpendUsd).toBe(3);
    expect(summary.byProject).toEqual([
      { projectKey: 'CORE', spendUsd: 3, runsCount: 1, tokens: 110_000 },
    ]);
    expect(summary.activeBudgetAlertsCount).toBe(0);

    const table = await getTaskSpendTable(db, CLOUD_ID, {}, memberScope);
    expect(table).toHaveLength(1);
    expect(table[0].accountId).toBe('acc-grace');

    const memberRankings = await getEmployeeRankings(
      db,
      CLOUD_ID,
      {},
      memberScope,
      { nowIso: NOW_ISO }
    );
    expect(memberRankings).toHaveLength(1);
    expect(memberRankings[0].accountId).toBe('acc-grace');
    expect(memberRankings[0].rank).toBe(2); // True rank behind Ada ($7)
    expect(memberRankings[0].totalSpendUsd).toBe(3);
    expect(memberRankings[0].budgetLimitUsd).toBe(50);
    expect(memberRankings[0].budgetUtilizationPct).toBe(6);

    // Admin sees full leaderboard with avg cost/issue and budget utilization
    const adminRankings = await getEmployeeRankings(
      db,
      CLOUD_ID,
      {},
      { role: 'Admin', accountId: 'acc-admin' },
      { nowIso: NOW_ISO }
    );
    expect(adminRankings).toHaveLength(2); // Alan excluded because simulated
    expect(adminRankings[0]).toMatchObject({
      accountId: 'acc-ada',
      rank: 1,
      totalSpendUsd: 7,
      runsCount: 2,
      uniqueIssuesCount: 2,
      avgCostPerIssueUsd: 3.5,
      budgetLimitUsd: 8,
    });
    expect(adminRankings[0].budgetUtilizationPct).toBeGreaterThan(90);
    expect(adminRankings[1].accountId).toBe('acc-grace');
    expect(adminRankings[1].rank).toBe(2);
  });

  it('scopes Manager strictly to allowedProjects and denies disallowed projectKey', async () => {
    const db = createMemorySql();
    await seedDataset(db);

    const managerScope = {
      role: 'Manager' as const,
      accountId: 'acc-mgr',
      allowedProjects: ['CORE'],
    };

    const allowedSummary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      {},
      managerScope,
      { nowIso: NOW_ISO }
    );
    expect(allowedSummary.totalRealSpendUsd).toBe(3);
    expect(allowedSummary.byProject.map((p) => p.projectKey)).toEqual(['CORE']);
    expect(allowedSummary.activeRunsCount).toBe(0);

    const deniedSummary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      { projectKey: 'PLAT' },
      managerScope,
      { nowIso: NOW_ISO }
    );
    expect(deniedSummary.totalRealSpendUsd).toBe(0);
    expect(deniedSummary.totalRunsCount).toBe(0);

    const allowedTable = await getTaskSpendTable(db, CLOUD_ID, {}, managerScope);
    expect(allowedTable.map((r) => r.projectKey)).toEqual(['CORE']);

    const allowedRankings = await getEmployeeRankings(
      db,
      CLOUD_ID,
      {},
      managerScope,
      { nowIso: NOW_ISO }
    );
    expect(allowedRankings.map((r) => r.accountId)).toEqual(['acc-grace']);

    const emptyManagerSummary = await getAnalyticsSummary(
      db,
      CLOUD_ID,
      {},
      { role: 'Manager', accountId: 'acc-mgr', allowedProjects: [] },
      { nowIso: NOW_ISO }
    );
    expect(emptyManagerSummary.totalRealSpendUsd).toBe(0);
  });
});
