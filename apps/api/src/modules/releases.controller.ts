import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  OnModuleInit,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as tar from 'tar';
import {
  ALLOWED_THEME_EXTS,
  isValidThemeKey,
  validateFaqThemeDir,
} from '@omnidesk/faq-engine';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { StorageService } from '../infra/storage.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { Public, RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';
import type { RequestActor } from '../common/auth.types.js';
import { FaqPortalRenderService } from './faq-portal-render.service.js';

type ReleaseTarget = 'console' | 'widget' | 'faq-portal';

const ALLOWED_STATIC_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.json',
  '.map',
  '.txt',
  '.webmanifest',
]);

const MAX_RELEASE_FILES = 2000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 150 * 1024 * 1024;
const KEEP_LOCAL_RELEASES = 10;

function resolveRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'docker-compose.yml'))) return cwd;
  if (fs.existsSync(path.join(cwd, '../../docker-compose.yml'))) {
    return path.resolve(cwd, '../..');
  }
  return cwd;
}

function resolveReleasesRoot(): string {
  const envDir = process.env.RELEASES_DIR;
  if (envDir) {
    return path.isAbsolute(envDir) ? envDir : path.resolve(resolveRepoRoot(), envDir);
  }
  return path.resolve(resolveRepoRoot(), 'data/releases');
}

function normalizeTarget(raw?: string): ReleaseTarget {
  if (raw === 'widget') return 'widget';
  if (raw === 'faq-portal') return 'faq-portal';
  return 'console';
}

function normalizeThemeKey(target: ReleaseTarget, raw?: string): string {
  if (target !== 'faq-portal') return 'default';
  const cleaned = String(raw || 'default').trim().toLowerCase();
  if (!isValidThemeKey(cleaned)) {
    throw new BadRequestException(
      `主题标识格式无效（仅允许小写字母、数字和短横线，长度 1-48）：${raw}`,
    );
  }
  return cleaned;
}

