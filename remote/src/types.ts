/**
 * Self-contained remote service types aligned with `../../src/shared/types.ts`.
 * Duplicated here so `remote/` builds cleanly inside its own Docker context.
 * Keep field names and unions strictly aligned with `src/shared/types.ts`.
 */

export type AgentType = 'claude' | 'codex';

export type CostBasis = 'actual' | 'estimated' | 'simulated';

export type RunStatus = 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CAPPED' | 'EXPIRED';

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

export interface HealthStatus {
  status: 'ok';
  litellmConfigured: boolean;
  geminiConfigured: boolean;
  anthropicConfigured: boolean;
  openaiConfigured: boolean;
}
