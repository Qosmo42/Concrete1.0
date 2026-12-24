import fs from 'node:fs';
import path from 'node:path';
import Handlebars from 'handlebars';
import type {
  FaqPortalPageType,
  FaqPortalRenderContext,
  FaqThemeManifest,
  ThemeValidationResult,
} from './types.js';
import { buildSmokeFixtures } from './fixtures.js';

export * from './types.js';
export * from './fixtures.js';

export const THEME_KEY_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

export const REQUIRED_THEME_FILES = [
  'theme.json',
  'layout.hbs',
  'home.hbs',
  'list.hbs',
  'detail.hbs',
  'unavailable.hbs',
] as const;

export const ALLOWED_THEME_EXTS = new Set([
  '.hbs',
  '.css',
  '.js',
  '.mjs',
  '.json',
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
  '.txt',
  '.map',
]);

export function isValidThemeKey(key: string): boolean {
  return THEME_KEY_RE.test(key);
}

/**
 * Sanitizes operator-provided custom CSS so it cannot break out of <style> or inject script/import.
 */
export function sanitizeCustomCss(raw: string | null | undefined): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  const sliced = input.slice(0, 20_000);
  return sliced
    .replace(/<\/\s*style/gi, '/* blocked */')
    .replace(/<\s*script/gi, '/* blocked */')
    .replace(/@import\b/gi, '/* blocked-import */')
    .replace(/expression\s*\(/gi, '/* blocked-expr */(')
    .replace(/javascript\s*:/gi, '/* blocked-js */:');
}

export function sanitizeHexColor(raw: string | null | undefined, fallback = '#0F62FE'): string {
  const val = String(raw || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(val) ? val : fallback;
}

export function sanitizeHttpUrl(raw: string | null | undefined): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('/') && !val.startsWith('//')) return val;
  if (/^https?:\/\//i.test(val)) return val;
  return '';
}

function buildUrlHelper(basePath: string, suffix: string): string {
  const cleanBase = basePath.replace(/\/+$/, '');
  const cleanSuffix = suffix.startsWith('/') ? suffix : `/${suffix}`;
  if (!cleanBase) return cleanSuffix;
  if (cleanSuffix === '/') return cleanBase;
  return `${cleanBase}${cleanSuffix}`;
}

export function createSafeHandlebars(): typeof Handlebars {
  const hbs = Handlebars.create();

  hbs.registerHelper('eq', (a: unknown, b: unknown) => a === b);
  hbs.registerHelper('ne', (a: unknown, b: unknown) => a !== b);
  hbs.registerHelper('gt', (a: unknown, b: unknown) => Number(a) > Number(b));
  hbs.registerHelper('gte', (a: unknown, b: unknown) => Number(a) >= Number(b));
  hbs.registerHelper('lt', (a: unknown, b: unknown) => Number(a) < Number(b));
  hbs.registerHelper('and', (...args: unknown[]) => args.slice(0, -1).every(Boolean));
  hbs.registerHelper('or', (...args: unknown[]) => args.slice(0, -1).some(Boolean));
  hbs.registerHelper('not', (a: unknown) => !a);
  hbs.registerHelper('len', (v: unknown) => {
    if (Array.isArray(v) || typeof v === 'string') return v.length;
    return 0;
  });
  hbs.registerHelper('urlencode', (v: unknown) => encodeURIComponent(String(v ?? '')));
  hbs.registerHelper('join', (arr: unknown, sep: unknown) =>
    Array.isArray(arr) ? arr.join(typeof sep === 'string' ? sep : ', ') : '',
  );
  hbs.registerHelper('excerpt', (text: unknown, maxLen: unknown) => {
    const s = String(text ?? '').trim();
    const n = typeof maxLen === 'number' && maxLen > 10 ? maxLen : 120;
    return s.length > n ? `${s.slice(0, n)}…` : s;
  });
  hbs.registerHelper('formatDate', (iso: unknown) => {
    const raw = String(iso ?? '').trim();
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
    return d.toISOString().slice(0, 10);
  });
  hbs.registerHelper('safeUrl', (raw: unknown) => sanitizeHttpUrl(String(raw ?? '')) || '#');
  hbs.registerHelper('safeColor', (raw: unknown) => sanitizeHexColor(String(raw ?? '')));
  hbs.registerHelper('jsonLd', (obj: unknown) => {
    if (!obj) return '';
    const json = JSON.stringify(obj).replace(/</g, '\\u003c');
    return new Handlebars.SafeString(`<script type="application/ld+json">${json}</script>`);
  });

  // Path helpers bound to rendering context's paths
  hbs.registerHelper('assetUrl', function (this: unknown, relFile: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    const assetBase = (root.paths?.assetBase || '/faq-assets/default').replace(/\/+$/, '');
    const ver = root.paths?.assetVersion || '1';
    const cleanFile = String(relFile ?? '').replace(/^\/+/, '');
    return `${assetBase}/${cleanFile}?v=${encodeURIComponent(ver)}`;
  });

  hbs.registerHelper('homeUrl', function (this: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    return root.paths?.home || '/';
  });

  hbs.registerHelper('listUrl', function (this: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    return root.paths?.list || '/list';
  });

  hbs.registerHelper('sitemapUrl', function (this: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    return root.paths?.sitemap || '/sitemap.xml';
  });

  hbs.registerHelper('detailUrl', function (this: unknown, slug: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    const basePath = root.paths?.basePath ?? '';
    return buildUrlHelper(basePath, `/p/${encodeURIComponent(String(slug ?? ''))}`);
  });

  hbs.registerHelper('categoryUrl', function (this: unknown, category: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    const basePath = root.paths?.basePath ?? '';
    return buildUrlHelper(basePath, `/category/${encodeURIComponent(String(category ?? ''))}`);
  });

  hbs.registerHelper('tagUrl', function (this: unknown, keyword: unknown, options: Handlebars.HelperOptions) {
    const root = (options?.data?.root || {}) as Partial<FaqPortalRenderContext>;
    const basePath = root.paths?.basePath ?? '';
    return buildUrlHelper(basePath, `/tag/${encodeURIComponent(String(keyword ?? ''))}`);
  });

  return hbs;
}

