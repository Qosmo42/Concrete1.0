import { safeUrl } from './security.ts';
import type { FrameworkType, PackageManager, Project } from './types.ts';

export interface DetectedRepoConfig {
  framework: FrameworkType;
  packageManager: PackageManager;
  installCommand: string;
  buildCommand: string;
  testCommand: string;
  outputDirectory: string;
  hasDockerfile: boolean;
  dockerfileContent?: string;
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
  lastCommitSha?: string;
  lastCommitMessage?: string;
  lastCommitAuthor?: string;
}

const GITHUB_API = 'https://api.github.com';

async function ghFetch(path: string, accessToken: string, init?: RequestInit): Promise<Response> {
  return fetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${accessToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'DeployFlow-CI-CD',
      ...(init?.headers || {}),
    },
  });
}

export async function fetchGitHubUser(accessToken: string): Promise<{
  id: string;
  login: string;
  name: string;
  email: string;
  avatarUrl: string;
  profileUrl: string;
}> {
  const resp = await ghFetch('/user', accessToken);
  if (!resp.ok) {
    throw new Error(`GitHub user lookup failed (${resp.status})`);
  }
  const user = (await resp.json()) as {
    id: number;
    login: string;
    name?: string;
    email?: string;
    avatar_url: string;
    html_url: string;
  };
  let email = user.email || '';
  if (!email) {
    try {
      const emailsResp = await ghFetch('/user/emails', accessToken);
      if (emailsResp.ok) {
        const list = (await emailsResp.json()) as Array<{ email: string; primary: boolean; verified: boolean }>;
        const primary = list.find((e) => e.primary && e.verified) || list.find((e) => e.verified) || list[0];
        if (primary) email = primary.email;
      }
    } catch {
      // Optional scope fallback
    }
  }
  return {
    id: String(user.id),
    login: user.login,
    name: user.name || user.login,
    email: email || `${user.login}@users.noreply.github.com`,
    avatarUrl: user.avatar_url,
    profileUrl: user.html_url,
  };
}

export async function fetchGitHubRepositories(accessToken: string): Promise<GitHubRepoSummary[]> {
  const resp = await ghFetch('/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator', accessToken);
  if (!resp.ok) {
    throw new Error(`GitHub repositories fetch failed (${resp.status})`);
  }
  const repos = (await resp.json()) as Array<{
    id: number;
    name: string;
    full_name: string;
    owner: { login: string };
    description: string | null;
    html_url: string;
    default_branch: string;
    private: boolean;
    language: string | null;
    updated_at: string;
    pushed_at: string;
    stargazers_count: number;
  }>;

  return repos.map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    description: r.description || '',
    htmlUrl: safeUrl(r.html_url) || 'https://github.com',
    defaultBranch: r.default_branch || 'main',
    visibility: r.private ? 'private' : 'public',
    language: r.language,
    updatedAt: r.updated_at,
    pushedAt: r.pushed_at,
    stars: r.stargazers_count,
  }));
}

