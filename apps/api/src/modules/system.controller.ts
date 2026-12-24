import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Response } from 'express';
import * as tar from 'tar';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { StorageService } from '../infra/storage.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';
import { ReleasesController } from './releases.controller.js';

const MAX_SOURCE_FILES = 6000;
const MAX_SOURCE_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
const KEEP_LOCAL_SYSTEM_ARCHIVES = 8;

const ALLOWED_TOP_ENTRIES = [
  'package.json',
  'package-lock.json',
  'tsconfig.base.json',
  '.gitignore',
  '.github',
  '.env.example',
  '.env.production.example',
  'LICENSE',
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

const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  '.venv',
  '__pycache__',
  '.git',
  'data',
  '.turbo',
  '.cache',
]);

function isForbiddenRelativePath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized) return false;
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) return false;

  for (const seg of parts) {
    if (EXCLUDED_DIR_NAMES.has(seg)) return true;
    if (seg === '.DS_Store' || seg === 'Thumbs.db' || seg.startsWith('._')) return true;
  }

  const base = parts[parts.length - 1];
  const lowerBase = base.toLowerCase();
  if (
    (lowerBase === '.env' || lowerBase.startsWith('.env.')) &&
    lowerBase !== '.env.example' &&
    lowerBase !== '.env.production.example'
  ) {
    return true;
  }
  if (
    lowerBase === 'credentials.json' ||
    lowerBase.endsWith('.pyc') ||
    lowerBase.endsWith('.log') ||
    lowerBase.endsWith('.pem') ||
    lowerBase.endsWith('.key')
  ) {
    return true;
  }
  if (parts[0] === 'skills' && lowerBase.endsWith('.zip')) {
    return true;
  }
  return false;
}

function resolveRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'package.json')) && fs.existsSync(path.join(cwd, 'apps/api'))) {
    return cwd;
  }
  const up2 = path.resolve(cwd, '../..');
  if (fs.existsSync(path.join(up2, 'package.json')) && fs.existsSync(path.join(up2, 'apps/api'))) {
    return up2;
  }
  return cwd;
}

function resolveReleasesRoot(): string {
  const repoRoot = resolveRepoRoot();
  const envDir = process.env.RELEASES_DIR;
  if (envDir) {
    return path.isAbsolute(envDir) ? envDir : path.resolve(repoRoot, envDir);
  }
  return path.resolve(repoRoot, 'data/releases');
}

function collectExportableRelativePaths(rootDir: string): string[] {
  const files: string[] = [];

  const walk = (rel: string) => {
    if (isForbiddenRelativePath(rel)) return;
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) return;
    const st = fs.lstatSync(abs);
    if (st.isSymbolicLink()) return;
    if (st.isFile()) {
      files.push(rel.replace(/\\/g, '/'));
      return;
    }
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(abs)) {
        walk(path.join(rel, entry));
      }
    }
  };

  for (const top of ALLOWED_TOP_ENTRIES) {
    if (fs.existsSync(path.join(rootDir, top))) {
      walk(top);
    }
  }
  return files.sort();
}

