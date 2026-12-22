import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  OAUTH_SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  createSession,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
} from './server/oauthHelpers.ts';
import {
  createId,
  createRateLimiter,
  decryptSecret,
  encryptSecret,
  hashPassword,
  hashToken,
  maskValue,
  redactSecrets,
  safeUrl,
  verifyGitHubWebhookSignature,
  verifyPassword,
} from './server/security.ts';
import {
  detectGitHubRepoConfig,
  dispatchGitHubWorkflow,
  fetchGitHubRepositories,
  fetchGitHubUser,
  fetchGitHubWorkflowRuns,
  triggerRenderDeployment,
  triggerVercelDeployment,
  validateDockerfile,
} from './server/services.ts';
import { DEMO_USER_ID, store } from './server/store.ts';
import type {
  Build,
  BuildLogEntry,
  BuildStageResult,
  Deployment,
  Pipeline,
  PipelineStageConfig,
  Project,
  PublicUser,
  User,
} from './server/types.ts';
import { realtimeHub } from './server/ws.ts';
import {
  defaultBuildCommand,
  defaultInstallCommand,
  defaultTestCommand,
  generateGitHubActionsYaml,
} from './server/yamlGenerator.ts';

dotenv.config();

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_SCOPE = 'read:user user:email repo workflow';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface AuthedRequest extends Request {
  authUser?: User;
  authToken?: string;
  usedCookieAuth?: boolean;
  rawBody?: Buffer;
}

const app = express();
app.set('trust proxy', 1);

// Capture raw body for GitHub webhook HMAC-SHA256 verification
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      (req as AuthedRequest).rawBody = buf;
    },
  }),
);
app.use(cookieParser());

// Basic request logger (never logs credentials or tokens)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api/')) {
      const ms = Date.now() - start;
      console.log(`${req.method} ${req.path} ${res.statusCode} ${ms}ms`);
    }
  });
  next();
});

app.use('/api/', createRateLimiter(60_000, 180));

// Strict security headers (avoid X-Frame-Options because preview runs in iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function toPublicUser(user: User): PublicUser {
  const gh = store.db.githubConnections.find((c) => c.userId === user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl,
    githubLogin: gh?.login || user.githubLogin,
    githubConnected: Boolean(gh),
    isDemo: user.isDemo,
    createdAt: user.createdAt,
  };
}

