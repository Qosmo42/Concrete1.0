import { ensureSchema } from '../db/migrations';
import type { SqlExecutor } from '../db/sqlClient';
import type {
  AgentType,
  AuditEventType,
  CostBasis,
  DeliverableStyle,
  ExecutionMode,
} from '../shared/types';
import { recordAuditEvent } from './auditService';
import { roundUsd } from './budgetService';

export interface DemoDataActorContext {
  cloudId: string;
  accountId: string;
  actorName: string;
}

export interface DemoDataResult {
  runsSeeded: number;
  activeRunsSeeded: number;
  spendEntriesSeeded: number;
  budgetsSeeded: number;
  auditEventsSeeded: number;
}

interface DemoCompletedSpec {
  key: string;
  daysAgo: number;
  hoursOffset: number;
  employee: 'self' | 'priya' | 'marcus' | 'elena' | 'devon';
  projectKey: 'KAN' | 'PLAT';
  issueKey: string;
  agent: AgentType;
  backingModel: string;
  pricingSnapshotId: string;
  deliverableStyle: DeliverableStyle;
  executionMode: ExecutionMode;
  costBasis: CostBasis;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
  deliverableTitle: string;
}

const DEMO_EMPLOYEES = {
  priya: { accountId: 'acc-demo-priya', name: 'Priya Sharma' },
  marcus: { accountId: 'acc-demo-marcus', name: 'Marcus Chen' },
  elena: { accountId: 'acc-demo-elena', name: 'Elena Rodriguez' },
  devon: { accountId: 'acc-demo-devon', name: 'Devon Brooks' },
} as const;

