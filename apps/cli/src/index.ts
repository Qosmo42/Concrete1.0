#!/usr/bin/env node
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  buildSmokeFixtures,
  compileThemeFromDir,
  isValidThemeKey,
  renderThemePage,
  validateFaqThemeDir,
  type FaqPortalDetailContext,
  type FaqPortalHomeContext,
  type FaqPortalListContext,
  type FaqPortalUnavailableContext,
} from '@omnidesk/faq-engine';

const CLI_VERSION = '1.4.0';
const CRED_DIR = path.join(os.homedir(), '.omnidesk');
const CRED_FILE = path.join(CRED_DIR, 'credentials.json');

const ALLOWED_SOURCE_TOP_ENTRIES = [
  'package.json',
  'package-lock.json',
  'tsconfig.base.json',
  '.gitignore',
  '.env.example',
  '.env.production.example',
  'README.md',
  'docker-compose.yml',
  'docker-compose.prod.yml',
  'apps',
  'packages',
  'infra',
  'docs',
  'prototype',
  'skills',
];

const EXCLUDED_SOURCE_DIRS = new Set([
  'node_modules',
  'dist',
  '.venv',
  '__pycache__',
  '.git',
  'data',
  '.turbo',
  '.cache',
]);

function isExcludedSourceRelPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized) return false;
  const parts = normalized.split('/').filter(Boolean);
  for (const seg of parts) {
    if (EXCLUDED_SOURCE_DIRS.has(seg)) return true;
    if (seg === '.DS_Store' || seg === 'Thumbs.db' || seg.startsWith('._')) return true;
  }
  const base = (parts[parts.length - 1] || '').toLowerCase();
  if (
    (base === '.env' || base.startsWith('.env.')) &&
    base !== '.env.example' &&
    base !== '.env.production.example'
  ) {
    return true;
  }
  if (
    base === 'credentials.json' ||
    base.endsWith('.pyc') ||
    base.endsWith('.log') ||
    base.endsWith('.pem') ||
    base.endsWith('.key')
  ) {
    return true;
  }
  if (parts[0] === 'skills' && base.endsWith('.zip')) return true;
  return false;
}

function collectCleanSourceFiles(rootDir: string): {
  relFiles: string[];
  totalBytes: number;
} {
  const relFiles: string[] = [];
  let totalBytes = 0;

  const walk = (rel: string) => {
    if (isExcludedSourceRelPath(rel)) return;
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) return;
    const st = fs.lstatSync(abs);
    if (st.isSymbolicLink()) return;
    if (st.isFile()) {
      relFiles.push(rel.replace(/\\/g, '/'));
      totalBytes += st.size;
      return;
    }
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(abs)) {
        walk(path.join(rel, entry));
      }
    }
  };

  for (const top of ALLOWED_SOURCE_TOP_ENTRIES) {
    if (fs.existsSync(path.join(rootDir, top))) {
      walk(top);
    }
  }
  relFiles.sort();
  return { relFiles, totalBytes };
}

interface ProfileCred {
  serverUrl: string;
  webUrl: string;
  token: string;
  deviceId: string;
  deviceName: string;
  scopes: string[];
  savedAt: string;
}

interface CredStore {
  defaultProfile: string;
  profiles: Record<string, ProfileCred>;
}

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const cur = argv[i];
    if (cur.startsWith('--')) {
      const eqIdx = cur.indexOf('=');
      if (eqIdx > 2) {
        flags[cur.slice(2, eqIdx)] = cur.slice(eqIdx + 1);
      } else {
        const key = cur.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (cur === '-h') {
      flags['help'] = true;
    } else if (cur === '-v') {
      flags['version'] = true;
    } else {
      positionals.push(cur);
    }
  }
  return { positionals, flags };
}

function getStrFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const v = flags[name];
  return typeof v === 'string' ? v : undefined;
}

function getBoolFlag(flags: Record<string, string | boolean>, name: string): boolean {
  const v = flags[name];
  return v === true || v === 'true' || v === '1';
}

function parseSiteIdsFlag(raw?: string): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'all' || trimmed === 'global') return [];
  return trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function readCredStore(): CredStore {
  if (!fs.existsSync(CRED_FILE)) {
    return { defaultProfile: 'default', profiles: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CRED_FILE, 'utf8')) as Partial<CredStore>;
    return {
      defaultProfile: parsed.defaultProfile || 'default',
      profiles: parsed.profiles || {},
    };
  } catch {
    return { defaultProfile: 'default', profiles: {} };
  }
}