function getBearerOrCookieToken(req: AuthedRequest): { token?: string; fromCookie: boolean } {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return { token: header.slice(7).trim(), fromCookie: false };
  }
  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
  if (cookieToken) {
    return { token: cookieToken, fromCookie: true };
  }
  return { fromCookie: false };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { token, fromCookie } = getBearerOrCookieToken(req);
  const session = getSession(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  // Enforce exact Origin on cookie-authenticated mutations (SameSite=None CSRF defense)
  if (fromCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
  }
  const user = store.db.users.find((u) => u.id === session.userId);
  if (!user) {
    res.status(401).json({ error: 'User session no longer valid.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  req.usedCookieAuth = fromCookie;
  next();
}

function getDecryptedGitHubToken(userId: string): string | null {
  const conn = store.db.githubConnections.find((c) => c.userId === userId);
  if (!conn) return null;
  return decryptSecret(conn.encryptedAccessToken);
}

function buildDefaultStages(project: Project): PipelineStageConfig[] {
  return [
    { id: createId('stg'), order: 1, key: 'checkout', name: 'Source Code Checkout', command: 'actions/checkout@v4', enabled: true, optional: false },
    { id: createId('stg'), order: 2, key: 'install', name: 'Dependency Installation', command: project.installCommand, enabled: true, optional: false },
    { id: createId('stg'), order: 3, key: 'validate', name: 'Code Validation', command: project.framework === 'python' ? 'ruff check .' : 'npm run lint --if-present', enabled: true, optional: false },
    { id: createId('stg'), order: 4, key: 'test', name: 'Automated Testing', command: project.testCommand, enabled: true, optional: false },
    { id: createId('stg'), order: 5, key: 'build', name: 'Application Build', command: project.buildCommand, enabled: true, optional: false },
    { id: createId('stg'), order: 6, key: 'docker', name: 'Docker Image Build', command: 'docker buildx build --load .', enabled: project.hasDockerfile, optional: true },
    { id: createId('stg'), order: 7, key: 'deploy', name: 'Deployment', command: `deploy --provider=${project.deployProvider} --env=${project.environment}`, enabled: true, optional: false },
  ];
}

function getUserSecretsList(userId: string, projectId: string): string[] {
  const values: string[] = [];
  for (const v of store.db.envVariables) {
    if (v.userId === userId && v.projectId === projectId && v.isSecret) {
      const dec = decryptSecret(v.encryptedValue);
      if (dec) values.push(dec);
    }
  }
  const ghTok = getDecryptedGitHubToken(userId);
  if (ghTok) values.push(ghTok);
  return values;
}

function emitLog(userId: string, buildId: string, stageKey: BuildLogEntry['stageKey'], level: BuildLogEntry['level'], message: string, secrets: string[] = []): BuildLogEntry {
  const redacted = redactSecrets(message, secrets);
  const entry = store.addBuildLog({ buildId, stageKey, level, message: redacted });
  realtimeHub.emitToUser(userId, 'build:log', entry);
  return entry;
}

// Execute a clearly labeled demo pipeline stream over WebSocket (never fakes a production deployment)
function runDemoPipelineExecution(user: User, project: Project, pipeline: Pipeline, build: Build): void {
  const secrets = getUserSecretsList(user.id, project.id);
  const activeStages = pipeline.stages.filter((s) => s.enabled);
  const startTime = Date.now();
  let stageIdx = 0;

  const advance = () => {
    if (stageIdx >= activeStages.length) {
      build.status = 'successful';
      build.testsExecuted = activeStages.some((s) => s.key === 'test');
      build.testsPassed = build.testsExecuted ? 24 : 0;
      build.testsFailed = 0;
      build.durationSec = Math.max(2, Math.round((Date.now() - startTime) / 1000));
      build.finishedAt = new Date().toISOString();
      pipeline.lastRunAt = build.finishedAt;
      pipeline.lastRunStatus = 'successful';

      // Create clearly labeled demo deployment if deploy stage is enabled
      if (activeStages.some((s) => s.key === 'deploy')) {
        const dep: Deployment = {
          id: createId('dep'),
          userId: user.id,
          projectId: project.id,
          projectName: project.name,
          buildId: build.id,
          branch: build.branch,
          commitSha: build.commitSha,
          environment: pipeline.environment,
          provider: pipeline.deployProvider,
          status: 'successful',
          deploymentUrl: `https://${project.repoName.toLowerCase()}-demo.example.app`,
          durationSec: 4,
          executionMode: 'demo_simulation',
          note: 'Demo record — no production deployment executed. Add provider credentials to deploy live.',
          isDemo: true,
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        };
        store.db.deployments.unshift(dep);
        realtimeHub.emitToUser(user.id, 'deployment:updated', dep);
      }

      store.save();
      realtimeHub.emitToUser(user.id, 'build:updated', build);

      const ntf = store.addNotification({
        userId: user.id,
        type: 'build_succeeded',
        title: `Demo pipeline completed (#${build.buildNumber})`,
        message: `${project.name} finished all demo stages. No real GitHub Actions run was executed.`,
        projectId: project.id,
        buildId: build.id,
        isDemo: true,
      });
      realtimeHub.emitToUser(user.id, 'notification:created', ntf);
      return;
    }

    const stageCfg = activeStages[stageIdx];
    const stageResult = build.stages.find((s) => s.key === stageCfg.key);
    if (stageResult) {
      stageResult.status = 'running';
      stageResult.startedAt = new Date().toISOString();
    }
    build.status = 'running';
    store.save();
    realtimeHub.emitToUser(user.id, 'build:updated', build);

    emitLog(user.id, build.id, stageCfg.key, 'info', `[DEMO RUN] Starting stage: ${stageCfg.name}`, secrets);
    if (stageCfg.command) {
      emitLog(user.id, build.id, stageCfg.key, 'command', `$ ${stageCfg.command}`, secrets);
    }

    setTimeout(() => {
      if (stageCfg.key === 'test') {
        emitLog(user.id, build.id, 'test', 'info', '[DEMO RUN] Sample test output (real tests execute in GitHub Actions).', secrets);
        emitLog(user.id, build.id, 'test', 'success', '[DEMO RUN] Simulated 24 passed, 0 failed.', secrets);
      } else if (stageCfg.key === 'docker') {
        const dfCheck = validateDockerfile(project.dockerfileContent || '');
        emitLog(
          user.id,
          build.id,
          'docker',
          dfCheck.valid ? 'success' : 'warn',
          dfCheck.valid
            ? '[DEMO RUN] Static Dockerfile validation passed (no Docker daemon executed on web server).'
            : `[DEMO RUN] Dockerfile warning: ${dfCheck.issues[0]?.message || 'Check configuration'}`,
          secrets,
        );
      } else if (stageCfg.key === 'deploy') {
        emitLog(
          user.id,
          build.id,
          'deploy',
          'warn',
          `[DEMO RUN] Target: ${pipeline.deployProvider} (${pipeline.environment}). No real provider deployment triggered.`,
          secrets,
        );
      } else {
        emitLog(user.id, build.id, stageCfg.key, 'success', `[DEMO RUN] Stage "${stageCfg.name}" completed.`, secrets);
      }

      if (stageResult) {
        stageResult.status = 'successful';
        stageResult.finishedAt = new Date().toISOString();
        stageResult.durationSec = 1;
      }
      store.save();
      realtimeHub.emitToUser(user.id, 'build:updated', build);
      stageIdx += 1;
      advance();
    }, 650);
  };

  setTimeout(advance, 250);
}

// ---------- INTEGRATION STATUS (no secrets leaked) ----------
app.get('/api/integrations/status', (_req, res) => {
  res.json({
    githubOAuthConfigured: Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']),
    githubWebhookConfigured: Boolean(process.env['GITHUB_WEBHOOK_SECRET']),
    vercelConfigured: Boolean(process.env['VERCEL_TOKEN']),
    renderConfigured: Boolean(process.env['RENDER_API_KEY']),
    encryptionKeyConfigured: Boolean(process.env['ENCRYPTION_KEY']),
    postgresConfigured: Boolean(process.env['DATABASE_URL']),
    callbackUrl: getRedirectUri('/auth/callback'),
  });
});

// ---------- AUTH ROUTES ----------
const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (store.db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const now = new Date().toISOString();
  const user: User = {
    id: createId('usr'),
    name: parsed.data.name,
    email,
    passwordHash: hashPassword(parsed.data.password),
    role: 'developer',
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };
  store.db.users.push(user);
  store.addAudit('auth.register', `user:${user.id}`, `Registered account for ${email}`, user.id, req.ip);

  const token = createSession(user.id);
  res.status(201).json({ token, user: toPublicUser(user) });
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and password.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const user = store.db.users.find((u) => u.email.toLowerCase() === email && !u.isDemo);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const token = createSession(user.id);
  store.addAudit('auth.login', `user:${user.id}`, 'Signed in with email and password', user.id, req.ip);
  res.json({ token, user: toPublicUser(user) });
});

app.post('/api/auth/demo', (req, res) => {
  const demoUser = store.db.users.find((u) => u.id === DEMO_USER_ID);
  if (!demoUser) {
    res.status(500).json({ error: 'Demo workspace unavailable.' });
    return;
  }
  const token = createSession(demoUser.id);
  store.addAudit('auth.demo', `user:${demoUser.id}`, 'Entered isolated Demo Workspace', demoUser.id, req.ip);
  res.json({ token, user: toPublicUser(demoUser) });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const user = store.db.users.find((u) => u.email.toLowerCase() === email && !u.isDemo);
  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    store.db.passwordResets.push({
      id: createId('rst'),
      email,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      used: false,
    });
    store.save();
  }
  // Never reveal whether an account exists
  res.json({
    ok: true,
    message: 'If an account matches that email, a password reset link has been queued (configure SMTP in production to deliver emails).',
  });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const { token, fromCookie } = getBearerOrCookieToken(req);
  if (fromCookie && !isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  deleteSession(token);
  res.clearCookie(OAUTH_SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: toPublicUser(req.authUser!) });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(80),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Display name must be 2–80 characters.' });
    return;
  }
  req.authUser!.name = parsed.data.name;
  req.authUser!.updatedAt = new Date().toISOString();
  store.save();
  store.addAudit('auth.profile_update', `user:${req.authUser!.id}`, 'Updated profile name', req.authUser!.id, req.ip);
  res.json({ user: toPublicUser(req.authUser!) });
});