const COMPLETED_RUN_SPECS: readonly DemoCompletedSpec[] = [
  // Actual (8 runs — LiteLLM Gateway confirmed)
  {
    key: 'c01',
    daysAgo: 12,
    hoursOffset: 10,
    employee: 'marcus',
    projectKey: 'PLAT',
    issueKey: 'PLAT-101',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    pricingSnapshotId: 'ps-claude-sonnet-4-20250514-v1',
    deliverableStyle: 'plan',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 184000,
    outputTokens: 32500,
    cachedTokens: 420000,
    costUsd: 1.1655,
    deliverableTitle: 'SSO SAML token refresh architecture plan',
  },
  {
    key: 'c02',
    daysAgo: 11,
    hoursOffset: 14,
    employee: 'priya',
    projectKey: 'KAN',
    issueKey: 'KAN-3',
    agent: 'codex',
    backingModel: 'gpt-4.1',
    pricingSnapshotId: 'ps-gpt-4-1-v1',
    deliverableStyle: 'diff',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 145000,
    outputTokens: 48000,
    cachedTokens: 310000,
    costUsd: 0.829,
    deliverableTitle: 'Task list filter & debounced search patch',
  },
  {
    key: 'c03',
    daysAgo: 10,
    hoursOffset: 9,
    employee: 'elena',
    projectKey: 'PLAT',
    issueKey: 'PLAT-102',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    pricingSnapshotId: 'ps-claude-sonnet-4-20250514-v1',
    deliverableStyle: 'diff',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 210000,
    outputTokens: 54000,
    cachedTokens: 520000,
    costUsd: 1.596,
    deliverableTitle: 'Webhook exponential backoff & dead-letter queue diff',
  },
  {
    key: 'c04',
    daysAgo: 9,
    hoursOffset: 16,
    employee: 'self',
    projectKey: 'KAN',
    issueKey: 'KAN-5',
    agent: 'codex',
    backingModel: 'gemini/gemini-3.5-flash',
    pricingSnapshotId: 'ps-gemini-3-5-flash-v1',
    deliverableStyle: 'plan',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 96000,
    outputTokens: 28000,
    cachedTokens: 215000,
    costUsd: 0.1149,
    deliverableTitle: 'Due date timezone & priority badge rollout plan',
  },
  {
    key: 'c05',
    daysAgo: 7,
    hoursOffset: 11,
    employee: 'priya',
    projectKey: 'PLAT',
    issueKey: 'PLAT-102',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    pricingSnapshotId: 'ps-claude-sonnet-4-20250514-v1',
    deliverableStyle: 'review',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 162000,
    outputTokens: 41000,
    cachedTokens: 390000,
    costUsd: 1.218,
    deliverableTitle: 'Idempotency edge-case security review on PLAT-102',
  },
  {
    key: 'c06',
    daysAgo: 6,
    hoursOffset: 15,
    employee: 'marcus',
    projectKey: 'PLAT',
    issueKey: 'PLAT-103',
    agent: 'codex',
    backingModel: 'gpt-4.1',
    pricingSnapshotId: 'ps-gpt-4-1-v1',
    deliverableStyle: 'diff',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 198000,
    outputTokens: 61000,
    cachedTokens: 480000,
    costUsd: 1.124,
    deliverableTitle: 'OpenTelemetry tracing middleware patch',
  },
  {
    key: 'c07',
    daysAgo: 4,
    hoursOffset: 13,
    employee: 'devon',
    projectKey: 'KAN',
    issueKey: 'KAN-6',
    agent: 'claude',
    backingModel: 'gemini/gemini-3.5-flash-lite',
    pricingSnapshotId: 'ps-gemini-3-5-flash-lite-v1',
    deliverableStyle: 'diff',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 128000,
    outputTokens: 39000,
    cachedTokens: 290000,
    costUsd: 0.0357,
    deliverableTitle: 'Automated integration tests for task completion',
  },
  {
    key: 'c08',
    daysAgo: 2,
    hoursOffset: 10,
    employee: 'priya',
    projectKey: 'KAN',
    issueKey: 'KAN-7',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    pricingSnapshotId: 'ps-claude-sonnet-4-20250514-v1',
    deliverableStyle: 'diff',
    executionMode: 'live',
    costBasis: 'actual',
    inputTokens: 175000,
    outputTokens: 44000,
    cachedTokens: 360000,
    costUsd: 1.293,
    deliverableTitle: 'Drag-and-drop task reordering state reducer',
  },

  // Estimated (4 runs — Direct SDK / Direct Gemini)
  {
    key: 'c09',
    daysAgo: 8,
    hoursOffset: 12,
    employee: 'self',
    projectKey: 'KAN',
    issueKey: 'KAN-4',
    agent: 'claude',
    backingModel: 'gemini/gemini-3.5-flash',
    pricingSnapshotId: 'ps-gemini-3-5-flash-v1',
    deliverableStyle: 'review',
    executionMode: 'live',
    costBasis: 'estimated',
    inputTokens: 112000,
    outputTokens: 34000,
    cachedTokens: 190000,
    costUsd: 0.1329,
    deliverableTitle: 'REST CRUD validation & error contract review',
  },
  {
    key: 'c10',
    daysAgo: 5,
    hoursOffset: 17,
    employee: 'elena',
    projectKey: 'KAN',
    issueKey: 'KAN-9',
    agent: 'codex',
    backingModel: 'gemini/gemini-3.5-flash',
    pricingSnapshotId: 'ps-gemini-3-5-flash-v1',
    deliverableStyle: 'plan',
    executionMode: 'live',
    costBasis: 'estimated',
    inputTokens: 134000,
    outputTokens: 41000,
    cachedTokens: 245000,
    costUsd: 0.1611,
    deliverableTitle: 'Recurring task RRULE & weekly schedule picker plan',
  },
  {
    key: 'c11',
    daysAgo: 3,
    hoursOffset: 9,
    employee: 'devon',
    projectKey: 'PLAT',
    issueKey: 'PLAT-104',
    agent: 'claude',
    backingModel: 'gemini/gemini-3.5-flash-lite',
    pricingSnapshotId: 'ps-gemini-3-5-flash-lite-v1',
    deliverableStyle: 'review',
    executionMode: 'live',
    costBasis: 'estimated',
    inputTokens: 89000,
    outputTokens: 22000,
    cachedTokens: 160000,
    costUsd: 0.0217,
    deliverableTitle: 'Audit export CSV streaming memory review',
  },
  {
    key: 'c12',
    daysAgo: 1,
    hoursOffset: 14,
    employee: 'marcus',
    projectKey: 'KAN',
    issueKey: 'KAN-10',
    agent: 'codex',
    backingModel: 'gpt-4.1',
    pricingSnapshotId: 'ps-gpt-4-1-v1',
    deliverableStyle: 'diff',
    executionMode: 'live',
    costBasis: 'estimated',
    inputTokens: 118000,
    outputTokens: 31000,
    cachedTokens: 220000,
    costUsd: 0.594,
    deliverableTitle: 'Dark mode CSS tokens & shortcut bindings patch',
  },

  // Simulated (4 runs — isolated behind Include Simulated toggle)
  {
    key: 'c13',
    daysAgo: 6,
    hoursOffset: 8,
    employee: 'priya',
    projectKey: 'KAN',
    issueKey: 'KAN-8',
    agent: 'claude',
    backingModel: 'gemini/gemini-3.5-flash',
    pricingSnapshotId: 'ps-gemini-3-5-flash-v1',
    deliverableStyle: 'plan',
    executionMode: 'simulated',
    costBasis: 'simulated',
    inputTokens: 64000,
    outputTokens: 18000,
    cachedTokens: 92000,
    costUsd: 0.0711,
    deliverableTitle: 'Simulated offline sync conflict-resolution plan',
  },
  {
    key: 'c14',
    daysAgo: 4,
    hoursOffset: 16,
    employee: 'devon',
    projectKey: 'KAN',
    issueKey: 'KAN-9',
    agent: 'codex',
    backingModel: 'gpt-4.1',
    pricingSnapshotId: 'ps-gpt-4-1-v1',
    deliverableStyle: 'diff',
    executionMode: 'simulated',
    costBasis: 'simulated',
    inputTokens: 82000,
    outputTokens: 24000,
    cachedTokens: 140000,
    costUsd: 0.426,
    deliverableTitle: 'Simulated weekly recurrence helper dry-run',
  },
  {
    key: 'c15',
    daysAgo: 2,
    hoursOffset: 15,
    employee: 'elena',
    projectKey: 'PLAT',
    issueKey: 'PLAT-101',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    pricingSnapshotId: 'ps-claude-sonnet-4-20250514-v1',
    deliverableStyle: 'review',
    executionMode: 'simulated',
    costBasis: 'simulated',
    inputTokens: 58000,
    outputTokens: 15000,
    cachedTokens: 80000,
    costUsd: 0.423,
    deliverableTitle: 'Simulated SAML metadata rotation review',
  },
  {
    key: 'c16',
    daysAgo: 1,
    hoursOffset: 11,
    employee: 'self',
    projectKey: 'PLAT',
    issueKey: 'PLAT-103',
    agent: 'codex',
    backingModel: 'gemini/gemini-3.5-flash-lite',
    pricingSnapshotId: 'ps-gemini-3-5-flash-lite-v1',
    deliverableStyle: 'plan',
    executionMode: 'simulated',
    costBasis: 'simulated',
    inputTokens: 74000,
    outputTokens: 21000,
    cachedTokens: 110000,
    costUsd: 0.0186,
    deliverableTitle: 'Simulated trace sampling strategy dry-run',
  },
];

