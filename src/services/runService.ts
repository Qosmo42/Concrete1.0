import { randomUUID } from 'node:crypto';
import type { SqlExecutor } from '../db/sqlClient';
import { ensureSchema } from '../db/migrations';
import type {
  AgentRun,
  AgentType,
  BudgetStatus,
  CostBasis,
  DeliverableStyle,
  ExecutionMode,
  IssuePanelData,
  RemoteRunCallbackPayload,
  Role,
  RunStartInput,
  RunStatus,
  SpendEntry,
} from '../shared/types';
import { recordAuditEvent } from './auditService';
import {
  computeBudgetStatus,
  computeHoldUsd,
  evaluateBudgets,
  expireStaleRuns,
  formatBudgetScopeLabel,
  listBudgets,
  roundUsd,
  STALE_HOLD_MINUTES,
} from './budgetService';
import {
  runGeminiDirect,
  type GeminiDirectRunner,
} from './geminiDirectRunner';
import type { JiraClient } from './jiraClient';
import {
  computeEstimatedCostUsd,
  getActivePricingSnapshot,
  listActivePricingSnapshots,
} from './pricingService';
import type { RemoteClient } from './remoteClient';
import { runSimulatedAgent } from './simulatedRunner';

export interface ResolverContext {
  cloudId: string;
  accountId: string;
  actorName: string;
  projectKey?: string;
  issueKey?: string;
}

export interface AppDependencies {
  db: SqlExecutor;
  jira: JiraClient;
  remoteClient?: RemoteClient;
  geminiDirectRunner?: GeminiDirectRunner;
  geminiApiKey?: string;
  callbackUrl?: string | null;
  now?: () => Date;
  idFactory?: () => string;
}

export interface RunStartResult {
  ok: boolean;
  run: AgentRun | null;
  spendEntry: SpendEntry | null;
  error?: string;
  errorCode?: 'VALIDATION_ERROR' | 'BUDGET_BLOCKED' | 'REMOTE_NOT_CONFIGURED' | 'REMOTE_ERROR';
  blockingBudget?: BudgetStatus | null;
  applicableBudgets?: BudgetStatus[];
  warnings?: BudgetStatus[];
}

export interface FinalizeRemoteRunResult {
  ok: boolean;
  alreadyFinalized: boolean;
  run: AgentRun | null;
  spendEntry: SpendEntry | null;
  error?: string;
}

interface AgentRunRow {
  id: string;
  cloud_id: string;
  account_id: string;
  actor_name: string;
  project_key: string;
  issue_key: string;
  agent: string;
  backing_model: string;
  deliverable_style: string;
  instructions: string;
  execution_mode: string;
  status: string;
  remote_job_id: string | null;
  reserved_usd: number;
  effective_ceiling_usd: number | null;
  deliverable: string | null;
  error_message: string | null;
  jira_comment_posted: number;
  expires_at: string;
  created_at: string;
  completed_at: string | null;
}

interface SpendEntryRow {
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

interface AppSettingRow {
  setting_value: string;
}

const dbLocks = new WeakMap<SqlExecutor, Map<string, Promise<unknown>>>();

async function withLock<T>(db: SqlExecutor, key: string, fn: () => Promise<T>): Promise<T> {
  let locks = dbLocks.get(db);
  if (!locks) {
    locks = new Map();
    dbLocks.set(db, locks);
  }
  const previous = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(
    () => gate,
    () => gate
  );
  locks.set(key, tail);
  await previous.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === tail) {
      locks.delete(key);
    }
  }
}

function mapAgentRunRow(row: AgentRunRow): AgentRun {
  return {
    id: String(row.id),
    cloudId: String(row.cloud_id),
    accountId: String(row.account_id),
    actorName: String(row.actor_name),
    projectKey: String(row.project_key),
    issueKey: String(row.issue_key),
    agent: row.agent as AgentType,
    backingModel: String(row.backing_model),
    deliverableStyle: row.deliverable_style as DeliverableStyle,
    instructions: String(row.instructions ?? ''),
    executionMode: row.execution_mode as ExecutionMode,
    status: row.status as RunStatus,
    remoteJobId: row.remote_job_id ?? null,
    reservedUsd: Number(row.reserved_usd ?? 0),
    effectiveCeilingUsd:
      row.effective_ceiling_usd === null || row.effective_ceiling_usd === undefined
        ? null
        : Number(row.effective_ceiling_usd),
    deliverable: row.deliverable ?? null,
    errorMessage: row.error_message ?? null,
    jiraCommentPosted: Boolean(Number(row.jira_comment_posted)),
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
    completedAt: row.completed_at ?? null,
  };
}

function mapSpendEntryRow(row: SpendEntryRow): SpendEntry {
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
    costUsd: Number(row.cost_usd),
    costBasis: row.cost_basis as CostBasis,
    pricingSnapshotId: row.pricing_snapshot_id ?? null,
    createdAt: String(row.created_at),
  };
}

function formatCostBasisBadge(costBasis: CostBasis): string {
  switch (costBasis) {
    case 'actual':
      return '[Actual]';
    case 'estimated':
      return '[Estimated]';
    case 'simulated':
      return '[Simulated]';
  }
}

/**
 * Formats the Jira Issue comment summarizing a completed Agent Run and Spend Entry.
 */