function writeCredStore(store: CredStore): void {
  fs.mkdirSync(CRED_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(CRED_FILE, JSON.stringify(store, null, 2), { mode: 0o600 });
  try {
    fs.chmodSync(CRED_FILE, 0o600);
  } catch {
    // ignore on Windows
  }
}

function resolveProfile(flags: Record<string, string | boolean>): {
  profileName: string;
  cred: ProfileCred | null;
  serverUrl: string;
} {
  const store = readCredStore();
  const profileName = getStrFlag(flags, 'profile') || store.defaultProfile || 'default';
  const cred = store.profiles[profileName] || null;
  const serverUrl = (
    getStrFlag(flags, 'server') ||
    cred?.serverUrl ||
    process.env.OMNIDESK_SERVER_URL ||
    'http://127.0.0.1:8788'
  ).replace(/\/+$/, '');
  return { profileName, cred, serverUrl };
}

function output(data: unknown, asJson: boolean, humanText?: string): void {
  if (asJson) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (humanText) {
    console.log(humanText);
    return;
  }
  console.log(JSON.stringify(data, null, 2));
}

function fail(message: string, code = 1, asJson = false): never {
  if (asJson) {
    console.error(JSON.stringify({ ok: false, error: message, exitCode: code }));
  } else {
    console.error(`[omnidesk] 错误: ${message}`);
  }
  process.exit(code);
}

async function apiRequest<T = any>(
  flags: Record<string, string | boolean>,
  method: string,
  apiPath: string,
  options?: { body?: unknown; formData?: FormData; requireAuth?: boolean },
): Promise<T> {
  const asJson = getBoolFlag(flags, 'json');
  const { cred, serverUrl } = resolveProfile(flags);
  const requireAuth = options?.requireAuth !== false;
  if (requireAuth && !cred?.token) {
    fail('当前 Profile 未绑定设备令牌，请先执行: omnidesk auth login --server <url> --name "<设备名>"', 3, asJson);
  }

  const headers: Record<string, string> = {};
  if (cred?.token) {
    headers['Authorization'] = `Bearer ${cred.token}`;
  }
  let body: BodyInit | undefined;
  if (options?.formData) {
    body = options.formData;
  } else if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const url = `${serverUrl}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  let res: Response;
  try {
    res = await fetch(url, { method, headers, body });
  } catch (err) {
    fail(`无法连接服务器 ${serverUrl}: ${err instanceof Error ? err.message : String(err)}`, 5, asJson);
  }

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }

  if (!res.ok) {
    const msg = parsed?.message
      ? Array.isArray(parsed.message)
        ? parsed.message.join('; ')
        : String(parsed.message)
      : text || `HTTP ${res.status}`;
    const exitCode = res.status === 401 ? 3 : res.status === 403 ? 4 : res.status >= 500 ? 5 : 2;
    fail(`${msg} (HTTP ${res.status})`, exitCode, asJson);
  }
  return parsed as T;
}

async function apiDownloadBuffer(
  flags: Record<string, string | boolean>,
  apiPath: string,
): Promise<{ buffer: Buffer; headers: Headers }> {
  const asJson = getBoolFlag(flags, 'json');
  const { cred, serverUrl } = resolveProfile(flags);
  if (!cred?.token) {
    fail('当前 Profile 未绑定设备令牌，请先执行 omnidesk auth login', 3, asJson);
  }
  const url = `${serverUrl}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${cred.token}` } });
  } catch (err) {
    fail(`下载请求失败: ${err instanceof Error ? err.message : String(err)}`, 5, asJson);
  }
  if (!res.ok) {
    fail(`下载失败 (HTTP ${res.status}): ${await res.text()}`, res.status === 404 ? 2 : 5, asJson);
  }
  return { buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
}

async function waitForJob(flags: Record<string, string | boolean>, jobId: string): Promise<any> {
  const asJson = getBoolFlag(flags, 'json');
  while (true) {
    const data = await apiRequest<{ item: any }>(flags, 'GET', `/api/v1/jobs/${jobId}`);
    const job = data.item;
    if (!asJson) {
      process.stdout.write(`\r[job ${jobId.slice(0, 8)}] ${job.status} ${job.progressPct}%   `);
    }
    if (job.status === 'succeeded' || job.status === 'failed') {
      if (!asJson) process.stdout.write('\n');
      return job;
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
}

async function waitForSystemRestart(
  flags: Record<string, string | boolean>,
  expectedReleaseNo?: string,
): Promise<{ healthy: boolean; releaseVerified: boolean; pid?: number }> {
  const { cred, serverUrl } = resolveProfile(flags);
  await new Promise((r) => setTimeout(r, 1600));
  const deadline = Date.now() + 45000;
  let healthy = false;
  let releaseVerified = false;
  let pid: number | undefined;

  while (Date.now() < deadline) {
    try {
      const hRes = await fetch(`${serverUrl}/api/health`);
      if (hRes.ok) {
        healthy = true;
        if (cred?.token) {
          const sRes = await fetch(`${serverUrl}/api/v1/system/status`, {
            headers: { Authorization: `Bearer ${cred.token}` },
          });
          if (sRes.ok) {
            const st = (await sRes.json()) as {
              pid?: number;
              activeSystemRelease?: { releaseNo?: string } | null;
            };
            pid = st.pid;
            if (!expectedReleaseNo || st.activeSystemRelease?.releaseNo === expectedReleaseNo) {
              releaseVerified = true;
              break;
            }
          } else {
            break;
          }
        } else {
          break;
        }
      }
    } catch {
      // restarting, wait next tick
    }
    await new Promise((r) => setTimeout(r, 1400));
  }
  return { healthy, releaseVerified, pid };
}

function findRepoRoot(startDir = process.cwd()): string | null {
  let cur = path.resolve(startDir);
  for (let i = 0; i < 6; i++) {
    if (
      fs.existsSync(path.join(cur, 'package.json')) &&
      (fs.existsSync(path.join(cur, 'apps/console/package.json')) ||
        fs.existsSync(path.join(cur, 'apps/api/package.json')))
    ) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

function collectFilesStats(dir: string): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        fileCount++;
        totalBytes += fs.statSync(full).size;
      }
    }
  };
  walk(dir);
  return { fileCount, totalBytes };
}

function printHelp() {
  console.log(`猎看Agent客服系统（AIChat）CLI v${CLI_VERSION} — 全量后台管理、AI 编排、页面与全栈系统代码在线热发布工具

用法:
  omnidesk <命令> [子命令] [选项]

常用命令:
  auth login / status / profiles / use / logout / password / devices / revoke / pair-pending / pair-approve / pair-reject / upgrade-skill
  health | dashboard [--range 7d|30d] [--site <siteId>]
  sites list / get <id> / diagnostics <id> / create / update <id> / rotate-secret <id> / delete <id> / demo-init / demo-clear
  sites faq-config get <siteId> / set <siteId> [--faq-enabled ...] [--portal-enabled ...] [--theme <key>] [--custom-css ...]
  sites domains list <siteId> / add <siteId> --domain <d> / verify <siteId> <domId> / set-primary <siteId> <domId> / delete <siteId> <domId>
  conversations list [--status ...] [--site <siteId>] / get / reply / note / takeover / handback / resolve / copilot / analyze
  leads list / get <id> / create --site <siteId> ... / update <id> ... / parse-preview --raw-text "..." / clean <id> / batch-clean / export [--out leads.csv] / delete <id>
  knowledge list / create / upload <file> / scope <id> --sites <id1,id2|global> / sync <id> / reindex [--wait] / search <q> / delete <id>
  faqs list / get <id> / create / update <id> / export <id> / publish <id> / archive <id> / generate / batch-generate / reviews / revision <faqId> <revId> --action approve|reject|rollback / delete <id> / config get|set
  faq list / generate --source <id> [--wait] / mine [--days 14] [--wait] / update <id> / approve / reject / publish / batch-publish / delete
  faq-portal themes / pull [--theme default] [--release <no>] --out <dir> / preview --dir <dir> [--site <id|key>] [--port 4175] [--mock]
  keywords list / create --keyword "<词>" / batch-create --lines "..." / update <id> / delete <id>
  ai providers list / create / update <id> / fetch-models <id> / test <id> / delete <id>
  ai routes get [--site <siteId>] / set --scene <scene> --provider <id> --model <model> / reset <scene> --site <siteId>
  ai policy get / set | ai usage [--range 7d] [--site <siteId>]
  procedures list / create --name ... --trigger ... --steps ... / update <id> ... / toggle <id> / delete <id>
  connectors list / create --name ... --type mcp|rest --endpoint ... / update <id> ... / test <id> / delete <id>
  qa list [--site <siteId>] / gaps [--site <siteId>] / run [--limit 20] [--site <siteId>] [--wait]
  users list / create --username <账号> --name <姓名> --password <密码> / update <id> / reset-password <id> --password <新密码> / delete <id> / logs <id>
  jobs list / get <id> / watch <id> | audit list [--limit 50]
  web pull / build / deploy [--target console|widget|faq-portal] [--theme <key>] [--dir <dir>] --note "<说明>" [--dry-run] / releases / current / rollback <releaseNo>
  system status / pull [--out ./omnidesk-src] / deploy [--dir <repoDir>] --note "<说明>" [--with-web true|false] [--dry-run] / releases / rollback <releaseNo>

全局选项:
  --json             以 JSON 格式输出结果
  --profile <name>   使用指定的凭据 Profile
  --server <url>     覆盖目标服务器地址
  --wait             等待异步任务执行完成
`);
}

async function main() {
  const { positionals, flags } = parseCliArgs(process.argv.slice(2));
  const asJson = getBoolFlag(flags, 'json');

  if (flags['version']) {
    output({ version: CLI_VERSION }, asJson, `omnidesk-cli v${CLI_VERSION}`);
    return;
  }
  if (flags['help'] || positionals.length === 0) {
    printHelp();
    return;
  }

  const [cmd, sub, arg1] = positionals;

  // ---- AUTH & DEVICE PAIRING & SKILL UPGRADE ----
  if (cmd === 'auth') {
    if (sub === 'login') {
      const store = readCredStore();
      const profileName = getStrFlag(flags, 'profile') || 'default';
      const serverUrl = (getStrFlag(flags, 'server') || 'http://127.0.0.1:8788').replace(/\/+$/, '');
      const webUrl = (getStrFlag(flags, 'web-url') || serverUrl).replace(/\/+$/, '');
      const deviceName = getStrFlag(flags, 'name') || `${os.hostname()}-${process.platform}`;
      const scopesRaw = getStrFlag(flags, 'scopes') || 'read,ops:write,web:deploy,auth:admin';
      const requestedScopes = scopesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const startRes = await apiRequest<{
        code: string;
        pollSecret: string;
        approveUrl: string;
        expiresAt: string;
        pollIntervalMs: number;
      }>({ ...flags, server: serverUrl }, 'POST', '/api/v1/cli/pair/start', {
        requireAuth: false,
        body: {
          deviceName,
          hostname: os.hostname(),
          platform: `${process.platform}/${process.arch}`,
          requestedScopes,
        },
      });

      const approveUrl = `${webUrl}/cli?code=${encodeURIComponent(startRes.code)}`;
      if (!asJson) {
        console.log(`\n配对短码: ${startRes.code}`);
        console.log(`审批链接: ${approveUrl}`);
        console.log(`有效期至: ${startRes.expiresAt}`);
        console.log('请在管理后台点击「批准授权」，当前终端正在等待确认...\n');
      } else {
        console.error(JSON.stringify({ event: 'pair_started', code: startRes.code, approveUrl }));
      }

      const deadline = Date.now() + 10 * 60 * 1000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, startRes.pollIntervalMs || 2500));
        const pollRes = await apiRequest<{
          status: string;
          token?: string;
          deviceId?: string;
          deviceName?: string;
          scopes?: string[];
        }>({ ...flags, server: serverUrl }, 'POST', '/api/v1/cli/pair/poll', {
          requireAuth: false,
          body: { code: startRes.code, pollSecret: startRes.pollSecret },
        });

        if (pollRes.status === 'approved' && pollRes.token) {
          store.profiles[profileName] = {
            serverUrl,
            webUrl,
            token: pollRes.token,
            deviceId: pollRes.deviceId || '',
            deviceName: pollRes.deviceName || deviceName,
            scopes: pollRes.scopes || requestedScopes,
            savedAt: new Date().toISOString(),
          };
          store.defaultProfile = profileName;
          writeCredStore(store);
          output(
            {
              ok: true,
              profile: profileName,
              serverUrl,
              deviceId: pollRes.deviceId,
              deviceName: pollRes.deviceName || deviceName,
              scopes: pollRes.scopes,
            },
            asJson,
            `设备授权成功！已保存至 Profile「${profileName}」(权限 0600)。`,
          );
          return;
        }
        if (pollRes.status === 'rejected') {
          fail('管理员已拒绝本次设备授权申请', 3, asJson);
        }
        if (pollRes.status === 'expired') {
          fail('配对短码已过期，请重新执行 omnidesk auth login', 3, asJson);
        }
      }
      fail('等待后台审批超时（10 分钟）', 5, asJson);
    }

    if (sub === 'status') {
      const { profileName, cred, serverUrl } = resolveProfile(flags);
      if (!cred?.token) {
        output(
          { authenticated: false, profile: profileName, serverUrl, cliVersion: CLI_VERSION },
          asJson,
          `未绑定设备令牌 (Profile: ${profileName}, Server: ${serverUrl})`,
        );
        return;
      }
      const me = await apiRequest<{ actor: any }>(flags, 'GET', '/api/v1/auth/me');
      const meta = await apiRequest<any>(flags, 'GET', '/api/v1/cli/skill-meta');
      const updateHint =
        meta?.minCompatibleCliVersion && meta.minCompatibleCliVersion > CLI_VERSION
          ? `服务端要求 CLI >= ${meta.minCompatibleCliVersion}，请运行 omnidesk auth upgrade-skill 更新`
          : meta?.version && meta.version !== CLI_VERSION
            ? `服务端已有新版 Skill (v${meta.version})，可运行 omnidesk auth upgrade-skill 同步更新`
            : null;
      output(
        {
          authenticated: true,
          profile: profileName,
          serverUrl,
          cliVersion: CLI_VERSION,
          serverSkillVersion: meta?.version,
          updateHint,
          actor: me.actor,
        },
        asJson,
        `已连接 ${serverUrl} | Profile: ${profileName} | 设备: ${me.actor?.name} | 权限: ${(me.actor?.scopes || []).join(', ')}${updateHint ? `\n提示: ${updateHint}` : ''}`,
      );
      return;
    }

    if (sub === 'profiles') {
      const store = readCredStore();
      const list = Object.entries(store.profiles).map(([name, p]) => ({
        name,
        isDefault: name === store.defaultProfile,
        serverUrl: p.serverUrl,
        deviceName: p.deviceName,
        scopes: p.scopes,
        savedAt: p.savedAt,
      }));
      output({ defaultProfile: store.defaultProfile, profiles: list }, asJson);
      return;
    }

    if (sub === 'use') {
      if (!arg1) fail('请指定 Profile 名称: omnidesk auth use <profile>', 2, asJson);
      const store = readCredStore();
      if (!store.profiles[arg1]) fail(`Profile 不存在: ${arg1}`, 2, asJson);
      store.defaultProfile = arg1;
      writeCredStore(store);
      output({ ok: true, defaultProfile: arg1 }, asJson, `已切换默认 Profile 为: ${arg1}`);
      return;
    }

    if (sub === 'logout') {
      const store = readCredStore();
      const target = getStrFlag(flags, 'profile') || store.defaultProfile || 'default';
      delete store.profiles[target];
      writeCredStore(store);
      output({ ok: true, removedProfile: target }, asJson, `已清除本地 Profile「${target}」凭据`);
      return;
    }

    if (sub === 'password') {
      const currentPassword = getStrFlag(flags, 'current');
      const newPassword = getStrFlag(flags, 'new') || getStrFlag(flags, 'password');
      if (!currentPassword || !newPassword) {
        fail('请提供 --current "<当前密码>" 与 --new "<新密码>"', 2, asJson);
      }
      output(
        await apiRequest(flags, 'PATCH', '/api/v1/auth/password', {
          body: { currentPassword, newPassword },
        }),
        asJson,
      );
      return;
    }

    if (sub === 'devices') {
      output(await apiRequest(flags, 'GET', '/api/v1/cli/devices'), asJson);
      return;
    }

    if (sub === 'revoke') {
      if (!arg1) fail('请提供设备 ID: omnidesk auth revoke <deviceId>', 2, asJson);
      const data = await apiRequest(flags, 'POST', `/api/v1/cli/devices/${arg1}/revoke`, { body: {} });
      output(data, asJson, `已吊销设备 ${arg1}`);
      return;
    }

    if (sub === 'pair-pending') {
      output(await apiRequest(flags, 'GET', '/api/v1/cli/pair/pending'), asJson);
      return;
    }

    if (sub === 'pair-approve') {
      const code = arg1 || getStrFlag(flags, 'code');
      if (!code) fail('请提供配对短码: omnidesk auth pair-approve <OMD-XXXXXX>', 2, asJson);
      const scopesRaw = getStrFlag(flags, 'scopes');
      const scopes = scopesRaw
        ? scopesRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      output(
        await apiRequest(flags, 'POST', `/api/v1/cli/pair/${encodeURIComponent(code)}/approve`, {
          body: scopes ? { scopes } : {},
        }),
        asJson,
      );
      return;
    }

    if (sub === 'pair-reject') {
      const code = arg1 || getStrFlag(flags, 'code');
      if (!code) fail('请提供配对短码: omnidesk auth pair-reject <OMD-XXXXXX>', 2, asJson);
      output(
        await apiRequest(flags, 'POST', `/api/v1/cli/pair/${encodeURIComponent(code)}/reject`, {
          body: {},
        }),
        asJson,
      );
      return;
    }

    if (sub === 'upgrade-skill') {
      const installTarget = getStrFlag(flags, 'target') || 'all';
      const { buffer } = await apiDownloadBuffer(flags, '/api/v1/cli/skill-package');
      const tmpDir = path.join(os.tmpdir(), `omnidesk-skill-up-${Date.now()}`);
      const zipPath = path.join(tmpDir, 'skill.zip');
      fs.mkdirSync(tmpDir, { recursive: true });
      try {
        fs.writeFileSync(zipPath, buffer);
        let extracted = false;
        const unzipRes = spawnSync('unzip', ['-q', '-o', zipPath, '-d', tmpDir], { stdio: 'pipe' });
        if (unzipRes.status === 0) {
          extracted = true;
        } else {
          const pyRes = spawnSync('python3', ['-m', 'zipfile', '-e', zipPath, tmpDir], { stdio: 'pipe' });
          if (pyRes.status === 0) extracted = true;
        }
        if (!extracted) {
          fail('本机缺少 unzip 或 python3，无法自动解压 Skill 升级包', 6, asJson);
        }
        const skillDir = path.join(tmpDir, 'omnidesk-admin');
        if (process.platform === 'win32') {
          const psRes = spawnSync(
            'powershell',
            ['-ExecutionPolicy', 'Bypass', '-File', path.join(skillDir, 'scripts/install.ps1')],
            { stdio: 'pipe' },
          );
          if (psRes.status !== 0) {
            fail(`Windows 安装脚本执行失败: ${psRes.stderr?.toString() || ''}`, 6, asJson);
          }
        } else {
          const shRes = spawnSync('bash', [path.join(skillDir, 'scripts/install.sh'), installTarget], {
            stdio: 'pipe',
          });
          if (shRes.status !== 0) {
            fail(`安装脚本执行失败: ${shRes.stderr?.toString() || ''}`, 6, asJson);
          }
        }
        const cfgPath = path.join(skillDir, 'config.template.json');
        const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
        output(
          {
            ok: true,
            upgradedVersion: cfg.skillVersion || 'latest',
            installTarget,
            bytes: buffer.length,
          },
          asJson,
          `已从线上拉取并升级本机 omnidesk CLI 与 Skill 至 v${cfg.skillVersion || 'latest'} (${installTarget})`,
        );
        return;
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  }

  // ---- HEALTH & DASHBOARD ----
  if (cmd === 'health') {
    const data = await apiRequest(flags, 'GET', '/api/health', { requireAuth: false });
    output(data, asJson);
    return;
  }

  if (cmd === 'dashboard') {
    const range = getStrFlag(flags, 'range') || '7d';
    const site = getStrFlag(flags, 'site');
    const qs = new URLSearchParams({ range });
    if (site) qs.set('siteId', site);
    const data = await apiRequest(flags, 'GET', `/api/v1/dashboard/overview?${qs}`);
    output(data, asJson);
    return;
  }

  // ---- SITES ----
  if (cmd === 'sites') {
    if (sub === 'list') {
      output(await apiRequest(flags, 'GET', '/api/v1/sites'), asJson);
      return;
    }
    if (sub === 'get' && arg1) {
      const list = await apiRequest<{ items: any[] }>(flags, 'GET', '/api/v1/sites');
      const found = (list.items || []).find((s) => s.id === arg1 || s.siteKey === arg1);
      if (!found) fail(`未找到站点: ${arg1}`, 2, asJson);
      output({ item: found }, asJson);
      return;
    }
    if (sub === 'diagnostics' && arg1) {
      output(await apiRequest(flags, 'GET', `/api/v1/sites/${arg1}/diagnostics`), asJson);
      return;
    }
    if (sub === 'demo-init') {
      output(await apiRequest(flags, 'POST', '/api/v1/sites/demo/init', { body: {} }), asJson);
      return;
    }
    if (sub === 'demo-clear') {
      output(await apiRequest(flags, 'DELETE', '/api/v1/sites/demo'), asJson);
      return;
    }
    if (sub === 'create') {
      const name = getStrFlag(flags, 'name');
      const domain = getStrFlag(flags, 'domain');
      if (!name || !domain) fail('缺少必填参数 --name 与 --domain', 2, asJson);
      const body: Record<string, unknown> = {
        name,
        domain,
        themeColor: getStrFlag(flags, 'color') || '#0F62FE',
      };
      if (getStrFlag(flags, 'chat-mode')) body.chatMode = getStrFlag(flags, 'chat-mode');
      if (getStrFlag(flags, 'brand-title')) body.brandTitle = getStrFlag(flags, 'brand-title');
      if (getStrFlag(flags, 'welcome')) body.welcome = getStrFlag(flags, 'welcome');
      if (getStrFlag(flags, 'kb-scope')) body.kbScope = getStrFlag(flags, 'kb-scope');
      output(await apiRequest(flags, 'POST', '/api/v1/sites', { body }), asJson);
      return;
    }
    if (sub === 'update' && arg1) {
      let body: Record<string, any> = {};
      const jsonFile = getStrFlag(flags, 'json-file');
      if (jsonFile) {
        if (!fs.existsSync(jsonFile)) fail(`JSON 配置文件不存在: ${jsonFile}`, 2, asJson);
        body = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
      }
      if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
      if (getStrFlag(flags, 'status')) body.status = getStrFlag(flags, 'status');
      if (getStrFlag(flags, 'chat-mode')) body.chatMode = getStrFlag(flags, 'chat-mode');
      if (getStrFlag(flags, 'domains')) {
        body.allowedDomains = getStrFlag(flags, 'domains')!
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean);
      }

      const themePatch: Record<string, unknown> = { ...(body.themeJson || {}) };
      if (getStrFlag(flags, 'short-name')) themePatch.shortName = getStrFlag(flags, 'short-name');
      if (getStrFlag(flags, 'color')) themePatch.themeColor = getStrFlag(flags, 'color');
      if (getStrFlag(flags, 'position')) themePatch.position = getStrFlag(flags, 'position');
      if (getStrFlag(flags, 'brand-title')) themePatch.brandTitle = getStrFlag(flags, 'brand-title');
      if (getStrFlag(flags, 'welcome')) themePatch.welcome = getStrFlag(flags, 'welcome');
      if (getStrFlag(flags, 'kb-scope')) themePatch.kbScope = getStrFlag(flags, 'kb-scope');
      if (getStrFlag(flags, 'host-style')) themePatch.hostStyle = getStrFlag(flags, 'host-style');
      if (getStrFlag(flags, 'quick-prompts')) {
        themePatch.quickPrompts = getStrFlag(flags, 'quick-prompts')!
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
      }
      if (flags['hmac-enabled'] !== undefined) themePatch.hmacEnabled = getBoolFlag(flags, 'hmac-enabled');
      if (flags['spa-tracking'] !== undefined) themePatch.spaTracking = getBoolFlag(flags, 'spa-tracking');
      if (Object.keys(themePatch).length > 0) body.themeJson = themePatch;

      const mktPatch: Record<string, unknown> = { ...(body.marketingConfigJson || {}) };
      if (getStrFlag(flags, 'persona-name')) mktPatch.personaName = getStrFlag(flags, 'persona-name');
      if (getStrFlag(flags, 'persona-title')) mktPatch.personaTitle = getStrFlag(flags, 'persona-title');
      if (getStrFlag(flags, 'value-hook')) mktPatch.valueHook = getStrFlag(flags, 'value-hook');
      if (getStrFlag(flags, 'sla-text')) mktPatch.slaText = getStrFlag(flags, 'sla-text');
      if (getStrFlag(flags, 'lead-timing')) mktPatch.leadTriggerTiming = getStrFlag(flags, 'lead-timing');
      if (getStrFlag(flags, 'system-prompt')) mktPatch.customSystemPrompt = getStrFlag(flags, 'system-prompt');
      if (getStrFlag(flags, 'intent-keywords')) {
        mktPatch.highIntentKeywords = getStrFlag(flags, 'intent-keywords')!
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean);
      }
      if (flags['persist-history'] !== undefined) mktPatch.persistVisitorHistory = getBoolFlag(flags, 'persist-history');
      if (flags['show-citations'] !== undefined) mktPatch.showCitations = getBoolFlag(flags, 'show-citations');
      if (Object.keys(mktPatch).length > 0) body.marketingConfigJson = mktPatch;

      output(await apiRequest(flags, 'PATCH', `/api/v1/sites/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'rotate-secret' && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/sites/${arg1}/rotate-secret`, { body: {} }), asJson);
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/sites/${arg1}`), asJson);
      return;
    }
    if (sub === 'faq-config') {
      const action = positionals[2];
      const siteId = positionals[3] || getStrFlag(flags, 'site');
      if (!siteId) fail('请提供站点 ID: omnidesk sites faq-config get|set <siteId>', 2, asJson);
      if (action === 'get') {
        output(await apiRequest(flags, 'GET', `/api/v1/sites/${siteId}/faq-config`), asJson);
        return;
      }
      if (action === 'set') {
        const body: Record<string, unknown> = {};
        if (flags['faq-enabled'] !== undefined) body.faqEnabled = getBoolFlag(flags, 'faq-enabled');
        if (flags['portal-enabled'] !== undefined) body.portalEnabled = getBoolFlag(flags, 'portal-enabled');
        if (getStrFlag(flags, 'disabled-action')) body.disabledAction = getStrFlag(flags, 'disabled-action');
        if (flags['redirect-url'] !== undefined) body.redirectUrl = getStrFlag(flags, 'redirect-url') || '';
        if (getStrFlag(flags, 'redirect-status')) body.redirectStatus = Number(getStrFlag(flags, 'redirect-status'));
        if (flags['preserve-path'] !== undefined) body.preservePathOnRedirect = getBoolFlag(flags, 'preserve-path');
        if (flags['allow-default-path'] !== undefined) body.allowDefaultPathAccess = getBoolFlag(flags, 'allow-default-path');
        if (flags['force-primary'] !== undefined) body.forcePrimaryDomain = getBoolFlag(flags, 'force-primary');
        if (flags['include-global'] !== undefined) body.includeGlobalFaqs = getBoolFlag(flags, 'include-global');
        if (flags['embed-widget'] !== undefined) body.embedWidget = getBoolFlag(flags, 'embed-widget');
        if (flags['seo-index'] !== undefined) body.seoRobotsIndex = getBoolFlag(flags, 'seo-index');
        if (getStrFlag(flags, 'page-size')) body.pageSize = Number(getStrFlag(flags, 'page-size'));
        if (getStrFlag(flags, 'theme')) body.themeKey = getStrFlag(flags, 'theme');
        if (getStrFlag(flags, 'portal-title')) body.portalTitle = getStrFlag(flags, 'portal-title');
        if (getStrFlag(flags, 'portal-subtitle')) body.portalSubtitle = getStrFlag(flags, 'portal-subtitle');
        if (flags['home-url'] !== undefined) body.homeUrl = getStrFlag(flags, 'home-url') || '';
        if (flags['logo-url'] !== undefined) body.logoUrl = getStrFlag(flags, 'logo-url') || '';
        if (flags['favicon-url'] !== undefined) body.faviconUrl = getStrFlag(flags, 'favicon-url') || '';
        if (getStrFlag(flags, 'footer-text')) body.footerText = getStrFlag(flags, 'footer-text');
        if (getStrFlag(flags, 'seo-description')) body.seoDescription = getStrFlag(flags, 'seo-description');
        if (flags['custom-css'] !== undefined) body.customCss = getStrFlag(flags, 'custom-css') || '';
        if (getStrFlag(flags, 'custom-css-file')) {
          const cssFile = getStrFlag(flags, 'custom-css-file')!;
          if (!fs.existsSync(cssFile)) fail(`CSS 文件不存在: ${cssFile}`, 2, asJson);
          body.customCss = fs.readFileSync(cssFile, 'utf8');
        }
        if (getStrFlag(flags, 'header-links-json')) {
          body.headerLinks = JSON.parse(getStrFlag(flags, 'header-links-json')!);
        }
        output(await apiRequest(flags, 'PATCH', `/api/v1/sites/${siteId}/faq-config`, { body }), asJson);
        return;
      }
    }
    if (sub === 'domains') {
      const action = positionals[2];
      const siteId = positionals[3] || getStrFlag(flags, 'site');
      const domainId = positionals[4];
      if (!siteId) fail('请提供站点 ID: omnidesk sites domains list|add|verify|set-primary|delete <siteId>', 2, asJson);
      if (action === 'list') {
        output(await apiRequest(flags, 'GET', `/api/v1/sites/${siteId}/faq-domains`), asJson);
        return;
      }
      if (action === 'add') {
        const domain = getStrFlag(flags, 'domain') || positionals[4];
        if (!domain) fail('缺少必填参数 --domain <help.example.com>', 2, asJson);
        output(
          await apiRequest(flags, 'POST', `/api/v1/sites/${siteId}/faq-domains`, {
            body: {
              domain,
              isPrimary: flags['primary'] !== undefined ? getBoolFlag(flags, 'primary') : undefined,
              protocol: getStrFlag(flags, 'protocol') || 'https',
              dnsRecordType: getStrFlag(flags, 'record-type') || 'CNAME',
            },
          }),
          asJson,
        );
        return;
      }
      if (action === 'verify' && domainId) {
        output(
          await apiRequest(flags, 'POST', `/api/v1/sites/${siteId}/faq-domains/${domainId}/verify`, { body: {} }),
          asJson,
        );
        return;
      }
      if (action === 'set-primary' && domainId) {
        output(
          await apiRequest(flags, 'POST', `/api/v1/sites/${siteId}/faq-domains/${domainId}/set-primary`, { body: {} }),
          asJson,
        );
        return;
      }
      if (action === 'delete' && domainId) {
        output(
          await apiRequest(flags, 'DELETE', `/api/v1/sites/${siteId}/faq-domains/${domainId}`),
          asJson,
        );
        return;
      }
    }
  }

  // ---- CONVERSATIONS ----
  if (cmd === 'conversations') {
    if (sub === 'list') {
      const status = getStrFlag(flags, 'status') || 'all';
      const site = getStrFlag(flags, 'site');
      const q = getStrFlag(flags, 'q') || '';
      const qs = new URLSearchParams({ status });
      if (site) qs.set('siteId', site);
      if (q) qs.set('q', q);
      output(await apiRequest(flags, 'GET', `/api/v1/conversations?${qs}`), asJson);
      return;
    }
    if (sub === 'get' && arg1) {
      output(await apiRequest(flags, 'GET', `/api/v1/conversations/${arg1}`), asJson);
      return;
    }
    if ((sub === 'reply' || sub === 'note') && arg1) {
      const content = getStrFlag(flags, 'content');
      if (!content) fail('请提供 --content "<内容>"', 2, asJson);
      output(
        await apiRequest(flags, 'POST', `/api/v1/conversations/${arg1}/messages`, {
          body: { content, internalNote: sub === 'note' },
        }),
        asJson,
      );
      return;
    }
    if (['takeover', 'handback', 'resolve', 'copilot', 'analyze'].includes(sub || '') && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/conversations/${arg1}/${sub}`, { body: {} }), asJson);
      return;
    }
  }

  // ---- LEADS ----
  if (cmd === 'leads') {
    if (sub === 'list') {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, 'site')) qs.set('siteId', getStrFlag(flags, 'site')!);
      if (getStrFlag(flags, 'status')) qs.set('status', getStrFlag(flags, 'status')!);
      if (getStrFlag(flags, 'intent')) qs.set('intentLevel', getStrFlag(flags, 'intent')!);
      if (getStrFlag(flags, 'clean-status')) qs.set('cleanStatus', getStrFlag(flags, 'clean-status')!);
      if (getStrFlag(flags, 'channel')) qs.set('captureChannel', getStrFlag(flags, 'channel')!);
      if (getStrFlag(flags, 'q')) qs.set('q', getStrFlag(flags, 'q')!);
      const suffix = qs.toString() ? `?${qs}` : '';
      output(await apiRequest(flags, 'GET', `/api/v1/leads${suffix}`), asJson);
      return;
    }
    if (sub === 'get' && arg1) {
      output(await apiRequest(flags, 'GET', `/api/v1/leads/${arg1}`), asJson);
      return;
    }
    if (sub === 'parse-preview') {
      const rawText = getStrFlag(flags, 'raw-text') || arg1;
      if (!rawText) fail('请提供 --raw-text "<客户线索原话>"', 2, asJson);
      const body: Record<string, unknown> = { rawText };
      if (getStrFlag(flags, 'site')) body.siteId = getStrFlag(flags, 'site');
      if (getStrFlag(flags, 'conversation')) body.conversationId = getStrFlag(flags, 'conversation');
      output(await apiRequest(flags, 'POST', '/api/v1/leads/parse-preview', { body }), asJson);
      return;
    }
    if (sub === 'export') {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, 'site')) qs.set('siteId', getStrFlag(flags, 'site')!);
      if (getStrFlag(flags, 'status')) qs.set('status', getStrFlag(flags, 'status')!);
      if (getStrFlag(flags, 'intent')) qs.set('intentLevel', getStrFlag(flags, 'intent')!);
      if (getStrFlag(flags, 'clean-status')) qs.set('cleanStatus', getStrFlag(flags, 'clean-status')!);
      if (getStrFlag(flags, 'q')) qs.set('q', getStrFlag(flags, 'q')!);
      const suffix = qs.toString() ? `?${qs}` : '';
      const { buffer } = await apiDownloadBuffer(flags, `/api/v1/leads/export${suffix}`);
      const outPath = getStrFlag(flags, 'out');
      if (outPath) {
        const resolved = path.resolve(outPath);
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        fs.writeFileSync(resolved, buffer);
        output({ ok: true, outPath: resolved, bytes: buffer.length }, asJson, `已导出线索 CSV 至 ${resolved}`);
      } else {
        process.stdout.write(buffer.toString('utf8'));
      }
      return;
    }
    if (sub === 'create') {
      const siteId = getStrFlag(flags, 'site');
      if (!siteId) fail('缺少必填参数 --site <siteId>', 2, asJson);
      const body: Record<string, unknown> = {
        siteId,
        captureChannel: getStrFlag(flags, 'raw-text') ? 'ai_paste' : 'manual',
        useAiClean: flags['ai-clean'] !== undefined ? getBoolFlag(flags, 'ai-clean') : true,
      };
      if (getStrFlag(flags, 'phone')) body.phone = getStrFlag(flags, 'phone');
      if (getStrFlag(flags, 'wechat')) body.wechat = getStrFlag(flags, 'wechat');
      if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
      if (getStrFlag(flags, 'company')) body.company = getStrFlag(flags, 'company');
      if (getStrFlag(flags, 'email')) body.email = getStrFlag(flags, 'email');
      if (getStrFlag(flags, 'city')) body.city = getStrFlag(flags, 'city');
      if (getStrFlag(flags, 'budget')) body.budget = getStrFlag(flags, 'budget');
      if (getStrFlag(flags, 'intent-summary')) body.intentSummary = getStrFlag(flags, 'intent-summary');
      if (getStrFlag(flags, 'notes')) body.notes = getStrFlag(flags, 'notes');
      if (getStrFlag(flags, 'source-url')) body.sourceUrl = getStrFlag(flags, 'source-url');
      if (getStrFlag(flags, 'raw-text')) body.rawText = getStrFlag(flags, 'raw-text');
      output(await apiRequest(flags, 'POST', '/api/v1/leads', { body }), asJson);
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'status')) body.status = getStrFlag(flags, 'status');
      if (getStrFlag(flags, 'intent')) body.intentLevel = getStrFlag(flags, 'intent');
      if (getStrFlag(flags, 'owner')) body.ownerName = getStrFlag(flags, 'owner');
      if (getStrFlag(flags, 'notes')) body.notes = getStrFlag(flags, 'notes');
      if (getStrFlag(flags, 'phone')) body.phone = getStrFlag(flags, 'phone');
      if (getStrFlag(flags, 'wechat')) body.wechat = getStrFlag(flags, 'wechat');
      if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
      if (getStrFlag(flags, 'company')) body.company = getStrFlag(flags, 'company');
      if (getStrFlag(flags, 'email')) body.email = getStrFlag(flags, 'email');
      if (getStrFlag(flags, 'city')) body.city = getStrFlag(flags, 'city');
      if (getStrFlag(flags, 'budget')) body.budget = getStrFlag(flags, 'budget');
      if (getStrFlag(flags, 'intent-summary')) body.intentSummary = getStrFlag(flags, 'intent-summary');
      if (getStrFlag(flags, 'clean-status')) body.cleanStatus = getStrFlag(flags, 'clean-status');
      if (getStrFlag(flags, 'score')) body.leadScore = Number(getStrFlag(flags, 'score'));
      if (getStrFlag(flags, 'tags')) {
        body.tags = getStrFlag(flags, 'tags')!.split(',').map((t) => t.trim()).filter(Boolean);
      }
      if (flags['next-follow-up'] !== undefined) {
        body.nextFollowUpAt = getStrFlag(flags, 'next-follow-up') || null;
      }
      output(await apiRequest(flags, 'PATCH', `/api/v1/leads/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'clean' && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/leads/${arg1}/clean`, { body: {} }), asJson);
      return;
    }
    if (sub === 'batch-clean') {
      const body: Record<string, unknown> = {
        onlyPending: flags['only-pending'] !== undefined ? getBoolFlag(flags, 'only-pending') : true,
      };
      if (getStrFlag(flags, 'site')) body.siteId = getStrFlag(flags, 'site');
      if (getStrFlag(flags, 'ids')) {
        body.leadIds = getStrFlag(flags, 'ids')!.split(',').map((s) => s.trim()).filter(Boolean);
      }
      output(await apiRequest(flags, 'POST', '/api/v1/leads/batch-clean', { body }), asJson);
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/leads/${arg1}`), asJson);
      return;
    }
  }

  // ---- KEYWORDS ----
  if (cmd === 'keywords') {
    if (sub === 'list') {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, 'site')) qs.set('siteId', getStrFlag(flags, 'site')!);
      if (getStrFlag(flags, 'scope-mode')) qs.set('scopeMode', getStrFlag(flags, 'scope-mode')!);
      if (getStrFlag(flags, 'category')) qs.set('category', getStrFlag(flags, 'category')!);
      if (getStrFlag(flags, 'priority')) qs.set('priority', getStrFlag(flags, 'priority')!);
      if (getStrFlag(flags, 'coverage')) qs.set('coverage', getStrFlag(flags, 'coverage')!);
      if (getStrFlag(flags, 'q')) qs.set('q', getStrFlag(flags, 'q')!);
      const suffix = qs.toString() ? `?${qs}` : '';
      output(await apiRequest(flags, 'GET', `/api/v1/keywords${suffix}`), asJson);
      return;
    }
    if (sub === 'create') {
      const keyword = getStrFlag(flags, 'keyword') || arg1;
      if (!keyword) fail('请提供 --keyword "<关键词>"', 2, asJson);
      const synonymsRaw = getStrFlag(flags, 'synonyms') || '';
      const synonyms = synonymsRaw.split(',').map((s) => s.trim()).filter(Boolean);
      output(
        await apiRequest(flags, 'POST', '/api/v1/keywords', {
          body: {
            siteId: getStrFlag(flags, 'site') || null,
            keyword,
            category: getStrFlag(flags, 'category') || '产品能力',
            priority: getStrFlag(flags, 'priority') || 'medium',
            synonyms,
            intentHint: getStrFlag(flags, 'intent-hint') || '',
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'batch-create') {
      let rawLines = getStrFlag(flags, 'lines') || '';
      const fileFlag = getStrFlag(flags, 'file');
      if (fileFlag) {
        if (!fs.existsSync(fileFlag)) fail(`关键词文件不存在: ${fileFlag}`, 2, asJson);
        rawLines = fs.readFileSync(fileFlag, 'utf8');
      }
      if (!rawLines.trim()) fail('请通过 --lines "<每行一个关键词>" 或 --file <路径> 提供关键词列表', 2, asJson);
      output(
        await apiRequest(flags, 'POST', '/api/v1/keywords/batch', {
          body: {
            siteId: getStrFlag(flags, 'site') || null,
            category: getStrFlag(flags, 'category') || '产品能力',
            priority: getStrFlag(flags, 'priority') || 'medium',
            rawLines,
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'keyword')) body.keyword = getStrFlag(flags, 'keyword');
      if (getStrFlag(flags, 'category')) body.category = getStrFlag(flags, 'category');
      if (getStrFlag(flags, 'priority')) body.priority = getStrFlag(flags, 'priority');
      if (flags['intent-hint'] !== undefined) body.intentHint = getStrFlag(flags, 'intent-hint') || '';
      if (flags['enabled'] !== undefined) body.enabled = getBoolFlag(flags, 'enabled');
      if (flags['synonyms'] !== undefined) {
        body.synonyms = (getStrFlag(flags, 'synonyms') || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (flags['site'] !== undefined) {
        const rawSite = getStrFlag(flags, 'site');
        body.siteId = !rawSite || rawSite === 'global' || rawSite === 'all' ? null : rawSite;
      }
      output(await apiRequest(flags, 'PATCH', `/api/v1/keywords/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/keywords/${arg1}`), asJson);
      return;
    }
  }

  // ---- FAQ DOCUMENTS CENTER ----
  if (cmd === 'faqs') {
    if (sub === 'list') {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, 'site')) qs.set('siteId', getStrFlag(flags, 'site')!);
      if (getStrFlag(flags, 'scope-mode')) qs.set('scopeMode', getStrFlag(flags, 'scope-mode')!);
      if (getStrFlag(flags, 'status')) qs.set('status', getStrFlag(flags, 'status')!);
      if (getStrFlag(flags, 'audience')) qs.set('audience', getStrFlag(flags, 'audience')!);
      if (getStrFlag(flags, 'q')) qs.set('q', getStrFlag(flags, 'q')!);
      const suffix = qs.toString() ? `?${qs}` : '';
      output(await apiRequest(flags, 'GET', `/api/v1/faqs${suffix}`), asJson);
      return;
    }
    if (sub === 'get' && arg1) {
      output(await apiRequest(flags, 'GET', `/api/v1/faqs/${arg1}`), asJson);
      return;
    }
    if (sub === 'create') {
      const question = getStrFlag(flags, 'question');
      const answerFile = getStrFlag(flags, 'answer-file');
      const answerMd = answerFile ? fs.readFileSync(answerFile, 'utf8') : getStrFlag(flags, 'answer');
      if (!question || !answerMd) fail('缺少必填参数 --question 与 (--answer 或 --answer-file)', 2, asJson);
      const keywordsRaw = getStrFlag(flags, 'keywords') || '';
      output(
        await apiRequest(flags, 'POST', '/api/v1/faqs', {
          body: {
            siteId: getStrFlag(flags, 'site') || null,
            slug: getStrFlag(flags, 'slug'),
            question,
            answerMd,
            summary: getStrFlag(flags, 'summary') || '',
            category: getStrFlag(flags, 'category') || '常见问题',
            keywords: keywordsRaw.split(',').map((s) => s.trim()).filter(Boolean),
            audience: getStrFlag(flags, 'audience') || 'public',
            status: getStrFlag(flags, 'status') || 'published',
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'question')) body.question = getStrFlag(flags, 'question');
      if (getStrFlag(flags, 'answer-file')) {
        body.answerMd = fs.readFileSync(getStrFlag(flags, 'answer-file')!, 'utf8');
      } else if (getStrFlag(flags, 'answer')) {
        body.answerMd = getStrFlag(flags, 'answer');
      }
      if (flags['summary'] !== undefined) body.summary = getStrFlag(flags, 'summary') || '';
      if (getStrFlag(flags, 'category')) body.category = getStrFlag(flags, 'category');
      if (getStrFlag(flags, 'slug')) body.slug = getStrFlag(flags, 'slug');
      if (getStrFlag(flags, 'audience')) body.audience = getStrFlag(flags, 'audience');
      if (getStrFlag(flags, 'status')) body.status = getStrFlag(flags, 'status');
      if (getStrFlag(flags, 'change-summary')) body.changeSummary = getStrFlag(flags, 'change-summary');
      if (flags['keywords'] !== undefined) {
        body.keywords = (getStrFlag(flags, 'keywords') || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (flags['site'] !== undefined) {
        const s = getStrFlag(flags, 'site');
        body.siteId = !s || s === 'global' || s === 'all' ? null : s;
      }
      output(await apiRequest(flags, 'PATCH', `/api/v1/faqs/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'export' && arg1) {
      const format = getStrFlag(flags, 'format') || 'md';
      const { buffer } = await apiDownloadBuffer(
        flags,
        `/api/v1/faqs/${arg1}/export?format=${encodeURIComponent(format)}`,
      );
      const outPath = getStrFlag(flags, 'out');
      if (outPath) {
        const resolved = path.resolve(outPath);
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        fs.writeFileSync(resolved, buffer);
        output({ ok: true, outPath: resolved, bytes: buffer.length }, asJson, `已导出 FAQ 至 ${resolved}`);
      } else {
        process.stdout.write(buffer.toString('utf8'));
      }
      return;
    }
    if (sub === 'generate') {
      const convId = getStrFlag(flags, 'conversation');
      const kwId = getStrFlag(flags, 'keyword');
      const questionText = getStrFlag(flags, 'question');
      if (convId) {
        output(await apiRequest(flags, 'POST', `/api/v1/faqs/generate/from-conversation/${convId}`, { body: {} }), asJson);
        return;
      }
      if (kwId) {
        output(await apiRequest(flags, 'POST', `/api/v1/faqs/generate/from-keyword/${kwId}`, { body: {} }), asJson);
        return;
      }
      if (questionText) {
        output(
          await apiRequest(flags, 'POST', '/api/v1/faqs/generate/from-question', {
            body: { siteId: getStrFlag(flags, 'site') || null, questionText },
          }),
          asJson,
        );
        return;
      }
      fail('请提供 --question "<问题>"、--conversation <id> 或 --keyword <id>', 2, asJson);
    }
    if (sub === 'batch-generate') {
      const body: Record<string, unknown> = {
        limit: Number(getStrFlag(flags, 'limit') || 20),
        force: getBoolFlag(flags, 'force'),
      };
      if (getStrFlag(flags, 'site')) body.siteId = getStrFlag(flags, 'site');
      output(await apiRequest(flags, 'POST', '/api/v1/faqs/generate/batch', { body }), asJson);
      return;
    }
    if (sub === 'reviews') {
      const site = getStrFlag(flags, 'site');
      output(
        await apiRequest(
          flags,
          'GET',
          `/api/v1/faqs/reviews/pending${site ? `?siteId=${encodeURIComponent(site)}` : ''}`,
        ),
        asJson,
      );
      return;
    }
    if (sub === 'revision') {
      const faqId = positionals[2];
      const revId = positionals[3];
      const action = getStrFlag(flags, 'action') || positionals[4];
      if (!faqId || !revId || !['approve', 'reject', 'rollback'].includes(action || '')) {
        fail('用法: omnidesk faqs revision <faqId> <revId> --action approve|reject|rollback', 2, asJson);
      }
      output(
        await apiRequest(flags, 'POST', `/api/v1/faqs/${faqId}/revisions/${revId}/${action}`, { body: {} }),
        asJson,
      );
      return;
    }
    if ((sub === 'publish' || sub === 'archive') && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/faqs/${arg1}/${sub}`, { body: {} }), asJson);
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/faqs/${arg1}`), asJson);
      return;
    }
    if (sub === 'config') {
      const action = positionals[2] || 'get';
      if (action === 'get') {
        output(await apiRequest(flags, 'GET', '/api/v1/faqs/settings'), asJson);
        return;
      }
      if (action === 'set') {
        const body: Record<string, unknown> = {};
        if (flags['module-enabled'] !== undefined) body.moduleEnabled = getBoolFlag(flags, 'module-enabled');
        if (flags['hide-menu'] !== undefined) body.hideMenuWhenDisabled = getBoolFlag(flags, 'hide-menu');
        if (flags['portal-enabled'] !== undefined) body.publicPortalEnabled = getBoolFlag(flags, 'portal-enabled');
        if (flags['global-hub'] !== undefined) body.globalHubEnabled = getBoolFlag(flags, 'global-hub');
        if (getStrFlag(flags, 'disabled-action')) body.disabledPortalAction = getStrFlag(flags, 'disabled-action');
        if (flags['redirect-url'] !== undefined) body.disabledRedirectUrl = getStrFlag(flags, 'redirect-url') || '';
        if (getStrFlag(flags, 'redirect-status')) body.disabledRedirectStatus = Number(getStrFlag(flags, 'redirect-status'));
        if (getStrFlag(flags, 'cname-target')) body.cnameTarget = getStrFlag(flags, 'cname-target');
        if (getStrFlag(flags, 'default-theme')) body.defaultThemeKey = getStrFlag(flags, 'default-theme');
        if (flags['auto-trigger'] !== undefined) body.autoTriggerOnResolve = getBoolFlag(flags, 'auto-trigger');
        if (flags['auto-publish'] !== undefined) body.autoPublishEnabled = getBoolFlag(flags, 'auto-publish');
        if (getStrFlag(flags, 'auto-confidence')) body.autoPublishConfidence = Number(getStrFlag(flags, 'auto-confidence'));
        if (flags['require-review'] !== undefined) body.requireReviewForUpdates = getBoolFlag(flags, 'require-review');
        if (getStrFlag(flags, 'dup-threshold')) body.duplicateSimilarityThreshold = Number(getStrFlag(flags, 'dup-threshold'));
        if (flags['sync-kb'] !== undefined) body.syncToKnowledgeBase = getBoolFlag(flags, 'sync-kb');
        output(await apiRequest(flags, 'PUT', '/api/v1/faqs/settings', { body }), asJson);
        return;
      }
    }
  }

  // ---- FAQ PORTAL THEMES (PULL & LOCAL PREVIEW) ----
  if (cmd === 'faq-portal') {
    if (sub === 'themes') {
      output(await apiRequest(flags, 'GET', '/api/v1/releases/faq-portal/themes'), asJson);
      return;
    }
    if (sub === 'pull') {
      const themeKey = (getStrFlag(flags, 'theme') || 'default').trim().toLowerCase();
      if (!isValidThemeKey(themeKey)) fail(`非法主题标识: ${themeKey}`, 2, asJson);
      const releaseNo = getStrFlag(flags, 'release');
      const outDir = path.resolve(getStrFlag(flags, 'out') || `./faq-portal-${themeKey}`);
      const qs = new URLSearchParams({ theme: themeKey });
      if (releaseNo) qs.set('releaseNo', releaseNo);
      const { buffer: buf } = await apiDownloadBuffer(flags, `/api/v1/releases/faq-portal/export?${qs}`);
      const tmpTar = path.join(os.tmpdir(), `omnidesk-pull-${themeKey}-${Date.now()}.tar.gz`);
      try {
        fs.writeFileSync(tmpTar, buf);
        fs.mkdirSync(outDir, { recursive: true });
        const extract = spawnSync('tar', ['-xzf', tmpTar, '-C', outDir], { stdio: 'pipe' });
        if (extract.status !== 0) {
          fail(`解压主题包失败: ${extract.stderr?.toString() || ''}`, 6, asJson);
        }
        const validation = validateFaqThemeDir(outDir, themeKey);
        output(
          {
            ok: true,
            themeKey,
            outDir,
            bytes: buf.length,
            validationOk: validation.ok,
            checkedPages: validation.checkedPages,
          },
          asJson,
          `已拉取 FAQ 前台主题「${themeKey}」到 ${outDir}（${(buf.length / 1024).toFixed(1)} KB）`,
        );
        return;
      } finally {
        fs.rmSync(tmpTar, { force: true });
      }
    }
    if (sub === 'preview') {
      const dirArg = getStrFlag(flags, 'dir');
      const themeKey = (getStrFlag(flags, 'theme') || 'default').trim().toLowerCase();
      const repoRoot = findRepoRoot();
      const themeDir = dirArg
        ? path.resolve(dirArg)
        : repoRoot
          ? path.join(repoRoot, 'apps/faq-portal/themes', themeKey)
          : '';
      if (!themeDir || !fs.existsSync(path.join(themeDir, 'layout.hbs'))) {
        fail('请通过 --dir <主题目录> 指定包含 layout.hbs 的 FAQ 主题目录', 2, asJson);
      }

      const port = Number(getStrFlag(flags, 'port') || 4175);
      const useMock = getBoolFlag(flags, 'mock');
      const siteId = getStrFlag(flags, 'site');

      let contexts: {
        home: FaqPortalHomeContext;
        list: FaqPortalListContext;
        detail: FaqPortalDetailContext | null;
        detailsBySlug?: Record<string, FaqPortalDetailContext>;
        unavailable: FaqPortalUnavailableContext;
      };

      if (useMock) {
        const mock = buildSmokeFixtures(themeKey, 'LOCAL-MOCK');
        contexts = {
          ...mock,
          detailsBySlug: { [mock.detail.detail.slug]: mock.detail },
        };
      } else {
        try {
          const qs = siteId ? `?siteId=${encodeURIComponent(siteId)}` : '';
          const snap = await apiRequest<{ contexts: typeof contexts }>(
            flags,
            'GET',
            `/api/v1/faqs/portal-preview-data${qs}`,
          );
          const fallback = buildSmokeFixtures(themeKey, 'PREVIEW');
          contexts = {
            home: snap.contexts?.home || fallback.home,
            list: snap.contexts?.list || fallback.list,
            detail: snap.contexts?.detail || fallback.detail,
            detailsBySlug: snap.contexts?.detailsBySlug || { [fallback.detail.detail.slug]: fallback.detail },
            unavailable: snap.contexts?.unavailable || fallback.unavailable,
          };
        } catch {
          console.error('[omnidesk] 未能拉取远端真实数据，自动回退为内置 Mock 预览数据。');
          const mock = buildSmokeFixtures(themeKey, 'LOCAL-MOCK');
          contexts = { ...mock, detailsBySlug: { [mock.detail.detail.slug]: mock.detail } };
        }
      }

      const MIME: Record<string, string> = {
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.webp': 'image/webp',
        '.ico': 'image/x-icon',
        '.woff2': 'font/woff2',
        '.json': 'application/json; charset=utf-8',
      };

      const server = http.createServer((req, res) => {
        const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
        const reqUrl = parsedUrl.pathname;
        if (reqUrl.startsWith('/faq-assets/')) {
          const parts = reqUrl.replace(/^\/faq-assets\/[^/]+\//, '');
          const filePath = path.join(themeDir, 'assets', parts);
          if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
            return;
          }
          res.writeHead(404);
          res.end('Asset not found');
          return;
        }
        try {
          const bundle = compileThemeFromDir(themeDir);
          let html: string;
          if (reqUrl === '/unavailable') {
            html = renderThemePage(bundle, contexts.unavailable);
          } else if (reqUrl === '/list' || reqUrl.startsWith('/category/') || reqUrl.startsWith('/tag/')) {
            const cat = reqUrl.startsWith('/category/')
              ? decodeURIComponent(reqUrl.slice('/category/'.length))
              : parsedUrl.searchParams.get('category') || '';
            const tag = reqUrl.startsWith('/tag/')
              ? decodeURIComponent(reqUrl.slice('/tag/'.length))
              : parsedUrl.searchParams.get('tag') || '';
            const q = (parsedUrl.searchParams.get('q') || '').trim();
            const filteredItems = contexts.list.list.items.filter((item) => {
              if (cat && item.category !== cat) return false;
              if (tag && !item.keywords.includes(tag) && !item.question.includes(tag)) return false;
              if (q && !`${item.question} ${item.summary} ${item.keywords.join(' ')}`.toLowerCase().includes(q.toLowerCase())) {
                return false;
              }
              return true;
            });
            html = renderThemePage(bundle, {
              ...contexts.list,
              list: {
                ...contexts.list.list,
                activeCategory: cat,
                activeTag: tag,
                query: q,
                total: filteredItems.length,
                items: filteredItems,
                categories: contexts.list.list.categories.map((c) => ({ ...c, active: c.name === cat })),
                popularTags: contexts.list.list.popularTags.map((t) => ({ ...t, active: t.keyword === tag })),
              },
            });
          } else if (reqUrl.startsWith('/p/')) {
            const slug = decodeURIComponent(reqUrl.slice('/p/'.length));
            const matchedDetail =
              contexts.detailsBySlug?.[slug] || contexts.detail || buildSmokeFixtures(themeKey).detail;
            html = renderThemePage(bundle, matchedDetail);
          } else {
            html = renderThemePage(bundle, contexts.home);
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
          res.end(html);
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(`模板编译/渲染出错:\n${err instanceof Error ? err.message : String(err)}`);
        }
      });

      server.listen(port, '127.0.0.1', () => {
        console.log(`\n[omnidesk] FAQ 前台热预览已启动（修改模板/CSS 后刷新浏览器即刻生效）:`);
        console.log(`  首页:   http://127.0.0.1:${port}/`);
        console.log(`  列表页: http://127.0.0.1:${port}/list`);
        console.log(`  详情页: http://127.0.0.1:${port}/p/${contexts.detail?.detail.slug || 'sample'}`);
        console.log(`  维护页: http://127.0.0.1:${port}/unavailable`);
        console.log(`  主题目录: ${themeDir}\n  按 Ctrl+C 退出预览。\n`);
      });
      return;
    }
  }

  // ---- USERS ----
  if (cmd === 'users') {
    if (sub === 'list') {
      output(await apiRequest(flags, 'GET', '/api/v1/users'), asJson);
      return;
    }
    if (sub === 'create') {
      const username = getStrFlag(flags, 'username') || getStrFlag(flags, 'email');
      const name = getStrFlag(flags, 'name');
      const password = getStrFlag(flags, 'password');
      if (!username || !name || !password) {
        fail('缺少必填参数 --username --name --password（密码至少 8 位）', 2, asJson);
      }
      output(
        await apiRequest(flags, 'POST', '/api/v1/users', {
          body: { username, name, password, role: getStrFlag(flags, 'role') || 'agent' },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
      if (getStrFlag(flags, 'role')) body.role = getStrFlag(flags, 'role');
      if (getStrFlag(flags, 'status')) body.status = getStrFlag(flags, 'status');
      output(await apiRequest(flags, 'PATCH', `/api/v1/users/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'reset-password' && arg1) {
      const newPassword = getStrFlag(flags, 'password') || getStrFlag(flags, 'new');
      if (!newPassword) fail('请提供 --password "<新密码(至少8位)>"', 2, asJson);
      output(
        await apiRequest(flags, 'POST', `/api/v1/users/${arg1}/reset-password`, {
          body: { newPassword },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/users/${arg1}`), asJson);
      return;
    }
    if (sub === 'logs' && arg1) {
      output(await apiRequest(flags, 'GET', `/api/v1/users/${arg1}/logs`), asJson);
      return;
    }
  }

  // ---- KNOWLEDGE ----
  if (cmd === 'knowledge') {
    if (sub === 'list') {
      const site = getStrFlag(flags, 'site');
      const scopeMode = getStrFlag(flags, 'scope-mode');
      const qs = new URLSearchParams();
      if (site) qs.set('siteId', site);
      if (scopeMode) qs.set('scopeMode', scopeMode);
      const suffix = qs.toString() ? `?${qs}` : '';
      output(await apiRequest(flags, 'GET', `/api/v1/knowledge/sources${suffix}`), asJson);
      return;
    }
    if (sub === 'create') {
      const title = getStrFlag(flags, 'title');
      const content = getStrFlag(flags, 'content');
      const sourceUrl = getStrFlag(flags, 'url') || getStrFlag(flags, 'source-url');
      const sitesRaw = getStrFlag(flags, 'sites') || getStrFlag(flags, 'site');
      if (!title) fail('请提供 --title "<标题>"', 2, asJson);
      output(
        await apiRequest(flags, 'POST', '/api/v1/knowledge/sources', {
          body: {
            title,
            type: getStrFlag(flags, 'type') || (sourceUrl ? 'sitemap' : 'file'),
            sourceUrl,
            audience: getStrFlag(flags, 'audience') || 'public',
            siteIds: parseSiteIdsFlag(sitesRaw),
            content,
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'upload' && arg1) {
      if (!fs.existsSync(arg1)) fail(`文件不存在: ${arg1}`, 2, asJson);
      const buf = fs.readFileSync(arg1);
      const form = new FormData();
      form.append('file', new Blob([buf]), path.basename(arg1));
      if (getStrFlag(flags, 'title')) form.append('title', getStrFlag(flags, 'title')!);
      if (getStrFlag(flags, 'audience')) form.append('audience', getStrFlag(flags, 'audience')!);
      const sitesRaw = getStrFlag(flags, 'sites') || getStrFlag(flags, 'site');
      const siteIds = parseSiteIdsFlag(sitesRaw);
      if (siteIds.length > 0) form.append('siteIds', JSON.stringify(siteIds));
      output(await apiRequest(flags, 'POST', '/api/v1/knowledge/sources/upload', { formData: form }), asJson);
      return;
    }
    if (sub === 'scope' && arg1) {
      const sitesRaw = getStrFlag(flags, 'sites') || getStrFlag(flags, 'site') || 'global';
      const siteIds = parseSiteIdsFlag(sitesRaw);
      output(
        await apiRequest(flags, 'PATCH', `/api/v1/knowledge/sources/${arg1}/scope`, {
          body: { siteIds },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'sync' && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/knowledge/sources/${arg1}/sync`, { body: {} }), asJson);
      return;
    }
    if (sub === 'reindex') {
      const res = await apiRequest<{ job: any }>(flags, 'POST', '/api/v1/knowledge/reindex', {
        body: {
          sourceId: getStrFlag(flags, 'source'),
          siteId: getStrFlag(flags, 'site'),
        },
      });
      if (getBoolFlag(flags, 'wait')) {
        output(await waitForJob(flags, res.job.id), asJson);
      } else {
        output(res, asJson);
      }
      return;
    }
    if (sub === 'search' && arg1) {
      output(
        await apiRequest(flags, 'POST', '/api/v1/knowledge/search', {
          body: {
            query: arg1,
            siteId: getStrFlag(flags, 'site'),
            audience: getStrFlag(flags, 'audience'),
            topK: Number(getStrFlag(flags, 'top-k') || 5),
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/knowledge/sources/${arg1}`), asJson);
      return;
    }
  }

  // ---- FAQ CANDIDATES ----
  if (cmd === 'faq') {
    if (sub === 'list') {
      const status = getStrFlag(flags, 'status') || 'all';
      const site = getStrFlag(flags, 'site');
      const qs = new URLSearchParams({ status });
      if (site) qs.set('siteId', site);
      output(await apiRequest(flags, 'GET', `/api/v1/faq/candidates?${qs}`), asJson);
      return;
    }
    if (sub === 'generate') {
      const sourceId = getStrFlag(flags, 'source') || arg1;
      if (!sourceId) fail('请提供 --source <sourceId>', 2, asJson);
      const res = await apiRequest<{ job: any }>(flags, 'POST', '/api/v1/faq/generate-from-source', {
        body: { sourceId, count: Number(getStrFlag(flags, 'count') || 6) },
      });
      output(getBoolFlag(flags, 'wait') ? await waitForJob(flags, res.job.id) : res, asJson);
      return;
    }
    if (sub === 'mine') {
      const res = await apiRequest<{ job: any }>(flags, 'POST', '/api/v1/faq/mine-from-conversations', {
        body: {
          days: Number(getStrFlag(flags, 'days') || 14),
          maxItems: Number(getStrFlag(flags, 'max') || 8),
          siteId: getStrFlag(flags, 'site'),
        },
      });
      output(getBoolFlag(flags, 'wait') ? await waitForJob(flags, res.job.id) : res, asJson);
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'question')) body.question = getStrFlag(flags, 'question');
      if (getStrFlag(flags, 'answer')) body.answer = getStrFlag(flags, 'answer');
      if (getStrFlag(flags, 'audience')) body.audience = getStrFlag(flags, 'audience');
      output(await apiRequest(flags, 'PATCH', `/api/v1/faq/candidates/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'batch-publish') {
      const idsRaw = getStrFlag(flags, 'ids');
      const body: Record<string, unknown> = {};
      if (idsRaw) body.ids = idsRaw.split(',').map((s) => s.trim()).filter(Boolean);
      if (getStrFlag(flags, 'site')) body.siteId = getStrFlag(flags, 'site');
      output(await apiRequest(flags, 'POST', '/api/v1/faq/candidates/batch-publish', { body }), asJson);
      return;
    }
    if (['approve', 'reject', 'publish'].includes(sub || '') && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/faq/candidates/${arg1}/${sub}`, { body: {} }), asJson);
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/faq/candidates/${arg1}`), asJson);
      return;
    }
  }

  // ---- AI PROVIDERS & ROUTES & POLICY & USAGE ----
  if (cmd === 'ai') {
    if (sub === 'providers') {
      const action = positionals[2];
      const pid = positionals[3];
      if (action === 'list') {
        output(await apiRequest(flags, 'GET', '/api/v1/ai/providers'), asJson);
        return;
      }
      if (action === 'create') {
        const name = getStrFlag(flags, 'name');
        const baseUrl = getStrFlag(flags, 'base-url');
        const apiKey = getStrFlag(flags, 'api-key');
        if (!name || !baseUrl || !apiKey) {
          fail('缺少参数：--name --base-url --api-key', 2, asJson);
        }
        const modelsRaw = getStrFlag(flags, 'models') || '';
        const models = modelsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((item) => {
            const [id, cap] = item.split(':');
            return { id, label: id, capabilities: [cap || 'chat'] };
          });
        output(
          await apiRequest(flags, 'POST', '/api/v1/ai/providers', {
            body: {
              name,
              providerType: getStrFlag(flags, 'type') || 'openai_compatible',
              baseUrl,
              apiKey,
              models,
              timeoutMs: getStrFlag(flags, 'timeout') ? Number(getStrFlag(flags, 'timeout')) : undefined,
              maxRetries: getStrFlag(flags, 'max-retries') ? Number(getStrFlag(flags, 'max-retries')) : undefined,
            },
          }),
          asJson,
        );
        return;
      }
      if (action === 'update' && pid) {
        const body: Record<string, unknown> = {};
        if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
        if (getStrFlag(flags, 'base-url')) body.baseUrl = getStrFlag(flags, 'base-url');
        if (getStrFlag(flags, 'api-key')) body.apiKey = getStrFlag(flags, 'api-key');
        if (flags['enabled'] !== undefined) body.enabled = getBoolFlag(flags, 'enabled');
        if (getStrFlag(flags, 'timeout')) body.timeoutMs = Number(getStrFlag(flags, 'timeout'));
        if (getStrFlag(flags, 'max-retries')) body.maxRetries = Number(getStrFlag(flags, 'max-retries'));
        if (flags['models'] !== undefined) {
          body.models = (getStrFlag(flags, 'models') || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((item) => {
              const [id, cap] = item.split(':');
              return { id, label: id, capabilities: [cap || 'chat'] };
            });
        }
        output(await apiRequest(flags, 'PATCH', `/api/v1/ai/providers/${pid}`, { body }), asJson);
        return;
      }
      if (action === 'test' && pid) {
        output(
          await apiRequest(flags, 'POST', `/api/v1/ai/providers/${pid}/test`, {
            body: { testModel: getStrFlag(flags, 'model') },
          }),
          asJson,
        );
        return;
      }
      if (action === 'fetch-models' && pid) {
        output(await apiRequest(flags, 'POST', `/api/v1/ai/providers/${pid}/fetch-models`, { body: {} }), asJson);
        return;
      }
      if (action === 'delete' && pid) {
        output(await apiRequest(flags, 'DELETE', `/api/v1/ai/providers/${pid}`), asJson);
        return;
      }
    }

    if (sub === 'routes') {
      const action = positionals[2];
      if (action === 'get' || !action) {
        const site = getStrFlag(flags, 'site');
        output(
          await apiRequest(flags, 'GET', `/api/v1/ai/routes${site ? `?siteId=${encodeURIComponent(site)}` : ''}`),
          asJson,
        );
        return;
      }
      if (action === 'set') {
        const scene = getStrFlag(flags, 'scene');
        if (!scene) fail('缺少 --scene', 2, asJson);
        output(
          await apiRequest(flags, 'PUT', `/api/v1/ai/routes/${scene}`, {
            body: {
              siteId: getStrFlag(flags, 'site') || null,
              primaryProviderId: getStrFlag(flags, 'provider') || undefined,
              primaryModel: getStrFlag(flags, 'model') || undefined,
              fallbackProviderId: getStrFlag(flags, 'fallback-provider') || undefined,
              fallbackModel: getStrFlag(flags, 'fallback-model') || undefined,
              temperature: getStrFlag(flags, 'temperature') ? Number(getStrFlag(flags, 'temperature')) : undefined,
              maxTokens: getStrFlag(flags, 'max-tokens') ? Number(getStrFlag(flags, 'max-tokens')) : undefined,
              timeoutMs: getStrFlag(flags, 'timeout') ? Number(getStrFlag(flags, 'timeout')) : undefined,
              enabled: flags['enabled'] !== undefined ? getBoolFlag(flags, 'enabled') : undefined,
              dailyTokenLimit: getStrFlag(flags, 'daily-token-limit')
                ? Number(getStrFlag(flags, 'daily-token-limit'))
                : undefined,
            },
          }),
          asJson,
        );
        return;
      }
      if (action === 'reset') {
        const scene = positionals[3] || getStrFlag(flags, 'scene');
        const site = getStrFlag(flags, 'site');
        if (!scene || !site) fail('请提供场景名与 --site <siteId>: omnidesk ai routes reset <scene> --site <siteId>', 2, asJson);
        output(
          await apiRequest(flags, 'DELETE', `/api/v1/ai/routes/${scene}?siteId=${encodeURIComponent(site)}`),
          asJson,
        );
        return;
      }
    }

    if (sub === 'policy') {
      const action = positionals[2] || 'get';
      if (action === 'get') {
        output(await apiRequest(flags, 'GET', '/api/v1/ai/policy'), asJson);
        return;
      }
      if (action === 'set') {
        const body: Record<string, unknown> = {};
        if (getStrFlag(flags, 'router-model')) body.routerModel = getStrFlag(flags, 'router-model');
        if (getStrFlag(flags, 'reasoner-model')) body.reasonerModel = getStrFlag(flags, 'reasoner-model');
        if (getStrFlag(flags, 'confidence')) body.confidenceThreshold = Number(getStrFlag(flags, 'confidence'));
        if (getStrFlag(flags, 'refund-cap')) body.refundCapCny = Number(getStrFlag(flags, 'refund-cap'));
        if (flags['supervisor'] !== undefined) body.supervisorEnabled = getBoolFlag(flags, 'supervisor');
        output(await apiRequest(flags, 'PATCH', '/api/v1/ai/policy', { body }), asJson);
        return;
      }
    }

    if (sub === 'usage') {
      const range = getStrFlag(flags, 'range') || '7d';
      const site = getStrFlag(flags, 'site');
      const qs = new URLSearchParams({ range });
      if (site) qs.set('siteId', site);
      output(await apiRequest(flags, 'GET', `/api/v1/ai/usage?${qs}`), asJson);
      return;
    }
  }

  // ---- PROCEDURES & CONNECTORS ----
  if (cmd === 'procedures') {
    if (sub === 'list') {
      const site = getStrFlag(flags, 'site');
      output(
        await apiRequest(flags, 'GET', `/api/v1/procedures${site ? `?siteId=${encodeURIComponent(site)}` : ''}`),
        asJson,
      );
      return;
    }
    if (sub === 'create') {
      const name = getStrFlag(flags, 'name');
      const triggerDesc = getStrFlag(flags, 'trigger');
      const stepsFile = getStrFlag(flags, 'steps-file');
      const stepsMd = stepsFile ? fs.readFileSync(stepsFile, 'utf8') : getStrFlag(flags, 'steps');
      if (!name || !triggerDesc || !stepsMd) {
        fail('缺少必填参数: --name "<名称>" --trigger "<触发描述>" (--steps "<步骤Markdown>" 或 --steps-file <路径>)', 2, asJson);
      }
      const sitesRaw = getStrFlag(flags, 'sites') || getStrFlag(flags, 'site');
      const toolsRaw = getStrFlag(flags, 'tools') || '';
      output(
        await apiRequest(flags, 'POST', '/api/v1/procedures', {
          body: {
            name,
            siteIds: parseSiteIdsFlag(sitesRaw),
            requireAuth: getBoolFlag(flags, 'require-auth'),
            triggerDesc,
            stepsMd,
            guardrailSummary: getStrFlag(flags, 'guardrail') || '高危动作或低置信度强制转人工审批',
            toolNames: toolsRaw.split(',').map((t) => t.trim()).filter(Boolean),
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
      if (getStrFlag(flags, 'trigger')) body.triggerDesc = getStrFlag(flags, 'trigger');
      if (getStrFlag(flags, 'steps-file')) {
        body.stepsMd = fs.readFileSync(getStrFlag(flags, 'steps-file')!, 'utf8');
      } else if (getStrFlag(flags, 'steps')) {
        body.stepsMd = getStrFlag(flags, 'steps');
      }
      if (getStrFlag(flags, 'guardrail')) body.guardrailSummary = getStrFlag(flags, 'guardrail');
      if (flags['require-auth'] !== undefined) body.requireAuth = getBoolFlag(flags, 'require-auth');
      if (flags['enabled'] !== undefined) body.enabled = getBoolFlag(flags, 'enabled');
      if (flags['sites'] !== undefined || flags['site'] !== undefined) {
        body.siteIds = parseSiteIdsFlag(getStrFlag(flags, 'sites') || getStrFlag(flags, 'site'));
      }
      output(await apiRequest(flags, 'PATCH', `/api/v1/procedures/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'toggle' && arg1) {
      const list = await apiRequest<{ items: Array<{ id: string; enabled: boolean }> }>(
        flags,
        'GET',
        '/api/v1/procedures',
      );
      const found = list.items.find((p) => p.id === arg1);
      if (!found) fail(`流程不存在: ${arg1}`, 2, asJson);
      output(
        await apiRequest(flags, 'PATCH', `/api/v1/procedures/${arg1}`, {
          body: { enabled: !found.enabled },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/procedures/${arg1}`), asJson);
      return;
    }
  }

  if (cmd === 'connectors') {
    if (sub === 'list') {
      const site = getStrFlag(flags, 'site');
      output(
        await apiRequest(flags, 'GET', `/api/v1/connectors${site ? `?siteId=${encodeURIComponent(site)}` : ''}`),
        asJson,
      );
      return;
    }
    if (sub === 'create') {
      const name = getStrFlag(flags, 'name');
      const type = getStrFlag(flags, 'type') || 'rest';
      const endpoint = getStrFlag(flags, 'endpoint');
      if (!name || !endpoint) fail('缺少必填参数: --name "<连接器名称>" --endpoint "<URL>" [--type mcp|rest]', 2, asJson);
      const sitesRaw = getStrFlag(flags, 'sites') || getStrFlag(flags, 'site');
      output(
        await apiRequest(flags, 'POST', '/api/v1/connectors', {
          body: {
            name,
            type,
            endpoint,
            authConfig: getStrFlag(flags, 'auth-config') || 'API Key',
            description: getStrFlag(flags, 'desc') || '',
            timeoutMs: Number(getStrFlag(flags, 'timeout') || 10000),
            siteIds: parseSiteIdsFlag(sitesRaw),
          },
        }),
        asJson,
      );
      return;
    }
    if (sub === 'update' && arg1) {
      const body: Record<string, unknown> = {};
      if (getStrFlag(flags, 'name')) body.name = getStrFlag(flags, 'name');
      if (getStrFlag(flags, 'endpoint')) body.endpoint = getStrFlag(flags, 'endpoint');
      if (getStrFlag(flags, 'auth-config')) body.authConfig = getStrFlag(flags, 'auth-config');
      if (flags['desc'] !== undefined) body.description = getStrFlag(flags, 'desc') || '';
      if (getStrFlag(flags, 'timeout')) body.timeoutMs = Number(getStrFlag(flags, 'timeout'));
      if (flags['enabled'] !== undefined) body.enabled = getBoolFlag(flags, 'enabled');
      if (flags['sites'] !== undefined || flags['site'] !== undefined) {
        body.siteIds = parseSiteIdsFlag(getStrFlag(flags, 'sites') || getStrFlag(flags, 'site'));
      }
      output(await apiRequest(flags, 'PATCH', `/api/v1/connectors/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === 'test' && arg1) {
      output(await apiRequest(flags, 'POST', `/api/v1/connectors/${arg1}/test`, { body: {} }), asJson);
      return;
    }
    if (sub === 'delete' && arg1) {
      output(await apiRequest(flags, 'DELETE', `/api/v1/connectors/${arg1}`), asJson);
      return;
    }
  }

  // ---- QA / JOBS / AUDIT ----
  if (cmd === 'qa') {
    const site = getStrFlag(flags, 'site');
    const siteSuffix = site ? `?siteId=${encodeURIComponent(site)}` : '';
    if (sub === 'list' || sub === 'summary' || !sub) {
      output(await apiRequest(flags, 'GET', `/api/v1/analytics/qa${siteSuffix}`), asJson);
      return;
    }
    if (sub === 'gaps') {
      output(await apiRequest(flags, 'GET', `/api/v1/analytics/gaps${siteSuffix}`), asJson);
      return;
    }
    if (sub === 'run') {
      const res = await apiRequest<{ job: any }>(flags, 'POST', '/api/v1/analytics/run-batch', {
        body: { limit: Number(getStrFlag(flags, 'limit') || 20), ...(site ? { siteId: site } : {}) },
      });
      output(getBoolFlag(flags, 'wait') ? await waitForJob(flags, res.job.id) : res, asJson);
      return;
    }
  }

  if (cmd === 'jobs') {
    if (sub === 'list') {
      output(await apiRequest(flags, 'GET', '/api/v1/jobs'), asJson);
      return;
    }
    if (sub === 'get' && arg1) {
      output(await apiRequest(flags, 'GET', `/api/v1/jobs/${arg1}`), asJson);
      return;
    }
    if (sub === 'watch' && arg1) {
      output(await waitForJob(flags, arg1), asJson);
      return;
    }
  }

  if (cmd === 'audit') {
    const limit = getStrFlag(flags, 'limit') || '50';
    output(await apiRequest(flags, 'GET', `/api/v1/audit?limit=${encodeURIComponent(limit)}`), asJson);
    return;
  }

  // ---- WEB ITERATION & ZERO-DOWNTIME RELEASE (CONSOLE / WIDGET / FAQ-PORTAL) ----
  if (cmd === 'web') {
    const rawTarget = getStrFlag(flags, 'target') || 'console';
    const target: 'console' | 'widget' | 'faq-portal' =
      rawTarget === 'widget' ? 'widget' : rawTarget === 'faq-portal' ? 'faq-portal' : 'console';
    const themeKey =
      target === 'faq-portal' ? (getStrFlag(flags, 'theme') || 'default').trim().toLowerCase() : 'default';
    if (target === 'faq-portal' && !isValidThemeKey(themeKey)) {
      fail(`非法主题标识 --theme ${themeKey}（仅允许小写字母、数字和短横线）`, 2, asJson);
    }

    if (sub === 'pull') {
      const releaseNo = getStrFlag(flags, 'release');
      const outDir = path.resolve(
        getStrFlag(flags, 'out') || `./${target}${target === 'faq-portal' ? `-${themeKey}` : '-bundle'}`,
      );
      const qs = new URLSearchParams({ target, theme: themeKey });
      if (releaseNo) qs.set('releaseNo', releaseNo);
      const { buffer: buf } = await apiDownloadBuffer(flags, `/api/v1/releases/export?${qs}`);
      const tmpTar = path.join(os.tmpdir(), `omnidesk-webpull-${target}-${Date.now()}.tar.gz`);
      try {
        fs.writeFileSync(tmpTar, buf);
        fs.mkdirSync(outDir, { recursive: true });
        const extract = spawnSync('tar', ['-xzf', tmpTar, '-C', outDir], { stdio: 'pipe' });
        if (extract.status !== 0) {
          fail(`解压产物包失败: ${extract.stderr?.toString() || ''}`, 6, asJson);
        }
        output(
          {
            ok: true,
            target,
            themeKey,
            releaseNo: releaseNo || 'current',
            outDir,
            bytes: buf.length,
          },
          asJson,
          `已拉取 ${target}${target === 'faq-portal' ? `(${themeKey})` : ''} 线上页面包到 ${outDir} (${(buf.length / 1024).toFixed(1)} KB)`,
        );
        return;
      } finally {
        fs.rmSync(tmpTar, { force: true });
      }
    }

    if (sub === 'releases') {
      const qs = new URLSearchParams({ target });
      if (target === 'faq-portal' && getStrFlag(flags, 'theme')) qs.set('theme', themeKey);
      output(await apiRequest(flags, 'GET', `/api/v1/releases?${qs}`), asJson);
      return;
    }
    if (sub === 'current') {
      output(await apiRequest(flags, 'GET', '/api/v1/releases/current', { requireAuth: false }), asJson);
      return;
    }
    if (sub === 'rollback') {
      if (!arg1) fail('请提供发布版本号: omnidesk web rollback <releaseNo>', 2, asJson);
      const res = await apiRequest(flags, 'POST', `/api/v1/releases/${arg1}/rollback`, { body: {} });
      output(res, asJson, `已成功回滚至 ${arg1}`);
      return;
    }

    if (sub === 'build' || sub === 'deploy') {
      const customDirFlag = getStrFlag(flags, 'dir');
      const repoRoot = findRepoRoot(customDirFlag || process.cwd());

      let distDir = '';
      let requiredEntry = 'index.html';
      if (target === 'faq-portal') {
        requiredEntry = 'layout.hbs';
        if (customDirFlag && fs.existsSync(path.join(path.resolve(customDirFlag), 'layout.hbs'))) {
          distDir = path.resolve(customDirFlag);
        } else {
          if (!repoRoot) {
            fail('未检测到 AIChat 仓库目录；外部机器请通过 --dir <主题目录> 指定 FAQ 主题目录', 6, asJson);
          }
          if (!getBoolFlag(flags, 'skip-build') && fs.existsSync(path.join(repoRoot, 'apps/faq-portal/package.json'))) {
            if (!asJson) console.log('[omnidesk] 正在执行 npm run build:faq-portal...');
            const buildProc = spawnSync('npm', ['run', 'build:faq-portal'], {
              cwd: repoRoot,
              stdio: asJson ? 'pipe' : 'inherit',
            });
            if (buildProc.status !== 0) {
              fail('本地构建失败 (npm run build:faq-portal)', 6, asJson);
            }
          }
          const builtCandidate = path.join(repoRoot, 'apps/faq-portal/dist/themes', themeKey);
          const srcCandidate = path.join(repoRoot, 'apps/faq-portal/themes', themeKey);
          distDir = fs.existsSync(path.join(builtCandidate, 'layout.hbs')) ? builtCandidate : srcCandidate;
        }

        const validation = validateFaqThemeDir(distDir, themeKey);
        if (!validation.ok) {
          fail(`FAQ 主题契约与试渲染预检未通过: ${validation.errors.join(' | ')}`, 6, asJson);
        }
      } else {
        requiredEntry = target === 'widget' ? 'omnidesk.js' : 'index.html';
        if (customDirFlag && fs.existsSync(path.join(path.resolve(customDirFlag), requiredEntry))) {
          // Direct prebuilt/pulled directory deploy (no local repo required)
          distDir = path.resolve(customDirFlag);
        } else {
          if (!repoRoot) {
            fail(
              `未检测到源码仓库且指定目录不含 ${requiredEntry}；可先执行 omnidesk system pull --out ./src 拉取源码，或通过 --dir <产物目录> 指定包含 ${requiredEntry} 的目录`,
              6,
              asJson,
            );
          }
          const workspaceScript = target === 'widget' ? 'build:widget' : 'build:console';
          distDir = path.join(repoRoot, 'apps', target, 'dist');

          if (!getBoolFlag(flags, 'skip-build')) {
            if (!asJson) console.log(`[omnidesk] 正在执行 npm run ${workspaceScript}...`);
            const buildProc = spawnSync('npm', ['run', workspaceScript], {
              cwd: repoRoot,
              stdio: asJson ? 'pipe' : 'inherit',
            });
            if (buildProc.status !== 0) {
              fail(`本地构建失败 (npm run ${workspaceScript})`, 6, asJson);
            }
          }
        }
      }

      let gitCommit = '';
      let gitDirty = false;
      if (repoRoot) {
        try {
          gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
            cwd: repoRoot,
            stdio: ['ignore', 'pipe', 'ignore'],
          })
            .toString()
            .trim();
          gitDirty =
            execFileSync('git', ['status', '--porcelain'], {
              cwd: repoRoot,
              stdio: ['ignore', 'pipe', 'ignore'],
            })
              .toString()
              .trim().length > 0;
        } catch {
          // git optional
        }
      }

      if (!fs.existsSync(path.join(distDir, requiredEntry))) {
        fail(`构建产物缺少入口文件: ${path.join(distDir, requiredEntry)}`, 6, asJson);
      }

      const stats = collectFilesStats(distDir);
      if (sub === 'build') {
        output({ ok: true, target, themeKey, distDir, ...stats, gitCommit, gitDirty }, asJson);
        return;
      }

      const tmpTar = path.join(os.tmpdir(), `omnidesk-${target}-${themeKey}-${Date.now()}.tar.gz`);
      try {
        const tarArgs = [
          '--exclude=.DS_Store',
          '--exclude=._*',
          '--exclude=.git',
          '--exclude=Thumbs.db',
          '--exclude=release-meta.json',
          '-czf',
          tmpTar,
          '-C',
          distDir,
          '.',
        ];
        const tarRes = spawnSync('tar', tarArgs, {
          env: { ...process.env, COPYFILE_DISABLE: '1' },
          stdio: 'pipe',
        });
        if (tarRes.status !== 0) {
          fail(`打包 tar.gz 失败: ${tarRes.stderr?.toString() || ''}`, 6, asJson);
        }
        const tarBuf = fs.readFileSync(tmpTar);
        const sha256 = crypto.createHash('sha256').update(tarBuf).digest('hex');

        if (getBoolFlag(flags, 'dry-run')) {
          output(
            {
              ok: true,
              dryRun: true,
              target,
              themeKey,
              distDir,
              ...stats,
              bundleBytes: tarBuf.length,
              sha256,
              gitCommit,
              gitDirty,
            },
            asJson,
            `[dry-run] 校验通过: ${target}${target === 'faq-portal' ? `(${themeKey})` : ''} (${stats.fileCount} 文件, ${(tarBuf.length / 1024).toFixed(1)} KB, sha256=${sha256.slice(0, 12)}...)`,
          );
          return;
        }

        const note =
          getStrFlag(flags, 'note') ||
          `CLI ${target}${target === 'faq-portal' ? `(${themeKey})` : ''} 发布 (${gitCommit || 'local'})`;
        const form = new FormData();
        form.append('bundle', new Blob([tarBuf], { type: 'application/gzip' }), `${target}-${themeKey}.tar.gz`);
        form.append('target', target);
        if (target === 'faq-portal') form.append('themeKey', themeKey);
        form.append('note', note);
        form.append('sha256', sha256);
        if (gitCommit) form.append('gitCommit', gitCommit);

        const deployRes = await apiRequest<{ ok: boolean; release: any }>(
          flags,
          'POST',
          '/api/v1/releases/deploy',
          { formData: form },
        );

        const { serverUrl } = resolveProfile(flags);
        const verifyPath =
          target === 'widget'
            ? '/widget/release-meta.json'
            : target === 'faq-portal'
              ? `/faq-assets/${themeKey}/release-meta.json`
              : '/release-meta.json';
        let liveVerified = false;
        try {
          const checkRes = await fetch(`${serverUrl}${verifyPath}?t=${Date.now()}`);
          if (checkRes.ok) {
            const liveMeta = (await checkRes.json()) as { releaseNo?: string };
            liveVerified = liveMeta.releaseNo === deployRes.release?.releaseNo;
          }
        } catch {
          // gateway might not be running during API-only test
        }

        output(
          { ...deployRes, liveVerified, gitDirty },
          asJson,
          `发布成功！版本号: ${deployRes.release?.releaseNo} | SHA-256: ${sha256.slice(0, 12)}... | 线上校验: ${liveVerified ? '已即时生效' : '已切换(待网关核验)'}`,
        );
        return;
      } finally {
        fs.rmSync(tmpTar, { force: true });
      }
    }
  }

  // ---- ONLINE FULL-STACK SYSTEM CODE MANAGEMENT (STATUS / PULL / DEPLOY / RELEASES / ROLLBACK) ----
  if (cmd === 'system') {
    if (sub === 'status' || !sub) {
      output(await apiRequest(flags, 'GET', '/api/v1/system/status'), asJson);
      return;
    }

    if (sub === 'releases') {
      output(await apiRequest(flags, 'GET', '/api/v1/releases?target=system'), asJson);
      return;
    }

    if (sub === 'pull') {
      const outDir = path.resolve(getStrFlag(flags, 'out') || './omnidesk-source');
      const { buffer: buf, headers } = await apiDownloadBuffer(flags, '/api/v1/system/source-export');
      const tmpTar = path.join(os.tmpdir(), `omnidesk-syspull-${Date.now()}.tar.gz`);
      try {
        fs.writeFileSync(tmpTar, buf);
        fs.mkdirSync(outDir, { recursive: true });
        const extract = spawnSync('tar', ['-xzf', tmpTar, '-C', outDir], { stdio: 'pipe' });
        if (extract.status !== 0) {
          fail(`解压项目源码失败: ${extract.stderr?.toString() || ''}`, 6, asJson);
        }
        const sha256 = headers.get('x-source-sha256') || crypto.createHash('sha256').update(buf).digest('hex');
        const fileCount = Number(headers.get('x-source-file-count') || 0);
        output(
          {
            ok: true,
            outDir,
            bytes: buf.length,
            fileCount,
            sha256,
          },
          asJson,
          `已从线上拉取脱敏完整系统源码至 ${outDir} (${fileCount || '?'} 文件, ${(buf.length / 1024).toFixed(1)} KB)`,
        );
        return;
      } finally {
        fs.rmSync(tmpTar, { force: true });
      }
    }

    if (sub === 'deploy') {
      const dirArg = getStrFlag(flags, 'dir');
      const repoRoot = findRepoRoot(dirArg ? path.resolve(dirArg) : process.cwd());
      if (!repoRoot || !fs.existsSync(path.join(repoRoot, 'apps/api/package.json'))) {
        fail('未找到有效的 AIChat 源码根目录（可通过 --dir <源码目录> 指定，或先执行 omnidesk system pull）', 6, asJson);
      }

      if (!getBoolFlag(flags, 'skip-typecheck') && fs.existsSync(path.join(repoRoot, 'node_modules'))) {
        if (!asJson) console.log('[omnidesk] 正在执行本地 TypeScript 类型预检 (npm run typecheck)...');
        const tc = spawnSync('npm', ['run', 'typecheck'], {
          cwd: repoRoot,
          stdio: asJson ? 'pipe' : 'inherit',
        });
        if (tc.status !== 0) {
          fail(`本地类型预检未通过 (npm run typecheck): ${tc.stderr?.toString() || ''}`, 6, asJson);
        }
      }

      const { relFiles, totalBytes } = collectCleanSourceFiles(repoRoot);
      if (relFiles.length === 0) {
        fail('未能收集到有效项目源码文件', 6, asJson);
      }

      let gitCommit = '';
      let gitDirty = false;
      try {
        gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
          cwd: repoRoot,
          stdio: ['ignore', 'pipe', 'ignore'],
        })
          .toString()
          .trim();
        gitDirty =
          execFileSync('git', ['status', '--porcelain'], {
            cwd: repoRoot,
            stdio: ['ignore', 'pipe', 'ignore'],
          })
            .toString()
            .trim().length > 0;
      } catch {
        // optional
      }

      const tmpBase = path.join(os.tmpdir(), `omnidesk-syspack-${Date.now()}`);
      const listFile = `${tmpBase}.list`;
      const tmpTar = `${tmpBase}.tar.gz`;
      try {
        fs.writeFileSync(listFile, relFiles.join('\n') + '\n');
        const tarRes = spawnSync('tar', ['-czf', tmpTar, '-C', repoRoot, '-T', listFile], {
          env: { ...process.env, COPYFILE_DISABLE: '1' },
          stdio: 'pipe',
        });
        if (tarRes.status !== 0) {
          fail(`打包系统源码失败: ${tarRes.stderr?.toString() || ''}`, 6, asJson);
        }
        const tarBuf = fs.readFileSync(tmpTar);
        const sha256 = crypto.createHash('sha256').update(tarBuf).digest('hex');

        if (getBoolFlag(flags, 'dry-run')) {
          output(
            {
              ok: true,
              dryRun: true,
              target: 'system',
              repoRoot,
              fileCount: relFiles.length,
              totalBytes,
              bundleBytes: tarBuf.length,
              sha256,
              gitCommit,
              gitDirty,
            },
            asJson,
            `[dry-run] 全栈系统代码预检通过: ${relFiles.length} 文件 (${(tarBuf.length / 1024).toFixed(1)} KB, sha256=${sha256.slice(0, 12)}...)`,
          );
          return;
        }

        const withWeb = flags['with-web'] !== undefined ? getBoolFlag(flags, 'with-web') : true;
        const shouldRestart = flags['restart'] !== undefined ? getBoolFlag(flags, 'restart') : true;
        const note = getStrFlag(flags, 'note') || `CLI 全栈代码在线更新 (${gitCommit || 'local'})`;

        if (!asJson) {
          console.log(`[omnidesk] 正在上传源码包 (${(tarBuf.length / 1024).toFixed(1)} KB) 并在服务端执行热编译...`);
        }

        const form = new FormData();
        form.append('bundle', new Blob([tarBuf], { type: 'application/gzip' }), 'omnidesk-system.tar.gz');
        form.append('note', note);
        form.append('sha256', sha256);
        form.append('withWeb', String(withWeb));
        form.append('restart', String(shouldRestart));
        if (gitCommit) form.append('gitCommit', gitCommit);

        const deployRes = await apiRequest<{
          ok: boolean;
          release: { releaseNo: string; sha256: string };
          syncedWebReleases?: Record<string, string | null>;
          restarting?: boolean;
          restartStrategy?: string;
        }>(flags, 'POST', '/api/v1/system/deploy', { formData: form });

        let postRestart: { healthy: boolean; releaseVerified: boolean; pid?: number } = {
          healthy: true,
          releaseVerified: true,
        };
        if (deployRes.restarting) {
          if (!asJson) console.log('[omnidesk] 服务端编译完成，正在等待进程平滑重启与健康核验...');
          postRestart = await waitForSystemRestart(flags, deployRes.release?.releaseNo);
        }

        output(
          {
            ...deployRes,
            healthVerified: postRestart.healthy,
            releaseVerified: postRestart.releaseVerified,
            newPid: postRestart.pid,
            gitDirty,
          },
          asJson,
          `全栈系统代码发布成功！版本号: ${deployRes.release?.releaseNo} | 重启健康核验: ${
            postRestart.healthy ? '服务在线正常' : '重启中(请稍后检查 health)'
          }${postRestart.pid ? ` (PID: ${postRestart.pid})` : ''}`,
        );
        return;
      } finally {
        fs.rmSync(listFile, { force: true });
        fs.rmSync(tmpTar, { force: true });
      }
    }

    if (sub === 'rollback') {
      if (!arg1) fail('请提供系统发布号: omnidesk system rollback <SYS-YYYYMMDD-NNN>', 2, asJson);
      const withWeb = flags['with-web'] !== undefined ? getBoolFlag(flags, 'with-web') : true;
      const shouldRestart = flags['restart'] !== undefined ? getBoolFlag(flags, 'restart') : true;
      if (!asJson) console.log(`[omnidesk] 正在服务端恢复历史源码快照 ${arg1} 并重新编译...`);
      const rbRes = await apiRequest<{
        ok: boolean;
        activeReleaseNo: string;
        restarting?: boolean;
      }>(flags, 'POST', `/api/v1/system/${encodeURIComponent(arg1)}/rollback`, {
        body: { withWeb, restart: shouldRestart },
      });

      let postRestart: { healthy: boolean; releaseVerified: boolean; pid?: number } = {
        healthy: true,
        releaseVerified: true,
      };
      if (rbRes.restarting) {
        postRestart = await waitForSystemRestart(flags, arg1);
      }

      output(
        { ...rbRes, healthVerified: postRestart.healthy, releaseVerified: postRestart.releaseVerified },
        asJson,
        `已成功回滚系统代码至 ${arg1} | 健康核验: ${postRestart.healthy ? '服务在线正常' : '重启中'}`,
      );
      return;
    }
  }

  fail(`未知命令: ${positionals.join(' ')}（运行 omnidesk --help 查看帮助）`, 2, asJson);
}

main().catch((err) => {
  console.error('[omnidesk] 未捕获异常:', err instanceof Error ? err.message : String(err));
  process.exit(5);
});
