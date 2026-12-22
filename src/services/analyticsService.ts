import { ensureSchema } from '../db/migrations';
import type { SqlExecutor } from '../db/sqlClient';
import type {
  AgentType,
  AnalyticsFilter,
  AnalyticsSummary,
  BudgetStatus,
  CostBasis,
  EmployeeRankingRow,
  PricingSnapshot,
  Role,
  RunStatus,
  SpendEntry,
} from '../shared/types';
import { listBudgetStatuses, roundUsd } from './budgetService';
import { listActivePricingSnapshots } from './pricingService';

export interface AnalyticsScope {
  role: Role;
  accountId: string;
  allowedProjects?: string[];
}

export interface TaskSpendRow extends SpendEntry {
  status: RunStatus | null;
}

export interface AnalyticsOptions {
  nowIso?: string;
}

interface SpendEntryDbRow {
  id: string;
  run_id: string;
  cloud_id: string;
  account_id: string;
  actor_name: string;
  project_key: string;
  issue_key: string;
  agent: string;
  backing_model: string;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  cost_usd: number;
  cost_basis: string;
  pricing_snapshot_id: string | null;
  created_at: string;
}

interface AgentRunDbRow {
  id: string;
  account_id: string;
  project_key: string;
  agent: string;
  backing_model: string;
  execution_mode: string;
  status: string;
  expires_at: string;
  created_at: string;
}

const COST_BASIS_ORDER: Record<CostBasis, number> = {
  actual: 0,
  estimated: 1,
  simulated: 2,
};

function normalizeStartBound(startDate?: string): string | null {
  if (!startDate) return null;
  const trimmed = startDate.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T00:00:00.000Z`;
  }
  return trimmed;
}

function normalizeEndBound(endDate?: string): string | null {
  if (!endDate) return null;
  const trimmed = endDate.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T23:59:59.999Z`;
  }
  return trimmed;
}

function mapSpendEntry(row: SpendEntryDbRow): SpendEntry {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    cloudId: String(row.cloud_id),
    accountId: String(row.account_id),
    actorName: String(row.actor_name),
    projectKey: String(row.project_key),
    issueKey: String(row.issue_key),
    agent: row.agent as AgentType,
    backingModel: String(row.backing_model),
    inputTokens: Number(row.input_tokens),
    outputTokens: Number(row.output_tokens),
    cachedTokens: Number(row.cached_tokens),
    costUsd: roundUsd(Number(row.cost_usd)),
    costBasis: row.cost_basis as CostBasis,
    pricingSnapshotId: row.pricing_snapshot_id ? String(row.pricing_snapshot_id) : null,
    createdAt: String(row.created_at),
  };
}

function emptySummary(): AnalyticsSummary {
  return {
    totalRealSpendUsd: 0,
    totalSimulatedSpendUsd: 0,
    activeRunsCount: 0,
    totalRunsCount: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCachedTokens: 0,
    estimatedCacheSavingsUsd: 0,
    activeBudgetAlertsCount: 0,
    byDate: [],
    byAgent: [],
    byBackingModel: [],
    byProject: [],
    byCostBasis: [],
  };
}

function resolveProjectAccess(
  filterProjectKey: string | undefined,
  scope: AnalyticsScope | undefined
): { denied: boolean; allowedSet: Set<string> | null } {
  if (!scope || scope.role !== 'Manager' || scope.allowedProjects === undefined) {
    return { denied: false, allowedSet: null };
  }
  const allowedSet = new Set(scope.allowedProjects);
  if (allowedSet.size === 0) {
    return { denied: true, allowedSet };
  }
  if (filterProjectKey && !allowedSet.has(filterProjectKey)) {
    return { denied: true, allowedSet };
  }
  return { denied: false, allowedSet };
}