// ---------- GITHUB OAUTH POPUP FLOW (AI Studio iframe-compliant) ----------
app.get('/api/auth/url', (req: AuthedRequest, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID'];
  if (!clientId) {
    res.status(503).json({
      error: 'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
      setupRequired: true,
      callbackUrl: getRedirectUri('/auth/callback'),
    });
    return;
  }

  const purpose = req.query['purpose'] === 'connect' ? 'connect' : 'login';
  const { token } = getBearerOrCookieToken(req);
  const existingSession = getSession(token);
  const { state, nonce } = createOAuthState(purpose, existingSession?.userId);

  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: GITHUB_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateCheck.valid) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as { access_token?: string; scope?: string; error_description?: string; error?: string };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const ghUser = await fetchGitHubUser(tokenData.access_token);
    const now = new Date().toISOString();
    let targetUser: User | undefined;

    if (stateCheck.purpose === 'connect' && stateCheck.userId) {
      targetUser = store.db.users.find((u) => u.id === stateCheck.userId);
    }
    if (!targetUser) {
      targetUser = store.db.users.find(
        (u) => !u.isDemo && (u.email.toLowerCase() === ghUser.email.toLowerCase() || u.githubLogin === ghUser.login),
      );
    }
    if (!targetUser) {
      targetUser = {
        id: createId('usr'),
        name: ghUser.name,
        email: ghUser.email.toLowerCase(),
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        role: 'developer',
        avatarUrl: ghUser.avatarUrl,
        githubLogin: ghUser.login,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      store.db.users.push(targetUser);
    } else {
      targetUser.githubLogin = ghUser.login;
      targetUser.avatarUrl = targetUser.avatarUrl || ghUser.avatarUrl;
      targetUser.updatedAt = now;
    }

    // Store GitHub access token encrypted at rest (AES-256-GCM)
    const existingConn = store.db.githubConnections.find((c) => c.userId === targetUser!.id);
    const encrypted = encryptSecret(tokenData.access_token);
    if (existingConn) {
      existingConn.githubUserId = ghUser.id;
      existingConn.login = ghUser.login;
      existingConn.avatarUrl = ghUser.avatarUrl;
      existingConn.profileUrl = ghUser.profileUrl;
      existingConn.encryptedAccessToken = encrypted;
      existingConn.scopes = (tokenData.scope || GITHUB_SCOPE).split(/[ ,]+/).filter(Boolean);
      existingConn.updatedAt = now;
    } else {
      store.db.githubConnections.push({
        id: createId('ghc'),
        userId: targetUser.id,
        githubUserId: ghUser.id,
        login: ghUser.login,
        avatarUrl: ghUser.avatarUrl,
        profileUrl: ghUser.profileUrl,
        encryptedAccessToken: encrypted,
        scopes: (tokenData.scope || GITHUB_SCOPE).split(/[ ,]+/).filter(Boolean),
        connectedAt: now,
        updatedAt: now,
      });
    }

    store.save();
    store.addAudit('github.connected', `user:${targetUser.id}`, `Connected GitHub account @${ghUser.login}`, targetUser.id);

    const sessionToken = createSession(targetUser.id);
    res.cookie(OAUTH_SESSION_COOKIE_NAME, sessionToken, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, undefined, { purpose: stateCheck.purpose, githubLogin: ghUser.login }));
  } catch (err) {
    console.error('OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'GitHub token exchange failed'));
  }
});

app.get('/api/auth/status', (req: AuthedRequest, res) => {
  const { token } = getBearerOrCookieToken(req);
  const session = getSession(token);
  if (!session) {
    res.json({ connected: false, authenticated: false });
    return;
  }
  const user = store.db.users.find((u) => u.id === session.userId);
  const ghConn = store.db.githubConnections.find((c) => c.userId === session.userId);
  res.json({
    authenticated: Boolean(user),
    connected: Boolean(ghConn),
    user: user ? toPublicUser(user) : undefined,
    token: req.cookies?.[OAUTH_SESSION_COOKIE_NAME] === token ? token : undefined,
    github: ghConn
      ? {
          login: ghConn.login,
          avatarUrl: ghConn.avatarUrl,
          profileUrl: ghConn.profileUrl,
          scopes: ghConn.scopes,
          connectedAt: ghConn.connectedAt,
        }
      : null,
  });
});

// ---------- GITHUB INTEGRATION ROUTES ----------
app.get('/api/github/repositories', requireAuth, async (req: AuthedRequest, res) => {
  const ghToken = getDecryptedGitHubToken(req.authUser!.id);
  if (!ghToken) {
    res.json({ connected: false, repositories: [] });
    return;
  }
  try {
    const repositories = await fetchGitHubRepositories(ghToken);
    res.json({ connected: true, repositories });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to retrieve GitHub repositories.',
    });
  }
});

app.get('/api/github/repos/:owner/:repo/detect', requireAuth, async (req: AuthedRequest, res) => {
  const ghToken = getDecryptedGitHubToken(req.authUser!.id);
  if (!ghToken) {
    res.status(400).json({ error: 'Connect your GitHub account first to inspect repositories.' });
    return;
  }
  try {
    const branch = typeof req.query['branch'] === 'string' ? req.query['branch'] : 'main';
    const detected = await detectGitHubRepoConfig(
      ghToken,
      String(req.params['owner']),
      String(req.params['repo']),
      branch,
    );
    res.json({ detected });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Repository detection failed.' });
  }
});

app.get('/api/github/repos/:owner/:repo/runs', requireAuth, async (req: AuthedRequest, res) => {
  const ghToken = getDecryptedGitHubToken(req.authUser!.id);
  if (!ghToken) {
    res.status(400).json({ error: 'Connect your GitHub account to fetch GitHub Actions runs.' });
    return;
  }
  try {
    const runs = await fetchGitHubWorkflowRuns(
      ghToken,
      String(req.params['owner']),
      String(req.params['repo']),
    );
    res.json({ runs });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to fetch workflow runs.' });
  }
});

app.post('/api/github/connect', requireAuth, (_req: AuthedRequest, res) => {
  res.json({
    authorizationEndpoint: '/api/auth/url?purpose=connect',
    configured: Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']),
    callbackUrl: getRedirectUri('/auth/callback'),
  });
});

app.delete('/api/github/disconnect', requireAuth, (req: AuthedRequest, res) => {
  const before = store.db.githubConnections.length;
  store.db.githubConnections = store.db.githubConnections.filter((c) => c.userId !== req.authUser!.id);
  if (store.db.githubConnections.length !== before) {
    store.save();
    store.addAudit('github.disconnected', `user:${req.authUser!.id}`, 'Disconnected GitHub OAuth account', req.authUser!.id, req.ip);
  }
  res.json({ ok: true });
});