function syncReleaseToActiveDir(targetDir: string, releaseNo: string): void {
  const srcDir = path.join(targetDir, releaseNo);
  const currentDir = path.join(targetDir, 'current');

  try {
    const st = fs.lstatSync(currentDir);
    if (st.isSymbolicLink() || !st.isDirectory()) {
      fs.rmSync(currentDir, { force: true });
    }
  } catch {
    // does not exist yet
  }
  fs.mkdirSync(currentDir, { recursive: true });

  const entryNames = new Set([
    'index.html',
    'omnidesk.js',
    'chat-page.js',
    'chat-page.css',
    'preview.html',
    'release-meta.json',
    'theme.json',
    'layout.hbs',
    'home.hbs',
    'list.hbs',
    'detail.hbs',
    'unavailable.hbs',
  ]);
  const expectedFiles = new Set<string>();

  const walkCopy = (relDir: string, phase: 'assets' | 'entries') => {
    const absSrc = relDir ? path.join(srcDir, relDir) : srcDir;
    const absDest = relDir ? path.join(currentDir, relDir) : currentDir;
    fs.mkdirSync(absDest, { recursive: true });
    for (const entry of fs.readdirSync(absSrc, { withFileTypes: true })) {
      const relPath = relDir ? path.join(relDir, entry.name) : entry.name;
      const srcPath = path.join(srcDir, relPath);
      const destPath = path.join(currentDir, relPath);
      if (entry.isDirectory()) {
        walkCopy(relPath, phase);
      } else if (entry.isFile()) {
        expectedFiles.add(relPath);
        const isEntry =
          (!relDir && entryNames.has(entry.name)) || entry.name.endsWith('.hbs');
        if ((phase === 'assets' && !isEntry) || (phase === 'entries' && isEntry)) {
          const tmpDest = `${destPath}.tmp.${Date.now()}`;
          fs.copyFileSync(srcPath, tmpDest);
          fs.renameSync(tmpDest, destPath);
        }
      }
    }
  };

  // Phase 1: copy all assets first so in-flight requests never 404
  walkCopy('', 'assets');
  // Phase 2: atomically swap entry HTML/JS/HBS & release-meta.json
  walkCopy('', 'entries');

  // Phase 3: prune stale files removed from this release
  const pruneStale = (relDir: string) => {
    const absCur = relDir ? path.join(currentDir, relDir) : currentDir;
    for (const entry of fs.readdirSync(absCur, { withFileTypes: true })) {
      if (entry.name.includes('.tmp.')) continue;
      const relPath = relDir ? path.join(relDir, entry.name) : entry.name;
      const fullPath = path.join(currentDir, relPath);
      if (entry.isDirectory()) {
        pruneStale(relPath);
        if (fs.readdirSync(fullPath).length === 0) {
          fs.rmdirSync(fullPath);
        }
      } else if (!expectedFiles.has(relPath)) {
        fs.rmSync(fullPath, { force: true });
      }
    }
  };
  pruneStale('');
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

@ApiTags('releases')
@Controller('v1/releases')
export class ReleasesController implements OnModuleInit {
  private readonly releasesRoot: string;
  private readonly activeLocks = new Set<string>();

  private async withTargetLock<T>(lockKey: string, fn: () => Promise<T>): Promise<T> {
    if (this.activeLocks.has(lockKey)) {
      throw new BadRequestException(`目标 ${lockKey} 正在执行发布或回滚，请稍后重试`);
    }
    this.activeLocks.add(lockKey);
    try {
      return await fn();
    } finally {
      this.activeLocks.delete(lockKey);
    }
  }

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly portalRender: FaqPortalRenderService,
  ) {
    this.releasesRoot = resolveReleasesRoot();
  }

  onModuleInit() {
    try {
      this.ensureDefaultReleaseDir('console', 'default', 'apps/console/dist', 'WEB-INIT-000', ['index.html']);
      this.ensureDefaultReleaseDir('widget', 'default', 'apps/widget/dist', 'WIDGET-INIT-000', [
        'omnidesk.js',
        'chat-page.js',
        'chat-page.css',
      ]);
      const repoRoot = resolveRepoRoot();
      const faqThemeSrc = fs.existsSync(path.join(repoRoot, 'apps/faq-portal/dist/themes/default/layout.hbs'))
        ? 'apps/faq-portal/dist/themes/default'
        : 'apps/faq-portal/themes/default';
      this.ensureDefaultReleaseDir('faq-portal', 'default', faqThemeSrc, 'FAQ-INIT-000', ['layout.hbs']);
    } catch (err) {
      console.warn('[omnidesk-releases] Init default release dir warning:', err);
    }
  }

  private resolveTargetDir(target: ReleaseTarget, themeKey: string): string {
    if (target === 'faq-portal') {
      return path.join(this.releasesRoot, 'faq-portal', themeKey);
    }
    return path.join(this.releasesRoot, target);
  }

  private ensureDefaultReleaseDir(
    target: ReleaseTarget,
    themeKey: string,
    distRelPath: string,
    initReleaseNo: string,
    requiredEntries: string[],
  ) {
    const targetDir = this.resolveTargetDir(target, themeKey);
    fs.mkdirSync(targetDir, { recursive: true });
    const currentDir = path.join(targetDir, 'current');
    const primaryEntry = requiredEntries[0];
    const srcDist = path.resolve(resolveRepoRoot(), distRelPath);

    if (fs.existsSync(path.join(currentDir, primaryEntry))) {
      // Backfill newly introduced bundle files (e.g., chat-page.js/css) on existing upgraded servers
      for (const reqFile of requiredEntries) {
        const destFile = path.join(currentDir, reqFile);
        const srcFile = path.join(srcDist, reqFile);
        if (!fs.existsSync(destFile) && fs.existsSync(srcFile)) {
          const tmpDest = `${destFile}.tmp.${Date.now()}`;
          fs.copyFileSync(srcFile, tmpDest);
          fs.renameSync(tmpDest, destFile);
        }
      }
      return;
    }

    if (!fs.existsSync(path.join(srcDist, primaryEntry))) return;

    const initDir = path.join(targetDir, initReleaseNo);
    copyDirRecursive(srcDist, initDir);
    fs.writeFileSync(
      path.join(initDir, 'release-meta.json'),
      JSON.stringify(
        {
          target,
          themeKey,
          releaseNo: initReleaseNo,
          note: 'Initial build snapshot',
          deployedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
    syncReleaseToActiveDir(targetDir, initReleaseNo);
  }

  private async nextReleaseNo(target: ReleaseTarget): Promise<string> {
    const prefix = target === 'widget' ? 'WIDGET' : target === 'faq-portal' ? 'FAQ' : 'WEB';
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    const likePrefix = `${prefix}-${ymd}-%`;
    const res = await this.db.pool.query(
      `SELECT MAX(CAST(SPLIT_PART(release_no, '-', 3) AS INTEGER)) AS max_seq
       FROM web_releases
       WHERE release_no LIKE $1 AND SPLIT_PART(release_no, '-', 3) ~ '^[0-9]+$'`,
      [likePrefix],
    );
    const seq = Number(res.rows[0]?.max_seq ?? 0) + 1;
    return `${prefix}-${ymd}-${String(seq).padStart(3, '0')}`;
  }

  private async validateAndExtractTarball(
    tarBuffer: Buffer,
    destDir: string,
    requiredEntry: string,
    target: ReleaseTarget,
  ): Promise<{ fileCount: number; totalBytes: number }> {
    const allowedExts = target === 'faq-portal' ? ALLOWED_THEME_EXTS : ALLOWED_STATIC_EXTS;
    const tmpFile = path.join(os.tmpdir(), `omnidesk-rel-${Date.now()}-${Math.random().toString(36).slice(2)}.tar.gz`);
    fs.writeFileSync(tmpFile, tarBuffer);
    let fileCount = 0;
    let totalBytes = 0;
    let hasRequiredEntry = false;
    const violations: string[] = [];

    try {
      await tar.t({
        file: tmpFile,
        onReadEntry: (entry) => {
          const entryPath = entry.path.replace(/^\.\//, '');
          if (!entryPath) return;
          if (entryPath.startsWith('/') || entryPath.includes('..') || entryPath.includes('\\')) {
            violations.push(`非法路径: ${entry.path}`);
            return;
          }
          if (entry.type === 'SymbolicLink' || entry.type === 'Link') {
            violations.push(`禁止归档包含软/硬链接: ${entry.path}`);
            return;
          }
          if (entry.type === 'File') {
            fileCount++;
            totalBytes += entry.size || 0;
            const ext = path.extname(entryPath).toLowerCase();
            if (!allowedExts.has(ext)) {
              violations.push(`不允许的静态文件后缀 (${ext}): ${entryPath}`);
            }
            if (entryPath === requiredEntry) {
              hasRequiredEntry = true;
            }
          }
        },
      });

      if (violations.length > 0) {
        throw new BadRequestException(`发布包安全校验未通过: ${violations.slice(0, 5).join('; ')}`);
      }
      if (fileCount === 0 || fileCount > MAX_RELEASE_FILES) {
        throw new BadRequestException(`发布包文件数量异常 (${fileCount})，允许范围 1–${MAX_RELEASE_FILES}`);
      }
      if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new BadRequestException(`发布包解压总大小超限（>${Math.round(MAX_TOTAL_UNCOMPRESSED_BYTES / 1024 / 1024)}MB）`);
      }
      if (!hasRequiredEntry) {
        throw new BadRequestException(`发布包缺少必需入口文件: ${requiredEntry}`);
      }

      fs.mkdirSync(destDir, { recursive: true });
      await tar.x({
        file: tmpFile,
        cwd: destDir,
        strict: true,
        preserveOwner: false,
      });
      return { fileCount, totalBytes };
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }

  private pruneOldReleaseDirs(targetDir: string, activeReleaseNo: string) {
    try {
      const entries = fs
        .readdirSync(targetDir, { withFileTypes: true })
        .filter(
          (e) =>
            e.isDirectory() &&
            e.name !== activeReleaseNo &&
            e.name !== 'current' &&
            !e.name.startsWith('.'),
        )
        .map((e) => ({
          name: e.name,
          mtime: fs.statSync(path.join(targetDir, e.name)).mtimeMs,
        }))
        .sort((a, b) => b.mtime - a.mtime);

      for (const old of entries.slice(KEEP_LOCAL_RELEASES)) {
        fs.rmSync(path.join(targetDir, old.name), { recursive: true, force: true });
      }
    } catch {
      // ignore prune error
    }
  }

  @Public()
  @Get('current')
  async getCurrentReleases() {
    const res = await this.db.pool.query(
      `SELECT target, theme_key, release_no, sha256, note, git_commit, deployed_by_label, created_at
       FROM web_releases
       WHERE tenant_id = $1 AND is_active = TRUE`,
      [DEFAULT_TENANT_ID],
    );
    const map: Record<string, unknown> = {};
    const faqThemes: Record<string, unknown> = {};
    for (const r of res.rows) {
      const entry = {
        releaseNo: r.release_no,
        themeKey: r.theme_key || 'default',
        sha256: r.sha256,
        note: r.note,
        gitCommit: r.git_commit,
        deployedBy: r.deployed_by_label,
        createdAt: r.created_at,
      };
      if (r.target === 'faq-portal') {
        faqThemes[String(r.theme_key || 'default')] = entry;
      } else {
        map[String(r.target)] = entry;
      }
    }
    map['faq-portal'] = faqThemes;
    return { active: map };
  }

  @RequireScopes('read')
  @Get('faq-portal/themes')
  async listFaqPortalThemes() {
    const [relRes, sitesRes] = await Promise.all([
      this.db.pool.query(
        `SELECT theme_key, release_no, sha256, note, deployed_by_label, created_at, is_active
         FROM web_releases
         WHERE tenant_id = $1 AND target = 'faq-portal'
         ORDER BY created_at DESC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT id, site_key, name, faq_config_json FROM sites WHERE tenant_id = $1 ORDER BY created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const themeMap = new Map<
      string,
      {
        themeKey: string;
        name: string;
        version: string;
        description: string;
        activeReleaseNo: string | null;
        releaseCount: number;
        lastNote: string;
        lastDeployedAt: string | null;
        boundSites: Array<{ id: string; siteKey: string; name: string }>;
      }
    >();

    // Discover disk themes (always includes default)
    const faqRoot = path.join(this.releasesRoot, 'faq-portal');
    const diskKeys = new Set<string>(['default']);
    if (fs.existsSync(faqRoot)) {
      for (const e of fs.readdirSync(faqRoot, { withFileTypes: true })) {
        if (e.isDirectory() && isValidThemeKey(e.name)) diskKeys.add(e.name);
      }
    }
    for (const r of relRes.rows) {
      if (r.theme_key) diskKeys.add(String(r.theme_key));
    }

    for (const key of diskKeys) {
      let name = key === 'default' ? 'AIChat 经典帮助中心' : key;
      let version = '1.0.0';
      let description = '';
      const curDir = path.join(faqRoot, key, 'current');
      const manifestPath = path.join(curDir, 'theme.json');
      if (fs.existsSync(manifestPath)) {
        try {
          const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
          if (m.name) name = String(m.name);
          if (m.version) version = String(m.version);
          if (m.description) description = String(m.description);
        } catch {
          // ignore
        }
      }
      let activeReleaseNo: string | null = null;
      const metaPath = path.join(curDir, 'release-meta.json');
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { releaseNo?: string };
          activeReleaseNo = meta.releaseNo || null;
        } catch {
          // ignore
        }
      }
      themeMap.set(key, {
        themeKey: key,
        name,
        version,
        description,
        activeReleaseNo,
        releaseCount: 0,
        lastNote: '',
        lastDeployedAt: null,
        boundSites: [],
      });
    }

    for (const r of relRes.rows) {
      const key = String(r.theme_key || 'default');
      const item = themeMap.get(key);
      if (!item) continue;
      item.releaseCount += 1;
      if (r.is_active) {
        item.activeReleaseNo = String(r.release_no);
        item.lastNote = String(r.note || '');
        item.lastDeployedAt = new Date(String(r.created_at)).toISOString();
      }
    }

    for (const s of sitesRes.rows) {
      const cfg = (s.faq_config_json || {}) as Record<string, unknown>;
      const boundKey = String(cfg.themeKey || 'default');
      const item = themeMap.get(boundKey);
      if (item) {
        item.boundSites.push({
          id: String(s.id),
          siteKey: String(s.site_key),
          name: String(s.name),
        });
      }
    }

    return { items: Array.from(themeMap.values()) };
  }

  @RequireScopes('read')
  @Get('faq-portal/export')
  async exportFaqPortalTheme(
    @Query('theme') rawTheme = 'default',
    @Query('releaseNo') releaseNo: string | undefined,
    @Res() res: Response,
  ) {
    const themeKey = normalizeThemeKey('faq-portal', rawTheme);
    const targetDir = this.resolveTargetDir('faq-portal', themeKey);

    if (releaseNo) {
      const relRes = await this.db.pool.query(
        `SELECT storage_key, release_no FROM web_releases
         WHERE tenant_id = $1 AND target = 'faq-portal' AND theme_key = $2 AND release_no = $3`,
        [DEFAULT_TENANT_ID, themeKey, releaseNo],
      );
      const row = relRes.rows[0];
      if (!row) throw new NotFoundException(`未找到主题 ${themeKey} 的发布版本 ${releaseNo}`);
      const relDir = path.join(targetDir, String(row.release_no));
      if (!fs.existsSync(path.join(relDir, 'layout.hbs'))) {
        const buf = await this.storage.getBufferObject(String(row.storage_key));
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="faq-portal-${themeKey}-${releaseNo}.tar.gz"`);
        return res.send(buf);
      }
      const tmpTar = path.join(os.tmpdir(), `omnidesk-exp-${themeKey}-${Date.now()}.tar.gz`);
      try {
        const entries = fs
          .readdirSync(relDir)
          .filter((name) => name !== 'release-meta.json' && !name.startsWith('.'));
        await tar.c({ gzip: true, file: tmpTar, cwd: relDir }, entries);
        const buf = fs.readFileSync(tmpTar);
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="faq-portal-${themeKey}-${releaseNo}.tar.gz"`);
        return res.send(buf);
      } finally {
        fs.rmSync(tmpTar, { force: true });
      }
    }

    // Export current active directory (or fallback to built-in theme)
    let srcDir = path.join(targetDir, 'current');
    if (!fs.existsSync(path.join(srcDir, 'layout.hbs'))) {
      const repoFallback = path.resolve(resolveRepoRoot(), 'apps/faq-portal/themes', themeKey);
      if (fs.existsSync(path.join(repoFallback, 'layout.hbs'))) {
        srcDir = repoFallback;
      } else {
        throw new NotFoundException(`主题 ${themeKey} 尚未发布，请先拉取 default 主题作为基础`);
      }
    }

    const tmpTar = path.join(os.tmpdir(), `omnidesk-exp-${themeKey}-${Date.now()}.tar.gz`);
    try {
      const entries = fs
        .readdirSync(srcDir)
        .filter((name) => name !== 'release-meta.json' && !name.startsWith('.'));
      await tar.c({ gzip: true, file: tmpTar, cwd: srcDir }, entries);
      const buf = fs.readFileSync(tmpTar);
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Disposition', `attachment; filename="faq-portal-${themeKey}.tar.gz"`);
      return res.send(buf);
    } finally {
      fs.rmSync(tmpTar, { force: true });
    }
  }

  @RequireScopes('read')
  @Get('export')
  async exportTargetBundle(
    @Query('target') rawTarget = 'console',
    @Query('theme') rawTheme = 'default',
    @Query('releaseNo') releaseNo: string | undefined,
    @Res() res: Response,
  ) {
    if (rawTarget === 'faq-portal') {
      return this.exportFaqPortalTheme(rawTheme, releaseNo, res);
    }
    const target: 'console' | 'widget' = rawTarget === 'widget' ? 'widget' : 'console';
    const requiredEntry = target === 'widget' ? 'omnidesk.js' : 'index.html';
    const targetDir = this.resolveTargetDir(target, 'default');

    if (releaseNo) {
      const relRes = await this.db.pool.query(
        `SELECT storage_key, release_no FROM web_releases
         WHERE tenant_id = $1 AND target = $2 AND release_no = $3`,
        [DEFAULT_TENANT_ID, target, releaseNo],
      );
      const row = relRes.rows[0];
      if (!row) throw new NotFoundException(`未找到 ${target} 的发布版本 ${releaseNo}`);
      const relDir = path.join(targetDir, String(row.release_no));
      if (!fs.existsSync(path.join(relDir, requiredEntry))) {
        const buf = await this.storage.getBufferObject(String(row.storage_key));
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="${target}-${releaseNo}.tar.gz"`);
        return res.send(buf);
      }
      const tmpTar = path.join(os.tmpdir(), `omnidesk-exp-${target}-${Date.now()}.tar.gz`);
      try {
        const entries = fs
          .readdirSync(relDir)
          .filter((name) => name !== 'release-meta.json' && !name.startsWith('.'));
        await tar.c({ gzip: true, file: tmpTar, cwd: relDir }, entries);
        const buf = fs.readFileSync(tmpTar);
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="${target}-${releaseNo}.tar.gz"`);
        return res.send(buf);
      } finally {
        fs.rmSync(tmpTar, { force: true });
      }
    }

    let srcDir = path.join(targetDir, 'current');
    if (!fs.existsSync(path.join(srcDir, requiredEntry))) {
      const repoFallback = path.resolve(resolveRepoRoot(), `apps/${target}/dist`);
      if (fs.existsSync(path.join(repoFallback, requiredEntry))) {
        srcDir = repoFallback;
      } else {
        throw new NotFoundException(`目标 ${target} 尚未构建或发布`);
      }
    }

    const tmpTar = path.join(os.tmpdir(), `omnidesk-exp-${target}-${Date.now()}.tar.gz`);
    try {
      const entries = fs
        .readdirSync(srcDir)
        .filter((name) => name !== 'release-meta.json' && !name.startsWith('.'));
      await tar.c({ gzip: true, file: tmpTar, cwd: srcDir }, entries);
      const buf = fs.readFileSync(tmpTar);
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Disposition', `attachment; filename="${target}-current.tar.gz"`);
      return res.send(buf);
    } finally {
      fs.rmSync(tmpTar, { force: true });
    }
  }

  @RequireScopes('read')
  @Get()
  async listReleases(
    @Query('target') target = 'all',
    @Query('theme') rawTheme?: string,
  ) {
    const params: unknown[] = [DEFAULT_TENANT_ID];
    const where = ['tenant_id = $1'];
    if (
      target === 'console' ||
      target === 'widget' ||
      target === 'faq-portal' ||
      target === 'system'
    ) {
      params.push(target);
      where.push(`target = $${params.length}`);
    }
    if (target === 'faq-portal' && rawTheme && rawTheme !== 'all') {
      params.push(normalizeThemeKey('faq-portal', rawTheme));
      where.push(`theme_key = $${params.length}`);
    }
    const res = await this.db.pool.query(
      `SELECT * FROM web_releases WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 60`,
      params,
    );
    const activeConsole = res.rows.find((r) => r.target === 'console' && r.is_active)?.release_no || null;
    const activeWidget = res.rows.find((r) => r.target === 'widget' && r.is_active)?.release_no || null;
    const activeFaq = res.rows.find((r) => r.target === 'faq-portal' && r.is_active)?.release_no || null;
    const activeSystem = res.rows.find((r) => r.target === 'system' && r.is_active)?.release_no || null;

    return {
      activeReleaseNo:
        target === 'widget'
          ? activeWidget
          : target === 'faq-portal'
            ? activeFaq
            : target === 'system'
              ? activeSystem
              : activeConsole,
      activeByTarget: {
        console: activeConsole,
        widget: activeWidget,
        'faq-portal': activeFaq,
        system: activeSystem,
      },
      items: res.rows.map((r) => ({
        id: r.id,
        target: r.target,
        themeKey: r.theme_key || 'default',
        releaseNo: r.release_no,
        sha256: r.sha256,
        storageKey: r.storage_key,
        fileCount: Number(r.file_count ?? 0),
        totalBytes: Number(r.total_bytes ?? 0),
        note: r.note,
        gitCommit: r.git_commit,
        isActive: Boolean(r.is_active),
        deployedByType: r.deployed_by_type,
        deployedByLabel: r.deployed_by_label,
        createdAt: r.created_at,
      })),
    };
  }

  async deployLocalBuiltDirectory(params: {
    target: ReleaseTarget;
    themeKey?: string;
    sourceDir: string;
    note: string;
    gitCommit?: string | null;
    actor?: RequestActor;
  }) {
    const target = params.target;
    const themeKey = normalizeThemeKey(target, params.themeKey);
    const requiredEntry =
      target === 'widget' ? 'omnidesk.js' : target === 'faq-portal' ? 'layout.hbs' : 'index.html';
    if (!fs.existsSync(path.join(params.sourceDir, requiredEntry))) {
      return null;
    }

    const tmpTar = path.join(os.tmpdir(), `omnidesk-local-${target}-${Date.now()}.tar.gz`);
    try {
      const entries = fs
        .readdirSync(params.sourceDir)
        .filter((name) => name !== 'release-meta.json' && !name.startsWith('.'));
      await tar.c({ gzip: true, file: tmpTar, cwd: params.sourceDir }, entries);
      const buf = fs.readFileSync(tmpTar);
      const sha256 = this.crypto.sha256Hex(buf);
      const fakeFile = { buffer: buf } as Express.Multer.File;
      const fakeReq = { actor: params.actor } as AuthenticatedRequest;
      return await this.deployRelease(
        fakeFile,
        {
          target,
          themeKey,
          note: params.note,
          sha256,
          gitCommit: params.gitCommit || undefined,
        },
        fakeReq,
      );
    } finally {
      fs.rmSync(tmpTar, { force: true });
    }
  }

  @RequireScopes('web:deploy')
  @Post('deploy')
  @UseInterceptors(
    FileInterceptor('bundle', {
      limits: { fileSize: 55 * 1024 * 1024 },
    }),
  )
  async deployRelease(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      target?: string;
      themeKey?: string;
      note?: string;
      sha256?: string;
      gitCommit?: string;
    },
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('缺少发布包文件 (bundle)');
    const target = normalizeTarget(body.target);
    const themeKey = normalizeThemeKey(target, body.themeKey);
    const lockKey = `${target}:${themeKey}`;

    return this.withTargetLock(lockKey, async () => {
      const requiredEntry =
        target === 'widget' ? 'omnidesk.js' : target === 'faq-portal' ? 'layout.hbs' : 'index.html';
      const note = (body.note || '常规页面迭代').trim().slice(0, 300);
      const computedSha = this.crypto.sha256Hex(file.buffer);
      if (body.sha256 && body.sha256.toLowerCase() !== computedSha.toLowerCase()) {
        throw new BadRequestException(
          `发布包 SHA-256 校验不一致（期望 ${body.sha256}，实际 ${computedSha}）`,
        );
      }

      const releaseNo = await this.nextReleaseNo(target);
      const targetDir = this.resolveTargetDir(target, themeKey);
      const releaseDir = path.join(targetDir, releaseNo);

      let extracted: { fileCount: number; totalBytes: number };
      try {
        extracted = await this.validateAndExtractTarball(file.buffer, releaseDir, requiredEntry, target);
        // Contract + syntax + 4-page smoke-render gate for faq-portal themes
        if (target === 'faq-portal') {
          const validation = validateFaqThemeDir(releaseDir, themeKey);
          if (!validation.ok) {
            throw new BadRequestException(
              `FAQ 主题模板契约与冒烟试渲染校验未通过: ${validation.errors.join(' | ')}`,
            );
          }
        }
      } catch (err) {
        fs.rmSync(releaseDir, { recursive: true, force: true });
        throw err;
      }

      const meta = {
        target,
        themeKey,
        releaseNo,
        sha256: computedSha,
        note,
        gitCommit: body.gitCommit || null,
        fileCount: extracted.fileCount,
        totalBytes: extracted.totalBytes,
        deployedBy: req.actor?.actorLabel || 'cli',
        deployedAt: new Date().toISOString(),
      };
      fs.writeFileSync(path.join(releaseDir, 'release-meta.json'), JSON.stringify(meta, null, 2));

      const storageKey =
        target === 'faq-portal'
          ? `releases/faq-portal/${themeKey}/${releaseNo}.tar.gz`
          : `releases/${target}/${releaseNo}.tar.gz`;
      try {
        await this.storage.putBufferObject(storageKey, file.buffer, 'application/gzip');
      } catch (err) {
        console.warn('[omnidesk-releases] MinIO archive failed (continuing local deploy):', err);
      }

      syncReleaseToActiveDir(targetDir, releaseNo);
      this.pruneOldReleaseDirs(targetDir, releaseNo);

      if (target === 'faq-portal') {
        this.portalRender.invalidateThemeCache(themeKey);
      }

      const client = await this.db.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE web_releases SET is_active = FALSE
           WHERE tenant_id = $1 AND target = $2 AND theme_key = $3`,
          [DEFAULT_TENANT_ID, target, themeKey],
        );
        await client.query(
          `INSERT INTO web_releases (
             tenant_id, target, theme_key, release_no, sha256, storage_key, file_count, total_bytes,
             note, git_commit, is_active, deployed_by_type, deployed_by_id, deployed_by_label
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12, $13)`,
          [
            DEFAULT_TENANT_ID,
            target,
            themeKey,
            releaseNo,
            computedSha,
            storageKey,
            extracted.fileCount,
            extracted.totalBytes,
            note,
            body.gitCommit || null,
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
        action: 'release.deploy',
        resourceType: 'web_release',
        resourceId: releaseNo,
        summary: `发布 ${target}${target === 'faq-portal' ? `(${themeKey})` : ''} 新版本 ${releaseNo}：${note}`,
        meta: { target, themeKey, sha256: computedSha, fileCount: extracted.fileCount },
      });

      return { ok: true, release: meta };
    });
  }

  @RequireScopes('web:deploy')
  @Post(':releaseNo/rollback')
  async rollbackRelease(@Param('releaseNo') releaseNo: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `SELECT * FROM web_releases WHERE release_no = $1 AND tenant_id = $2`,
      [releaseNo, DEFAULT_TENANT_ID],
    );
    const rel = res.rows[0];
    if (!rel) throw new NotFoundException(`发布版本不存在: ${releaseNo}`);

    const target = normalizeTarget(String(rel.target));
    const themeKey = normalizeThemeKey(target, String(rel.theme_key || 'default'));
    const lockKey = `${target}:${themeKey}`;

    return this.withTargetLock(lockKey, async () => {
      const requiredEntry =
        target === 'widget' ? 'omnidesk.js' : target === 'faq-portal' ? 'layout.hbs' : 'index.html';
      const targetDir = this.resolveTargetDir(target, themeKey);
      const releaseDir = path.join(targetDir, releaseNo);

      if (!fs.existsSync(path.join(releaseDir, requiredEntry))) {
        const tarBuf = await this.storage.getBufferObject(String(rel.storage_key));
        await this.validateAndExtractTarball(tarBuf, releaseDir, requiredEntry, target);
        fs.writeFileSync(
          path.join(releaseDir, 'release-meta.json'),
          JSON.stringify(
            {
              target,
              themeKey,
              releaseNo,
              sha256: rel.sha256,
              note: rel.note,
              gitCommit: rel.git_commit,
              restoredAt: new Date().toISOString(),
            },
            null,
            2,
          ),
        );
      }

      syncReleaseToActiveDir(targetDir, releaseNo);
      if (target === 'faq-portal') {
        this.portalRender.invalidateThemeCache(themeKey);
      }

      const client = await this.db.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE web_releases SET is_active = FALSE
           WHERE tenant_id = $1 AND target = $2 AND theme_key = $3`,
          [DEFAULT_TENANT_ID, target, themeKey],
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
        action: 'release.rollback',
        resourceType: 'web_release',
        resourceId: releaseNo,
        summary: `回滚 ${target}${target === 'faq-portal' ? `(${themeKey})` : ''} 至历史版本 ${releaseNo}`,
        meta: { target, themeKey, sha256: rel.sha256 },
      });

      return {
        ok: true,
        target,
        themeKey,
        activeReleaseNo: releaseNo,
        sha256: rel.sha256,
        note: rel.note,
      };
    });
  }
}