export function formatJiraComment(run: AgentRun, spendEntry: SpendEntry): string {
  const badge = formatCostBasisBadge(spendEntry.costBasis);
  const agentLabel = run.agent === 'claude' ? 'Claude' : 'Codex';
  const costLabel = `$${spendEntry.costUsd.toFixed(6)}`;
  const deliverableText = run.deliverable ?? '(No deliverable generated)';

  return [
    `SlopWatcher Deliverable ${badge}`,
    ``,
    deliverableText,
    ``,
    `---`,
    `Run ID: ${run.id}`,
    `Agent: ${agentLabel}`,
    `Backing Model: ${spendEntry.backingModel}`,
    `Tokens: ${spendEntry.inputTokens} input | ${spendEntry.outputTokens} output | ${spendEntry.cachedTokens} cached`,
    `Cost: ${costLabel} USD ${badge}`,
  ].join('\n');
}

async function resolveUserRole(jira: JiraClient, projectKey?: string): Promise<Role> {
  try {
    const perms = await jira.getCurrentUserPermissions(projectKey);
    if (perms.permissions.ADMINISTER) return 'Admin';
    if (perms.permissions.ADMINISTER_PROJECTS) return 'Manager';
  } catch {
    // Fall back safely to Member if permission check is unavailable.
  }
  return 'Member';
}

async function lookupWorkspacePath(
  db: SqlExecutor,
  cloudId: string,
  projectKey: string
): Promise<string | null> {
  try {
    const rows = await db.execute<AppSettingRow>(
      `SELECT setting_value FROM app_settings WHERE cloud_id = ? AND setting_key = ? LIMIT 1`,
      [cloudId, `workspace:${cloudId}:${projectKey}`]
    );
    if (rows.length > 0 && rows[0].setting_value?.trim()) {
      return rows[0].setting_value.trim();
    }
    // Backward-compatible key lookup without cloudId prefix.
    const fallbackRows = await db.execute<AppSettingRow>(
      `SELECT setting_value FROM app_settings WHERE cloud_id = ? AND setting_key = ? LIMIT 1`,
      [cloudId, `workspace:${projectKey}`]
    );
    if (fallbackRows.length > 0 && fallbackRows[0].setting_value?.trim()) {
      return fallbackRows[0].setting_value.trim();
    }
  } catch {
    // Missing workspace setting is optional.
  }
  return null;
}

function validateRunInput(input: RunStartInput): string | null {
  if (!input.issueKey?.trim()) return 'issueKey is required.';
  if (!input.projectKey?.trim()) return 'projectKey is required.';
  if (input.agent !== 'claude' && input.agent !== 'codex') {
    return `Unsupported Agent '${String(input.agent)}'. Choose 'claude' or 'codex'.`;
  }
  if (!input.backingModel?.trim()) return 'backingModel is required.';
  if (
    input.deliverableStyle !== 'plan' &&
    input.deliverableStyle !== 'diff' &&
    input.deliverableStyle !== 'review'
  ) {
    return `Unsupported deliverableStyle '${String(input.deliverableStyle)}'.`;
  }
  if (input.executionMode !== 'simulated' && input.executionMode !== 'live') {
    return `Unsupported executionMode '${String(input.executionMode)}'.`;
  }
  return null;
}

async function getRunRow(
  db: SqlExecutor,
  cloudId: string,
  runId: string
): Promise<AgentRunRow | null> {
  const rows = await db.execute<AgentRunRow>(
    `SELECT id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd, effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at, created_at, completed_at
     FROM agent_runs
     WHERE id = ? AND cloud_id = ?
     LIMIT 1`,
    [runId, cloudId]
  );
  return rows.length > 0 ? rows[0] : null;
}

async function getSpendEntryByRunId(
  db: SqlExecutor,
  cloudId: string,
  runId: string
): Promise<SpendEntry | null> {
  const rows = await db.execute<SpendEntryRow>(
    `SELECT id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at
     FROM spend_entries
     WHERE run_id = ? AND cloud_id = ?
     LIMIT 1`,
    [runId, cloudId]
  );
  return rows.length > 0 ? mapSpendEntryRow(rows[0]) : null;
}

async function loadIssueApplicableBudgets(
  db: SqlExecutor,
  cloudId: string,
  accountId: string,
  issueKey: string,
  projectKey: string,
  nowIso: string
): Promise<BudgetStatus[]> {
  await expireStaleRuns(db, cloudId, nowIso);
  const activeBudgets = await listBudgets(db, cloudId, { includeInactive: false });
  const relevant = activeBudgets.filter((budget) => {
    if (budget.scope === 'issue') return budget.scopeKey === issueKey;
    if (budget.scope === 'employee') return budget.scopeKey === accountId;
    if (budget.scope === 'project') return budget.scopeKey === projectKey;
    return budget.scope === 'agent';
  });
  return Promise.all(relevant.map((budget) => computeBudgetStatus(db, budget, nowIso)));
}

/**
 * Loads all data required to render the Jira Issue Panel for the active Jira Issue.
 */
