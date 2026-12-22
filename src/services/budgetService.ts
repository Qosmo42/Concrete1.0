import { randomUUID } from 'node:crypto';
import type { SqlExecutor } from '../db/sqlClient';
import { ensureSchema } from '../db/migrations';
import type {
  AgentRun,
  AgentType,
  Budget,
  BudgetEvaluationResult,
  BudgetScope,
  BudgetStatus,
} from '../shared/types';
import { recordAuditEvent } from './auditService';

export const DEFAULT_HOLD_USD = 0.25;
export const STALE_HOLD_MINUTES = 15;
export const DEFAULT_WARNING_THRESHOLD_PCT = 80;

const VALID_SCOPES: readonly BudgetScope[] = ['issue', 'employee', 'agent', 'project'];

export interface BudgetActorContext {
  cloudId: string;
  accountId: string;
  actorName: string;
}

export interface CreateBudgetInput {
  scope: BudgetScope;
  scopeKey: string;
  label?: string;
  limitUsd: number;
  warningThresholdPct?: number;
  hardCap?: boolean;
}

export interface UpdateBudgetPatch {
  label?: string;
  limitUsd?: number;
  warningThresholdPct?: number;
  hardCap?: boolean;
  isActive?: boolean;
}

export interface ListBudgetsFilter {
  scope?: BudgetScope;
  scopeKey?: string;
  includeInactive?: boolean;
}

export interface EvaluateBudgetsParams {
  accountId: string;
  agent: AgentType;
  projectKey: string;
  issueKey: string;
  nowIso?: string;
}

interface BudgetRow {
  id: string;
  cloud_id: string;
  scope: string;
  scope_key: string;
  label: string;
  limit_usd: number;
  warning_threshold_pct: number;
  hard_cap: number;
  is_active: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface SumRow {
  total: number | null;
}

interface ExpiredRunRow {
  id: string;
  cloud_id: string;
  account_id: string;
  actor_name: string;
  project_key: string;
  issue_key: string;
  agent: string;
  backing_model: string;
  execution_mode: string;
  reserved_usd: number;
  expires_at: string;
}

export function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function roundPct(value: number): number {
  return Math.round(value * 100) / 100;
}

function mapBudgetRow(row: BudgetRow): Budget {
  return {
    id: String(row.id),
    cloudId: String(row.cloud_id),
    scope: row.scope as BudgetScope,
    scopeKey: String(row.scope_key),
    label: String(row.label),
    limitUsd: Number(row.limit_usd),
    warningThresholdPct: Number(row.warning_threshold_pct),
    hardCap: Boolean(Number(row.hard_cap)),
    isActive: Boolean(Number(row.is_active)),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/**
 * Returns the UTC calendar-month identifier ('YYYY-MM') and half-open ISO bounds [startIso, endIso).
 */
export function getUtcMonthBounds(nowDate: Date): {
  period: string;
  startIso: string;
  endIso: string;
} {
  const year = nowDate.getUTCFullYear();
  const month = nowDate.getUTCMonth();
  const period = `${year}-${String(month + 1).padStart(2, '0')}`;
  const startIso = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)).toISOString();
  const endIso = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0)).toISOString();
  return { period, startIso, endIso };
}

function validateScope(scope: string): scope is BudgetScope {
  return (VALID_SCOPES as readonly string[]).includes(scope);
}

function validateLimitUsd(limitUsd: number): string | null {
  if (typeof limitUsd !== 'number' || !Number.isFinite(limitUsd) || limitUsd <= 0) {
    return 'limitUsd must be a positive number greater than 0.';
  }
  return null;
}

function validateWarningThreshold(pct: number): string | null {
  if (typeof pct !== 'number' || !Number.isFinite(pct) || pct < 1 || pct > 100) {
    return 'warningThresholdPct must be between 1 and 100.';
  }
  return null;
}

function scopeColumn(scope: BudgetScope): 'issue_key' | 'account_id' | 'agent' | 'project_key' {
  switch (scope) {
    case 'issue':
      return 'issue_key';
    case 'employee':
      return 'account_id';
    case 'agent':
      return 'agent';
    case 'project':
      return 'project_key';
  }
}