export async function detectGitHubRepoConfig(
  accessToken: string,
  owner: string,
  repo: string,
  branch: string,
): Promise<DetectedRepoConfig & { lastCommitSha: string; lastCommitMessage: string; lastCommitAuthor: string; lastCommitDate: string }> {
  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const safeBranch = encodeURIComponent(branch || 'main');

  const filesResp = await ghFetch(`/repos/${safeOwner}/${safeRepo}/contents?ref=${safeBranch}`, accessToken);
  const files: string[] = [];
  if (filesResp.ok) {
    const entries = (await filesResp.json()) as Array<{ name: string; type: string }>;
    if (Array.isArray(entries)) {
      for (const e of entries) files.push(e.name);
    }
  }

  let packageManager: PackageManager = 'npm';
  if (files.includes('pnpm-lock.yaml')) packageManager = 'pnpm';
  else if (files.includes('yarn.lock')) packageManager = 'yarn';
  else if (files.includes('bun.lockb') || files.includes('bun.lock')) packageManager = 'bun';
  else if (files.includes('requirements.txt') || files.includes('pyproject.toml')) packageManager = 'pip';
  else if (!files.includes('package.json')) packageManager = 'none';

  let framework: FrameworkType = 'html';
  let buildCommand = 'echo "Static assets ready"';
  let testCommand = 'echo "No tests configured"';
  let outputDirectory = '.';

  if (files.includes('package.json')) {
    const pkgResp = await ghFetch(`/repos/${safeOwner}/${safeRepo}/contents/package.json?ref=${safeBranch}`, accessToken);
    if (pkgResp.ok) {
      const pkgData = (await pkgResp.json()) as { content?: string; encoding?: string };
      if (pkgData.content && pkgData.encoding === 'base64') {
        try {
          const pkgJson = JSON.parse(Buffer.from(pkgData.content, 'base64').toString('utf8')) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
            scripts?: Record<string, string>;
          };
          const deps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
          if (deps['next']) {
            framework = 'nextjs';
            outputDirectory = '.next';
          } else if (deps['vite']) {
            framework = 'vite';
            outputDirectory = 'dist';
          } else if (deps['react']) {
            framework = 'react';
            outputDirectory = 'build';
          } else if (deps['express'] || deps['fastify'] || deps['nestjs']) {
            framework = 'nodejs';
            outputDirectory = 'dist';
          } else {
            framework = 'nodejs';
            outputDirectory = 'dist';
          }

          const runPrefix = packageManager === 'pnpm' ? 'pnpm' : packageManager === 'yarn' ? 'yarn' : 'npm run';
          buildCommand = pkgJson.scripts?.['build'] ? `${runPrefix} build` : 'echo "No build script"';
          testCommand = pkgJson.scripts?.['test'] ? `${packageManager === 'npm' ? 'npm' : packageManager} test` : 'echo "No test script"';
        } catch {
          framework = 'nodejs';
        }
      }
    }
  } else if (files.includes('requirements.txt') || files.includes('pyproject.toml')) {
    framework = 'python';
    packageManager = 'pip';
    buildCommand = 'python -m compileall .';
    testCommand = 'pytest';
    outputDirectory = '.';
  }

  let hasDockerfile = files.some((f) => f.toLowerCase() === 'dockerfile');
  let dockerfileContent: string | undefined;
  if (hasDockerfile) {
    const dfName = files.find((f) => f.toLowerCase() === 'dockerfile') || 'Dockerfile';
    const dfResp = await ghFetch(`/repos/${safeOwner}/${safeRepo}/contents/${encodeURIComponent(dfName)}?ref=${safeBranch}`, accessToken);
    if (dfResp.ok) {
      const dfData = (await dfResp.json()) as { content?: string; encoding?: string };
      if (dfData.content && dfData.encoding === 'base64') {
        dockerfileContent = Buffer.from(dfData.content, 'base64').toString('utf8');
      }
    }
  }

  let lastCommitSha = 'unknown';
  let lastCommitMessage = 'No commits retrieved';
  let lastCommitAuthor = owner;
  let lastCommitDate = new Date().toISOString();

  const commitsResp = await ghFetch(`/repos/${safeOwner}/${safeRepo}/commits?sha=${safeBranch}&per_page=1`, accessToken);
  if (commitsResp.ok) {
    const commits = (await commitsResp.json()) as Array<{
      sha: string;
      commit: { message: string; author: { name: string; date: string } };
    }>;
    if (commits[0]) {
      lastCommitSha = commits[0].sha.slice(0, 7);
      lastCommitMessage = commits[0].commit.message.split('\n')[0];
      lastCommitAuthor = commits[0].commit.author.name;
      lastCommitDate = commits[0].commit.author.date;
    }
  }

  const installCommand =
    packageManager === 'pnpm'
      ? 'pnpm install --frozen-lockfile'
      : packageManager === 'yarn'
        ? 'yarn install --frozen-lockfile'
        : packageManager === 'bun'
          ? 'bun install --frozen-lockfile'
          : packageManager === 'pip'
            ? 'pip install -r requirements.txt'
            : packageManager === 'npm'
              ? 'npm ci'
              : 'echo "No install step"';

  return {
    framework,
    packageManager,
    installCommand,
    buildCommand,
    testCommand,
    outputDirectory,
    hasDockerfile,
    dockerfileContent,
    lastCommitSha,
    lastCommitMessage,
    lastCommitAuthor,
    lastCommitDate,
  };
}

export async function fetchGitHubWorkflowRuns(
  accessToken: string,
  owner: string,
  repo: string,
): Promise<Array<{
  id: number;
  name: string;
  headBranch: string;
  headSha: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  event: string;
}>> {
  const resp = await ghFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=15`,
    accessToken,
  );
  if (!resp.ok) {
    throw new Error(`Unable to fetch GitHub Actions runs (${resp.status})`);
  }
  const data = (await resp.json()) as {
    workflow_runs?: Array<{
      id: number;
      name: string;
      head_branch: string;
      head_sha: string;
      status: string;
      conclusion: string | null;
      html_url: string;
      created_at: string;
      updated_at: string;
      event: string;
    }>;
  };
  return (data.workflow_runs || []).map((r) => ({
    id: r.id,
    name: r.name,
    headBranch: r.head_branch,
    headSha: r.head_sha.slice(0, 7),
    status: r.status,
    conclusion: r.conclusion,
    htmlUrl: safeUrl(r.html_url) || 'https://github.com',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    event: r.event,
  }));
}

export async function dispatchGitHubWorkflow(
  accessToken: string,
  owner: string,
  repo: string,
  workflowFile: string,
  branch: string,
): Promise<{ dispatched: boolean; message: string }> {
  const wfName = workflowFile.split('/').pop() || workflowFile;
  const resp = await ghFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(wfName)}/dispatches`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ref: branch }),
    },
  );
  if (resp.status === 204) {
    return { dispatched: true, message: `GitHub Actions workflow "${wfName}" dispatched on branch "${branch}".` };
  }
  const body = await resp.text();
  return {
    dispatched: false,
    message: `GitHub returned ${resp.status}. Ensure ${workflowFile} exists on branch "${branch}" and supports workflow_dispatch. Details: ${body.slice(0, 180)}`,
  };
}