export async function getIssuePanelData(
  deps: AppDependencies,
  ctx: ResolverContext,
  issueKey: string,
  projectKey: string
): Promise<IssuePanelData> {
  await ensureSchema(deps.db);
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();

  await expireStaleRuns(deps.db, ctx.cloudId, nowIso);

  const [issue, activeModels, runRows, spendRows, role, applicableBudgets] = await Promise.all([
    deps.jira.getIssueContext(issueKey),
    listActivePricingSnapshots(deps.db),
    deps.db.execute<AgentRunRow>(
      `SELECT id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd, effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at, created_at, completed_at
       FROM agent_runs
       WHERE cloud_id = ? AND issue_key = ?
       ORDER BY created_at DESC`,
      [ctx.cloudId, issueKey]
    ),
    deps.db.execute<SpendEntryRow>(
      `SELECT id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at
       FROM spend_entries
       WHERE cloud_id = ? AND issue_key = ?
       ORDER BY created_at DESC`,
      [ctx.cloudId, issueKey]
    ),
    resolveUserRole(deps.jira, projectKey),
    loadIssueApplicableBudgets(deps.db, ctx.cloudId, ctx.accountId, issueKey, projectKey, nowIso),
  ]);

  const warnings = applicableBudgets.filter((status) => status.isWarning);

  return {
    issue,
    role,
    runs: runRows.map(mapAgentRunRow),
    spendEntries: spendRows.map(mapSpendEntryRow),
    applicableBudgets,
    activeModels,
    warnings,
  };
}

/**
 * Starts an Agent Run on a Jira Issue.
 * - For `live` runs: evaluates Budgets, places a Budget Hold, invokes Forge Remote asynchronously,
 *   stores `remote_job_id`, keeps status `RUNNING`, and returns immediately (ADR-0002).
 * - For `simulated` runs: runs synchronously with `cost_basis = 'simulated'`, isolated from real
 *   Budgets unless `simulatedBudgetTest` is enabled.
 */