export interface CompiledThemeBundle {
  themeDir: string;
  manifest: FaqThemeManifest;
  hbs: typeof Handlebars;
  layout: Handlebars.TemplateDelegate;
  pages: Record<FaqPortalPageType, Handlebars.TemplateDelegate>;
}

const RUNTIME_OPTIONS: Handlebars.RuntimeOptions = {
  allowProtoPropertiesByDefault: false,
  allowProtoMethodsByDefault: false,
};

export function compileThemeFromDir(themeDir: string): CompiledThemeBundle {
  const manifestPath = path.join(themeDir, 'theme.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`主题目录缺少 theme.json: ${themeDir}`);
  }
  const manifestRaw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<FaqThemeManifest>;
  const manifest: FaqThemeManifest = {
    themeKey: String(manifestRaw.themeKey || 'default'),
    name: String(manifestRaw.name || 'AIChat FAQ Theme'),
    version: String(manifestRaw.version || '1.0.0'),
    description: manifestRaw.description ? String(manifestRaw.description) : '',
    author: manifestRaw.author ? String(manifestRaw.author) : '',
    supportedPages: Array.isArray(manifestRaw.supportedPages)
      ? (manifestRaw.supportedPages as FaqPortalPageType[])
      : ['home', 'list', 'detail', 'unavailable'],
    designTokens:
      manifestRaw.designTokens && typeof manifestRaw.designTokens === 'object'
        ? (manifestRaw.designTokens as Record<string, string>)
        : {},
  };

  const hbs = createSafeHandlebars();

  // Register optional partials under partials/*.hbs
  const partialsDir = path.join(themeDir, 'partials');
  if (fs.existsSync(partialsDir) && fs.statSync(partialsDir).isDirectory()) {
    for (const entry of fs.readdirSync(partialsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.hbs')) {
        const partialName = entry.name.slice(0, -4);
        const content = fs.readFileSync(path.join(partialsDir, entry.name), 'utf8');
        hbs.registerPartial(partialName, content);
      }
    }
  }

  const readTpl = (file: string) => {
    const full = path.join(themeDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`主题缺少必需模板文件: ${file}`);
    }
    return hbs.compile(fs.readFileSync(full, 'utf8'), { strict: false });
  };

  return {
    themeDir,
    manifest,
    hbs,
    layout: readTpl('layout.hbs'),
    pages: {
      home: readTpl('home.hbs'),
      list: readTpl('list.hbs'),
      detail: readTpl('detail.hbs'),
      unavailable: readTpl('unavailable.hbs'),
    },
  };
}

export function renderThemePage(
  bundle: CompiledThemeBundle,
  context: FaqPortalRenderContext,
): string {
  const safeCtx: FaqPortalRenderContext = {
    ...context,
    customCss: sanitizeCustomCss(context.customCss),
    site: {
      ...context.site,
      themeColor: sanitizeHexColor(context.site.themeColor),
    },
  };
  const pageRenderer = bundle.pages[safeCtx.pageType];
  if (!pageRenderer) {
    throw new Error(`Unsupported FAQ portal page type: ${safeCtx.pageType}`);
  }
  const body = pageRenderer(safeCtx, RUNTIME_OPTIONS);
  return bundle.layout({ ...safeCtx, body }, RUNTIME_OPTIONS);
}