export function formatBudgetScopeLabel(scope: BudgetScope): string {
  switch (scope) {
    case 'issue':
      return 'Jira Issue';
    case 'employee':
      return 'Employee';
    case 'agent':
      return 'Agent';
    case 'project':
      return 'Project';
  }
}

/**
 * Computes the Budget Hold amount to reserve when starting a run.
 * Never reserves more than the active Effective Ceiling so concurrent runs cannot bypass a tight cap.
 */
export function computeHoldUsd(effectiveCeilingUsd: number | null): number {
  if (effectiveCeilingUsd === null) {
    return DEFAULT_HOLD_USD;
  }
  return Math.max(0, roundUsd(Math.min(DEFAULT_HOLD_USD, effectiveCeilingUsd)));
}

/**
 * Transitions stale RUNNING Agent Runs (past expires_at) to EXPIRED, releases their
 * Budget Hold (reserved_usd = 0), and records a `run.expired` Audit Event for each.
 */
export async function expireStaleRuns(
  db: SqlExecutor,
  cloudId: string,
  nowIso?: string
): Promise<Array<{ runId: string; reservedUsdReleased: number }>> {
  await ensureSchema(db);
  const effectiveNow = nowIso ?? new Date().toISOString();

  const staleRows = await db.execute<ExpiredRunRow>(
    `SELECT id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, execution_mode, reserved_usd, expires_at
     FROM agent_runs
     WHERE cloud_id = ? AND status = 'RUNNING' AND expires_at <= ?`,
    [cloudId, effectiveNow]
  );

  const expired: Array<{ runId: string; reservedUsdReleased: number }> = [];

  for (const row of staleRows) {
    const expiredMessage = `Agent Run expired after ${STALE_HOLD_MINUTES} minutes without completion; Budget Hold released.`;
    await db.execute(
      `UPDATE agent_runs
       SET status = 'EXPIRED', reserved_usd = 0, error_message = ?, completed_at = ?
       WHERE id = ? AND cloud_id = ? AND status = 'RUNNING'`,
      [expiredMessage, effectiveNow, row.id, cloudId]
    );

    const check = await db.execute<{ status: string }>(
      `SELECT status FROM agent_runs WHERE id = ? AND cloud_id = ?`,
      [row.id, cloudId]
    );
    if (check.length === 0 || check[0].status !== 'EXPIRED') {
      continue;
    }

    const releasedUsd = Number(row.reserved_usd ?? 0);
    await recordAuditEvent(db, {
      cloudId,
      actorAccountId: String(row.account_id),
      actorName: String(row.actor_name),
      eventType: 'run.expired',
      projectKey: String(row.project_key),
      issueKey: String(row.issue_key),
      summary: `Expired stale Agent Run ${row.id} on ${row.issue_key} (released $${releasedUsd.toFixed(6)} Budget Hold)`,
      metadata: {
        runId: String(row.id),
        agent: String(row.agent),
        backingModel: String(row.backing_model),
        executionMode: String(row.execution_mode),
        reservedUsdReleased: releasedUsd,
        expiresAt: String(row.expires_at),
      },
      createdAt: effectiveNow,
    });

    expired.push({ runId: String(row.id), reservedUsdReleased: releasedUsd });
  }

  return expired;
}

/**
 * Lists Budgets for a Jira tenant with optional scope/target filtering.
 */
export async function listBudgets(
  db: SqlExecutor,
  cloudId: string,
  filters: ListBudgetsFilter = {}
): Promise<Budget[]> {
  await ensureSchema(db);
  const conditions: string[] = ['cloud_id = ?'];
  const params: unknown[] = [cloudId];

  if (!filters.includeInactive) {
    conditions.push('is_active = 1');
  }
  if (filters.scope) {
    conditions.push('scope = ?');
    params.push(filters.scope);
  }
  if (filters.scopeKey) {
    conditions.push('scope_key = ?');
    params.push(filters.scopeKey);
  }

  const rows = await db.execute<BudgetRow>(
    `SELECT id, cloud_id, scope, scope_key, label, limit_usd, warning_threshold_pct, hard_cap, is_active, created_by, created_at, updated_at
     FROM budgets
     WHERE ${conditions.join(' AND ')}
     ORDER BY scope ASC, scope_key ASC, created_at DESC`,
    params
  );

  return rows.map(mapBudgetRow);
}