export async function startAgentRun(
  deps: AppDependencies,
  ctx: ResolverContext,
  input: RunStartInput
): Promise<RunStartResult> {
  await ensureSchema(deps.db);

  const validationError = validateRunInput(input);
  if (validationError) {
    return {
      ok: false,
      run: null,
      spendEntry: null,
      error: validationError,
      errorCode: 'VALIDATION_ERROR',
    };
  }

  const directGeminiKey = (deps.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '').trim();

  if (input.executionMode === 'live' && !deps.remoteClient && !directGeminiKey) {
    return {
      ok: false,
      run: null,
      spendEntry: null,
      error:
        'Forge Remote client is not configured for live execution. Set up slopwatcher-remote, configure GEMINI_API_KEY, or switch Execution Mode to Simulated.',
      errorCode: 'REMOTE_NOT_CONFIGURED',
    };
  }

  const nowDate = deps.now ? deps.now() : new Date();
  const makeId = deps.idFactory ?? (() => randomUUID());
  const runId = `run-${makeId()}`;
  const createdAt = nowDate.toISOString();
  const expiresAt = new Date(nowDate.getTime() + STALE_HOLD_MINUTES * 60 * 1000).toISOString();
  const instructions = (input.instructions ?? '').trim();
  const enforceBudgets = input.executionMode === 'live' || Boolean(input.simulatedBudgetTest);

  const [issue, pricingSnapshot] = await Promise.all([
    deps.jira.getIssueContext(input.issueKey),
    getActivePricingSnapshot(deps.db, input.backingModel),
  ]);

  if (!pricingSnapshot && input.executionMode === 'simulated') {
    return {
      ok: false,
      run: null,
      spendEntry: null,
      error: `No active Pricing Snapshot found for Backing Model '${input.backingModel}'.`,
      errorCode: 'VALIDATION_ERROR',
    };
  }

  const resolvedProjectKey = issue.projectKey || input.projectKey;

  // Serialize pre-flight budget check + Budget Hold reservation per tenant so simultaneous
  // runs cannot race past a hard cap.
  const reservation = await withLock(deps.db, `budget:${ctx.cloudId}`, async () => {
    let reservedUsd = 0;
    let effectiveCeilingUsd: number | null = null;
    let applicableBudgets: BudgetStatus[] = [];
    let warningBudgets: BudgetStatus[] = [];

    if (enforceBudgets) {
      const evalResult = await evaluateBudgets(deps.db, ctx.cloudId, {
        accountId: ctx.accountId,
        agent: input.agent,
        projectKey: resolvedProjectKey,
        issueKey: issue.issueKey,
        nowIso: createdAt,
      });

      applicableBudgets = evalResult.applicableBudgets;
      warningBudgets = evalResult.warningBudgets;

      if (!evalResult.allowed && evalResult.blockingBudget) {
        const blocker = evalResult.blockingBudget;
        const scopeLabel = formatBudgetScopeLabel(blocker.budget.scope);
        const blockMessage = `Blocked by ${scopeLabel} Budget '${blocker.budget.label}' (${blocker.budget.scopeKey}): $${blocker.availableUsd.toFixed(2)} available of $${blocker.budget.limitUsd.toFixed(2)} (${blocker.utilizationPct.toFixed(1)}% used/held).`;

        await recordAuditEvent(deps.db, {
          id: `evt-${makeId()}`,
          cloudId: ctx.cloudId,
          actorAccountId: ctx.accountId,
          actorName: ctx.actorName,
          eventType: 'budget.blocked',
          projectKey: resolvedProjectKey,
          issueKey: issue.issueKey,
          summary: blockMessage,
          metadata: {
            budgetId: blocker.budget.id,
            scope: blocker.budget.scope,
            scopeKey: blocker.budget.scopeKey,
            period: blocker.period,
            limitUsd: blocker.budget.limitUsd,
            periodSpendUsd: blocker.periodSpendUsd,
            activeHoldsUsd: blocker.activeHoldsUsd,
            availableUsd: blocker.availableUsd,
            utilizationPct: blocker.utilizationPct,
            agent: input.agent,
            backingModel: input.backingModel,
            executionMode: input.executionMode,
          },
          createdAt,
        });

        return {
          blocked: true as const,
          error: blockMessage,
          blockingBudget: blocker,
          applicableBudgets,
          warnings: warningBudgets,
        };
      }

      for (const warn of warningBudgets) {
        const scopeLabel = formatBudgetScopeLabel(warn.budget.scope);
        await recordAuditEvent(deps.db, {
          id: `evt-${makeId()}`,
          cloudId: ctx.cloudId,
          actorAccountId: ctx.accountId,
          actorName: ctx.actorName,
          eventType: 'budget.warning',
          projectKey: resolvedProjectKey,
          issueKey: issue.issueKey,
          summary: `Soft warning threshold reached for ${scopeLabel} Budget '${warn.budget.label}': ${warn.utilizationPct.toFixed(1)}% of $${warn.budget.limitUsd.toFixed(2)} (${warn.budget.warningThresholdPct}% threshold)`,
          metadata: {
            budgetId: warn.budget.id,
            scope: warn.budget.scope,
            scopeKey: warn.budget.scopeKey,
            period: warn.period,
            limitUsd: warn.budget.limitUsd,
            periodSpendUsd: warn.periodSpendUsd,
            activeHoldsUsd: warn.activeHoldsUsd,
            availableUsd: warn.availableUsd,
            utilizationPct: warn.utilizationPct,
            warningThresholdPct: warn.budget.warningThresholdPct,
            agent: input.agent,
            executionMode: input.executionMode,
          },
          createdAt,
        });
      }

      effectiveCeilingUsd = evalResult.effectiveCeilingUsd;
      reservedUsd = computeHoldUsd(effectiveCeilingUsd);
    }

    await deps.db.execute(
      `INSERT INTO agent_runs (id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd, effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        runId,
        ctx.cloudId,
        ctx.accountId,
        ctx.actorName,
        resolvedProjectKey,
        issue.issueKey,
        input.agent,
        input.backingModel,
        input.deliverableStyle,
        instructions,
        input.executionMode,
        'RUNNING',
        null,
        reservedUsd,
        effectiveCeilingUsd,
        null,
        null,
        0,
        expiresAt,
        createdAt,
        null,
      ]
    );

    return {
      blocked: false as const,
      reservedUsd,
      effectiveCeilingUsd,
      applicableBudgets,
      warnings: warningBudgets,
    };
  });

  if (reservation.blocked) {
    return {
      ok: false,
      run: null,
      spendEntry: null,
      error: reservation.error,
      errorCode: 'BUDGET_BLOCKED',
      blockingBudget: reservation.blockingBudget,
      applicableBudgets: reservation.applicableBudgets,
      warnings: reservation.warnings,
    };
  }

  // Live execution via Forge Remote (ADR-0002) with Direct Gemini fallback when Remote is unreachable.
  if (input.executionMode === 'live') {
    const workspacePath = await lookupWorkspacePath(deps.db, ctx.cloudId, resolvedProjectKey);
    const callbackUrl =
      deps.callbackUrl !== undefined
        ? deps.callbackUrl
        : process.env.CALLBACK_WEBHOOK_URL ?? null;

    let remoteStart: { remoteJobId: string; status: 'RUNNING' } | null = null;
    let remoteErrorMessage: string | null = null;

    if (deps.remoteClient) {
      try {
        remoteStart = await deps.remoteClient.startRun({
          runId,
          cloudId: ctx.cloudId,
          accountId: ctx.accountId,
          actorName: ctx.actorName,
          issue,
          agent: input.agent,
          backingModel: input.backingModel,
          deliverableStyle: input.deliverableStyle,
          instructions,
          executionMode: 'live',
          effectiveCeilingUsd: reservation.effectiveCeilingUsd,
          workspacePath,
          callbackUrl,
        });
      } catch (err) {
        remoteErrorMessage =
          err instanceof Error ? err.message : 'Failed to start live run on Forge Remote.';
      }
    }

    const canFallbackToDirectGemini =
      !remoteStart &&
      Boolean(directGeminiKey) &&
      (!deps.remoteClient ||
        /ERR_CANNOT_FORWARD|unreachable|example\.com|ENOTFOUND|ECONNREFUSED|not configured/i.test(
          remoteErrorMessage ?? ''
        ));

    if (canFallbackToDirectGemini) {
      try {
        const directRunner = deps.geminiDirectRunner ?? runGeminiDirect;
        const directResult = await directRunner({
          apiKey: directGeminiKey,
          issue,
          agent: input.agent,
          backingModel: input.backingModel,
          deliverableStyle: input.deliverableStyle,
          instructions,
        });

        const completedAt = (deps.now ? deps.now() : new Date()).toISOString();
        const actualSnapshot =
          (await getActivePricingSnapshot(deps.db, directResult.backingModel)) ?? pricingSnapshot;
        const costUsd = actualSnapshot
          ? computeEstimatedCostUsd(
              directResult.inputTokens,
              directResult.outputTokens,
              directResult.cachedTokens,
              actualSnapshot
            )
          : 0;

        const spendEntryId = `spd-${runId}`;
        const spendEntryObj: SpendEntry = {
          id: spendEntryId,
          runId,
          cloudId: ctx.cloudId,
          accountId: ctx.accountId,
          actorName: ctx.actorName,
          projectKey: resolvedProjectKey,
          issueKey: issue.issueKey,
          agent: input.agent,
          backingModel: directResult.backingModel,
          inputTokens: directResult.inputTokens,
          outputTokens: directResult.outputTokens,
          cachedTokens: directResult.cachedTokens,
          costUsd,
          costBasis: 'estimated',
          pricingSnapshotId: actualSnapshot?.id ?? null,
          createdAt: completedAt,
        };
        const runForComment: AgentRun = {
          id: runId,
          cloudId: ctx.cloudId,
          accountId: ctx.accountId,
          actorName: ctx.actorName,
          projectKey: resolvedProjectKey,
          issueKey: issue.issueKey,
          agent: input.agent,
          backingModel: directResult.backingModel,
          deliverableStyle: input.deliverableStyle,
          instructions,
          executionMode: 'live',
          status: 'COMPLETED',
          remoteJobId: null,
          reservedUsd: 0,
          effectiveCeilingUsd: reservation.effectiveCeilingUsd,
          deliverable: directResult.deliverable,
          errorMessage: null,
          jiraCommentPosted: false,
          expiresAt,
          createdAt,
          completedAt,
        };

        let jiraCommentPosted = false;
        try {
          const commentBody = formatJiraComment(runForComment, spendEntryObj);
          await deps.jira.postIssueComment(issue.issueKey, commentBody);
          jiraCommentPosted = true;
        } catch {
          jiraCommentPosted = false;
        }

        await deps.db.execute(
          `UPDATE agent_runs
           SET status = 'COMPLETED', backing_model = ?, reserved_usd = 0, deliverable = ?, error_message = NULL, jira_comment_posted = ?, completed_at = ?
           WHERE id = ? AND cloud_id = ? AND status = 'RUNNING'`,
          [
            directResult.backingModel,
            directResult.deliverable,
            jiraCommentPosted ? 1 : 0,
            completedAt,
            runId,
            ctx.cloudId,
          ]
        );

        await deps.db.execute(
          `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            spendEntryId,
            runId,
            ctx.cloudId,
            ctx.accountId,
            ctx.actorName,
            resolvedProjectKey,
            issue.issueKey,
            input.agent,
            directResult.backingModel,
            directResult.inputTokens,
            directResult.outputTokens,
            directResult.cachedTokens,
            costUsd,
            'estimated',
            actualSnapshot?.id ?? null,
            completedAt,
          ]
        );

        await recordAuditEvent(deps.db, {
          id: `evt-${makeId()}`,
          cloudId: ctx.cloudId,
          actorAccountId: ctx.accountId,
          actorName: ctx.actorName,
          eventType: 'run.completed',
          projectKey: resolvedProjectKey,
          issueKey: issue.issueKey,
          summary: `Completed Live ${input.agent} Agent Run via Direct Gemini (${directResult.backingModel}) on ${issue.issueKey} — $${costUsd.toFixed(6)} [Estimated]`,
          metadata: {
            runId,
            agent: input.agent,
            backingModel: directResult.backingModel,
            executionMode: 'live',
            via: 'direct_gemini',
            costBasis: 'estimated',
            inputTokens: directResult.inputTokens,
            outputTokens: directResult.outputTokens,
            cachedTokens: directResult.cachedTokens,
            costUsd,
            reservedUsdReleased: reservation.reservedUsd,
            jiraCommentPosted,
          },
          createdAt: completedAt,
        });

        const [completedRow, spendRows] = await Promise.all([
          getRunRow(deps.db, ctx.cloudId, runId),
          deps.db.execute<SpendEntryRow>(
            `SELECT id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at
             FROM spend_entries
             WHERE id = ? AND cloud_id = ?`,
            [spendEntryId, ctx.cloudId]
          ),
        ]);

        return {
          ok: true,
          run: completedRow ? mapAgentRunRow(completedRow) : null,
          spendEntry: spendRows.length > 0 ? mapSpendEntryRow(spendRows[0]) : null,
          applicableBudgets: reservation.applicableBudgets,
          warnings: reservation.warnings,
        };
      } catch (directErr) {
        remoteErrorMessage =
          directErr instanceof Error ? directErr.message : 'Direct Gemini execution failed.';
      }
    }

    if (!remoteStart) {
      const failedAt = (deps.now ? deps.now() : new Date()).toISOString();
      const errorMessage = remoteErrorMessage ?? 'Failed to start live run on Forge Remote.';

      await deps.db.execute(
        `UPDATE agent_runs
         SET status = 'FAILED', reserved_usd = 0, error_message = ?, completed_at = ?
         WHERE id = ? AND cloud_id = ? AND status = 'RUNNING'`,
        [errorMessage, failedAt, runId, ctx.cloudId]
      );

      await recordAuditEvent(deps.db, {
        id: `evt-${makeId()}`,
        cloudId: ctx.cloudId,
        actorAccountId: ctx.accountId,
        actorName: ctx.actorName,
        eventType: 'run.failed',
        projectKey: resolvedProjectKey,
        issueKey: issue.issueKey,
        summary: `Failed to launch Live ${input.agent} Agent Run on ${issue.issueKey}: ${errorMessage}`,
        metadata: {
          runId,
          agent: input.agent,
          backingModel: input.backingModel,
          executionMode: 'live',
          errorMessage,
          reservedUsdReleased: reservation.reservedUsd,
        },
        createdAt: failedAt,
      });

      const failedRow = await getRunRow(deps.db, ctx.cloudId, runId);
      return {
        ok: false,
        run: failedRow ? mapAgentRunRow(failedRow) : null,
        spendEntry: null,
        error: errorMessage,
        errorCode: 'REMOTE_ERROR',
        applicableBudgets: reservation.applicableBudgets,
        warnings: reservation.warnings,
      };
    }

    await deps.db.execute(
      `UPDATE agent_runs SET remote_job_id = ? WHERE id = ? AND cloud_id = ?`,
      [remoteStart.remoteJobId, runId, ctx.cloudId]
    );

    await recordAuditEvent(deps.db, {
      id: `evt-${makeId()}`,
      cloudId: ctx.cloudId,
      actorAccountId: ctx.accountId,
      actorName: ctx.actorName,
      eventType: 'run.started',
      projectKey: resolvedProjectKey,
      issueKey: issue.issueKey,
      summary: `Started Live ${input.agent} Agent Run on ${issue.issueKey} (${input.backingModel})`,
      metadata: {
        runId,
        remoteJobId: remoteStart.remoteJobId,
        agent: input.agent,
        backingModel: input.backingModel,
        deliverableStyle: input.deliverableStyle,
        executionMode: 'live',
        reservedUsd: reservation.reservedUsd,
        effectiveCeilingUsd: reservation.effectiveCeilingUsd,
      },
      createdAt,
    });

    const row = await getRunRow(deps.db, ctx.cloudId, runId);
    return {
      ok: true,
      run: row ? mapAgentRunRow(row) : null,
      spendEntry: null,
      applicableBudgets: reservation.applicableBudgets,
      warnings: reservation.warnings,
    };
  }

  // Simulated execution runs synchronously end-to-end and isolates spend under cost_basis = 'simulated'.
  await recordAuditEvent(deps.db, {
    id: `evt-${makeId()}`,
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'run.started',
    projectKey: resolvedProjectKey,
    issueKey: issue.issueKey,
    summary: `Started Simulated ${input.agent} Agent Run on ${issue.issueKey} (${input.backingModel})`,
    metadata: {
      runId,
      agent: input.agent,
      backingModel: input.backingModel,
      deliverableStyle: input.deliverableStyle,
      executionMode: input.executionMode,
      reservedUsd: reservation.reservedUsd,
      effectiveCeilingUsd: reservation.effectiveCeilingUsd,
    },
    createdAt,
  });

  const simResult = runSimulatedAgent({
    issue,
    agent: input.agent,
    backingModel: input.backingModel,
    deliverableStyle: input.deliverableStyle,
    instructions,
    pricingSnapshot: pricingSnapshot!,
  });

  const completedAt = (deps.now ? deps.now() : new Date()).toISOString();

  await deps.db.execute(
    `UPDATE agent_runs
     SET status = ?, deliverable = ?, reserved_usd = 0, completed_at = ?
     WHERE id = ? AND cloud_id = ? AND status = 'RUNNING'`,
    ['COMPLETED', simResult.deliverable, completedAt, runId, ctx.cloudId]
  );

  const updatedRow = await getRunRow(deps.db, ctx.cloudId, runId);
  if (!updatedRow || updatedRow.status !== 'COMPLETED') {
    return {
      ok: false,
      run: updatedRow ? mapAgentRunRow(updatedRow) : null,
      spendEntry: null,
      error: `Agent Run '${runId}' could not transition from RUNNING to COMPLETED.`,
    };
  }

  let run = mapAgentRunRow(updatedRow);
  const spendEntryId = `spd-${makeId()}`;

  await deps.db.execute(
    `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      spendEntryId,
      run.id,
      run.cloudId,
      run.accountId,
      run.actorName,
      run.projectKey,
      run.issueKey,
      simResult.agent,
      simResult.backingModel,
      simResult.inputTokens,
      simResult.outputTokens,
      simResult.cachedTokens,
      simResult.costUsd,
      'simulated',
      simResult.pricingSnapshotId,
      completedAt,
    ]
  );

  const spendEntry: SpendEntry = {
    id: spendEntryId,
    runId: run.id,
    cloudId: run.cloudId,
    accountId: run.accountId,
    actorName: run.actorName,
    projectKey: run.projectKey,
    issueKey: run.issueKey,
    agent: simResult.agent,
    backingModel: simResult.backingModel,
    inputTokens: simResult.inputTokens,
    outputTokens: simResult.outputTokens,
    cachedTokens: simResult.cachedTokens,
    costUsd: simResult.costUsd,
    costBasis: 'simulated',
    pricingSnapshotId: simResult.pricingSnapshotId,
    createdAt: completedAt,
  };

  await recordAuditEvent(deps.db, {
    id: `evt-${makeId()}`,
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'run.completed',
    projectKey: run.projectKey,
    issueKey: run.issueKey,
    summary: `Completed Simulated ${run.agent} Agent Run on ${run.issueKey} — $${spendEntry.costUsd.toFixed(6)}`,
    metadata: {
      runId: run.id,
      spendEntryId: spendEntry.id,
      agent: spendEntry.agent,
      backingModel: spendEntry.backingModel,
      inputTokens: spendEntry.inputTokens,
      outputTokens: spendEntry.outputTokens,
      cachedTokens: spendEntry.cachedTokens,
      costUsd: spendEntry.costUsd,
      costBasis: spendEntry.costBasis,
    },
    createdAt: completedAt,
  });

  try {
    const commentBody = formatJiraComment(run, spendEntry);
    await deps.jira.postIssueComment(run.issueKey, commentBody);
    await deps.db.execute(
      `UPDATE agent_runs SET jira_comment_posted = 1 WHERE id = ? AND cloud_id = ?`,
      [run.id, run.cloudId]
    );
    run = { ...run, jiraCommentPosted: true };
  } catch {
    run = { ...run, jiraCommentPosted: false };
  }

  return {
    ok: true,
    run,
    spendEntry,
    applicableBudgets: reservation.applicableBudgets,
    warnings: reservation.warnings,
  };
}

/**
 * Strictly idempotent reconciliation of a terminal Forge Remote Agent Run result.
 * Safe to invoke concurrently from both signed HMAC callbacks and UI status polling (ADR-0002).
 */
export async function finalizeAgentRunFromRemote(
  deps: AppDependencies,
  payload: RemoteRunCallbackPayload
): Promise<FinalizeRemoteRunResult> {
  await ensureSchema(deps.db);

  if (!payload?.runId || !payload?.cloudId) {
    return {
      ok: false,
      alreadyFinalized: false,
      run: null,
      spendEntry: null,
      error: 'Callback payload missing runId or cloudId.',
    };
  }

  return withLock(deps.db, `finalize:${payload.cloudId}:${payload.runId}`, async () => {
    const existingRow = await getRunRow(deps.db, payload.cloudId, payload.runId);
    if (!existingRow) {
      return {
        ok: false,
        alreadyFinalized: false,
        run: null,
        spendEntry: null,
        error: `Agent Run '${payload.runId}' not found for cloudId '${payload.cloudId}'.`,
      };
    }

    if (existingRow.status !== 'RUNNING') {
      const existingSpend = await getSpendEntryByRunId(deps.db, payload.cloudId, payload.runId);
      return {
        ok: true,
        alreadyFinalized: true,
        run: mapAgentRunRow(existingRow),
        spendEntry: existingSpend,
      };
    }

    const makeId = deps.idFactory ?? (() => randomUUID());
    const completedAt =
      payload.completedAt || (deps.now ? deps.now() : new Date()).toISOString();
    const errorMessage =
      payload.status === 'CAPPED'
        ? payload.errorMessage ||
          'Agent Run reached its Effective Ceiling budget cap and was stopped.'
        : payload.status === 'FAILED'
          ? payload.errorMessage || 'Agent Run failed on Forge Remote.'
          : payload.errorMessage ?? null;

    await deps.db.execute(
      `UPDATE agent_runs
       SET status = ?, deliverable = ?, error_message = ?, reserved_usd = 0, completed_at = ?, remote_job_id = ?
       WHERE id = ? AND cloud_id = ? AND status = 'RUNNING'`,
      [
        payload.status,
        payload.deliverable ?? null,
        errorMessage,
        completedAt,
        payload.remoteJobId || existingRow.remote_job_id,
        payload.runId,
        payload.cloudId,
      ]
    );

    const updatedRow = await getRunRow(deps.db, payload.cloudId, payload.runId);
    if (!updatedRow || updatedRow.status !== payload.status) {
      const existingSpend = await getSpendEntryByRunId(deps.db, payload.cloudId, payload.runId);
      return {
        ok: true,
        alreadyFinalized: true,
        run: updatedRow ? mapAgentRunRow(updatedRow) : null,
        spendEntry: existingSpend,
      };
    }

    let run = mapAgentRunRow(updatedRow);
    const usage = payload.usage ?? {
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      costUsd: null,
      costBasis: 'estimated' as CostBasis,
      backingModel: run.backingModel,
    };

    const inputTokens = Math.max(0, Math.floor(Number(usage.inputTokens) || 0));
    const outputTokens = Math.max(0, Math.floor(Number(usage.outputTokens) || 0));
    const cachedTokens = Math.max(0, Math.floor(Number(usage.cachedTokens) || 0));
    const hasTokens = inputTokens + outputTokens + cachedTokens > 0;
    const hasExplicitCost =
      usage.costUsd !== null &&
      usage.costUsd !== undefined &&
      Number.isFinite(Number(usage.costUsd));
    const backingModel = usage.backingModel?.trim() || run.backingModel;

    const shouldRecordSpend =
      payload.status === 'COMPLETED' ||
      hasTokens ||
      (hasExplicitCost && Number(usage.costUsd) > 0);

    let spendEntry: SpendEntry | null = await getSpendEntryByRunId(
      deps.db,
      run.cloudId,
      run.id
    );

    if (shouldRecordSpend && !spendEntry) {
      let costUsd = 0;
      let costBasis: CostBasis = usage.costBasis || 'estimated';
      let pricingSnapshotId: string | null = null;

      if (costBasis === 'actual' && hasExplicitCost) {
        costUsd = roundUsd(Math.max(0, Number(usage.costUsd)));
      } else {
        const snapshot =
          (await getActivePricingSnapshot(deps.db, backingModel)) ??
          (await getActivePricingSnapshot(deps.db, run.backingModel));
        if (hasExplicitCost && costBasis !== 'estimated') {
          costUsd = roundUsd(Math.max(0, Number(usage.costUsd)));
        } else if (hasExplicitCost && Number(usage.costUsd) >= 0) {
          costUsd = roundUsd(Number(usage.costUsd));
          pricingSnapshotId = snapshot?.id ?? null;
        } else if (snapshot) {
          costUsd = computeEstimatedCostUsd(inputTokens, outputTokens, cachedTokens, snapshot);
          pricingSnapshotId = snapshot.id;
        } else {
          costUsd = 0;
        }
        if (costBasis !== 'simulated') {
          costBasis = 'estimated';
        }
      }

      const spendEntryId = `spd-${run.id}`;
      await deps.db.execute(
        `INSERT IGNORE INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          spendEntryId,
          run.id,
          run.cloudId,
          run.accountId,
          run.actorName,
          run.projectKey,
          run.issueKey,
          run.agent,
          backingModel,
          inputTokens,
          outputTokens,
          cachedTokens,
          costUsd,
          costBasis,
          pricingSnapshotId,
          completedAt,
        ]
      );

      spendEntry = await getSpendEntryByRunId(deps.db, run.cloudId, run.id);
    }

    const eventType =
      payload.status === 'COMPLETED'
        ? 'run.completed'
        : payload.status === 'CAPPED'
          ? 'run.capped'
          : 'run.failed';

    const summary =
      payload.status === 'COMPLETED'
        ? `Completed Live ${run.agent} Agent Run on ${run.issueKey} — $${(spendEntry?.costUsd ?? 0).toFixed(6)} (${spendEntry?.costBasis ?? 'estimated'})`
        : payload.status === 'CAPPED'
          ? `Capped Live ${run.agent} Agent Run on ${run.issueKey} at Effective Ceiling${spendEntry ? ` — $${spendEntry.costUsd.toFixed(6)} partial` : ''}`
          : `Failed Live ${run.agent} Agent Run on ${run.issueKey}: ${errorMessage}`;

    await recordAuditEvent(deps.db, {
      id: `evt-${makeId()}`,
      cloudId: run.cloudId,
      actorAccountId: run.accountId,
      actorName: run.actorName,
      eventType,
      projectKey: run.projectKey,
      issueKey: run.issueKey,
      summary,
      metadata: {
        runId: run.id,
        remoteJobId: run.remoteJobId,
        spendEntryId: spendEntry?.id ?? null,
        agent: run.agent,
        backingModel,
        inputTokens,
        outputTokens,
        cachedTokens,
        costUsd: spendEntry?.costUsd ?? 0,
        costBasis: spendEntry?.costBasis ?? usage.costBasis,
        reservedUsdReleased: Number(existingRow.reserved_usd ?? 0),
        errorMessage,
      },
      createdAt: completedAt,
    });

    if (payload.status === 'COMPLETED' && spendEntry && !run.jiraCommentPosted) {
      try {
        const commentBody = formatJiraComment(run, spendEntry);
        await deps.jira.postIssueComment(run.issueKey, commentBody);
        await deps.db.execute(
          `UPDATE agent_runs SET jira_comment_posted = 1 WHERE id = ? AND cloud_id = ?`,
          [run.id, run.cloudId]
        );
        run = { ...run, jiraCommentPosted: true };
      } catch {
        run = { ...run, jiraCommentPosted: false };
      }
    }

    return {
      ok: true,
      alreadyFinalized: false,
      run,
      spendEntry,
    };
  });
}

