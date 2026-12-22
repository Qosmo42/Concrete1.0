/**
 * Canonical shared types for SlopWatcher.
 * Terminology strictly follows GLOSSARY.md.
 */

export type AgentType = 'claude' | 'codex';

export type CostBasis = 'actual' | 'estimated' | 'simulated';

export type RunStatus = 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CAPPED' | 'EXPIRED';

export type BudgetScope = 'issue' | 'employee' | 'agent' | 'project';

export type Role = 'Admin' | 'Manager' | 'Member';

export type DeliverableStyle = 'plan' | 'diff' | 'review';

export type ExecutionMode = 'live' | 'simulated';

export interface JiraIssueContext {
  issueKey: string;
  issueId?: string;
  projectKey: string;
  summary: string;
  description: string;
  comments: Array<{
    id?: string;
    author: string;
    body: string;
    created?: string;
  }>;
  acceptanceCriteria?: string;
}

export interface AgentRun {
  id: string;
  cloudId: string;
  accountId: string;
  actorName: string;
  projectKey: string;
  issueKey: string;
  agent: AgentType;
  backingModel: string;
  deliverableStyle: DeliverableStyle;
  instructions: string;
  executionMode: ExecutionMode;
  status: RunStatus;
  remoteJobId: string | null;
  reservedUsd: number;
  effectiveCeilingUsd: number | null;
  deliverable: string | null;
  errorMessage: string | null;
  jiraCommentPosted: boolean;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
}

export interface SpendEntry {
  id: string;
  runId: string;
  cloudId: string;
  accountId: string;
  actorName: string;
  projectKey: string;
  issueKey: string;
  agent: AgentType;
  backingModel: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
  costBasis: CostBasis;
  pricingSnapshotId: string | null;
  createdAt: string;
}

export interface PricingSnapshot {
  id: string;
  backingModel: string;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedPerMillionUsd: number;
  version: number;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
}

export interface Budget {
  id: string;
  cloudId: string;
  scope: BudgetScope;
  scopeKey: string; // issueKey | accountId | agent | projectKey
  label: string;
  limitUsd: number;
  warningThresholdPct: number; // default 80
  hardCap: boolean;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetStatus {
  budget: Budget;
  period: 'lifetime' | string; // 'lifetime' for issue, 'YYYY-MM' UTC for recurring
  periodSpendUsd: number;
  activeHoldsUsd: number;
  availableUsd: number;
  utilizationPct: number;
  isWarning: boolean;
  isExhausted: boolean;
}

export interface BudgetEvaluationResult {
  allowed: boolean;
  effectiveCeilingUsd: number | null;
  blockingBudget: BudgetStatus | null;
  warningBudgets: BudgetStatus[];
  applicableBudgets: BudgetStatus[];
}

export type AuditEventType =
  | 'run.started'
  | 'run.completed'
  | 'run.failed'
  | 'run.capped'
  | 'run.expired'
  | 'budget.created'
  | 'budget.updated'
  | 'budget.deactivated'
  | 'budget.warning'
  | 'budget.blocked'
  | 'pricing.updated'
  | 'role.override_set'
  | 'role.override_removed'
  | 'settings.updated'
  | 'report.published';

export interface AuditEvent {
  id: string;
  cloudId: string;
  actorAccountId: string;
  actorName: string;
  eventType: AuditEventType;
  projectKey: string | null;
  issueKey: string | null;
  summary: string;
  metadataJson: string;
  createdAt: string;
}

export interface RoleOverride {
  accountId: string;
  displayName?: string;
  role: Role;
  updatedBy: string;
  updatedAt: string;
}

export interface ProjectWorkspaceConfig {
  projectKey: string;
  repoPath: string;
  updatedBy: string;
  updatedAt: string;
}

export interface RemoteRunRequest {
  runId: string;
  cloudId: string;
  accountId: string;
  actorName: string;
  issue: JiraIssueContext;
  agent: AgentType;
  backingModel: string;
  deliverableStyle: DeliverableStyle;
  instructions: string;
  executionMode: ExecutionMode;
  effectiveCeilingUsd: number | null;
  workspacePath?: string | null;
  callbackUrl?: string | null;
}

export interface RemoteRunStartResponse {
  remoteJobId: string;
  status: 'RUNNING';
}

export interface RemoteUsageTelemetry {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number | null;
  costBasis: CostBasis;
  backingModel: string;
}

export interface RemoteRunCallbackPayload {
  runId: string;
  remoteJobId: string;
  cloudId: string;
  status: 'COMPLETED' | 'FAILED' | 'CAPPED';
  deliverable: string | null;
  errorMessage: string | null;
  usage: RemoteUsageTelemetry;
  completedAt: string;
}

export interface RemoteJobStatus {
  remoteJobId: string;
  runId: string;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CAPPED';
  deliverable: string | null;
  errorMessage: string | null;
  usage: RemoteUsageTelemetry | null;
  startedAt: string;
  completedAt: string | null;
}

export interface AnalyticsFilter {
  startDate?: string; // ISO date or YYYY-MM-DD
  endDate?: string;
  projectKey?: string;
  agent?: AgentType;
  backingModel?: string;
  costBasis?: CostBasis;
  status?: RunStatus;
  includeSimulated?: boolean;
}

export interface AnalyticsSummary {
  totalRealSpendUsd: number;
  totalSimulatedSpendUsd: number;
  activeRunsCount: number;
  totalRunsCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCachedTokens: number;
  estimatedCacheSavingsUsd: number;
  activeBudgetAlertsCount: number;
  byDate: Array<{
    date: string;
    actualUsd: number;
    estimatedUsd: number;
    simulatedUsd: number;
    totalUsd: number;
  }>;
  byAgent: Array<{
    agent: AgentType;
    spendUsd: number;
    runsCount: number;
    tokens: number;
  }>;
  byBackingModel: Array<{
    backingModel: string;
    spendUsd: number;
    runsCount: number;
    tokens: number;
  }>;
  byProject: Array<{
    projectKey: string;
    spendUsd: number;
    runsCount: number;
    tokens: number;
  }>;
  byCostBasis: Array<{
    costBasis: CostBasis;
    spendUsd: number;
    runsCount: number;
  }>;
}

export interface EmployeeRankingRow {
  accountId: string;
  actorName: string;
  rank: number;
  totalSpendUsd: number;
  runsCount: number;
  uniqueIssuesCount: number;
  avgCostPerIssueUsd: number;
  budgetLimitUsd: number | null;
  budgetUtilizationPct: number | null;
}

export interface SpendReportRequest {
  title?: string;
  spaceId: string;
  spaceKey?: string;
  projectKey?: string | null; // null = org-wide (Admin only)
  startDate: string;
  endDate: string;
  includeSimulated: boolean;
}

export interface SpendReportResult {
  pageId: string;
  title: string;
  url: string;
  spaceId: string;
  publishedAt: string;
}

export interface RunStartInput {
  issueKey: string;
  projectKey: string;
  agent: AgentType;
  backingModel: string;
  deliverableStyle: DeliverableStyle;
  instructions?: string;
  executionMode: ExecutionMode;
  simulatedBudgetTest?: boolean;
}

export interface IssuePanelData {
  issue: JiraIssueContext;
  role: Role;
  runs: AgentRun[];
  spendEntries: SpendEntry[];
  applicableBudgets: BudgetStatus[];
  activeModels: PricingSnapshot[];
  warnings: BudgetStatus[];
}