function resolveEmployee(
  slot: DemoCompletedSpec['employee'],
  ctx: DemoDataActorContext
): { accountId: string; name: string } {
  if (slot === 'self') {
    return {
      accountId: ctx.accountId,
      name: ctx.actorName || ctx.accountId,
    };
  }
  return DEMO_EMPLOYEES[slot];
}

function isoDaysAgo(baseDate: Date, daysAgo: number, hoursOffset: number): string {
  const startOfMonth = Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), 1, 8, 0, 0, 0);
  const candidate = baseDate.getTime() - daysAgo * 86_400_000;
  const dt = new Date(candidate);
  dt.setUTCHours(hoursOffset, 15, 0, 0);
  // Keep every demo timestamp inside the current UTC calendar month when possible
  // so monthly Budget utilization matches the visible 30d dashboard spend.
  if (dt.getTime() > baseDate.getTime()) {
    return new Date(baseDate.getTime() - 15 * 60_000).toISOString();
  }
  if (dt.getTime() < startOfMonth && daysAgo <= 12) {
    const spreadMs = Math.max(1, baseDate.getTime() - startOfMonth);
    const clamped = startOfMonth + Math.floor(((12 - daysAgo) / 13) * spreadMs);
    return new Date(clamped).toISOString();
  }
  return dt.toISOString();
}

/**
 * Deletes only demo-prefixed records (`run-demo-%`, `spd-demo-%`, `bdg-demo-%`, `evt-demo-%`)
 * for the given tenant, leaving all real user data untouched.
 */
