export type PageRoute =
  | 'landing'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'github'
  | 'projects'
  | 'pipelines'
  | 'builds'
  | 'deployments'
  | 'history'
  | 'docker'
  | 'analytics'
  | 'notifications'
  | 'settings';

export type FrameworkType = 'react' | 'nextjs' | 'nodejs' | 'html' | 'vite' | 'python';
export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun' | 'pip' | 'none';
export type DeployProvider = 'vercel' | 'render' | 'github-pages' | 'docker';
export type EnvironmentType = 'production' | 'preview' | 'development';
export type StageStatus = 'pending' | 'running' | 'successful' | 'failed' | 'cancelled' | 'skipped';
export type LogLevel = 'info' | 'warn' | 'error' | 'success' | 'command';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: 'developer' | 'admin';
  avatarUrl?: string;
  githubLogin?: string;
  githubConnected: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface IntegrationStatus {
  githubOAuthConfigured: boolean;
  githubWebhookConfigured: boolean;
  vercelConfigured: boolean;
  renderConfigured: boolean;
  encryptionKeyConfigured: boolean;
  postgresConfigured: boolean;
  callbackUrl: string;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  description: string;
  htmlUrl: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  language: string | null;
  updatedAt: string;
  pushedAt: string;
  stars: number;
}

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

export interface EnvVarView {
  id: string;
  projectId: string;
  key: string;
  environment: EnvironmentType;
  isSecret: boolean;
  valuePreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface DockerfileValidationResult {
  valid: boolean;
  baseImages: string[];
  exposedPorts: string[];
  isMultiStage: boolean;
  usesNonRootUser: boolean;
  issues: Array<{ severity: 'error' | 'warning' | 'info'; message: string }>;
}

export interface DockerProjectItem {
  projectId: string;
  projectName: string;
  repoFullName: string;
  framework: FrameworkType;
  hasDockerfile: boolean;
  dockerfileContent: string;
  validation: DockerfileValidationResult | null;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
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
  action: string;
  resource: string;
  detail: string;
  ip?: string;
  createdAt: string;
}

export interface AnalyticsData {
  kpis: {
    totalProjects: number;
    totalPipelines: number;
    activePipelines: number;
    totalBuilds: number;
    successfulBuilds: number;
    failedBuilds: number;
    totalDeployments: number;
    successfulDeployments: number;
    failedDeployments: number;
    successRate: number;
    avgBuildDurationSec: number;
  };
  dailyTrends: Array<{
    date: string;
    label: string;
    deployments: number;
    successful: number;
    failed: number;
    avgDuration: number;
  }>;
  projectActivity: Array<{
    name: string;
    builds: number;
    deployments: number;
    successful: number;
    failed: number;
  }>;
}