function syncCleanDirectory(srcSubDir: string, destSubDir: string): void {
  if (!fs.existsSync(srcSubDir)) return;
  fs.mkdirSync(destSubDir, { recursive: true });
  const srcEntries = new Set<string>();

  for (const entry of fs.readdirSync(srcSubDir, { withFileTypes: true })) {
    if (EXCLUDED_DIR_NAMES.has(entry.name) || entry.name === '.DS_Store') continue;
    srcEntries.add(entry.name);
    const sPath = path.join(srcSubDir, entry.name);
    const dPath = path.join(destSubDir, entry.name);
    if (entry.isDirectory()) {
      syncCleanDirectory(sPath, dPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(sPath, dPath);
    }
  }

  for (const existing of fs.readdirSync(destSubDir, { withFileTypes: true })) {
    if (EXCLUDED_DIR_NAMES.has(existing.name)) continue;
    if (existing.name.endsWith('.zip')) continue;
    if (!srcEntries.has(existing.name)) {
      fs.rmSync(path.join(destSubDir, existing.name), { recursive: true, force: true });
    }
  }
}

function applyStagedSourceToRepo(stageDir: string, repoRoot: string): void {
  // 1. Copy top-level files
  for (const top of ALLOWED_TOP_ENTRIES) {
    const sPath = path.join(stageDir, top);
    if (!fs.existsSync(sPath)) continue;
    const st = fs.lstatSync(sPath);
    if (st.isFile()) {
      fs.copyFileSync(sPath, path.join(repoRoot, top));
    }
  }

  // 2. Sync clean source subtrees while preserving runtime node_modules/.venv/dist
  const managedDirs = [
    'apps/api/src',
    'apps/ai-engine/app',
    'apps/cli/src',
    'apps/console/src',
    'apps/widget/src',
    'apps/faq-portal/themes',
    'packages/faq-engine/src',
    'packages/shared/src',
    'packages/ui-tokens',
    'infra',
    'docs',
    'prototype',
    'skills/omnidesk-admin',
  ];
  for (const relDir of managedDirs) {
    const sDir = path.join(stageDir, relDir);
    if (fs.existsSync(sDir)) {
      syncCleanDirectory(sDir, path.join(repoRoot, relDir));
    }
  }

  // 3. Copy workspace config files inside apps/* and packages/*
  const workspaceConfigs = [
    'apps/api/package.json',
    'apps/api/tsconfig.json',
    'apps/api/Dockerfile',
    'apps/ai-engine/pyproject.toml',
    'apps/ai-engine/Dockerfile',
    'apps/cli/package.json',
    'apps/cli/tsconfig.json',
    'apps/console/package.json',
    'apps/console/tsconfig.json',
    'apps/console/index.html',
    'apps/console/vite.config.ts',
    'apps/widget/package.json',
    'apps/widget/build.mjs',
    'apps/faq-portal/package.json',
    'apps/faq-portal/build.mjs',
    'packages/faq-engine/package.json',
    'packages/faq-engine/tsconfig.json',
    'packages/shared/package.json',
  ];
  for (const relFile of workspaceConfigs) {
    const sFile = path.join(stageDir, relFile);
    if (fs.existsSync(sFile) && fs.lstatSync(sFile).isFile()) {
      const dFile = path.join(repoRoot, relFile);
      fs.mkdirSync(path.dirname(dFile), { recursive: true });
      fs.copyFileSync(sFile, dFile);
    }
  }
}

function detectRestartStrategy(): 'custom_cmd' | 'systemd' | 'pm2' | 'container_supervisor' | 'local_respawn' {
  if (process.env.OMNIDESK_RESTART_CMD) return 'custom_cmd';
  if (process.env.PM2_HOME || process.env.pm_id !== undefined) return 'pm2';
  if (fs.existsSync('/.dockerenv')) return 'container_supervisor';
  if (process.env.INVOCATION_ID) return 'systemd';
  try {
    const chk = spawnSync('systemctl', ['is-active', '--quiet', 'omnidesk-api'], { stdio: 'ignore' });
    if (chk.status === 0) return 'systemd';
  } catch {
    // systemctl not available
  }
  return 'local_respawn';
}

@ApiTags('system')
@Controller('v1/system')
export class SystemController {
  private readonly repoRoot: string;
  private readonly systemReleasesDir: string;
  private deploying = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly releases: ReleasesController,
  ) {
    this.repoRoot = resolveRepoRoot();
    this.systemReleasesDir = path.join(resolveReleasesRoot(), 'system');
    fs.mkdirSync(this.systemReleasesDir, { recursive: true });
  }

  private readGitCommit(): string | null {
    try {
      return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
        cwd: this.repoRoot,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim();
    } catch {
      return null;
    }
  }

  private async nextSystemReleaseNo(): Promise<string> {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    const likePrefix = `SYS-${ymd}-%`;
    const res = await this.db.pool.query(
      `SELECT MAX(CAST(SPLIT_PART(release_no, '-', 3) AS INTEGER)) AS max_seq
       FROM web_releases
       WHERE release_no LIKE $1 AND SPLIT_PART(release_no, '-', 3) ~ '^[0-9]+$'`,
      [likePrefix],
    );
    const seq = Number(res.rows[0]?.max_seq ?? 0) + 1;
    return `SYS-${ymd}-${String(seq).padStart(3, '0')}`;
  }

  private async createRepoSourceArchive(destTarPath: string): Promise<{
    fileCount: number;
    totalBytes: number;
    sha256: string;
  }> {
    const relFiles = collectExportableRelativePaths(this.repoRoot);
    if (relFiles.length === 0) {
      throw new BadRequestException('服务端未找到可导出的项目源码目录');
    }
    let totalBytes = 0;
    for (const rel of relFiles) {
      totalBytes += fs.statSync(path.join(this.repoRoot, rel)).size;
    }
    await tar.c({ gzip: true, file: destTarPath, cwd: this.repoRoot, portable: true }, relFiles);
    const sha256 = this.crypto.sha256Hex(fs.readFileSync(destTarPath));
    return { fileCount: relFiles.length, totalBytes, sha256 };
  }

  private async ensureBaselineSnapshot(): Promise<void> {
    const countRes = await this.db.pool.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM web_releases WHERE tenant_id = $1 AND target = 'system'`,
      [DEFAULT_TENANT_ID],
    );
    if ((countRes.rows[0]?.cnt ?? 0) > 0) return;

    const initNo = 'SYS-INIT-000';
    const archivePath = path.join(this.systemReleasesDir, `${initNo}.tar.gz`);
    const snap = await this.createRepoSourceArchive(archivePath);
    const storageKey = `releases/system/${initNo}.tar.gz`;
    try {
      await this.storage.putBufferObject(storageKey, fs.readFileSync(archivePath), 'application/gzip');
    } catch {
      // optional MinIO archive
    }
    await this.db.pool.query(
      `INSERT INTO web_releases (
         tenant_id, target, theme_key, release_no, sha256, storage_key, file_count, total_bytes,
         note, git_commit, is_active, deployed_by_type, deployed_by_label
       ) VALUES ($1, 'system', 'default', $2, $3, $4, $5, $6, $7, $8, TRUE, 'system', 'initial-baseline')
       ON CONFLICT (release_no) DO NOTHING`,
      [
        DEFAULT_TENANT_ID,
        initNo,
        snap.sha256,
        storageKey,
        snap.fileCount,
        snap.totalBytes,
        '初始系统源码基线快照（供首次在线更新后回滚）',
        this.readGitCommit(),
      ],
    );
  }

  private async validateAndExtractSourceTarball(
    tarBuffer: Buffer,
    stageDir: string,
  ): Promise<{ fileCount: number; totalBytes: number }> {
    const tmpFile = path.join(
      os.tmpdir(),
      `omnidesk-sys-${Date.now()}-${Math.random().toString(36).slice(2)}.tar.gz`,
    );
    fs.writeFileSync(tmpFile, tarBuffer);

    let fileCount = 0;
    let totalBytes = 0;
    let hasRootPkg = false;
    let hasApiPkg = false;
    const violations: string[] = [];

    try {
      await tar.t({
        file: tmpFile,
        onReadEntry: (entry) => {
          const entryPath = entry.path.replace(/\\/g, '/').replace(/^\.\//, '');
          if (!entryPath) return;
          if (entryPath.startsWith('/') || entryPath.split('/').includes('..')) {
            violations.push(`非法路径穿越: ${entry.path}`);
            return;
          }
          if (entry.type === 'SymbolicLink' || entry.type === 'Link') {
            violations.push(`禁止包含软/硬链接: ${entry.path}`);
            return;
          }
          if (isForbiddenRelativePath(entryPath)) {
            violations.push(`禁止上传敏感或运行时路径: ${entryPath}`);
            return;
          }
          const topSeg = entryPath.split('/')[0];
          if (!ALLOWED_TOP_ENTRIES.includes(topSeg)) {
            violations.push(`不在白名单内的顶层路径: ${entryPath}`);
            return;
          }
          if (entry.type === 'File') {
            fileCount++;
            totalBytes += entry.size || 0;
            if (entryPath === 'package.json') hasRootPkg = true;
            if (entryPath === 'apps/api/package.json') hasApiPkg = true;
          }
        },
      });

      if (violations.length > 0) {
        throw new BadRequestException(`系统代码包安全校验未通过: ${violations.slice(0, 5).join('; ')}`);
      }
      if (fileCount === 0 || fileCount > MAX_SOURCE_FILES) {
        throw new BadRequestException(`代码包文件数异常 (${fileCount})，允许范围 1–${MAX_SOURCE_FILES}`);
      }
      if (totalBytes > MAX_SOURCE_UNCOMPRESSED_BYTES) {
        throw new BadRequestException('代码包解压总大小超过 200MB 限制');
      }
      if (!hasRootPkg || !hasApiPkg) {
        throw new BadRequestException('代码包缺少根目录 package.json 或 apps/api/package.json');
      }

      fs.mkdirSync(stageDir, { recursive: true });
      await tar.x({ file: tmpFile, cwd: stageDir, strict: true, preserveOwner: false });
      return { fileCount, totalBytes };
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }

  private runWorkspaceBuild(prevLockHash: string | null, prevPyHash: string | null): void {
    const curLockPath = path.join(this.repoRoot, 'package-lock.json');
    const curLockHash = fs.existsSync(curLockPath)
      ? this.crypto.sha256Hex(fs.readFileSync(curLockPath))
      : null;

    const hasTsc = fs.existsSync(path.join(this.repoRoot, 'node_modules/.bin/tsc'));
    if (!fs.existsSync(path.join(this.repoRoot, 'node_modules')) || !hasTsc || prevLockHash !== curLockHash) {
      const npmInstall = spawnSync('npm', ['install', '--include=dev', '--no-audit', '--no-fund'], {
        cwd: this.repoRoot,
        encoding: 'utf8',
        timeout: 240000,
      });
      if (npmInstall.status !== 0) {
        throw new Error(`依赖安装失败 (npm install): ${(npmInstall.stderr || npmInstall.stdout || '').slice(-800)}`);
      }
    }

    const buildRes = spawnSync('npm', ['run', 'build'], {
      cwd: this.repoRoot,
      encoding: 'utf8',
      timeout: 240000,
    });
    if (buildRes.status !== 0) {
      throw new Error(`服务端编译构建失败 (npm run build): ${(buildRes.stderr || buildRes.stdout || '').slice(-1200)}`);
    }

    // Keep embedded skill CLI bundle strictly synced with freshly built CLI
    const builtCli = path.join(this.repoRoot, 'apps/cli/dist/omnidesk.mjs');
    const skillCli = path.join(this.repoRoot, 'skills/omnidesk-admin/cli/omnidesk.mjs');
    if (fs.existsSync(builtCli)) {
      fs.mkdirSync(path.dirname(skillCli), { recursive: true });
      fs.copyFileSync(builtCli, skillCli);
      try {
        fs.chmodSync(skillCli, 0o755);
      } catch {
        // ignore
      }
    }

    // Update Python ai-engine dependencies if pyproject.toml changed and venv exists
    const curPyPath = path.join(this.repoRoot, 'apps/ai-engine/pyproject.toml');
    const curPyHash = fs.existsSync(curPyPath)
      ? this.crypto.sha256Hex(fs.readFileSync(curPyPath))
      : null;
    const pipBin = path.join(this.repoRoot, 'apps/ai-engine/.venv/bin/pip');
    if (prevPyHash !== curPyHash && fs.existsSync(pipBin)) {
      spawnSync(pipBin, ['install', '-e', path.join(this.repoRoot, 'apps/ai-engine'), '--quiet'], {
        cwd: this.repoRoot,
        timeout: 180000,
      });
    }
  }

  private async notifyAiEngineReload(restartProcess: boolean): Promise<void> {
    const aiUrl = (process.env.AI_ENGINE_URL || 'http://127.0.0.1:8100').replace(/\/+$/, '');
    const token = process.env.INTERNAL_API_TOKEN || 'omnidesk_dev_internal_token_replace_in_prod';
    try {
      await fetch(`${aiUrl}/internal/reload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': token,
        },
        body: JSON.stringify({ restartProcess }),
      });
    } catch {
      // ai-engine may be restarting via systemd
    }
  }

  private scheduleGracefulRestart(): string {
    const strategy = detectRestartStrategy();
    setTimeout(() => {
      try {
        if (strategy === 'custom_cmd' && process.env.OMNIDESK_RESTART_CMD) {
          const child = spawn('sh', ['-c', process.env.OMNIDESK_RESTART_CMD], {
            cwd: this.repoRoot,
            detached: true,
            stdio: 'ignore',
          });
          child.unref();
          return;
        }
        if (strategy === 'systemd') {
          spawnSync('systemctl', ['try-restart', 'omnidesk-ai-engine'], { stdio: 'ignore' });
          const child = spawn('sh', ['-c', 'sleep 0.3 && systemctl restart omnidesk-api'], {
            detached: true,
            stdio: 'ignore',
          });
          child.unref();
          return;
        }
        if (strategy === 'pm2') {
          const child = spawn('sh', ['-c', 'sleep 0.3 && pm2 reload all'], {
            cwd: this.repoRoot,
            detached: true,
            stdio: 'ignore',
          });
          child.unref();
          return;
        }
        if (strategy === 'container_supervisor') {
          process.exit(0);
        }
        // Local dev / unsupervised Node process: spawn detached replacement after freeing port
        const mainEntry = fs.existsSync(path.join(this.repoRoot, 'apps/api/dist/apps/api/src/main.js'))
          ? path.join(this.repoRoot, 'apps/api/dist/apps/api/src/main.js')
          : path.join(this.repoRoot, 'apps/api/dist/main.js');
        const envFileArg = `--env-file-if-exists=${path.join(this.repoRoot, '.env')}`;
        const bootstrapScript = `
          const { spawn } = require('node:child_process');
          setTimeout(() => {
            const p = spawn(${JSON.stringify(process.execPath)}, [${JSON.stringify(envFileArg)}, ${JSON.stringify(mainEntry)}], {
              cwd: ${JSON.stringify(path.join(this.repoRoot, 'apps/api'))},
              env: process.env,
              detached: true,
              stdio: 'ignore'
            });
            p.unref();
          }, 900);
        `;
        const helper = spawn(process.execPath, ['-e', bootstrapScript], {
          cwd: this.repoRoot,
          env: process.env,
          detached: true,
          stdio: 'ignore',
        });
        helper.unref();
        process.exit(0);
      } catch (err) {
        console.error('[omnidesk-system] Restart trigger failed:', err);
      }
    }, 750);
    return strategy;
  }

  private pruneOldSystemArchives(keepReleaseNo: string): void {
    try {
      const files = fs
        .readdirSync(this.systemReleasesDir)
        .filter((f) => f.endsWith('.tar.gz') && f !== 'SYS-INIT-000.tar.gz' && f !== `${keepReleaseNo}.tar.gz`)
        .map((f) => ({
          name: f,
          mtime: fs.statSync(path.join(this.systemReleasesDir, f)).mtimeMs,
        }))
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of files.slice(KEEP_LOCAL_SYSTEM_ARCHIVES)) {
        fs.rmSync(path.join(this.systemReleasesDir, old.name), { force: true });
      }
    } catch {
      // ignore
    }
  }

  @RequireScopes('read')
  @Get('status')
  async getSystemStatus() {
    const [activeRes, currentWeb] = await Promise.all([
      this.db.pool.query(
        `SELECT release_no, sha256, note, git_commit, deployed_by_label, created_at
         FROM web_releases
         WHERE tenant_id = $1 AND target = 'system' AND is_active = TRUE
         ORDER BY created_at DESC LIMIT 1`,
        [DEFAULT_TENANT_ID],
      ),
      this.releases.getCurrentReleases(),
    ]);
    const sysRow = activeRes.rows[0];
    return {
      status: 'ok',
      service: 'omnidesk-api',
      pid: process.pid,
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      nodeEnv: process.env.NODE_ENV || 'development',
      restartStrategy: detectRestartStrategy(),
      repoRootAvailable: fs.existsSync(path.join(this.repoRoot, 'package.json')),
      gitCommit: sysRow?.git_commit || this.readGitCommit(),
      activeSystemRelease: sysRow
        ? {
            releaseNo: sysRow.release_no,
            sha256: sysRow.sha256,
            note: sysRow.note,
            gitCommit: sysRow.git_commit,
            deployedBy: sysRow.deployed_by_label,
            createdAt: sysRow.created_at,
          }
        : null,
      activeWebReleases: currentWeb.active,
    };
  }

  @RequireScopes('auth:admin', 'web:deploy')
  @Get('source-export')
  async exportSystemSource(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const tmpTar = path.join(os.tmpdir(), `omnidesk-src-export-${Date.now()}.tar.gz`);
    try {
      const snap = await this.createRepoSourceArchive(tmpTar);
      const commit = this.readGitCommit() || 'live';
      const buf = fs.readFileSync(tmpTar);
      await this.audit.log({
        actor: req.actor,
        action: 'system.source.export',
        resourceType: 'system_source',
        resourceId: commit,
        summary: `通过 CLI 导出线上完整脱敏项目源码包 (${snap.fileCount} 文件)`,
        meta: { fileCount: snap.fileCount, totalBytes: snap.totalBytes, sha256: snap.sha256 },
      });
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('X-Source-Sha256', snap.sha256);
      res.setHeader('X-Source-File-Count', String(snap.fileCount));
      res.setHeader('Content-Disposition', `attachment; filename="omnidesk-source-${commit}.tar.gz"`);
      return res.send(buf);
    } finally {
      fs.rmSync(tmpTar, { force: true });
    }
  }

  @RequireScopes('auth:admin', 'web:deploy')
  @Post('deploy')
  @UseInterceptors(
    FileInterceptor('bundle', {
      limits: { fileSize: 80 * 1024 * 1024 },
    }),
  )
  async deploySystemCode(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      note?: string;
      sha256?: string;
      gitCommit?: string;
      withWeb?: string;
      restart?: string;
    },
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('缺少系统代码包 (bundle)');
    if (this.deploying) {
      throw new BadRequestException('服务端正在执行另一项系统代码发布或回滚，请稍后重试');
    }

    this.deploying = true;
    const stageDir = path.join(os.tmpdir(), `omnidesk-sys-stage-${Date.now()}`);
    const backupTar = path.join(os.tmpdir(), `omnidesk-sys-prebackup-${Date.now()}.tar.gz`);

    try {
      const computedSha = this.crypto.sha256Hex(file.buffer);
      if (body.sha256 && body.sha256.toLowerCase() !== computedSha.toLowerCase()) {
        throw new BadRequestException(
          `系统代码包 SHA-256 校验不一致（期望 ${body.sha256}，实际 ${computedSha}）`,
        );
      }

      const extracted = await this.validateAndExtractSourceTarball(file.buffer, stageDir);
      await this.ensureBaselineSnapshot();
      await this.createRepoSourceArchive(backupTar);

      const lockPath = path.join(this.repoRoot, 'package-lock.json');
      const prevLockHash = fs.existsSync(lockPath)
        ? this.crypto.sha256Hex(fs.readFileSync(lockPath))
        : null;
      const pyPath = path.join(this.repoRoot, 'apps/ai-engine/pyproject.toml');
      const prevPyHash = fs.existsSync(pyPath)
        ? this.crypto.sha256Hex(fs.readFileSync(pyPath))
        : null;

      try {
        applyStagedSourceToRepo(stageDir, this.repoRoot);
        this.runWorkspaceBuild(prevLockHash, prevPyHash);
      } catch (buildErr) {
        // Automatic self-healing rollback to pre-deploy backup
        const restoreStage = path.join(os.tmpdir(), `omnidesk-sys-restore-${Date.now()}`);
        try {
          fs.mkdirSync(restoreStage, { recursive: true });
          await tar.x({ file: backupTar, cwd: restoreStage, strict: true });
          applyStagedSourceToRepo(restoreStage, this.repoRoot);
          spawnSync('npm', ['run', 'build:api'], { cwd: this.repoRoot, timeout: 120000 });
        } finally {
          fs.rmSync(restoreStage, { recursive: true, force: true });
        }
        throw new BadRequestException(
          `系统代码更新编译失败，已自动回滚至更新前源码: ${
            buildErr instanceof Error ? buildErr.message : String(buildErr)
          }`,
        );
      }

      const releaseNo = await this.nextSystemReleaseNo();
      const note = (body.note || 'CLI 在线全栈系统代码更新').trim().slice(0, 300);
      const gitCommit = body.gitCommit || this.readGitCommit();
      const archivePath = path.join(this.systemReleasesDir, `${releaseNo}.tar.gz`);
      fs.writeFileSync(archivePath, file.buffer);
      this.pruneOldSystemArchives(releaseNo);

      const storageKey = `releases/system/${releaseNo}.tar.gz`;
      try {
        await this.storage.putBufferObject(storageKey, file.buffer, 'application/gzip');
      } catch {
        // continue if MinIO unavailable
      }

      // Optionally hot-publish freshly built frontend targets simultaneously
      const withWeb = body.withWeb !== 'false';
      const syncedWebReleases: Record<string, string | null> = {};
      if (withWeb) {
        const webNote = `随系统代码 ${releaseNo} 同步构建发布：${note}`.slice(0, 300);
        const consoleRel = await this.releases.deployLocalBuiltDirectory({
          target: 'console',
          sourceDir: path.join(this.repoRoot, 'apps/console/dist'),
          note: webNote,
          gitCommit,
          actor: req.actor,
        });
        const widgetRel = await this.releases.deployLocalBuiltDirectory({
          target: 'widget',
          sourceDir: path.join(this.repoRoot, 'apps/widget/dist'),
          note: webNote,
          gitCommit,
          actor: req.actor,
        });
        const faqBuiltDir = fs.existsSync(
          path.join(this.repoRoot, 'apps/faq-portal/dist/themes/default/layout.hbs'),
        )
          ? path.join(this.repoRoot, 'apps/faq-portal/dist/themes/default')
          : path.join(this.repoRoot, 'apps/faq-portal/themes/default');
        const faqRel = await this.releases.deployLocalBuiltDirectory({
          target: 'faq-portal',
          themeKey: 'default',
          sourceDir: faqBuiltDir,
          note: webNote,
          gitCommit,
          actor: req.actor,
        });
        syncedWebReleases.console = consoleRel?.release?.releaseNo || null;
        syncedWebReleases.widget = widgetRel?.release?.releaseNo || null;
        syncedWebReleases['faq-portal'] = faqRel?.release?.releaseNo || null;
      }

      const client = await this.db.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE web_releases SET is_active = FALSE WHERE tenant_id = $1 AND target = 'system'`,
          [DEFAULT_TENANT_ID],
        );
        await client.query(
          `INSERT INTO web_releases (
             tenant_id, target, theme_key, release_no, sha256, storage_key, file_count, total_bytes,
             note, git_commit, is_active, deployed_by_type, deployed_by_id, deployed_by_label
           ) VALUES ($1, 'system', 'default', $2, $3, $4, $5, $6, $7, $8, TRUE, $9, $10, $11)`,
          [
            DEFAULT_TENANT_ID,
            releaseNo,
            computedSha,
            storageKey,
            extracted.fileCount,
            extracted.totalBytes,
            note,
            gitCommit,
            req.actor?.actorType || 'cli_device',
            req.actor?.actorId || null,
            req.actor?.actorLabel || 'cli',
          ],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }

      await this.audit.log({
        actor: req.actor,
        action: 'system.deploy',
        resourceType: 'system_release',
        resourceId: releaseNo,
        summary: `在线更新全栈系统代码 ${releaseNo}：${note}`,
        meta: {
          sha256: computedSha,
          fileCount: extracted.fileCount,
          withWeb,
          syncedWebReleases,
        },
      });

      const shouldRestart = body.restart !== 'false';
      await this.notifyAiEngineReload(shouldRestart);
      const restartStrategy = shouldRestart ? this.scheduleGracefulRestart() : 'skipped';

      return {
        ok: true,
        release: {
          target: 'system',
          releaseNo,
          sha256: computedSha,
          fileCount: extracted.fileCount,
          totalBytes: extracted.totalBytes,
          note,
          gitCommit,
          deployedBy: req.actor?.actorLabel || 'cli',
          deployedAt: new Date().toISOString(),
        },
        syncedWebReleases,
        restarting: shouldRestart,
        restartStrategy,
      };
    } finally {
      this.deploying = false;
      fs.rmSync(stageDir, { recursive: true, force: true });
      fs.rmSync(backupTar, { force: true });
    }
  }

  @RequireScopes('auth:admin', 'web:deploy')
  @Post(':releaseNo/rollback')
  async rollbackSystemCode(
    @Param('releaseNo') releaseNo: string,
    @Body() body: { restart?: boolean; withWeb?: boolean },
    @Req() req: AuthenticatedRequest,
  ) {
    if (this.deploying) {
      throw new BadRequestException('服务端正在执行另一项系统代码发布或回滚，请稍后重试');
    }
    const relRes = await this.db.pool.query(
      `SELECT * FROM web_releases WHERE tenant_id = $1 AND target = 'system' AND release_no = $2`,
      [DEFAULT_TENANT_ID, releaseNo],
    );
    const rel = relRes.rows[0];
    if (!rel) throw new NotFoundException(`系统发布版本不存在: ${releaseNo}`);

    this.deploying = true;
    const stageDir = path.join(os.tmpdir(), `omnidesk-sys-rb-${Date.now()}`);
    try {
      const localArchive = path.join(this.systemReleasesDir, `${releaseNo}.tar.gz`);
      const tarBuf = fs.existsSync(localArchive)
        ? fs.readFileSync(localArchive)
        : await this.storage.getBufferObject(String(rel.storage_key));

      await this.validateAndExtractSourceTarball(tarBuf, stageDir);

      const lockPath = path.join(this.repoRoot, 'package-lock.json');
      const prevLockHash = fs.existsSync(lockPath)
        ? this.crypto.sha256Hex(fs.readFileSync(lockPath))
        : null;
      const pyPath = path.join(this.repoRoot, 'apps/ai-engine/pyproject.toml');
      const prevPyHash = fs.existsSync(pyPath)
        ? this.crypto.sha256Hex(fs.readFileSync(pyPath))
        : null;

      applyStagedSourceToRepo(stageDir, this.repoRoot);
      this.runWorkspaceBuild(prevLockHash, prevPyHash);

      if (body?.withWeb !== false) {
        const rbNote = `随系统代码回滚至 ${releaseNo} 同步恢复`;
        await this.releases.deployLocalBuiltDirectory({
          target: 'console',
          sourceDir: path.join(this.repoRoot, 'apps/console/dist'),
          note: rbNote,
          gitCommit: rel.git_commit,
          actor: req.actor,
        });
        await this.releases.deployLocalBuiltDirectory({
          target: 'widget',
          sourceDir: path.join(this.repoRoot, 'apps/widget/dist'),
          note: rbNote,
          gitCommit: rel.git_commit,
          actor: req.actor,
        });
      }

      const client = await this.db.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE web_releases SET is_active = FALSE WHERE tenant_id = $1 AND target = 'system'`,
          [DEFAULT_TENANT_ID],
        );
        await client.query(`UPDATE web_releases SET is_active = TRUE WHERE id = $1`, [rel.id]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }

      await this.audit.log({
        actor: req.actor,
        action: 'system.rollback',
        resourceType: 'system_release',
        resourceId: releaseNo,
        summary: `回滚服务端全栈系统代码至 ${releaseNo}`,
      });

      const shouldRestart = body?.restart !== false;
      await this.notifyAiEngineReload(shouldRestart);
      const restartStrategy = shouldRestart ? this.scheduleGracefulRestart() : 'skipped';

      return {
        ok: true,
        target: 'system',
        activeReleaseNo: releaseNo,
        sha256: rel.sha256,
        note: rel.note,
        restarting: shouldRestart,
        restartStrategy,
      };
    } finally {
      this.deploying = false;
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }
}