function buildBaseConditions(
  cloudId: string,
  filter: AnalyticsFilter,
  opts: {
    restrictToAccountId?: string;
    includeCostBasis?: boolean;
  } = {}
): { conditions: string[]; params: unknown[] } {
  const conditions: string[] = ['cloud_id = ?'];
  const params: unknown[] = [cloudId];

  const startBound = normalizeStartBound(filter.startDate);
  if (startBound) {
    conditions.push('created_at >= ?');
    params.push(startBound);
  }
  const endBound = normalizeEndBound(filter.endDate);
  if (endBound) {
    conditions.push('created_at <= ?');
    params.push(endBound);
  }
  if (filter.projectKey) {
    conditions.push('project_key = ?');
    params.push(filter.projectKey);
  }
  if (filter.agent) {
    conditions.push('agent = ?');
    params.push(filter.agent);
  }
  if (filter.backingModel) {
    conditions.push('backing_model = ?');
    params.push(filter.backingModel);
  }
  if (opts.restrictToAccountId) {
    conditions.push('account_id = ?');
    params.push(opts.restrictToAccountId);
  }
  if (opts.includeCostBasis && filter.costBasis) {
    conditions.push('cost_basis = ?');
    params.push(filter.costBasis);
  }

  return { conditions, params };
}

function isBudgetVisibleInContext(
  status: BudgetStatus,
  filter: AnalyticsFilter,
  scope: AnalyticsScope | undefined,
  allowedSet: Set<string> | null
): boolean {
  const { scope: bScope, scopeKey } = status.budget;

  if (filter.projectKey) {
    if (bScope === 'project') {
      if (scopeKey !== filter.projectKey) return false;
    } else if (bScope === 'issue') {
      if (!scopeKey.startsWith(`${filter.projectKey}-`)) return false;
    } else if (bScope === 'employee') {
      if (scope?.role === 'Member' && scopeKey !== scope.accountId) return false;
      return false;
    } else if (bScope === 'agent') {
      if (filter.agent && scopeKey !== filter.agent) return false;
      return false;
    }
    return true;
  }

  if (scope?.role === 'Member') {
    if (bScope === 'employee') return scopeKey === scope.accountId;
    return false;
  }

  if (allowedSet) {
    if (bScope === 'project') return allowedSet.has(scopeKey);
    if (bScope === 'issue') {
      const prefix = scopeKey.split('-')[0];
      return allowedSet.has(prefix);
    }
    return true;
  }

  return true;
}

function computeEstimatedCacheSavings(
  entries: SpendEntry[],
  snapshotByModel: Map<string, PricingSnapshot>
): number {
  let savings = 0;
  for (const entry of entries) {
    if (entry.cachedTokens <= 0) continue;
    const snap = snapshotByModel.get(entry.backingModel);
    if (!snap) continue;
    const delta = Math.max(0, snap.inputPerMillionUsd - snap.cachedPerMillionUsd);
    savings += (entry.cachedTokens * delta) / 1_000_000;
  }
  return roundUsd(savings);
}

/**
 * Computes aggregated analytics KPIs, time-series trends, and breakdowns across
 * Agent, Backing Model, Project, and Cost Basis using single-statement SQL queries (ADR-0001).
 *
 * Simulated Spend Entries are excluded from all real spend totals, charts, and breakdowns
 * unless `filter.includeSimulated === true`. `totalSimulatedSpendUsd` is always computed so
 * the UI can indicate when simulated data exists.
 */