// ---------- PROJECTS ROUTES ----------
const projectSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(''),
  repoOwner: z.string().trim().min(1).max(80),
  repoName: z.string().trim().min(1).max(120),
  repoUrl: z.string().trim().optional().default(''),
  defaultBranch: z.string().trim().min(1).max(80).default('main'),
  visibility: z.enum(['public', 'private']).default('public'),
  framework: z.enum(['react', 'nextjs', 'nodejs', 'html', 'vite', 'python']).default('react'),
  packageManager: z.enum(['npm', 'pnpm', 'yarn', 'bun', 'pip', 'none']).default('npm'),
  installCommand: z.string().trim().max(240).optional(),
  testCommand: z.string().trim().max(240).optional(),
  buildCommand: z.string().trim().max(240).optional(),
  outputDirectory: z.string().trim().max(120).default('dist'),
  deployProvider: z.enum(['vercel', 'render', 'github-pages', 'docker']).default('vercel'),
  providerProjectId: z.string().trim().max(120).optional(),
  environment: z.enum(['production', 'preview', 'development']).default('production'),
  hasDockerfile: z.boolean().optional().default(false),
  dockerfileContent: z.string().max(12000).optional(),
  lastCommitSha: z.string().trim().max(40).optional().default('head'),
  lastCommitMessage: z.string().trim().max(200).optional().default('Initial repository import'),
  lastCommitAuthor: z.string().trim().max(80).optional(),
});

app.get('/api/projects', requireAuth, (req: AuthedRequest, res) => {
  const projects = store.db.projects.filter((p) => p.userId === req.authUser!.id);
  res.json({ projects });
});

app.post('/api/projects', requireAuth, (req: AuthedRequest, res) => {
  const parsed = projectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const repoFullName = `${d.repoOwner}/${d.repoName}`;
  const project: Project = {
    id: createId('prj'),
    userId: req.authUser!.id,
    name: d.name,
    description: d.description,
    repoOwner: d.repoOwner,
    repoName: d.repoName,
    repoFullName,
    repoUrl: safeUrl(d.repoUrl) || `https://github.com/${repoFullName}`,
    defaultBranch: d.defaultBranch,
    visibility: d.visibility,
    framework: d.framework,
    packageManager: d.packageManager,
    installCommand: d.installCommand || defaultInstallCommand(d.framework, d.packageManager),
    testCommand: d.testCommand || defaultTestCommand(d.framework),
    buildCommand: d.buildCommand || defaultBuildCommand(d.framework),
    outputDirectory: d.outputDirectory,
    deployProvider: d.deployProvider,
    providerProjectId: d.providerProjectId,
    environment: d.environment,
    hasDockerfile: d.hasDockerfile,
    dockerfileContent: d.dockerfileContent,
    lastCommitSha: d.lastCommitSha,
    lastCommitMessage: d.lastCommitMessage,
    lastCommitAuthor: d.lastCommitAuthor || req.authUser!.name,
    lastCommitDate: now,
    isDemo: req.authUser!.isDemo,
    createdAt: now,
    updatedAt: now,
  };
  store.db.projects.unshift(project);

  // Auto-create initial 7-stage CI/CD pipeline for convenience
  const pipeline: Pipeline = {
    id: createId('pip'),
    userId: req.authUser!.id,
    projectId: project.id,
    name: `${project.name} CI/CD`,
    branch: project.defaultBranch,
    enabled: true,
    autoTriggerOnPush: true,
    includeDockerBuild: project.hasDockerfile,
    dockerImageName: project.hasDockerfile ? `ghcr.io/${repoFullName.toLowerCase()}:latest` : undefined,
    deployProvider: project.deployProvider,
    environment: project.environment,
    workflowFilePath: `.github/workflows/deployflow-${project.repoName.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.yml`,
    stages: buildDefaultStages(project),
    isDemo: req.authUser!.isDemo,
    createdAt: now,
    updatedAt: now,
  };
  store.db.pipelines.unshift(pipeline);
  store.save();

  store.addAudit('project.created', `project:${project.id}`, `Added project ${project.name} (${repoFullName})`, req.authUser!.id, req.ip);
  res.status(201).json({ project, pipeline });
});

app.put('/api/projects/:id', requireAuth, (req: AuthedRequest, res) => {
  const project = store.db.projects.find((p) => p.id === req.params['id'] && p.userId === req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const parsed = projectSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update' });
    return;
  }
  Object.assign(project, parsed.data, {
    repoFullName: `${parsed.data.repoOwner || project.repoOwner}/${parsed.data.repoName || project.repoName}`,
    updatedAt: new Date().toISOString(),
  });
  store.save();
  store.addAudit('project.updated', `project:${project.id}`, `Updated ${project.name}`, req.authUser!.id, req.ip);
  res.json({ project });
});

app.delete('/api/projects/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params['id']);
  const exists = store.db.projects.some((p) => p.id === id && p.userId === req.authUser!.id);
  if (!exists) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  store.db.projects = store.db.projects.filter((p) => !(p.id === id && p.userId === req.authUser!.id));
  store.db.pipelines = store.db.pipelines.filter((p) => !(p.projectId === id && p.userId === req.authUser!.id));
  store.db.envVariables = store.db.envVariables.filter((e) => !(e.projectId === id && e.userId === req.authUser!.id));
  store.save();
  store.addAudit('project.deleted', `project:${id}`, 'Deleted project and linked pipelines', req.authUser!.id, req.ip);
  res.json({ ok: true });
});

// ---------- PIPELINES ROUTES ----------
const stageSchema = z.object({
  id: z.string(),
  order: z.number().int().min(1).max(7),
  key: z.enum(['checkout', 'install', 'validate', 'test', 'build', 'docker', 'deploy']),
  name: z.string().trim().min(1).max(80),
  command: z.string().trim().max(300),
  enabled: z.boolean(),
  optional: z.boolean(),
});

const pipelineSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  branch: z.string().trim().min(1).max(80).default('main'),
  enabled: z.boolean().default(true),
  autoTriggerOnPush: z.boolean().default(true),
  includeDockerBuild: z.boolean().default(false),
  dockerImageName: z.string().trim().max(180).optional(),
  deployProvider: z.enum(['vercel', 'render', 'github-pages', 'docker']).default('vercel'),
  environment: z.enum(['production', 'preview', 'development']).default('production'),
  stages: z.array(stageSchema).optional(),
});

app.get('/api/pipelines', requireAuth, (req: AuthedRequest, res) => {
  const pipelines = store.db.pipelines.filter((p) => p.userId === req.authUser!.id);
  res.json({ pipelines });
});

app.post('/api/pipelines', requireAuth, (req: AuthedRequest, res) => {
  const parsed = pipelineSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pipeline configuration' });
    return;
  }
  const project = store.db.projects.find((p) => p.id === parsed.data.projectId && p.userId === req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Selected project not found.' });
    return;
  }
  const now = new Date().toISOString();
  const pipeline: Pipeline = {
    id: createId('pip'),
    userId: req.authUser!.id,
    projectId: project.id,
    name: parsed.data.name,
    branch: parsed.data.branch,
    enabled: parsed.data.enabled,
    autoTriggerOnPush: parsed.data.autoTriggerOnPush,
    includeDockerBuild: parsed.data.includeDockerBuild,
    dockerImageName: parsed.data.dockerImageName,
    deployProvider: parsed.data.deployProvider,
    environment: parsed.data.environment,
    workflowFilePath: `.github/workflows/deployflow-${project.repoName.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.yml`,
    stages: parsed.data.stages || buildDefaultStages(project),
    isDemo: req.authUser!.isDemo,
    createdAt: now,
    updatedAt: now,
  };
  store.db.pipelines.unshift(pipeline);
  store.save();
  store.addAudit('pipeline.created', `pipeline:${pipeline.id}`, `Created pipeline ${pipeline.name}`, req.authUser!.id, req.ip);
  res.status(201).json({ pipeline });
});