/**
 * Fetches the latest status of an Agent Run and its associated Spend Entry (if present).
 * Expires stale holds and polls Forge Remote for active live runs to reconcile idempotently.
 */
export async function getAgentRunStatus(
  deps: AppDependencies,
  ctx: ResolverContext,
  runId: string
): Promise<{ run: AgentRun; spendEntry: SpendEntry | null } | null> {
  await ensureSchema(deps.db);
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();

  await expireStaleRuns(deps.db, ctx.cloudId, nowIso);

  let runRow = await getRunRow(deps.db, ctx.cloudId, runId);
  if (!runRow) {
    return null;
  }

  if (runRow.status === 'RUNNING' && runRow.remote_job_id && deps.remoteClient) {
    try {
      const remoteStatus = await deps.remoteClient.getJobStatus(runRow.remote_job_id);
      if (
        remoteStatus.status === 'COMPLETED' ||
        remoteStatus.status === 'FAILED' ||
        remoteStatus.status === 'CAPPED'
      ) {
        const finalized = await finalizeAgentRunFromRemote(deps, {
          runId: runRow.id,
          remoteJobId: remoteStatus.remoteJobId,
          cloudId: ctx.cloudId,
          status: remoteStatus.status,
          deliverable: remoteStatus.deliverable,
          errorMessage: remoteStatus.errorMessage,
          usage: remoteStatus.usage ?? {
            inputTokens: 0,
            outputTokens: 0,
            cachedTokens: 0,
            costUsd: null,
            costBasis: 'estimated',
            backingModel: runRow.backing_model,
          },
          completedAt: remoteStatus.completedAt ?? nowIso,
        });
        if (finalized.run) {
          return {
            run: finalized.run,
            spendEntry: finalized.spendEntry,
          };
        }
      }
    } catch {
      // Keep returning current RUNNING state on transient poll error.
    }
    runRow = await getRunRow(deps.db, ctx.cloudId, runId);
    if (!runRow) return null;
  }

  const spendEntry = await getSpendEntryByRunId(deps.db, ctx.cloudId, runId);
  return {
    run: mapAgentRunRow(runRow),
    spendEntry,
  };
}