export async function clearDemoData(
  db: SqlExecutor,
  ctx: DemoDataActorContext
): Promise<void> {
  await ensureSchema(db);
  await db.execute(
    `DELETE FROM spend_entries WHERE cloud_id = ? AND id LIKE 'spd-demo-%'`,
    [ctx.cloudId]
  );
  await db.execute(
    `DELETE FROM agent_runs WHERE cloud_id = ? AND id LIKE 'run-demo-%'`,
    [ctx.cloudId]
  );
  await db.execute(
    `DELETE FROM budgets WHERE cloud_id = ? AND id LIKE 'bdg-demo-%'`,
    [ctx.cloudId]
  );
  await db.execute(
    `DELETE FROM audit_events WHERE cloud_id = ? AND id LIKE 'evt-demo-%'`,
    [ctx.cloudId]
  );
}

/**
 * Idempotently seeds a rich, realistic team demo dataset across 5 employees, 2 projects
 * (`KAN` + `PLAT`), 12 tasks, Actual/Estimated/Simulated runs, 2 active `RUNNING` jobs,
 * 2 active Budget Alerts (1 Warning ~90%, 1 Exhausted 100%), and Audit Events.
 */
export async function seedDemoData(
  db: SqlExecutor,
  ctx: DemoDataActorContext,
  options: { now?: () => Date } = {}
): Promise<DemoDataResult> {
  await ensureSchema(db);
  await clearDemoData(db, ctx);

  const nowDate = options.now ? options.now() : new Date();
  const nowIso = nowDate.toISOString();
  const activeExpiresIso = new Date(nowDate.getTime() + 12 * 3_600_000).toISOString();
  const currentMonthStartIso = new Date(
    Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), 1, 0, 0, 0, 0)
  ).toISOString();

  let priyaMonthRealSpend = 0;
  let plat102RealSpend = 0;

  for (const spec of COMPLETED_RUN_SPECS) {
    const emp = resolveEmployee(spec.employee, ctx);
    const createdAt = isoDaysAgo(nowDate, spec.daysAgo, spec.hoursOffset);
    const completedAt = new Date(new Date(createdAt).getTime() + 45_000).toISOString();
    const runId = `run-demo-${spec.key}`;
    const spendId = `spd-demo-${spec.key}`;

    if (spec.costBasis !== 'simulated') {
      if (spec.employee === 'priya' && createdAt >= currentMonthStartIso) {
        priyaMonthRealSpend += spec.costUsd;
      }
      if (spec.issueKey === 'PLAT-102') {
        plat102RealSpend += spec.costUsd;
      }
    }

    const deliverable = `## ${spec.deliverableTitle}\n\nPrepared by **${spec.agent === 'claude' ? 'Claude' : 'Codex'}** using \`${spec.backingModel}\` (${spec.costBasis}).`;

    await db.execute(
      `INSERT INTO agent_runs (id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd, effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        runId,
        ctx.cloudId,
        emp.accountId,
        emp.name,
        spec.projectKey,
        spec.issueKey,
        spec.agent,
        spec.backingModel,
        spec.deliverableStyle,
        spec.deliverableTitle,
        spec.executionMode,
        'COMPLETED',
        spec.executionMode === 'live' ? `job-demo-${spec.key}` : null,
        0,
        null,
        deliverable,
        null,
        1,
        completedAt,
        createdAt,
        completedAt,
      ]
    );

    await db.execute(
      `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        spendId,
        runId,
        ctx.cloudId,
        emp.accountId,
        emp.name,
        spec.projectKey,
        spec.issueKey,
        spec.agent,
        spec.backingModel,
        spec.inputTokens,
        spec.outputTokens,
        spec.cachedTokens,
        spec.costUsd,
        spec.costBasis,
        spec.pricingSnapshotId,
        completedAt,
      ]
    );
  }

  // 2 Active Agent Runs (12-hour expiry so they stay live during a demo session)
  const activeRuns = [
    {
      id: 'run-demo-active-1',
      accountId: DEMO_EMPLOYEES.priya.accountId,
      actorName: DEMO_EMPLOYEES.priya.name,
      projectKey: 'KAN',
      issueKey: 'KAN-8',
      agent: 'claude',
      backingModel: 'gemini/gemini-3.5-flash',
      deliverableStyle: 'diff',
      instructions: 'Implement offline queue & localStorage retry cache',
      remoteJobId: 'job-demo-active-1',
      reservedUsd: 0.25,
      effectiveCeilingUsd: 1.45,
      createdAt: new Date(nowDate.getTime() - 4 * 60_000).toISOString(),
    },
    {
      id: 'run-demo-active-2',
      accountId: DEMO_EMPLOYEES.marcus.accountId,
      actorName: DEMO_EMPLOYEES.marcus.name,
      projectKey: 'PLAT',
      issueKey: 'PLAT-104',
      agent: 'codex',
      backingModel: 'gpt-4.1',
      deliverableStyle: 'plan',
      instructions: 'Design streaming CSV export with constant memory usage',
      remoteJobId: 'job-demo-active-2',
      reservedUsd: 0.25,
      effectiveCeilingUsd: 8.0,
      createdAt: new Date(nowDate.getTime() - 2 * 60_000).toISOString(),
    },
  ];

  for (const active of activeRuns) {
    await db.execute(
      `INSERT INTO agent_runs (id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd, effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        active.id,
        ctx.cloudId,
        active.accountId,
        active.actorName,
        active.projectKey,
        active.issueKey,
        active.agent,
        active.backingModel,
        active.deliverableStyle,
        active.instructions,
        'live',
        'RUNNING',
        active.remoteJobId,
        active.reservedUsd,
        active.effectiveCeilingUsd,
        null,
        null,
        0,
        activeExpiresIso,
        active.createdAt,
        null,
      ]
    );
  }

  // 6 Budgets -> exactly 2 Active Alerts (Priya ~90% Warning, PLAT-102 100% Exhausted)
  const priyaLimitUsd = roundUsd((priyaMonthRealSpend + 0.25) / 0.9);
  const plat102LimitUsd = roundUsd(Math.max(0.5, plat102RealSpend));

  const demoBudgets = [
    {
      id: 'bdg-demo-emp-priya',
      scope: 'employee',
      scopeKey: DEMO_EMPLOYEES.priya.accountId,
      label: DEMO_EMPLOYEES.priya.name,
      limitUsd: priyaLimitUsd,
      warningThresholdPct: 80,
      hardCap: true,
    },
    {
      id: 'bdg-demo-issue-plat102',
      scope: 'issue',
      scopeKey: 'PLAT-102',
      label: 'PLAT-102 Retry Queue Cap',
      limitUsd: plat102LimitUsd,
      warningThresholdPct: 80,
      hardCap: true,
    },
    {
      id: 'bdg-demo-emp-shivam',
      scope: 'employee',
      scopeKey: ctx.accountId,
      label: ctx.actorName || ctx.accountId,
      limitUsd: 15.0,
      warningThresholdPct: 80,
      hardCap: true,
    },
    {
      id: 'bdg-demo-emp-marcus',
      scope: 'employee',
      scopeKey: DEMO_EMPLOYEES.marcus.accountId,
      label: DEMO_EMPLOYEES.marcus.name,
      limitUsd: 12.0,
      warningThresholdPct: 80,
      hardCap: false,
    },
    {
      id: 'bdg-demo-agent-claude',
      scope: 'agent',
      scopeKey: 'claude',
      label: 'Claude Monthly Pool',
      limitUsd: 40.0,
      warningThresholdPct: 85,
      hardCap: true,
    },
    {
      id: 'bdg-demo-proj-plat',
      scope: 'project',
      scopeKey: 'PLAT',
      label: 'Platform Engineering',
      limitUsd: 30.0,
      warningThresholdPct: 80,
      hardCap: true,
    },
  ];

  for (const b of demoBudgets) {
    await db.execute(
      `INSERT INTO budgets (id, cloud_id, scope, scope_key, label, limit_usd, warning_threshold_pct, hard_cap, is_active, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        b.id,
        ctx.cloudId,
        b.scope,
        b.scopeKey,
        b.label,
        b.limitUsd,
        b.warningThresholdPct,
        b.hardCap ? 1 : 0,
        1,
        ctx.accountId,
        nowIso,
        nowIso,
      ]
    );
  }

  // 6 Audit Events
  const demoAuditEvents: Array<{
    id: string;
    actorAccountId: string;
    actorName: string;
    eventType: AuditEventType;
    projectKey: string;
    issueKey: string | null;
    summary: string;
    minutesAgo: number;
    metadata: Record<string, unknown>;
  }> = [
    {
      id: 'evt-demo-1',
      actorAccountId: ctx.accountId,
      actorName: ctx.actorName || ctx.accountId,
      eventType: 'budget.created',
      projectKey: 'PLAT',
      issueKey: 'PLAT-102',
      summary: `Created hard-cap Jira Issue Budget PLAT-102 Retry Queue Cap ($${plat102LimitUsd.toFixed(2)})`,
      minutesAgo: 180,
      metadata: { budgetId: 'bdg-demo-issue-plat102', scope: 'issue', limitUsd: plat102LimitUsd },
    },
    {
      id: 'evt-demo-2',
      actorAccountId: DEMO_EMPLOYEES.elena.accountId,
      actorName: DEMO_EMPLOYEES.elena.name,
      eventType: 'budget.blocked',
      projectKey: 'PLAT',
      issueKey: 'PLAT-102',
      summary: `Blocked Codex Agent Run on PLAT-102: Jira Issue Budget reached 100.0% ($0.00 available)`,
      minutesAgo: 95,
      metadata: { budgetId: 'bdg-demo-issue-plat102', scope: 'issue', utilizationPct: 100 },
    },
    {
      id: 'evt-demo-3',
      actorAccountId: DEMO_EMPLOYEES.priya.accountId,
      actorName: DEMO_EMPLOYEES.priya.name,
      eventType: 'run.completed',
      projectKey: 'KAN',
      issueKey: 'KAN-7',
      summary: 'Completed Live claude Agent Run on KAN-7 — $1.293000 [Actual]',
      minutesAgo: 60,
      metadata: { runId: 'run-demo-c08', costBasis: 'actual', costUsd: 1.293 },
    },
    {
      id: 'evt-demo-4',
      actorAccountId: DEMO_EMPLOYEES.priya.accountId,
      actorName: DEMO_EMPLOYEES.priya.name,
      eventType: 'budget.warning',
      projectKey: 'KAN',
      issueKey: 'KAN-8',
      summary: `Soft warning threshold reached for Employee Budget Priya Sharma: 90.0% of $${priyaLimitUsd.toFixed(2)}`,
      minutesAgo: 5,
      metadata: { budgetId: 'bdg-demo-emp-priya', scope: 'employee', utilizationPct: 90 },
    },
    {
      id: 'evt-demo-5',
      actorAccountId: DEMO_EMPLOYEES.priya.accountId,
      actorName: DEMO_EMPLOYEES.priya.name,
      eventType: 'run.started',
      projectKey: 'KAN',
      issueKey: 'KAN-8',
      summary: 'Started Live claude Agent Run on KAN-8 (reserved $0.25 Budget Hold)',
      minutesAgo: 4,
      metadata: { runId: 'run-demo-active-1', reservedUsd: 0.25, agent: 'claude' },
    },
    {
      id: 'evt-demo-6',
      actorAccountId: DEMO_EMPLOYEES.marcus.accountId,
      actorName: DEMO_EMPLOYEES.marcus.name,
      eventType: 'run.started',
      projectKey: 'PLAT',
      issueKey: 'PLAT-104',
      summary: 'Started Live codex Agent Run on PLAT-104 (reserved $0.25 Budget Hold)',
      minutesAgo: 2,
      metadata: { runId: 'run-demo-active-2', reservedUsd: 0.25, agent: 'codex' },
    },
  ];

  for (const evt of demoAuditEvents) {
    await recordAuditEvent(db, {
      id: evt.id,
      cloudId: ctx.cloudId,
      actorAccountId: evt.actorAccountId,
      actorName: evt.actorName,
      eventType: evt.eventType,
      projectKey: evt.projectKey,
      issueKey: evt.issueKey,
      summary: evt.summary,
      metadata: evt.metadata,
      createdAt: new Date(nowDate.getTime() - evt.minutesAgo * 60_000).toISOString(),
    });
  }

  return {
    runsSeeded: COMPLETED_RUN_SPECS.length + activeRuns.length,
    activeRunsSeeded: activeRuns.length,
    spendEntriesSeeded: COMPLETED_RUN_SPECS.length,
    budgetsSeeded: demoBudgets.length,
    auditEventsSeeded: demoAuditEvents.length,
  };
}