app.put('/api/pipelines/:id', requireAuth, (req: AuthedRequest, res) => {
  const pipeline = store.db.pipelines.find((p) => p.id === req.params['id'] && p.userId === req.authUser!.id);
  if (!pipeline) {
    res.status(404).json({ error: 'Pipeline not found.' });
    return;
  }
  const parsed = pipelineSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pipeline update' });
    return;
  }
  Object.assign(pipeline, parsed.data, { updatedAt: new Date().toISOString() });
  store.save();
  res.json({ pipeline });
});

app.delete('/api/pipelines/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params['id']);
  store.db.pipelines = store.db.pipelines.filter((p) => !(p.id === id && p.userId === req.authUser!.id));
  store.save();
  res.json({ ok: true });
});

app.get('/api/pipelines/:id/yaml', requireAuth, (req: AuthedRequest, res) => {
  const pipeline = store.db.pipelines.find((p) => p.id === req.params['id'] && p.userId === req.authUser!.id);
  if (!pipeline) {
    res.status(404).json({ error: 'Pipeline not found.' });
    return;
  }
  const project = store.db.projects.find((p) => p.id === pipeline.projectId && p.userId === req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const yaml = generateGitHubActionsYaml(project, pipeline);
  res.json({ filePath: pipeline.workflowFilePath, yaml });
});

app.post('/api/pipelines/:id/trigger', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const pipeline = store.db.pipelines.find((p) => p.id === req.params['id'] && p.userId === user.id);
  if (!pipeline) {
    res.status(404).json({ error: 'Pipeline not found.' });
    return;
  }
  if (!pipeline.enabled) {
    res.status(400).json({ error: 'This pipeline is currently disabled. Enable it before triggering.' });
    return;
  }
  const project = store.db.projects.find((p) => p.id === pipeline.projectId && p.userId === user.id);
  if (!project) {
    res.status(404).json({ error: 'Linked project not found.' });
    return;
  }

  const ghToken = getDecryptedGitHubToken(user.id);
  const now = new Date().toISOString();
  const buildNumber = store.nextBuildNumber();
  const stageResults: BuildStageResult[] = pipeline.stages.map((s) => ({
    key: s.key,
    name: s.name,
    status: s.enabled ? 'pending' : 'skipped',
    durationSec: 0,
    command: s.command,
  }));

  // Real GitHub Actions dispatch when user is connected with real account (never pretend!)
  if (!user.isDemo && ghToken) {
    const dispatchRes = await dispatchGitHubWorkflow(
      ghToken,
      project.repoOwner,
      project.repoName,
      pipeline.workflowFilePath,
      pipeline.branch,
    );

    const build: Build = {
      id: createId('bld'),
      buildNumber,
      userId: user.id,
      projectId: project.id,
      projectName: project.name,
      pipelineId: pipeline.id,
      pipelineName: pipeline.name,
      commitSha: project.lastCommitSha,
      commitMessage: project.lastCommitMessage,
      branch: pipeline.branch,
      triggerType: 'manual',
      status: dispatchRes.dispatched ? 'running' : 'failed',
      durationSec: 0,
      testsPassed: 0,
      testsFailed: 0,
      testsExecuted: false,
      stages: stageResults,
      executionMode: 'github_actions',
      isDemo: false,
      createdAt: now,
    };
    store.db.builds.unshift(build);
    emitLog(
      user.id,
      build.id,
      'checkout',
      dispatchRes.dispatched ? 'info' : 'error',
      dispatchRes.message,
      getUserSecretsList(user.id, project.id),
    );
    store.save();
    realtimeHub.emitToUser(user.id, 'build:updated', build);

    res.status(dispatchRes.dispatched ? 202 : 422).json({
      build,
      executionMode: 'github_actions',
      message: dispatchRes.message,
    });
    return;
  }

  // Honest setup gate for real users without GitHub connected
  if (!user.isDemo && !ghToken) {
    res.status(400).json({
      error: 'Connect your GitHub account with OAuth to dispatch real GitHub Actions workflows. DeployFlow will not fabricate a build run.',
      setupRequired: true,
    });
    return;
  }

  // Clearly labeled Demo Workspace pipeline run
  const build: Build = {
    id: createId('bld'),
    buildNumber,
    userId: user.id,
    projectId: project.id,
    projectName: project.name,
    pipelineId: pipeline.id,
    pipelineName: pipeline.name,
    commitSha: project.lastCommitSha,
    commitMessage: project.lastCommitMessage,
    branch: pipeline.branch,
    triggerType: 'manual',
    status: 'pending',
    durationSec: 0,
    testsPassed: 0,
    testsFailed: 0,
    testsExecuted: false,
    stages: stageResults,
    executionMode: 'demo_simulation',
    isDemo: true,
    createdAt: now,
  };
  store.db.builds.unshift(build);
  store.save();

  const ntf = store.addNotification({
    userId: user.id,
    type: 'pipeline_started',
    title: `Demo pipeline started (#${build.buildNumber})`,
    message: `Streaming demo stages for ${project.name} on branch ${pipeline.branch}.`,
    projectId: project.id,
    buildId: build.id,
    isDemo: true,
  });
  realtimeHub.emitToUser(user.id, 'notification:created', ntf);
  realtimeHub.emitToUser(user.id, 'build:updated', build);
  runDemoPipelineExecution(user, project, pipeline, build);

  res.status(202).json({
    build,
    executionMode: 'demo_simulation',
    message: 'Started clearly labeled demo pipeline run. No real GitHub Actions or production deployment was executed.',
  });
});

// ---------- BUILDS & LOGS ROUTES ----------
app.get('/api/builds', requireAuth, (req: AuthedRequest, res) => {
  const builds = store.db.builds
    .filter((b) => b.userId === req.authUser!.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ builds });
});

app.get('/api/builds/:id', requireAuth, (req: AuthedRequest, res) => {
  const build = store.db.builds.find((b) => b.id === req.params['id'] && b.userId === req.authUser!.id);
  if (!build) {
    res.status(404).json({ error: 'Build not found.' });
    return;
  }
  const logs = store.db.buildLogs.filter((l) => l.buildId === build.id);
  res.json({ build, logs });
});