export interface DockerfileValidationResult {
  valid: boolean;
  baseImages: string[];
  exposedPorts: string[];
  isMultiStage: boolean;
  usesNonRootUser: boolean;
  issues: Array<{ severity: 'error' | 'warning' | 'info'; message: string }>;
}

export function validateDockerfile(content: string): DockerfileValidationResult {
  const trimmed = content.trim();
  const issues: DockerfileValidationResult['issues'] = [];
  if (!trimmed) {
    return {
      valid: false,
      baseImages: [],
      exposedPorts: [],
      isMultiStage: false,
      usesNonRootUser: false,
      issues: [{ severity: 'error', message: 'Dockerfile content is empty.' }],
    };
  }

  const lines = trimmed.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const baseImages: string[] = [];
  const exposedPorts: string[] = [];
  let usesNonRootUser = false;

  for (const line of lines) {
    const fromMatch = /^FROM\s+(\S+)/i.exec(line);
    if (fromMatch) {
      baseImages.push(fromMatch[1]);
      if (fromMatch[1].endsWith(':latest') || !fromMatch[1].includes(':')) {
        issues.push({
          severity: 'warning',
          message: `Base image "${fromMatch[1]}" uses an unpinned or :latest tag. Pin a specific version for reproducible builds.`,
        });
      }
    }
    const exposeMatch = /^EXPOSE\s+(.+)$/i.exec(line);
    if (exposeMatch) exposedPorts.push(exposeMatch[1]);

    const userMatch = /^USER\s+(\S+)/i.exec(line);
    if (userMatch && userMatch[1].toLowerCase() !== 'root' && userMatch[1] !== '0') {
      usesNonRootUser = true;
    }

    if (/^ENV\s+.*(SECRET|PASSWORD|TOKEN|API_KEY)=/i.test(line)) {
      issues.push({
        severity: 'error',
        message: 'Avoid hardcoding secrets or tokens inside ENV instructions. Pass secrets at runtime.',
      });
    }
  }

  if (baseImages.length === 0) {
    issues.push({ severity: 'error', message: 'Dockerfile must start with a valid FROM instruction.' });
  }
  if (!lines.some((l) => /^(CMD|ENTRYPOINT)\s+/i.test(l))) {
    issues.push({ severity: 'warning', message: 'No CMD or ENTRYPOINT instruction found.' });
  }
  if (!usesNonRootUser) {
    issues.push({
      severity: 'warning',
      message: 'Container runs as root by default. Add a non-root USER instruction for improved security.',
    });
  }
  if (baseImages.length === 1) {
    issues.push({
      severity: 'info',
      message: 'Consider using a multi-stage build to shrink final image size and reduce attack surface.',
    });
  }

  const hasError = issues.some((i) => i.severity === 'error');
  return {
    valid: !hasError,
    baseImages,
    exposedPorts,
    isMultiStage: baseImages.length > 1,
    usesNonRootUser,
    issues,
  };
}

export async function triggerVercelDeployment(
  project: Project,
  commitSha: string,
  environment: 'production' | 'preview' | 'development',
): Promise<{ ok: boolean; url?: string; id?: string; error?: string }> {
  const token = process.env['VERCEL_TOKEN'];
  if (!token) {
    return { ok: false, error: 'VERCEL_TOKEN is not configured in server environment secrets.' };
  }
  const teamId = process.env['VERCEL_TEAM_ID'];
  const qs = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
  try {
    const resp = await fetch(`https://api.vercel.com/v13/deployments${qs}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: project.repoName.toLowerCase(),
        target: environment === 'production' ? 'production' : undefined,
        gitSource: {
          type: 'github',
          repo: project.repoFullName,
          ref: project.defaultBranch,
          sha: commitSha !== 'unknown' ? commitSha : undefined,
        },
      }),
    });
    const data = (await resp.json()) as { id?: string; url?: string; error?: { message?: string } };
    if (!resp.ok || !data.url) {
      return { ok: false, error: data.error?.message || `Vercel API error (${resp.status})` };
    }
    return { ok: true, id: data.id, url: `https://${data.url}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Vercel request failed' };
  }
}

export async function triggerRenderDeployment(
  project: Project,
): Promise<{ ok: boolean; id?: string; url?: string; error?: string }> {
  const apiKey = process.env['RENDER_API_KEY'];
  if (!apiKey) {
    return { ok: false, error: 'RENDER_API_KEY is not configured in server environment secrets.' };
  }
  if (!project.providerProjectId) {
    return { ok: false, error: 'Configure a Render Service ID in Project Settings before deploying.' };
  }
  try {
    const resp = await fetch(
      `https://api.render.com/v1/services/${encodeURIComponent(project.providerProjectId)}/deploys`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ clearCache: 'do_not_clear' }),
      },
    );
    const data = (await resp.json()) as { id?: string; message?: string };
    if (!resp.ok) {
      return { ok: false, error: data.message || `Render API error (${resp.status})` };
    }
    return { ok: true, id: data.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Render request failed' };
  }
}