/**
 * Full contract & smoke-render validator shared by CLI (--dry-run), build script, and API deploy gate.
 */
export function validateFaqThemeDir(themeDir: string, expectedThemeKey?: string): ThemeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let manifest: FaqThemeManifest | null = null;
  const checkedPages: FaqPortalPageType[] = [];

  if (!fs.existsSync(themeDir) || !fs.statSync(themeDir).isDirectory()) {
    return {
      ok: false,
      errors: [`主题目录不存在: ${themeDir}`],
      warnings,
      manifest: null,
      checkedPages,
    };
  }

  for (const reqFile of REQUIRED_THEME_FILES) {
    if (!fs.existsSync(path.join(themeDir, reqFile))) {
      errors.push(`缺少必需文件: ${reqFile}`);
    }
  }

  // Check file extensions & symlinks across the entire theme directory (skip OS metadata junk)
  const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', '.git', 'release-meta.json']);
  const walkCheck = (relDir: string) => {
    const absDir = relDir ? path.join(themeDir, relDir) : themeDir;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (IGNORED_NAMES.has(entry.name) || entry.name.startsWith('._')) continue;
      const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        errors.push(`禁止主题包包含符号链接: ${relPath}`);
        continue;
      }
      if (entry.isDirectory()) {
        walkCheck(relPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALLOWED_THEME_EXTS.has(ext)) {
          errors.push(`不允许的文件后缀 (${ext || '无后缀'}): ${relPath}`);
        }
      }
    }
  };
  walkCheck('');

  if (errors.length > 0) {
    return { ok: false, errors, warnings, manifest, checkedPages };
  }

  // Validate theme.json fields
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(themeDir, 'theme.json'), 'utf8')) as Partial<FaqThemeManifest>;
    if (!parsed.name || typeof parsed.name !== 'string') {
      errors.push('theme.json 缺少有效的 name 字段');
    }
    if (parsed.themeKey && !isValidThemeKey(String(parsed.themeKey))) {
      errors.push(`theme.json 中 themeKey 格式非法: ${parsed.themeKey}`);
    }
    if (expectedThemeKey && parsed.themeKey && parsed.themeKey !== expectedThemeKey) {
      warnings.push(`theme.json 的 themeKey(${parsed.themeKey}) 与发布目标(${expectedThemeKey})不同，线上将以发布目标为准`);
    }
  } catch (err) {
    errors.push(`theme.json 解析失败: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, warnings, manifest, checkedPages };
  }

  // Compile & smoke-render all 4 pages
  let compiled: CompiledThemeBundle;
  try {
    compiled = compileThemeFromDir(themeDir);
    manifest = compiled.manifest;
  } catch (err) {
    errors.push(`模板预编译失败: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, warnings, manifest, checkedPages };
  }

  const fixtures = buildSmokeFixtures(expectedThemeKey || manifest.themeKey || 'default', 'DRYRUN-000');
  const pageList: FaqPortalPageType[] = ['home', 'list', 'detail', 'unavailable'];

  for (const pageType of pageList) {
    try {
      const html = renderThemePage(compiled, fixtures[pageType]);
      if (!html || html.trim().length < 80) {
        errors.push(`页面 ${pageType}.hbs 试渲染输出为空或过短`);
        continue;
      }
      if (!/<title[\s>]/i.test(html)) {
        errors.push(`页面 ${pageType} 缺少 <title> 标签（请在 layout.hbs 保留 SEO 标题）`);
      }
      if (pageType === 'detail') {
        if (!html.includes('rel="canonical"') && !html.includes("rel='canonical'")) {
          warnings.push('detail 页面未检测到 rel="canonical" 链接，建议保留以保障 SEO 收录');
        }
        if (!html.includes(fixtures.detail.detail.question)) {
          errors.push('detail.hbs 试渲染未输出 FAQ 问题标题（detail.question）');
        }
      }
      if (pageType === 'home' && !html.includes(fixtures.home.site.portalTitle)) {
        warnings.push('home.hbs 试渲染未展示 site.portalTitle');
      }
      checkedPages.push(pageType);
    } catch (err) {
      errors.push(`页面 ${pageType}.hbs 试渲染报错: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    manifest,
    checkedPages,
  };
}