app.get('/api/builds/:id/logs', requireAuth, (req: AuthedRequest, res) => {
  const build = store.db.builds.find((b) => b.id === req.params['id'] && b.userId === req.authUser!.id);
  if (!build) {
    res.status(404).json({ error: 'Build not found.' });
    return;
  }
  const logs = store.db.buildLogs.filter((l) => l.buildId === build.id);
  res.json({ logs });
});

// ---------- DEPLOYMENTS ROUTES ----------
app.get('/api/deployments', requireAuth, (req: AuthedRequest, res) => {
  const deployments = store.db.deployments
    .filter((d) => d.userId === req.authUser!.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ deployments });
});

app.post('/api/deployments', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      projectId: z.string().min(1),
      buildId: z.string().optional(),
      environment: z.enum(['production', 'preview', 'development']).default('production'),
      provider: z.enum(['vercel', 'render', 'github-pages', 'docker']).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid deployment parameters.' });
    return;
  }
  const user = req.authUser!;
  const project = store.db.projects.find((p) => p.id === parsed.data.projectId && p.userId === user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const provider = parsed.data.provider || project.deployProvider;
  const candidateBuild = parsed.data.buildId
    ? store.db.builds.find((b) => b.id === parsed.data.buildId && b.userId === user.id)
    : store.db.builds.find((b) => b.projectId === project.id && b.userId === user.id && b.status === 'successful');

  // Enforce: deployment only proceeds after successful build and test stages
  if (!candidateBuild || candidateBuild.status !== 'successful') {
    res.status(400).json({
      error: 'Deployment blocked: a successful build with passing test checks is required before deploying.',
    });
    return;
  }

  const now = new Date().toISOString();
  if (!user.isDemo) {
    if (provider === 'vercel') {
      const apiRes = await triggerVercelDeployment(project, candidateBuild.commitSha, parsed.data.environment);
      if (!apiRes.ok) {
        res.status(400).json({ error: apiRes.error, setupRequired: true });
        return;
      }
      const dep: Deployment = {
        id: createId('dep'),
        userId: user.id,
        projectId: project.id,
        projectName: project.name,
        buildId: candidateBuild.id,
        branch: candidateBuild.branch,
        commitSha: candidateBuild.commitSha,
        environment: parsed.data.environment,
        provider: 'vercel',
        status: 'running',
        deploymentUrl: apiRes.url,
        providerDeploymentId: apiRes.id,
        durationSec: 0,
        executionMode: 'provider_api',
        isDemo: false,
        createdAt: now,
      };
      store.db.deployments.unshift(dep);
      store.save();
      realtimeHub.emitToUser(user.id, 'deployment:updated', dep);
      res.status(201).json({ deployment: dep });
      return;
    }

    if (provider === 'render') {
      const apiRes = await triggerRenderDeployment(project);
      if (!apiRes.ok) {
        res.status(400).json({ error: apiRes.error, setupRequired: true });
        return;
      }
      const dep: Deployment = {
        id: createId('dep'),
        userId: user.id,
        projectId: project.id,
        projectName: project.name,
        buildId: candidateBuild.id,
        branch: candidateBuild.branch,
        commitSha: candidateBuild.commitSha,
        environment: parsed.data.environment,
        provider: 'render',
        status: 'running',
        providerDeploymentId: apiRes.id,
        durationSec: 0,
        executionMode: 'provider_api',
        isDemo: false,
        createdAt: now,
      };
      store.db.deployments.unshift(dep);
      store.save();
      realtimeHub.emitToUser(user.id, 'deployment:updated', dep);
      res.status(201).json({ deployment: dep });
      return;
    }

    res.status(400).json({
      error: `Configure deployment provider credentials for "${provider}" before running live deployments.`,
      setupRequired: true,
    });
    return;
  }

  // Clearly labeled Demo deployment record
  const dep: Deployment = {
    id: createId('dep'),
    userId: user.id,
    projectId: project.id,
    projectName: project.name,
    buildId: candidateBuild.id,
    branch: candidateBuild.branch,
    commitSha: candidateBuild.commitSha,
    environment: parsed.data.environment,
    provider,
    status: 'successful',
    deploymentUrl: `https://${project.repoName.toLowerCase()}-${parsed.data.environment}-demo.example.app`,
    durationSec: 18,
    executionMode: 'demo_simulation',
    note: 'Demo record — no production deployment executed.',
    isDemo: true,
    createdAt: now,
    finishedAt: now,
  };
  store.db.deployments.unshift(dep);
  store.save();
  const ntf = store.addNotification({
    userId: user.id,
    type: 'deployment_succeeded',
    title: `Demo deployment created (${parsed.data.environment})`,
    message: `${project.name} (${candidateBuild.commitSha}) saved as a demo deployment record.`,
    projectId: project.id,
    deploymentId: dep.id,
    isDemo: true,
  });
  realtimeHub.emitToUser(user.id, 'deployment:updated', dep);
  realtimeHub.emitToUser(user.id, 'notification:created', ntf);
  res.status(201).json({ deployment: dep });
});

app.post('/api/deployments/:id/rollback', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const target = store.db.deployments.find((d) => d.id === req.params['id'] && d.userId === user.id);
  if (!target) {
    res.status(404).json({ error: 'Deployment record not found.' });
    return;
  }
  if (target.status !== 'successful') {
    res.status(400).json({ error: 'You can only roll back to a previous successful deployment.' });
    return;
  }
  if (!user.isDemo) {
    res.status(400).json({
      error: 'Live rollbacks require configured Vercel or Render provider credentials and should be executed through the provider API.',
      setupRequired: true,
    });
    return;
  }
  const now = new Date().toISOString();
  const rollbackDep: Deployment = {
    id: createId('dep'),
    userId: user.id,
    projectId: target.projectId,
    projectName: target.projectName,
    buildId: target.buildId,
    branch: target.branch,
    commitSha: target.commitSha,
    environment: target.environment,
    provider: target.provider,
    status: 'successful',
    deploymentUrl: target.deploymentUrl,
    durationSec: 9,
    rollbackFromId: target.id,
    executionMode: 'demo_simulation',
    note: `Demo rollback to commit ${target.commitSha}.`,
    isDemo: true,
    createdAt: now,
    finishedAt: now,
  };
  store.db.deployments.unshift(rollbackDep);
  store.save();
  const ntf = store.addNotification({
    userId: user.id,
    type: 'rollback_completed',
    title: `Demo rollback completed`,
    message: `${target.projectName} rolled back to commit ${target.commitSha} in ${target.environment}.`,
    projectId: target.projectId,
    deploymentId: rollbackDep.id,
    isDemo: true,
  });
  realtimeHub.emitToUser(user.id, 'deployment:updated', rollbackDep);
  realtimeHub.emitToUser(user.id, 'notification:created', ntf);
  res.status(201).json({ deployment: rollbackDep });
});

