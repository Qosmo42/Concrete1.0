import fs from 'node:fs';
import path from 'node:path';
import { createId, encryptSecret, hashPassword } from './security.ts';
import type {
  Build,
  BuildLogEntry,
  DatabaseSchema,
  Deployment,
  EnvVariable,
  NotificationItem,
  Pipeline,
  Project,
  User,
} from './types.ts';

const DATA_DIR = path.resolve('data');
const DATA_FILE = path.join(DATA_DIR, 'deployflow.store.json');

export const DEMO_USER_EMAIL = 'demo@deployflow.dev';
export const DEMO_USER_ID = 'usr_demo_workspace';

function emptyDatabase(): DatabaseSchema {
  return {
    users: [],
    githubConnections: [],
    projects: [],
    pipelines: [],
    builds: [],
    buildLogs: [],
    deployments: [],
    envVariables: [],
    notifications: [],
    webhookEvents: [],
    auditLogs: [],
    passwordResets: [],
    counters: {
      buildNumber: 100,
    },
  };
}

function isoDaysAgo(daysAgo: number, hoursOffset = 0): string {
  const d = new Date(Date.now() - daysAgo * 86400000 + hoursOffset * 3600000);
  return d.toISOString();
}

function buildDemoSeedData(db: DatabaseSchema): void {
  if (db.users.some((u) => u.id === DEMO_USER_ID)) return;

  const demoUser: User = {
    id: DEMO_USER_ID,
    name: 'Aarav Mehta',
    email: DEMO_USER_EMAIL,
    // Demo user is entered exclusively through POST /api/auth/demo (no hardcoded password login needed).
    passwordHash: hashPassword(createId('demo_locked')),
    role: 'developer',
    avatarUrl: '/src/assets/images/avatar_developer_profile_1797764022530.jpg',
    githubLogin: 'demo-developer',
    isDemo: true,
    createdAt: isoDaysAgo(32),
    updatedAt: isoDaysAgo(0),
  };
  db.users.push(demoUser);

  const projects: Project[] = [
    {
      id: 'prj_campus_portal',
      userId: DEMO_USER_ID,
      name: 'CampusEvents Web',
      description: 'React + Vite frontend portal for university event registrations, schedules, and ticketing.',
      repoOwner: 'demo-developer',
      repoName: 'campus-events-web',
      repoFullName: 'demo-developer/campus-events-web',
      repoUrl: 'https://github.com/demo-developer/campus-events-web',
      defaultBranch: 'main',
      visibility: 'public',
      framework: 'vite',
      packageManager: 'npm',
      installCommand: 'npm ci',
      testCommand: 'npm test -- --run',
      buildCommand: 'npm run build',
      outputDirectory: 'dist',
      deployProvider: 'vercel',
      environment: 'production',
      hasDockerfile: true,
      dockerfileContent: `FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS runner
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
USER appuser
CMD ["nginx", "-g", "daemon off;"]`,
      lastCommitSha: 'a8f31c2',
      lastCommitMessage: 'feat: add calendar export for event RSVP confirmations',
      lastCommitAuthor: 'Aarav Mehta',
      lastCommitDate: isoDaysAgo(0, -2),
      isDemo: true,
      createdAt: isoDaysAgo(28),
      updatedAt: isoDaysAgo(0, -2),
    },
    {
      id: 'prj_notes_next',
      userId: DEMO_USER_ID,
      name: 'StudySync Notes',
      description: 'Next.js collaborative markdown notebook with SSR search and lecture tagging.',
      repoOwner: 'demo-developer',
      repoName: 'studysync-notes',
      repoFullName: 'demo-developer/studysync-notes',
      repoUrl: 'https://github.com/demo-developer/studysync-notes',
      defaultBranch: 'main',
      visibility: 'private',
      framework: 'nextjs',
      packageManager: 'pnpm',
      installCommand: 'pnpm install --frozen-lockfile',
      testCommand: 'pnpm test',
      buildCommand: 'pnpm build',
      outputDirectory: '.next',
      deployProvider: 'vercel',
      environment: 'production',
      hasDockerfile: false,
      lastCommitSha: 'c42d9b7',
      lastCommitMessage: 'fix: resolve hydration warning in dark theme editor',
      lastCommitAuthor: 'Aarav Mehta',
      lastCommitDate: isoDaysAgo(1, -4),
      isDemo: true,
      createdAt: isoDaysAgo(24),
      updatedAt: isoDaysAgo(1, -4),
    },
    {
      id: 'prj_expense_api',
      userId: DEMO_USER_ID,
      name: 'LedgerTrack API',
      description: 'Node.js Express REST API powering student budget categories and monthly summaries.',
      repoOwner: 'demo-developer',
      repoName: 'ledgertrack-api',
      repoFullName: 'demo-developer/ledgertrack-api',
      repoUrl: 'https://github.com/demo-developer/ledgertrack-api',
      defaultBranch: 'main',
      visibility: 'public',
      framework: 'nodejs',
      packageManager: 'npm',
      installCommand: 'npm ci',
      testCommand: 'npm test',
      buildCommand: 'npm run build',
      outputDirectory: 'dist',
      deployProvider: 'render',
      environment: 'production',
      hasDockerfile: true,
      dockerfileContent: `FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 4000
CMD ["node", "src/server.js"]`,
      lastCommitSha: '7e10a4f',
      lastCommitMessage: 'chore: add input schema validation for expense routes',
      lastCommitAuthor: 'Aarav Mehta',
      lastCommitDate: isoDaysAgo(2, -1),
      isDemo: true,
      createdAt: isoDaysAgo(20),
      updatedAt: isoDaysAgo(2, -1),
    },
    {
      id: 'prj_ml_service',
      userId: DEMO_USER_ID,
      name: 'GradePulse Predictor',
      description: 'Python FastAPI service computing study-time projections and syllabus analytics.',
      repoOwner: 'demo-developer',
      repoName: 'gradepulse-api',
      repoFullName: 'demo-developer/gradepulse-api',
      repoUrl: 'https://github.com/demo-developer/gradepulse-api',
      defaultBranch: 'main',
      visibility: 'private',
      framework: 'python',
      packageManager: 'pip',
      installCommand: 'pip install -r requirements.txt',
      testCommand: 'pytest -q',
      buildCommand: 'python -m compileall app',
      outputDirectory: 'app',
      deployProvider: 'render',
      environment: 'preview',
      hasDockerfile: true,
      dockerfileContent: `FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
RUN useradd --create-home appuser
USER appuser
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]`,
      lastCommitSha: '91b5e63',
      lastCommitMessage: 'test: add edge-case unit tests for weighted GPA module',
      lastCommitAuthor: 'Aarav Mehta',
      lastCommitDate: isoDaysAgo(3, -5),
      isDemo: true,
      createdAt: isoDaysAgo(16),
      updatedAt: isoDaysAgo(3, -5),
    },
  ];
  db.projects.push(...projects);

  const pipelines: Pipeline[] = projects.map((p, idx) => ({
    id: `pip_demo_${idx + 1}`,
    userId: DEMO_USER_ID,
    projectId: p.id,
    name: `${p.name} CI/CD`,
    branch: p.defaultBranch,
    enabled: true,
    autoTriggerOnPush: idx !== 3,
    includeDockerBuild: p.hasDockerfile,
    dockerImageName: p.hasDockerfile ? `ghcr.io/demo-developer/${p.repoName}:latest` : undefined,
    deployProvider: p.deployProvider,
    environment: p.environment,
    workflowFilePath: `.github/workflows/deployflow-${p.repoName}.yml`,
    stages: [
      { id: `stg_${idx}_1`, order: 1, key: 'checkout', name: 'Source Code Checkout', command: 'actions/checkout@v4', enabled: true, optional: false },
      { id: `stg_${idx}_2`, order: 2, key: 'install', name: 'Dependency Installation', command: p.installCommand, enabled: true, optional: false },
      { id: `stg_${idx}_3`, order: 3, key: 'validate', name: 'Code Validation', command: p.framework === 'python' ? 'ruff check app' : 'npm run lint', enabled: true, optional: false },
      { id: `stg_${idx}_4`, order: 4, key: 'test', name: 'Automated Testing', command: p.testCommand, enabled: true, optional: false },
      { id: `stg_${idx}_5`, order: 5, key: 'build', name: 'Application Build', command: p.buildCommand, enabled: true, optional: false },
      { id: `stg_${idx}_6`, order: 6, key: 'docker', name: 'Docker Image Build', command: 'docker buildx build --load .', enabled: p.hasDockerfile, optional: true },
      { id: `stg_${idx}_7`, order: 7, key: 'deploy', name: 'Deployment', command: `deploy --provider=${p.deployProvider} --env=${p.environment}`, enabled: true, optional: false },
    ],
    lastRunAt: isoDaysAgo(idx === 0 ? 0 : idx, -2),
    lastRunStatus: idx === 2 ? 'failed' : 'successful',
    isDemo: true,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  }));
  db.pipelines.push(...pipelines);

  const buildTemplates: Array<{
    projIdx: number;
    daysAgo: number;
    hours: number;
    status: Build['status'];
    duration: number;
    trigger: Build['triggerType'];
    sha: string;
    msg: string;
    passed: number;
    failed: number;
  }> = [
    { projIdx: 0, daysAgo: 6, hours: -3, status: 'successful', duration: 74, trigger: 'push', sha: 'e12c09a', msg: 'initial responsive hero section', passed: 24, failed: 0 },
    { projIdx: 1, daysAgo: 6, hours: -1, status: 'successful', duration: 92, trigger: 'push', sha: 'b91a442', msg: 'add keyboard shortcut palette', passed: 31, failed: 0 },
    { projIdx: 2, daysAgo: 5, hours: -5, status: 'failed', duration: 48, trigger: 'webhook', sha: '4a7f210', msg: 'refactor auth token middleware', passed: 19, failed: 2 },
    { projIdx: 2, daysAgo: 5, hours: -2, status: 'successful', duration: 66, trigger: 'manual', sha: '5d2e118', msg: 'fix null guard in token validator', passed: 21, failed: 0 },
    { projIdx: 3, daysAgo: 4, hours: -4, status: 'successful', duration: 112, trigger: 'push', sha: '882d0b4', msg: 'update numpy pinned dependency', passed: 18, failed: 0 },
    { projIdx: 0, daysAgo: 3, hours: -6, status: 'successful', duration: 69, trigger: 'webhook', sha: 'f73b19c', msg: 'improve seat availability query', passed: 26, failed: 0 },
    { projIdx: 1, daysAgo: 3, hours: -1, status: 'failed', duration: 54, trigger: 'push', sha: '19d0f6e', msg: 'upgrade markdown renderer plugin', passed: 28, failed: 3 },
    { projIdx: 1, daysAgo: 2, hours: -4, status: 'successful', duration: 88, trigger: 'manual', sha: 'c42d9b7', msg: 'fix: resolve hydration warning in dark theme editor', passed: 34, failed: 0 },
    { projIdx: 2, daysAgo: 1, hours: -6, status: 'failed', duration: 41, trigger: 'webhook', sha: '7e10a4f', msg: 'chore: add input schema validation for expense routes', passed: 17, failed: 4 },
    { projIdx: 3, daysAgo: 1, hours: -2, status: 'successful', duration: 105, trigger: 'manual', sha: '91b5e63', msg: 'test: add edge-case unit tests for weighted GPA module', passed: 22, failed: 0 },
    { projIdx: 0, daysAgo: 0, hours: -2, status: 'successful', duration: 63, trigger: 'webhook', sha: 'a8f31c2', msg: 'feat: add calendar export for event RSVP confirmations', passed: 29, failed: 0 },
  ];

  const createdBuilds: Build[] = [];
  const createdLogs: BuildLogEntry[] = [];

  buildTemplates.forEach((tpl, i) => {
    const project = projects[tpl.projIdx];
    const pipeline = pipelines[tpl.projIdx];
    const buildNumber = 101 + i;
    const buildId = `bld_demo_${buildNumber}`;
    const started = isoDaysAgo(tpl.daysAgo, tpl.hours);
    const finished = new Date(new Date(started).getTime() + tpl.duration * 1000).toISOString();

    const failedStageKey = tpl.status === 'failed' ? 'test' : null;
    const stageResults = pipeline.stages.map((s) => {
      if (!s.enabled) {
        return { key: s.key, name: s.name, status: 'skipped' as const, durationSec: 0, command: s.command };
      }
      if (failedStageKey && s.key === 'test') {
        return {
          key: s.key,
          name: s.name,
          status: 'failed' as const,
          durationSec: Math.round(tpl.duration * 0.35),
          startedAt: started,
          finishedAt: finished,
          command: s.command,
        };
      }
      if (failedStageKey && ['build', 'docker', 'deploy'].includes(s.key)) {
        return { key: s.key, name: s.name, status: 'cancelled' as const, durationSec: 0, command: s.command };
      }
      return {
        key: s.key,
        name: s.name,
        status: 'successful' as const,
        durationSec: Math.max(3, Math.round(tpl.duration / (pipeline.includeDockerBuild ? 7 : 6))),
        startedAt: started,
        finishedAt: finished,
        command: s.command,
      };
    });

    const b: Build = {
      id: buildId,
      buildNumber,
      userId: DEMO_USER_ID,
      projectId: project.id,
      projectName: project.name,
      pipelineId: pipeline.id,
      pipelineName: pipeline.name,
      commitSha: tpl.sha,
      commitMessage: tpl.msg,
      branch: project.defaultBranch,
      triggerType: tpl.trigger,
      status: tpl.status,
      durationSec: tpl.duration,
      testsPassed: tpl.passed,
      testsFailed: tpl.failed,
      testsExecuted: true,
      stages: stageResults,
      executionMode: 'demo_simulation',
      isDemo: true,
      createdAt: started,
      finishedAt: finished,
    };
    createdBuilds.push(b);

    const logLines: Array<{ stageKey: BuildLogEntry['stageKey']; level: BuildLogEntry['level']; message: string }> = [
      { stageKey: 'checkout', level: 'info', message: `[DEMO RECORD] Checking out ${project.repoFullName}@${tpl.sha} (${project.defaultBranch})` },
      { stageKey: 'checkout', level: 'success', message: `Checked out commit "${tpl.msg}"` },
      { stageKey: 'install', level: 'command', message: `$ ${project.installCommand}` },
      { stageKey: 'install', level: 'info', message: `Resolved lockfile dependencies using ${project.packageManager}` },
      { stageKey: 'validate', level: 'command', message: `$ ${pipeline.stages[2].command}` },
      { stageKey: 'validate', level: 'success', message: 'Static analysis and linting passed with 0 errors.' },
      { stageKey: 'test', level: 'command', message: `$ ${project.testCommand}` },
    ];

    if (tpl.status === 'failed') {
      logLines.push(
        { stageKey: 'test', level: 'error', message: `AssertionError: ${tpl.failed} test case(s) failed while ${tpl.passed} passed.` },
        { stageKey: 'test', level: 'error', message: 'Stopping pipeline before build and deployment stages.' },
        { stageKey: 'deploy', level: 'warn', message: 'Deployment skipped because automated tests failed.' },
      );
    } else {
      logLines.push(
        { stageKey: 'test', level: 'success', message: `All ${tpl.passed} automated test(s) passed.` },
        { stageKey: 'build', level: 'command', message: `$ ${project.buildCommand}` },
        { stageKey: 'build', level: 'success', message: `Production bundle written to /${project.outputDirectory}` },
      );
      if (project.hasDockerfile) {
        logLines.push(
          { stageKey: 'docker', level: 'info', message: 'Validating Dockerfile configuration on isolated CI runner...' },
          { stageKey: 'docker', level: 'success', message: `Container image tag prepared: ${pipeline.dockerImageName}` },
        );
      }
      logLines.push(
        { stageKey: 'deploy', level: 'info', message: `[DEMO RECORD] Target provider: ${project.deployProvider} (${project.environment})` },
        { stageKey: 'deploy', level: 'success', message: '[DEMO RECORD] Sample deployment record saved. Connect real API tokens for live deploys.' },
      );
    }

    logLines.forEach((line, lIdx) => {
      createdLogs.push({
        id: `log_${buildNumber}_${lIdx}`,
        buildId,
        stageKey: line.stageKey,
        level: line.level,
        message: line.message,
        timestamp: new Date(new Date(started).getTime() + lIdx * 4000).toISOString(),
      });
    });
  });

  db.builds.push(...createdBuilds);
  db.buildLogs.push(...createdLogs);
  db.counters.buildNumber = 112;

  const deployments: Deployment[] = [
    {
      id: 'dep_demo_1',
      userId: DEMO_USER_ID,
      projectId: projects[0].id,
      projectName: projects[0].name,
      buildId: 'bld_demo_111',
      branch: 'main',
      commitSha: 'a8f31c2',
      environment: 'production',
      provider: 'vercel',
      status: 'successful',
      deploymentUrl: 'https://campus-events-demo.example.app',
      durationSec: 22,
      executionMode: 'demo_simulation',
      note: 'Demo record — connect Vercel credentials to deploy live.',
      isDemo: true,
      createdAt: isoDaysAgo(0, -1),
      finishedAt: isoDaysAgo(0, -1),
    },
    {
      id: 'dep_demo_2',
      userId: DEMO_USER_ID,
      projectId: projects[1].id,
      projectName: projects[1].name,
      buildId: 'bld_demo_108',
      branch: 'main',
      commitSha: 'c42d9b7',
      environment: 'production',
      provider: 'vercel',
      status: 'successful',
      deploymentUrl: 'https://studysync-notes-demo.example.app',
      durationSec: 29,
      executionMode: 'demo_simulation',
      note: 'Demo record — connect Vercel credentials to deploy live.',
      isDemo: true,
      createdAt: isoDaysAgo(2, -3),
      finishedAt: isoDaysAgo(2, -3),
    },
    {
      id: 'dep_demo_3',
      userId: DEMO_USER_ID,
      projectId: projects[2].id,
      projectName: projects[2].name,
      buildId: 'bld_demo_104',
      branch: 'main',
      commitSha: '5d2e118',
      environment: 'production',
      provider: 'render',
      status: 'successful',
      deploymentUrl: 'https://ledgertrack-api-demo.example.app',
      durationSec: 41,
      executionMode: 'demo_simulation',
      note: 'Demo record — connect Render credentials to deploy live.',
      isDemo: true,
      createdAt: isoDaysAgo(5, -1),
      finishedAt: isoDaysAgo(5, -1),
    },
    {
      id: 'dep_demo_4',
      userId: DEMO_USER_ID,
      projectId: projects[3].id,
      projectName: projects[3].name,
      buildId: 'bld_demo_110',
      branch: 'main',
      commitSha: '91b5e63',
      environment: 'preview',
      provider: 'render',
      status: 'successful',
      deploymentUrl: 'https://gradepulse-preview-demo.example.app',
      durationSec: 36,
      executionMode: 'demo_simulation',
      note: 'Demo record — preview environment.',
      isDemo: true,
      createdAt: isoDaysAgo(1, -1),
      finishedAt: isoDaysAgo(1, -1),
    },
    {
      id: 'dep_demo_5',
      userId: DEMO_USER_ID,
      projectId: projects[0].id,
      projectName: projects[0].name,
      buildId: 'bld_demo_106',
      branch: 'main',
      commitSha: 'f73b19c',
      environment: 'production',
      provider: 'vercel',
      status: 'successful',
      deploymentUrl: 'https://campus-events-prev-demo.example.app',
      durationSec: 24,
      executionMode: 'demo_simulation',
      note: 'Previous stable release (available for rollback).',
      isDemo: true,
      createdAt: isoDaysAgo(3, -5),
      finishedAt: isoDaysAgo(3, -5),
    },
  ];
  db.deployments.push(...deployments);

  const envVars: EnvVariable[] = [
    {
      id: 'env_demo_1',
      userId: DEMO_USER_ID,
      projectId: projects[0].id,
      key: 'VITE_API_BASE_URL',
      encryptedValue: encryptSecret('https://ledgertrack-api-demo.example.app/v1'),
      environment: 'production',
      isSecret: false,
      createdAt: isoDaysAgo(20),
      updatedAt: isoDaysAgo(4),
    },
    {
      id: 'env_demo_2',
      userId: DEMO_USER_ID,
      projectId: projects[2].id,
      key: 'DATABASE_URL',
      encryptedValue: encryptSecret('postgresql://demo:masked@db.internal:5432/ledgertrack'),
      environment: 'production',
      isSecret: true,
      createdAt: isoDaysAgo(18),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'env_demo_3',
      userId: DEMO_USER_ID,
      projectId: projects[1].id,
      key: 'SESSION_SIGNING_KEY',
      encryptedValue: encryptSecret('demo-secret-placeholder-value-masked'),
      environment: 'preview',
      isSecret: true,
      createdAt: isoDaysAgo(12),
      updatedAt: isoDaysAgo(12),
    },
  ];
  db.envVariables.push(...envVars);

  const notifications: NotificationItem[] = [
    {
      id: 'ntf_demo_1',
      userId: DEMO_USER_ID,
      type: 'deployment_succeeded',
      title: 'Demo deployment recorded',
      message: 'CampusEvents Web (#111) completed its demo production pipeline.',
      projectId: projects[0].id,
      buildId: 'bld_demo_111',
      deploymentId: 'dep_demo_1',
      read: false,
      isDemo: true,
      createdAt: isoDaysAgo(0, -1),
    },
    {
      id: 'ntf_demo_2',
      userId: DEMO_USER_ID,
      type: 'tests_failed',
      title: 'Automated tests failed',
      message: 'LedgerTrack API (#109) failed 4 test cases on branch main. Deployment was blocked.',
      projectId: projects[2].id,
      buildId: 'bld_demo_109',
      read: false,
      isDemo: true,
      createdAt: isoDaysAgo(1, -6),
    },
    {
      id: 'ntf_demo_3',
      userId: DEMO_USER_ID,
      type: 'build_succeeded',
      title: 'Build succeeded',
      message: 'GradePulse Predictor (#110) passed 22 tests and Docker validation.',
      projectId: projects[3].id,
      buildId: 'bld_demo_110',
      read: true,
      isDemo: true,
      createdAt: isoDaysAgo(1, -2),
    },
  ];
  db.notifications.push(...notifications);

  db.webhookEvents.push({
    id: 'wh_demo_1',
    userId: DEMO_USER_ID,
    eventType: 'push',
    deliveryId: 'demo-delivery-001',
    repository: 'demo-developer/campus-events-web',
    branch: 'main',
    commitSha: 'a8f31c2',
    commitMessage: 'feat: add calendar export for event RSVP confirmations',
    sender: 'demo-developer',
    signatureValid: true,
    triggeredPipelineId: pipelines[0].id,
    status: 'processed',
    receivedAt: isoDaysAgo(0, -2),
  });

  db.auditLogs.push({
    id: 'aud_demo_1',
    userId: DEMO_USER_ID,
    action: 'demo.seeded',
    resource: 'workspace',
    detail: 'Initialized isolated Demo Workspace with clearly labeled sample records.',
    createdAt: isoDaysAgo(0, -2),
  });
}

