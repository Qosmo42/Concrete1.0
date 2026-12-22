import { describe, expect, it } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import {
  getAnalyticsSummary,
  getEmployeeRankings,
  getTaskSpendTable,
} from '../../src/services/analyticsService';
import { clearDemoData, seedDemoData } from '../../src/services/demoDataService';
import { createBudget } from '../../src/services/budgetService';

describe('demoDataService', () => {
  const ctx = {
    cloudId: 'cloud-demo-1',
    accountId: 'acc-shivam',
    actorName: 'Shivam Kumar',
  };
  const fixedNow = () => new Date('2026-12-20T05:00:00.000Z');

  it('seeds 5 employees, 2 active runs, 2 budget alerts, cache savings, and Actual/Estimated/Simulated mix idempotently', async () => {
    const db = createMemorySql();

    const first = await seedDemoData(db, ctx, { now: fixedNow });
    expect(first.activeRunsSeeded).toBe(2);
    expect(first.spendEntriesSeeded).toBe(16);
    expect(first.budgetsSeeded).toBe(6);

    // Calling twice must be strictly idempotent (no duplicate rows).
    await seedDemoData(db, ctx, { now: fixedNow });

    const realSummary = await getAnalyticsSummary(
      db,
      ctx.cloudId,
      { includeSimulated: false },
      { role: 'Admin', accountId: ctx.accountId },
      { nowIso: fixedNow().toISOString() }
    );
    expect(realSummary.activeRunsCount).toBe(2);
    expect(realSummary.activeBudgetAlertsCount).toBe(2);
    expect(realSummary.totalRealSpendUsd).toBeGreaterThan(5);
    expect(realSummary.totalSimulatedSpendUsd).toBeGreaterThan(0.5);
    expect(realSummary.estimatedCacheSavingsUsd).toBeGreaterThan(0);

    const bases = realSummary.byCostBasis.map((b) => b.costBasis).sort();
    expect(bases).toEqual(['actual', 'estimated']);

    const fullSummary = await getAnalyticsSummary(
      db,
      ctx.cloudId,
      { includeSimulated: true },
      { role: 'Admin', accountId: ctx.accountId },
      { nowIso: fixedNow().toISOString() }
    );
    expect(fullSummary.byCostBasis.map((b) => b.costBasis).sort()).toEqual([
      'actual',
      'estimated',
      'simulated',
    ]);

    const rankings = await getEmployeeRankings(
      db,
      ctx.cloudId,
      { includeSimulated: false },
      { role: 'Admin', accountId: ctx.accountId },
      { nowIso: fixedNow().toISOString() }
    );
    expect(rankings).toHaveLength(5);

    const tasks = await getTaskSpendTable(
      db,
      ctx.cloudId,
      { includeSimulated: true },
      { role: 'Admin', accountId: ctx.accountId }
    );
    expect(tasks).toHaveLength(16);
  });

  it('clears only demo records and preserves real user records', async () => {
    const db = createMemorySql();
    await createBudget(
      db,
      ctx,
      {
        scope: 'issue',
        scopeKey: 'KAN-4',
        label: 'Real KAN-4 Cap',
        limitUsd: 2.0,
        hardCap: true,
      },
      { now: fixedNow }
    );
    await seedDemoData(db, ctx, { now: fixedNow });
    await clearDemoData(db, ctx);

    const remainingBudgets = await db.execute<{ label: string }>(
      `SELECT label FROM budgets WHERE cloud_id = ?`,
      [ctx.cloudId]
    );
    expect(remainingBudgets).toHaveLength(1);
    expect(remainingBudgets[0].label).toBe('Real KAN-4 Cap');

    const remainingSpend = await db.execute(`SELECT id FROM spend_entries WHERE cloud_id = ?`, [
      ctx.cloudId,
    ]);
    expect(remainingSpend).toHaveLength(0);
  });
});