app.post('/api/deployments/:id/retry', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const orig = store.db.deployments.find((d) => d.id === req.params['id'] && d.userId === user.id);
  if (!orig) {
    res.status(404).json({ error: 'Deployment not found.' });
    return;
  }
  if (!user.isDemo) {
    res.status(400).json({
      error: 'Retrying a live deployment requires Vercel or Render API credentials.',
      setupRequired: true,
    });
    return;
  }
  const now = new Date().toISOString();
  const retry: Deployment = {
    ...orig,
    id: createId('dep'),
    status: 'successful',
    note: `Demo retry of ${orig.id} (${orig.commitSha}).`,
    createdAt: now,
    finishedAt: now,
  };
  store.db.deployments.unshift(retry);
  store.save();
  realtimeHub.emitToUser(user.id, 'deployment:updated', retry);
  res.status(201).json({ deployment: retry });
});

// ---------- ENVIRONMENT VARIABLES (AES-256-GCM encrypted at rest, masked in responses) ----------
app.get('/api/env', requireAuth, (req: AuthedRequest, res) => {
  const projectId = typeof req.query['projectId'] === 'string' ? req.query['projectId'] : undefined;
  const rows = store.db.envVariables
    .filter((e) => e.userId === req.authUser!.id && (!projectId || e.projectId === projectId))
    .map((e) => {
      const raw = e.isSecret ? null : decryptSecret(e.encryptedValue);
      return {
        id: e.id,
        projectId: e.projectId,
        key: e.key,
        environment: e.environment,
        isSecret: e.isSecret,
        valuePreview: e.isSecret ? maskValue(true) : raw || '',
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      };
    });
  res.json({ variables: rows });
});

const envSchema = z.object({
  projectId: z.string().min(1),
  key: z.string().trim().regex(/^[A-Z][A-Z0-9_]*$/, 'Key must be uppercase letters, numbers, and underscores'),
  value: z.string().min(1).max(4000),
  environment: z.enum(['production', 'preview', 'development']).default('production'),
  isSecret: z.boolean().default(true),
});

app.post('/api/env', requireAuth, (req: AuthedRequest, res) => {
  const parsed = envSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid environment variable' });
    return;
  }
  const project = store.db.projects.find((p) => p.id === parsed.data.projectId && p.userId === req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const now = new Date().toISOString();
  const entry = {
    id: createId('env'),
    userId: req.authUser!.id,
    projectId: parsed.data.projectId,
    key: parsed.data.key,
    encryptedValue: encryptSecret(parsed.data.value),
    environment: parsed.data.environment,
    isSecret: parsed.data.isSecret,
    createdAt: now,
    updatedAt: now,
  };
  store.db.envVariables.unshift(entry);
  store.save();
  store.addAudit('env.created', `env:${entry.key}`, `Added ${entry.environment} variable for ${project.name}`, req.authUser!.id, req.ip);
  res.status(201).json({
    variable: {
      id: entry.id,
      projectId: entry.projectId,
      key: entry.key,
      environment: entry.environment,
      isSecret: entry.isSecret,
      valuePreview: entry.isSecret ? maskValue(true) : parsed.data.value,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    },
  });
});

app.delete('/api/env/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = String(req.params['id']);
  store.db.envVariables = store.db.envVariables.filter((e) => !(e.id === id && e.userId === req.authUser!.id));
  store.save();
  store.addAudit('env.deleted', `env:${id}`, 'Deleted environment variable', req.authUser!.id, req.ip);
  res.json({ ok: true });
});

// ---------- DOCKER VALIDATION (static analysis only — never executes docker on web server) ----------
app.get('/api/docker/projects', requireAuth, (req: AuthedRequest, res) => {
  const items = store.db.projects
    .filter((p) => p.userId === req.authUser!.id)
    .map((p) => ({
      projectId: p.id,
      projectName: p.name,
      repoFullName: p.repoFullName,
      framework: p.framework,
      hasDockerfile: p.hasDockerfile,
      dockerfileContent: p.dockerfileContent || '',
      validation: p.dockerfileContent ? validateDockerfile(p.dockerfileContent) : null,
    }));
  res.json({ items });
});

app.post('/api/docker/validate', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      content: z.string().max(20000),
      projectId: z.string().optional(),
      save: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Dockerfile payload.' });
    return;
  }
  const result = validateDockerfile(parsed.data.content);
  if (parsed.data.save && parsed.data.projectId) {
    const project = store.db.projects.find((p) => p.id === parsed.data.projectId && p.userId === req.authUser!.id);
    if (project) {
      project.hasDockerfile = parsed.data.content.trim().length > 0;
      project.dockerfileContent = parsed.data.content;
      project.updatedAt = new Date().toISOString();
      store.save();
    }
  }
  res.json({ validation: result });
});

// ---------- NOTIFICATIONS ----------
app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const notifications = store.db.notifications
    .filter((n) => n.userId === req.authUser!.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const unreadCount = notifications.filter((n) => !n.read).length;
  res.json({ notifications, unreadCount });
});

app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
  const item = store.db.notifications.find((n) => n.id === req.params['id'] && n.userId === req.authUser!.id);
  if (item) {
    item.read = true;
    store.save();
  }
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  for (const n of store.db.notifications) {
    if (n.userId === req.authUser!.id) n.read = true;
  }
  store.save();
  res.json({ ok: true });
});

