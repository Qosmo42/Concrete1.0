export type UserRole = 'developer' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  avatarUrl?: string;
  githubLogin?: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  githubLogin?: string;
  githubConnected: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface GitHubConnection {
  id: string;
  userId: string;
  githubUserId: string;
  login: string;
  avatarUrl: string;
  profileUrl: string;
  encryptedAccessToken: string;
  scopes: string[];
  connectedAt: string;
  updatedAt: string;
}

export type FrameworkType =
  | 'react'
  | 'nextjs'
  | 'nodejs'
  | 'html'
  | 'vite'
  | 'python';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun' | 'pip' | 'none';
export type DeployProvider = 'vercel' | 'render' | 'github-pages' | 'docker';
export type EnvironmentType = 'production' | 'preview' | 'development';

export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string;
  repoOwner: string;
  repoName: string;
  repoFullName: string;
  repoUrl: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  framework: FrameworkType;
  packageManager: PackageManager;
  buildCommand: string;
  testCommand: string;
  installCommand: string;
  outputDirectory: string;
  deployProvider: DeployProvider;
  providerProjectId?: string;
  environment: EnvironmentType;
  hasDockerfile: boolean;
  dockerfileContent?: string;
  lastCommitSha: string;
  lastCommitMessage: string;
  lastCommitAuthor: string;
  lastCommitDate: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StageStatus = 'pending' | 'running' | 'successful' | 'failed' | 'cancelled' | 'skipped';

export interface PipelineStageConfig {
  id: string;
  order: number;
  key: 'checkout' | 'install' | 'validate' | 'test' | 'build' | 'docker' | 'deploy';
  name: string;
  command: string;
  enabled: boolean;
  optional: boolean;
}

export interface Pipeline {
  id: string;
  userId: string;
  projectId: string;
  name: string;
  branch: string;
  enabled: boolean;
  autoTriggerOnPush: boolean;
  includeDockerBuild: boolean;
  dockerImageName?: string;
  deployProvider: DeployProvider;
  environment: EnvironmentType;
  workflowFilePath: string;
  stages: PipelineStageConfig[];
  lastRunAt?: string;
  lastRunStatus?: StageStatus;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BuildStageResult {
  key: PipelineStageConfig['key'];
  name: string;
  status: StageStatus;
  durationSec: number;
  startedAt?: string;
  finishedAt?: string;
  command?: string;
}

export interface Build {
  id: string;
  buildNumber: number;
  userId: string;
  projectId: string;
  projectName: string;
  pipelineId: string;
  pipelineName: string;
  commitSha: string;
  commitMessage: string;
  branch: string;
  triggerType: 'manual' | 'push' | 'webhook' | 'rollback';
  status: StageStatus;
  durationSec: number;
  testsPassed: number;
  testsFailed: number;
  testsExecuted: boolean;
  stages: BuildStageResult[];
  githubRunId?: number;
  githubRunUrl?: string;
  executionMode: 'github_actions' | 'demo_simulation';
  isDemo: boolean;
  createdAt: string;
  finishedAt?: string;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'success' | 'command';

export interface BuildLogEntry {
  id: string;
  buildId: string;
  stageKey: PipelineStageConfig['key'];
  level: LogLevel;
  message: string;
  timestamp: string;
}

export interface Deployment {
  id: string;
  userId: string;
  projectId: string;
  projectName: string;
  buildId: string;
  branch: string;
  commitSha: string;
  environment: EnvironmentType;
  provider: DeployProvider;
  status: StageStatus;
  deploymentUrl?: string;
  providerDeploymentId?: string;
  durationSec: number;
  rollbackFromId?: string;
  executionMode: 'provider_api' | 'demo_simulation';
  note?: string;
  isDemo: boolean;
  createdAt: string;
  finishedAt?: string;
}

export interface EnvVariable {
  id: string;
  userId: string;
  projectId: string;
  key: string;
  encryptedValue: string;
  environment: EnvironmentType;
  isSecret: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type:
    | 'pipeline_started'
    | 'build_succeeded'
    | 'build_failed'
    | 'tests_failed'
    | 'deployment_started'
    | 'deployment_succeeded'
    | 'deployment_failed'
    | 'rollback_completed'
    | 'webhook_received';
  title: string;
  message: string;
  projectId?: string;
  buildId?: string;
  deploymentId?: string;
  read: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface WebhookEvent {
  id: string;
  userId?: string;
  eventType: string;
  deliveryId: string;
  repository: string;
  branch?: string;
  commitSha?: string;
  commitMessage?: string;
  sender?: string;
  signatureValid: boolean;
  triggeredPipelineId?: string;
  status: 'processed' | 'ignored' | 'rejected';
  receivedAt: string;
}

export interface AuditLog {
  id: string;
  userId?: string;
  action: string;
  resource: string;
  detail: string;
  ip?: string;
  createdAt: string;
}

export interface PasswordResetRequest {
  id: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  used: boolean;
}

export interface DatabaseSchema {
  users: User[];
  githubConnections: GitHubConnection[];
  projects: Project[];
  pipelines: Pipeline[];
  builds: Build[];
  buildLogs: BuildLogEntry[];
  deployments: Deployment[];
  envVariables: EnvVariable[];
  notifications: NotificationItem[];
  webhookEvents: WebhookEvent[];
  auditLogs: AuditLog[];
  passwordResets: PasswordResetRequest[];
  counters: {
    buildNumber: number;
  };
}