export async function getAnalyticsSummary(
  db: SqlExecutor,
  cloudId: string,
  filter: AnalyticsFilter = {},
  scope?: AnalyticsScope,
  options: AnalyticsOptions = {}
): Promise<AnalyticsSummary> {
  await ensureSchema(db);
  const nowIso = options.nowIso ?? new Date().toISOString();

  const { denied, allowedSet } = resolveProjectAccess(filter.projectKey, scope);
  if (denied) {
    return emptySummary();
  }

  const restrictToAccountId = scope?.role === 'Member' ? scope.accountId : undefined;
  const includeSimulated = filter.includeSimulated === true;

  // listBudgetStatuses also calls expireStaleRuns first.
  const allBudgetStatuses = await listBudgetStatuses(db, cloudId, { includeInactive: false }, nowIso);

  const spendQuery = buildBaseConditions(cloudId, filter, {
    restrictToAccountId,
    includeCostBasis: false,
  });
  const runQuery = buildBaseConditions(cloudId, filter, {
    restrictToAccountId,
    includeCostBasis: false,
  });

  const [rawSpendRows, rawRunRows, activeSnapshots] = await Promise.all([
    db.execute<SpendEntryDbRow>(
      `SELECT id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model,
              input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at
       FROM spend_entries
       WHERE ${spendQuery.conditions.join(' AND ')}
       ORDER BY created_at ASC`,
      spendQuery.params
    ),
    db.execute<AgentRunDbRow>(
      `SELECT id, account_id, project_key, agent, backing_model, execution_mode, status, expires_at, created_at
       FROM agent_runs
       WHERE ${runQuery.conditions.join(' AND ')}`,
      runQuery.params
    ),
    listActivePricingSnapshots(db),
  ]);

  // Lookup map for enriching Spend Entries with agent_runs.status (no SQL JOIN per ADR-0001).
  const runStatusById = new Map<string, AgentRunDbRow>();
  const scopedRuns: AgentRunDbRow[] = [];
  for (const run of rawRunRows) {
    if (allowedSet && !allowedSet.has(run.project_key)) continue;
    runStatusById.set(run.id, run);
    scopedRuns.push(run);
  }

  // If a status filter is active and some spend entries reference runs outside the date window,
  // fetch those run statuses cleanly.
  const missingRunIds = new Set<string>();
  for (const row of rawSpendRows) {
    if (allowedSet && !allowedSet.has(row.project_key)) continue;
    if (!runStatusById.has(row.run_id)) {
      missingRunIds.add(row.run_id);
    }
  }
  if (missingRunIds.size > 0 && filter.status) {
    const idList = Array.from(missingRunIds);
    const placeholders = idList.map(() => '?').join(', ');
    const extraRuns = await db.execute<AgentRunDbRow>(
      `SELECT id, account_id, project_key, agent, backing_model, execution_mode, status, expires_at, created_at
       FROM agent_runs
       WHERE cloud_id = ? AND id IN (${placeholders})`,
      [cloudId, ...idList]
    );
    for (const run of extraRuns) {
      runStatusById.set(run.id, run);
    }
  }

  const scopedEntries: SpendEntry[] = [];
  for (const row of rawSpendRows) {
    if (allowedSet && !allowedSet.has(row.project_key)) continue;
    if (filter.status) {
      const linkedRun = runStatusById.get(row.run_id);
      if (!linkedRun || linkedRun.status !== filter.status) continue;
    }
    scopedEntries.push(mapSpendEntry(row));
  }

  // Always compute totalSimulatedSpendUsd accurately across matching entries.
  const totalSimulatedSpendUsd = roundUsd(
    scopedEntries
      .filter((entry) => entry.costBasis === 'simulated')
      .reduce((acc, entry) => acc + entry.costUsd, 0)
  );

  // Exclude simulated unless explicitly requested.
  const includedEntries = scopedEntries.filter((entry) => {
    if (!includeSimulated && entry.costBasis === 'simulated') {
      return false;
    }
    if (filter.costBasis && entry.costBasis !== filter.costBasis) {
      return false;
    }
    return true;
  });

  const totalRealSpendUsd = roundUsd(
    includedEntries
      .filter((entry) => entry.costBasis !== 'simulated')
      .reduce((acc, entry) => acc + entry.costUsd, 0)
  );

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCachedTokens = 0;

  const byDateMap = new Map<
    string,
    { date: string; actualUsd: number; estimatedUsd: number; simulatedUsd: number; totalUsd: number }
  >();
  const byAgentMap = new Map<AgentType, { agent: AgentType; spendUsd: number; runsCount: number; tokens: number }>();
  const byModelMap = new Map<string, { backingModel: string; spendUsd: number; runsCount: number; tokens: number }>();
  const byProjectMap = new Map<string, { projectKey: string; spendUsd: number; runsCount: number; tokens: number }>();
  const byCostBasisMap = new Map<CostBasis, { costBasis: CostBasis; spendUsd: number; runsCount: number }>();

  for (const entry of includedEntries) {
    const tokens = entry.inputTokens + entry.outputTokens + entry.cachedTokens;
    totalInputTokens += entry.inputTokens;
    totalOutputTokens += entry.outputTokens;
    totalCachedTokens += entry.cachedTokens;

    const dateKey = entry.createdAt.slice(0, 10);
    let dateBucket = byDateMap.get(dateKey);
    if (!dateBucket) {
      dateBucket = { date: dateKey, actualUsd: 0, estimatedUsd: 0, simulatedUsd: 0, totalUsd: 0 };
      byDateMap.set(dateKey, dateBucket);
    }
    if (entry.costBasis === 'actual') {
      dateBucket.actualUsd = roundUsd(dateBucket.actualUsd + entry.costUsd);
    } else if (entry.costBasis === 'estimated') {
      dateBucket.estimatedUsd = roundUsd(dateBucket.estimatedUsd + entry.costUsd);
    } else if (entry.costBasis === 'simulated') {
      dateBucket.simulatedUsd = roundUsd(dateBucket.simulatedUsd + entry.costUsd);
    }
    dateBucket.totalUsd = roundUsd(
      dateBucket.actualUsd + dateBucket.estimatedUsd + dateBucket.simulatedUsd
    );

    let agentBucket = byAgentMap.get(entry.agent);
    if (!agentBucket) {
      agentBucket = { agent: entry.agent, spendUsd: 0, runsCount: 0, tokens: 0 };
      byAgentMap.set(entry.agent, agentBucket);
    }
    agentBucket.spendUsd = roundUsd(agentBucket.spendUsd + entry.costUsd);
    agentBucket.runsCount += 1;
    agentBucket.tokens += tokens;

    let modelBucket = byModelMap.get(entry.backingModel);
    if (!modelBucket) {
      modelBucket = { backingModel: entry.backingModel, spendUsd: 0, runsCount: 0, tokens: 0 };
      byModelMap.set(entry.backingModel, modelBucket);
    }
    modelBucket.spendUsd = roundUsd(modelBucket.spendUsd + entry.costUsd);
    modelBucket.runsCount += 1;
    modelBucket.tokens += tokens;

    let projectBucket = byProjectMap.get(entry.projectKey);
    if (!projectBucket) {
      projectBucket = { projectKey: entry.projectKey, spendUsd: 0, runsCount: 0, tokens: 0 };
      byProjectMap.set(entry.projectKey, projectBucket);
    }
    projectBucket.spendUsd = roundUsd(projectBucket.spendUsd + entry.costUsd);
    projectBucket.runsCount += 1;
    projectBucket.tokens += tokens;

    let basisBucket = byCostBasisMap.get(entry.costBasis);
    if (!basisBucket) {
      basisBucket = { costBasis: entry.costBasis, spendUsd: 0, runsCount: 0 };
      byCostBasisMap.set(entry.costBasis, basisBucket);
    }
    basisBucket.spendUsd = roundUsd(basisBucket.spendUsd + entry.costUsd);
    basisBucket.runsCount += 1;
  }

  const snapshotByModel = new Map<string, PricingSnapshot>();
  for (const snap of activeSnapshots) {
    if (!snapshotByModel.has(snap.backingModel) || snap.version > snapshotByModel.get(snap.backingModel)!.version) {
      snapshotByModel.set(snap.backingModel, snap);
    }
  }
  const estimatedCacheSavingsUsd = computeEstimatedCacheSavings(includedEntries, snapshotByModel);

  const activeRunsCount = scopedRuns.filter((run) => {
    if (!includeSimulated && run.execution_mode === 'simulated') return false;
    return run.status === 'RUNNING' && run.expires_at > nowIso;
  }).length;

  let totalRunsCount: number;
  if (filter.costBasis) {
    totalRunsCount = includedEntries.length;
  } else {
    totalRunsCount = scopedRuns.filter((run) => {
      if (!includeSimulated && run.execution_mode === 'simulated') return false;
      if (filter.status && run.status !== filter.status) return false;
      return true;
    }).length;
  }

  const activeBudgetAlertsCount = allBudgetStatuses.filter(
    (status) =>
      (status.isWarning || status.isExhausted) &&
      isBudgetVisibleInContext(status, filter, scope, allowedSet)
  ).length;

  const byDate = Array.from(byDateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const byAgent = Array.from(byAgentMap.values()).sort((a, b) => b.spendUsd - a.spendUsd);
  const byBackingModel = Array.from(byModelMap.values()).sort((a, b) => b.spendUsd - a.spendUsd);
  const byProject = Array.from(byProjectMap.values()).sort((a, b) => b.spendUsd - a.spendUsd);
  const byCostBasis = Array.from(byCostBasisMap.values()).sort(
    (a, b) => COST_BASIS_ORDER[a.costBasis] - COST_BASIS_ORDER[b.costBasis]
  );

  return {
    totalRealSpendUsd,
    totalSimulatedSpendUsd,
    activeRunsCount,
    totalRunsCount,
    totalInputTokens,
    totalOutputTokens,
    totalCachedTokens,
    estimatedCacheSavingsUsd,
    activeBudgetAlertsCount,
    byDate,
    byAgent,
    byBackingModel,
    byProject,
    byCostBasis,
  };
}

/**
 * Returns task-level Spend Entries enriched in application code with `agent_runs.status`
 * (no SQL JOIN/FK per ADR-0001). Excludes Simulated entries unless `includeSimulated === true`.
 */
export async function getTaskSpendTable(
  db: SqlExecutor,
  cloudId: string,
  filter: AnalyticsFilter = {},
  scope?: AnalyticsScope
): Promise<TaskSpendRow[]> {
  await ensureSchema(db);

  const { denied, allowedSet } = resolveProjectAccess(filter.projectKey, scope);
  if (denied) {
    return [];
  }

  const includeSimulated = filter.includeSimulated === true;
  if (!includeSimulated && filter.costBasis === 'simulated') {
    return [];
  }

  const restrictToAccountId = scope?.role === 'Member' ? scope.accountId : undefined;
  const spendQuery = buildBaseConditions(cloudId, filter, {
    restrictToAccountId,
    includeCostBasis: true,
  });

  if (!includeSimulated) {
    spendQuery.conditions.push("cost_basis != 'simulated'");
  }

  const rawRows = await db.execute<SpendEntryDbRow>(
    `SELECT id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model,
            input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at
     FROM spend_entries
     WHERE ${spendQuery.conditions.join(' AND ')}
     ORDER BY created_at DESC`,
    spendQuery.params
  );

  const scopedRows = rawRows.filter((row) => !allowedSet || allowedSet.has(row.project_key));
  if (scopedRows.length === 0) {
    return [];
  }

  // Enrich with agent_runs.status without SQL JOIN.
  const runIds = Array.from(new Set(scopedRows.map((row) => row.run_id)));
  const placeholders = runIds.map(() => '?').join(', ');
  const runRows = await db.execute<{ id: string; status: string }>(
    `SELECT id, status FROM agent_runs WHERE cloud_id = ? AND id IN (${placeholders})`,
    [cloudId, ...runIds]
  );

  const statusByRunId = new Map<string, RunStatus>();
  for (const r of runRows) {
    statusByRunId.set(String(r.id), r.status as RunStatus);
  }

  const enriched: TaskSpendRow[] = [];
  for (const row of scopedRows) {
    const status = statusByRunId.get(row.run_id) ?? null;
    if (filter.status && status !== filter.status) {
      continue;
    }
    enriched.push({
      ...mapSpendEntry(row),
      status,
    });
  }

  return enriched;
}

/**
 * Computes Employee Rankings ordered by `totalSpendUsd DESC` with dense rank starting at 1.
 *
 * Privacy rule: When `scope.role === 'Member'`, ranks are computed across peers so the
 * member sees their true standing, but ONLY the member's own row is returned.
 */
export async function getEmployeeRankings(
  db: SqlExecutor,
  cloudId: string,
  filter: AnalyticsFilter = {},
  scope?: AnalyticsScope,
  options: AnalyticsOptions = {}
): Promise<EmployeeRankingRow[]> {
  await ensureSchema(db);
  const nowIso = options.nowIso ?? new Date().toISOString();

  const { denied, allowedSet } = resolveProjectAccess(filter.projectKey, scope);
  if (denied) {
    return [];
  }

  const includeSimulated = filter.includeSimulated === true;
  if (!includeSimulated && filter.costBasis === 'simulated') {
    return [];
  }

  // Deliberately do NOT restrict to scope.accountId here so Members receive their true peer rank.
  const spendQuery = buildBaseConditions(cloudId, filter, {
    includeCostBasis: true,
  });
  if (!includeSimulated) {
    spendQuery.conditions.push("cost_basis != 'simulated'");
  }

  const [rawRows, employeeBudgets] = await Promise.all([
    db.execute<SpendEntryDbRow>(
      `SELECT id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model,
              input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at
       FROM spend_entries
       WHERE ${spendQuery.conditions.join(' AND ')}
       ORDER BY created_at DESC`,
      spendQuery.params
    ),
    listBudgetStatuses(db, cloudId, { scope: 'employee', includeInactive: false }, nowIso),
  ]);

  let scopedRows = rawRows.filter((row) => !allowedSet || allowedSet.has(row.project_key));

  if (filter.status && scopedRows.length > 0) {
    const runIds = Array.from(new Set(scopedRows.map((r) => r.run_id)));
    const placeholders = runIds.map(() => '?').join(', ');
    const runRows = await db.execute<{ id: string; status: string }>(
      `SELECT id, status FROM agent_runs WHERE cloud_id = ? AND id IN (${placeholders})`,
      [cloudId, ...runIds]
    );
    const statusByRunId = new Map<string, string>();
    for (const r of runRows) {
      statusByRunId.set(String(r.id), String(r.status));
    }
    scopedRows = scopedRows.filter((row) => statusByRunId.get(row.run_id) === filter.status);
  }

  if (scopedRows.length === 0) {
    return [];
  }

  const budgetByAccountId = new Map<string, BudgetStatus>();
  for (const status of employeeBudgets) {
    budgetByAccountId.set(status.budget.scopeKey, status);
  }

  interface EmployeeAgg {
    accountId: string;
    actorName: string;
    totalSpendUsd: number;
    runsCount: number;
    issues: Set<string>;
  }

  const aggMap = new Map<string, EmployeeAgg>();
  for (const row of scopedRows) {
    let agg = aggMap.get(row.account_id);
    if (!agg) {
      agg = {
        accountId: String(row.account_id),
        actorName: String(row.actor_name),
        totalSpendUsd: 0,
        runsCount: 0,
        issues: new Set<string>(),
      };
      aggMap.set(row.account_id, agg);
    }
    agg.totalSpendUsd = roundUsd(agg.totalSpendUsd + Number(row.cost_usd));
    agg.runsCount += 1;
    agg.issues.add(String(row.issue_key));
  }

  const sorted = Array.from(aggMap.values()).sort((a, b) => {
    if (b.totalSpendUsd !== a.totalSpendUsd) return b.totalSpendUsd - a.totalSpendUsd;
    if (b.runsCount !== a.runsCount) return b.runsCount - a.runsCount;
    return a.actorName.localeCompare(b.actorName);
  });

  const ranked: EmployeeRankingRow[] = [];
  let currentRank = 0;
  let prevSpend: number | null = null;
  for (const agg of sorted) {
    if (prevSpend === null || agg.totalSpendUsd !== prevSpend) {
      currentRank += 1;
      prevSpend = agg.totalSpendUsd;
    }
    const uniqueIssuesCount = agg.issues.size;
    const avgCostPerIssueUsd =
      uniqueIssuesCount > 0 ? roundUsd(agg.totalSpendUsd / uniqueIssuesCount) : 0;
    const empBudget = budgetByAccountId.get(agg.accountId);
    ranked.push({
      accountId: agg.accountId,
      actorName: agg.actorName,
      rank: currentRank,
      totalSpendUsd: agg.totalSpendUsd,
      runsCount: agg.runsCount,
      uniqueIssuesCount,
      avgCostPerIssueUsd,
      budgetLimitUsd: empBudget ? empBudget.budget.limitUsd : null,
      budgetUtilizationPct: empBudget ? empBudget.utilizationPct : null,
    });
  }

  if (scope?.role === 'Member') {
    return ranked.filter((row) => row.accountId === scope.accountId);
  }

  return ranked;
}