class DataStore {
  private data: DatabaseSchema;

  constructor() {
    this.data = this.load();
    buildDemoSeedData(this.data);
    this.save();
  }

  private load(): DatabaseSchema {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        return {
          ...emptyDatabase(),
          ...parsed,
          counters: {
            buildNumber: parsed.counters?.buildNumber ?? 112,
          },
        };
      }
    } catch (err) {
      console.error('Failed to read data store, initializing fresh state:', err);
    }
    return emptyDatabase();
  }

  public save(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  public get db(): DatabaseSchema {
    return this.data;
  }

  public nextBuildNumber(): number {
    this.data.counters.buildNumber += 1;
    return this.data.counters.buildNumber;
  }

  public addAudit(action: string, resource: string, detail: string, userId?: string, ip?: string): void {
    this.data.auditLogs.unshift({
      id: createId('aud'),
      userId,
      action,
      resource,
      detail,
      ip,
      createdAt: new Date().toISOString(),
    });
    if (this.data.auditLogs.length > 250) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 250);
    }
    this.save();
  }

  public addNotification(
    item: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>,
  ): NotificationItem {
    const created: NotificationItem = {
      ...item,
      id: createId('ntf'),
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.data.notifications.unshift(created);
    if (this.data.notifications.length > 200) {
      this.data.notifications = this.data.notifications.slice(0, 200);
    }
    this.save();
    return created;
  }

  public addBuildLog(entry: Omit<BuildLogEntry, 'id' | 'timestamp'>): BuildLogEntry {
    const created: BuildLogEntry = {
      ...entry,
      id: createId('log'),
      timestamp: new Date().toISOString(),
    };
    this.data.buildLogs.push(created);
    if (this.data.buildLogs.length > 5000) {
      this.data.buildLogs = this.data.buildLogs.slice(-5000);
    }
    return created;
  }
}

export const store = new DataStore();