// ---------- ANALYTICS (computed strictly from stored records) ----------
app.get('/api/analytics', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const projects = store.db.projects.filter((p) => p.userId === uid);
  const pipelines = store.db.pipelines.filter((p) => p.userId === uid);
  const builds = store.db.builds.filter((b) => b.userId === uid);
  const deployments = store.db.deployments.filter((d) => d.userId === uid);

  const successfulBuilds = builds.filter((b) => b.status === 'successful').length;
  const failedBuilds = builds.filter((b) => b.status === 'failed').length;
  const successfulDeploys = deployments.filter((d) => d.status === 'successful').length;
  const failedDeploys = deployments.filter((d) => d.status === 'failed').length;
  const completedBuilds = builds.filter((b) => b.durationSec > 0);
  const avgBuildDurationSec =
    completedBuilds.length > 0
      ? Math.round(completedBuilds.reduce((acc, b) => acc + b.durationSec, 0) / completedBuilds.length)
      : 0;
  const successRate =
    deployments.length > 0
      ? Math.round((successfulDeploys / deployments.length) * 100)
      : builds.length > 0
        ? Math.round((successfulBuilds / builds.length) * 100)
        : 0;

  // 7-day trend buckets
  const dailyMap = new Map<string, { date: string; label: string; deployments: number; successful: number; failed: number; avgDuration: number; durationSamples: number }>();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    dailyMap.set(key, { date: key, label, deployments: 0, successful: 0, failed: 0, avgDuration: 0, durationSamples: 0 });
  }
  for (const b of builds) {
    const key = b.createdAt.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (!bucket) continue;
    if (b.status === 'successful') bucket.successful += 1;
    if (b.status === 'failed') bucket.failed += 1;
    if (b.durationSec > 0) {
      bucket.avgDuration += b.durationSec;
      bucket.durationSamples += 1;
    }
  }
  for (const d of deployments) {
    const key = d.createdAt.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.deployments += 1;
  }
  const dailyTrends = Array.from(dailyMap.values()).map((row) => ({
    date: row.date,
    label: row.label,
    deployments: row.deployments,
    successful: row.successful,
    failed: row.failed,
    avgDuration: row.durationSamples > 0 ? Math.round(row.avgDuration / row.durationSamples) : 0,
  }));

  const projectActivity = projects.map((p) => ({
    name: p.name,
    builds: builds.filter((b) => b.projectId === p.id).length,
    deployments: deployments.filter((d) => d.projectId === p.id).length,
    successful: builds.filter((b) => b.projectId === p.id && b.status === 'successful').length,
    failed: builds.filter((b) => b.projectId === p.id && b.status === 'failed').length,
  }));

  res.json({
    kpis: {
      totalProjects: projects.length,
      totalPipelines: pipelines.length,
      activePipelines: pipelines.filter((p) => p.enabled).length,
      totalBuilds: builds.length,
      successfulBuilds,
      failedBuilds,
      totalDeployments: deployments.length,
      successfulDeployments: successfulDeploys,
      failedDeployments: failedDeploys,
      successRate,
      avgBuildDurationSec,
    },
    dailyTrends,
    projectActivity,
  });
});

// ---------- AUDIT LOGS & WEBHOOK EVENTS ----------
app.get('/api/audit-logs', requireAuth, (req: AuthedRequest, res) => {
  const logs = store.db.auditLogs
    .filter((a) => a.userId === req.authUser!.id)
    .slice(0, 50);
  res.json({ logs });
});

app.get('/api/webhooks/events', requireAuth, (req: AuthedRequest, res) => {
  const events = store.db.webhookEvents
    .filter((e) => e.userId === req.authUser!.id)
    .slice(0, 30);
  res.json({ events });
});

// ---------- GITHUB WEBHOOK RECEIVER (HMAC-SHA256 verified) ----------
app.post('/api/webhooks/github', async (req: AuthedRequest, res) => {
  const eventType = String(req.headers['x-github-event'] || 'unknown');
  const deliveryId = String(req.headers['x-github-delivery'] || createId('del'));
  const signature = req.headers['x-hub-signature-256'] as string | undefined;
  const secret = process.env['GITHUB_WEBHOOK_SECRET'];

  if (!secret) {
    res.status(503).json({
      error: 'GITHUB_WEBHOOK_SECRET is not configured. Webhook rejected for security.',
    });
    return;
  }

  const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');
  const signatureValid = verifyGitHubWebhookSignature(rawBody, signature, secret);
  const payload = req.body as {
    ref?: string;
    repository?: { full_name?: string };
    head_commit?: { id?: string; message?: string };
    sender?: { login?: string };
  };
  const repoFullName = payload.repository?.full_name || 'unknown/repo';

  if (!signatureValid) {
    store.db.webhookEvents.unshift({
      id: createId('wh'),
      eventType,
      deliveryId,
      repository: repoFullName,
      signatureValid: false,
      status: 'rejected',
      receivedAt: new Date().toISOString(),
    });
    store.save();
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  if (eventType !== 'push') {
    store.db.webhookEvents.unshift({
      id: createId('wh'),
      eventType,
      deliveryId,
      repository: repoFullName,
      signatureValid: true,
      status: 'ignored',
      receivedAt: new Date().toISOString(),
    });
    store.save();
    res.json({ ok: true, status: 'ignored', reason: `Event "${eventType}" acknowledged.` });
    return;
  }

  const branch = (payload.ref || '').replace('refs/heads/', '');
  const commitSha = (payload.head_commit?.id || '').slice(0, 7);
  const commitMessage = payload.head_commit?.message?.split('\n')[0] || 'Push commit';
  const matchedProject = store.db.projects.find(
    (p) => !p.isDemo && p.repoFullName.toLowerCase() === repoFullName.toLowerCase(),
  );

  let triggeredPipelineId: string | undefined;
  if (matchedProject) {
    matchedProject.lastCommitSha = commitSha || matchedProject.lastCommitSha;
    matchedProject.lastCommitMessage = commitMessage;
    matchedProject.lastCommitDate = new Date().toISOString();

    const pipeline = store.db.pipelines.find(
      (pip) =>
        pip.projectId === matchedProject.id &&
        pip.enabled &&
        pip.autoTriggerOnPush &&
        pip.branch === branch,
    );
    if (pipeline) {
      triggeredPipelineId = pipeline.id;
      const ghToken = getDecryptedGitHubToken(matchedProject.userId);
      if (ghToken) {
        await dispatchGitHubWorkflow(
          ghToken,
          matchedProject.repoOwner,
          matchedProject.repoName,
          pipeline.workflowFilePath,
          pipeline.branch,
        );
      }
      const ntf = store.addNotification({
        userId: matchedProject.userId,
        type: 'webhook_received',
        title: `Push webhook received`,
        message: `${repoFullName}@${branch} (${commitSha}) triggered ${pipeline.name}.`,
        projectId: matchedProject.id,
        isDemo: false,
      });
      realtimeHub.emitToUser(matchedProject.userId, 'notification:created', ntf);
    }
  }

  const eventRecord = {
    id: createId('wh'),
    userId: matchedProject?.userId,
    eventType,
    deliveryId,
    repository: repoFullName,
    branch,
    commitSha,
    commitMessage,
    sender: payload.sender?.login,
    signatureValid: true,
    triggeredPipelineId,
    status: triggeredPipelineId ? ('processed' as const) : ('ignored' as const),
    receivedAt: new Date().toISOString(),
  };
  store.db.webhookEvents.unshift(eventRecord);
  store.save();
  if (matchedProject?.userId) {
    realtimeHub.emitToUser(matchedProject.userId, 'webhook:received', eventRecord);
  }
  res.json({ ok: true, triggeredPipelineId });
});

// Unknown API route handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

// ---------- START SERVER WITH WEBSOCKETS & VITE ----------
async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);
  realtimeHub.attach(httpServer);

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`DeployFlow server running on http://0.0.0.0:${port}`);
  });
}

startServer();