/**
 * Fetches a single Budget by ID within a Jira tenant.
 */
export async function getBudgetById(
  db: SqlExecutor,
  cloudId: string,
  id: string
): Promise<Budget | null> {
  await ensureSchema(db);
  const rows = await db.execute<BudgetRow>(
    `SELECT id, cloud_id, scope, scope_key, label, limit_usd, warning_threshold_pct, hard_cap, is_active, created_by, created_at, updated_at
     FROM budgets
     WHERE id = ? AND cloud_id = ?
     LIMIT 1`,
    [id, cloudId]
  );
  return rows.length > 0 ? mapBudgetRow(rows[0]) : null;
}

/**
 * Creates a new Budget and records a `budget.created` Audit Event.
 */
export async function createBudget(
  db: SqlExecutor,
  ctx: BudgetActorContext,
  input: CreateBudgetInput,
  options: { now?: () => Date; idFactory?: () => string } = {}
): Promise<Budget> {
  await ensureSchema(db);

  if (!validateScope(input.scope)) {
    throw new Error(`Invalid Budget Scope '${String(input.scope)}'. Must be one of: issue, employee, agent, project.`);
  }
  const scopeKey = (input.scopeKey ?? '').trim();
  if (!scopeKey) {
    throw new Error('scopeKey is required.');
  }
  const limitErr = validateLimitUsd(input.limitUsd);
  if (limitErr) throw new Error(limitErr);

  const warningThresholdPct = input.warningThresholdPct ?? DEFAULT_WARNING_THRESHOLD_PCT;
  const warnErr = validateWarningThreshold(warningThresholdPct);
  if (warnErr) throw new Error(warnErr);

  const makeId = options.idFactory ?? (() => randomUUID());
  const nowIso = (options.now ? options.now() : new Date()).toISOString();
  const hardCap = input.hardCap ?? true;
  const label = (input.label ?? '').trim() || scopeKey;

  const budget: Budget = {
    id: `bdg-${makeId()}`,
    cloudId: ctx.cloudId,
    scope: input.scope,
    scopeKey,
    label,
    limitUsd: roundUsd(input.limitUsd),
    warningThresholdPct: roundPct(warningThresholdPct),
    hardCap: Boolean(hardCap),
    isActive: true,
    createdBy: ctx.accountId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db.execute(
    `INSERT INTO budgets (id, cloud_id, scope, scope_key, label, limit_usd, warning_threshold_pct, hard_cap, is_active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      budget.id,
      budget.cloudId,
      budget.scope,
      budget.scopeKey,
      budget.label,
      budget.limitUsd,
      budget.warningThresholdPct,
      budget.hardCap ? 1 : 0,
      1,
      budget.createdBy,
      budget.createdAt,
      budget.updatedAt,
    ]
  );

  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'budget.created',
    projectKey: budget.scope === 'project' ? budget.scopeKey : null,
    issueKey: budget.scope === 'issue' ? budget.scopeKey : null,
    summary: `Created ${formatBudgetScopeLabel(budget.scope)} Budget '${budget.label}' ($${budget.limitUsd.toFixed(2)}, ${budget.hardCap ? 'hard cap' : 'soft warn'})`,
    metadata: {
      budgetId: budget.id,
      scope: budget.scope,
      scopeKey: budget.scopeKey,
      limitUsd: budget.limitUsd,
      warningThresholdPct: budget.warningThresholdPct,
      hardCap: budget.hardCap,
    },
    createdAt: nowIso,
  });

  return budget;
}

/**
 * Updates mutable fields on an existing Budget and records a `budget.updated` Audit Event.
 */
export async function updateBudget(
  db: SqlExecutor,
  ctx: BudgetActorContext,
  id: string,
  patch: UpdateBudgetPatch,
  options: { now?: () => Date } = {}
): Promise<Budget | null> {
  await ensureSchema(db);
  const existing = await getBudgetById(db, ctx.cloudId, id);
  if (!existing) {
    return null;
  }

  let limitUsd = existing.limitUsd;
  if (patch.limitUsd !== undefined) {
    const err = validateLimitUsd(patch.limitUsd);
    if (err) throw new Error(err);
    limitUsd = roundUsd(patch.limitUsd);
  }

  let warningThresholdPct = existing.warningThresholdPct;
  if (patch.warningThresholdPct !== undefined) {
    const err = validateWarningThreshold(patch.warningThresholdPct);
    if (err) throw new Error(err);
    warningThresholdPct = roundPct(patch.warningThresholdPct);
  }

  const label = patch.label !== undefined ? patch.label.trim() || existing.label : existing.label;
  const hardCap = patch.hardCap !== undefined ? Boolean(patch.hardCap) : existing.hardCap;
  const isActive = patch.isActive !== undefined ? Boolean(patch.isActive) : existing.isActive;
  const updatedAt = (options.now ? options.now() : new Date()).toISOString();

  await db.execute(
    `UPDATE budgets
     SET label = ?, limit_usd = ?, warning_threshold_pct = ?, hard_cap = ?, is_active = ?, updated_at = ?
     WHERE id = ? AND cloud_id = ?`,
    [label, limitUsd, warningThresholdPct, hardCap ? 1 : 0, isActive ? 1 : 0, updatedAt, id, ctx.cloudId]
  );

  const updated: Budget = {
    ...existing,
    label,
    limitUsd,
    warningThresholdPct,
    hardCap,
    isActive,
    updatedAt,
  };

  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'budget.updated',
    projectKey: updated.scope === 'project' ? updated.scopeKey : null,
    issueKey: updated.scope === 'issue' ? updated.scopeKey : null,
    summary: `Updated ${formatBudgetScopeLabel(updated.scope)} Budget '${updated.label}' ($${updated.limitUsd.toFixed(2)}, warn ${updated.warningThresholdPct}%, ${updated.hardCap ? 'hard cap' : 'soft warn'})`,
    metadata: {
      budgetId: updated.id,
      scope: updated.scope,
      scopeKey: updated.scopeKey,
      previousLimitUsd: existing.limitUsd,
      limitUsd: updated.limitUsd,
      warningThresholdPct: updated.warningThresholdPct,
      hardCap: updated.hardCap,
      isActive: updated.isActive,
    },
    createdAt: updatedAt,
  });

  return updated;
}

/**
 * Soft-deactivates a Budget and records a `budget.deactivated` Audit Event.
 */
export async function deactivateBudget(
  db: SqlExecutor,
  ctx: BudgetActorContext,
  id: string,
  options: { now?: () => Date } = {}
): Promise<Budget | null> {
  await ensureSchema(db);
  const existing = await getBudgetById(db, ctx.cloudId, id);
  if (!existing) {
    return null;
  }

  const updatedAt = (options.now ? options.now() : new Date()).toISOString();
  await db.execute(
    `UPDATE budgets SET is_active = 0, updated_at = ? WHERE id = ? AND cloud_id = ?`,
    [updatedAt, id, ctx.cloudId]
  );

  const updated: Budget = { ...existing, isActive: false, updatedAt };

  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'budget.deactivated',
    projectKey: updated.scope === 'project' ? updated.scopeKey : null,
    issueKey: updated.scope === 'issue' ? updated.scopeKey : null,
    summary: `Deactivated ${formatBudgetScopeLabel(updated.scope)} Budget '${updated.label}'`,
    metadata: {
      budgetId: updated.id,
      scope: updated.scope,
      scopeKey: updated.scopeKey,
      limitUsd: updated.limitUsd,
    },
    createdAt: updatedAt,
  });

  return updated;
}

/**
 * Computes real-time spend, active Budget Holds, available USD, utilization, warning,
 * and exhaustion state for a single Budget.
 */
export async function computeBudgetStatus(
  db: SqlExecutor,
  budget: Budget,
  nowIso?: string
): Promise<BudgetStatus> {
  const nowDate = nowIso ? new Date(nowIso) : new Date();
  const effectiveNowIso = nowDate.toISOString();
  const col = scopeColumn(budget.scope);

  let period: 'lifetime' | string = 'lifetime';
  let spendSql = `SELECT COALESCE(SUM(cost_usd), 0) AS total
                  FROM spend_entries
                  WHERE cloud_id = ? AND ${col} = ? AND cost_basis != 'simulated'`;
  const spendParams: unknown[] = [budget.cloudId, budget.scopeKey];

  let holdsSql = `SELECT COALESCE(SUM(reserved_usd), 0) AS total
                  FROM agent_runs
                  WHERE cloud_id = ? AND ${col} = ? AND status = 'RUNNING' AND reserved_usd > 0 AND expires_at > ?`;
  const holdsParams: unknown[] = [budget.cloudId, budget.scopeKey, effectiveNowIso];

  if (budget.scope !== 'issue') {
    const bounds = getUtcMonthBounds(nowDate);
    period = bounds.period;
    spendSql += ' AND created_at >= ? AND created_at < ?';
    spendParams.push(bounds.startIso, bounds.endIso);
    holdsSql += ' AND created_at >= ? AND created_at < ?';
    holdsParams.push(bounds.startIso, bounds.endIso);
  }

  const [spendRows, holdsRows] = await Promise.all([
    db.execute<SumRow>(spendSql, spendParams),
    db.execute<SumRow>(holdsSql, holdsParams),
  ]);

  const periodSpendUsd = roundUsd(Number(spendRows[0]?.total ?? 0));
  const activeHoldsUsd = roundUsd(Number(holdsRows[0]?.total ?? 0));
  const consumedUsd = roundUsd(periodSpendUsd + activeHoldsUsd);
  const availableUsd = Math.max(0, roundUsd(budget.limitUsd - consumedUsd));
  const utilizationPct = budget.limitUsd > 0 ? roundPct((consumedUsd / budget.limitUsd) * 100) : 0;
  const isWarning = utilizationPct >= budget.warningThresholdPct;
  const isExhausted = consumedUsd >= budget.limitUsd;

  return {
    budget,
    period,
    periodSpendUsd,
    activeHoldsUsd,
    availableUsd,
    utilizationPct,
    isWarning,
    isExhausted,
  };
}

/**
 * Lists Budgets alongside their live computed utilization status.
 * Automatically expires stale Budget Holds first.
 */
export async function listBudgetStatuses(
  db: SqlExecutor,
  cloudId: string,
  filters: ListBudgetsFilter = {},
  nowIso?: string
): Promise<BudgetStatus[]> {
  await ensureSchema(db);
  await expireStaleRuns(db, cloudId, nowIso);
  const budgets = await listBudgets(db, cloudId, filters);
  return Promise.all(budgets.map((budget) => computeBudgetStatus(db, budget, nowIso)));
}

/**
 * Evaluates all active Budgets across all 4 Budget Scopes for a candidate Agent Run
 * using strictest-limit-wins semantics.
 */
export async function evaluateBudgets(
  db: SqlExecutor,
  cloudId: string,
  params: EvaluateBudgetsParams
): Promise<BudgetEvaluationResult> {
  await ensureSchema(db);
  const effectiveNow = params.nowIso ?? new Date().toISOString();

  await expireStaleRuns(db, cloudId, effectiveNow);

  const activeBudgets = await listBudgets(db, cloudId, { includeInactive: false });
  const matchingBudgets = activeBudgets.filter((budget) => {
    switch (budget.scope) {
      case 'issue':
        return budget.scopeKey === params.issueKey;
      case 'employee':
        return budget.scopeKey === params.accountId;
      case 'agent':
        return budget.scopeKey === params.agent;
      case 'project':
        return budget.scopeKey === params.projectKey;
    }
  });

  const applicableBudgets = await Promise.all(
    matchingBudgets.map((budget) => computeBudgetStatus(db, budget, effectiveNow))
  );

  const hardCapBudgets = applicableBudgets.filter((status) => status.budget.hardCap);
  const exhaustedHardCaps = hardCapBudgets
    .filter((status) => status.isExhausted)
    .sort((a, b) => a.availableUsd - b.availableUsd || a.budget.limitUsd - b.budget.limitUsd);

  const blockingBudget = exhaustedHardCaps[0] ?? null;
  const effectiveCeilingUsd =
    hardCapBudgets.length > 0
      ? roundUsd(Math.min(...hardCapBudgets.map((status) => status.availableUsd)))
      : null;

  const warningBudgets = applicableBudgets.filter((status) => status.isWarning);

  return {
    allowed: blockingBudget === null,
    effectiveCeilingUsd,
    blockingBudget,
    warningBudgets,
    applicableBudgets,
  };
}

export type { AgentRun };
