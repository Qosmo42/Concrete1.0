import { Injectable } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import {
  compileThemeFromDir,
  isValidThemeKey,
  renderThemePage,
  sanitizeCustomCss,
  type CompiledThemeBundle,
  type FaqCardItem,
  type FaqCategorySummary,
  type FaqKeywordTag,
  type FaqPortalDetailContext,
  type FaqPortalHomeContext,
  type FaqPortalListContext,
  type FaqPortalPaths,
  type FaqPortalRenderContext,
  type FaqPortalSiteView,
  type FaqPortalUnavailableContext,
  type FaqSiteNavPill,
} from '@omnidesk/faq-engine';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import {
  escapeHtml,
  renderSafeMarkdownWithToc,
} from '../lib/faq-markdown.js';
import {
  buildRedirectTargetUrl,
  formatDomainRow,
  isRedirectSelfLoop,
  normalizePlatformFaqSettings,
  normalizeSiteFaqConfig,
  stripPortFromHost,
  type DisabledPortalAction,
  type FullFaqSettings,
  type SiteFaqConfig,
  type SiteFaqDomainInfo,
} from '../lib/faq-portal-config.js';

export interface PortalRequestMeta {
  mode: 'custom_domain' | 'site_path' | 'global_hub';
  host: string;
  protocol: 'http' | 'https';
  requestPath: string;
  queryString: string;
}

export interface PortalSiteRecord {
  id: string;
  siteKey: string;
  name: string;
  shortName: string;
  status: string;
  themeColor: string;
  primaryAllowedDomain: string;
  faqConfig: SiteFaqConfig;
  domains: SiteFaqDomainInfo[];
  primaryDomain: SiteFaqDomainInfo | null;
}

export type PortalRenderOutcome =
  | { kind: 'html'; status: number; html: string; noindex?: boolean }
  | { kind: 'redirect'; status: 301 | 302; location: string }
  | { kind: 'not_found'; message?: string };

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

@Injectable()
export class FaqPortalRenderService {
  private readonly releasesRoot: string;
  private readonly repoRoot: string;
  private readonly themeCache = new Map<
    string,
    { bundle: CompiledThemeBundle; releaseNo: string; themeKey: string }
  >();

  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
  ) {
    this.repoRoot = resolveRepoRoot();
    this.releasesRoot = resolveReleasesRoot();
  }

  invalidateThemeCache(themeKey?: string): void {
    if (!themeKey) {
      this.themeCache.clear();
      return;
    }
    this.themeCache.delete(themeKey);
  }

  private resolveThemeDir(requestedKey: string): {
    dir: string;
    resolvedKey: string;
    releaseNo: string;
  } | null {
    const safeKey = isValidThemeKey(requestedKey) ? requestedKey : 'default';
    const candidates: Array<{ dir: string; key: string }> = [
      { dir: path.join(this.releasesRoot, 'faq-portal', safeKey, 'current'), key: safeKey },
      { dir: path.join(this.releasesRoot, 'faq-portal', 'default', 'current'), key: 'default' },
      { dir: path.join(this.repoRoot, 'apps/faq-portal/dist/themes', safeKey), key: safeKey },
      { dir: path.join(this.repoRoot, 'apps/faq-portal/themes', safeKey), key: safeKey },
      { dir: path.join(this.repoRoot, 'apps/faq-portal/dist/themes/default'), key: 'default' },
      { dir: path.join(this.repoRoot, 'apps/faq-portal/themes/default'), key: 'default' },
    ];

    for (const c of candidates) {
      if (fs.existsSync(path.join(c.dir, 'layout.hbs'))) {
        let releaseNo = 'BUILTIN-1';
        const metaPath = path.join(c.dir, 'release-meta.json');
        if (fs.existsSync(metaPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { releaseNo?: string };
            if (parsed.releaseNo) releaseNo = parsed.releaseNo;
          } catch {
            // ignore
          }
        }
        return { dir: c.dir, resolvedKey: c.key, releaseNo };
      }
    }
    return null;
  }

  private getCompiledTheme(requestedKey: string): {
    bundle: CompiledThemeBundle;
    releaseNo: string;
    themeKey: string;
  } | null {
    const safeKey = isValidThemeKey(requestedKey) ? requestedKey : 'default';
    const cached = this.themeCache.get(safeKey);
    if (cached) return cached;

    const found = this.resolveThemeDir(safeKey);
    if (!found) return null;
    try {
      const bundle = compileThemeFromDir(found.dir);
      const entry = { bundle, releaseNo: found.releaseNo, themeKey: found.resolvedKey };
      this.themeCache.set(safeKey, entry);
      return entry;
    } catch (err) {
      console.error(`[omnidesk-faq-portal] Failed to compile theme "${safeKey}":`, err);
      if (safeKey !== 'default') {
        return this.getCompiledTheme('default');
      }
      return null;
    }
  }

  private renderWithFallback(themeKey: string, ctx: FaqPortalRenderContext): string {
    const compiled = this.getCompiledTheme(themeKey);
    if (compiled) {
      try {
        return renderThemePage(compiled.bundle, {
          ...ctx,
          themeKey: compiled.themeKey,
          releaseNo: compiled.releaseNo,
          paths: {
            ...ctx.paths,
            assetBase: `/faq-assets/${compiled.themeKey}`,
            assetVersion: compiled.releaseNo,
          },
        });
      } catch (err) {
        console.error(`[omnidesk-faq-portal] Render error on theme "${themeKey}":`, err);
      }
    }
    // Minimal built-in HTML fallback so public pages never crash blank
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeHtml(ctx.seo.title)}</title><meta name="description" content="${escapeHtml(ctx.seo.description)}"/><meta name="robots" content="${escapeHtml(ctx.seo.robots)}"/></head><body style="font-family:sans-serif;max-width:860px;margin:40px auto;padding:0 20px;line-height:1.7"><h1>${escapeHtml(ctx.seo.title)}</h1><p>${escapeHtml(ctx.seo.description)}</p></body></html>`;
  }

  async getPlatformSettings(): Promise<FullFaqSettings> {
    const res = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    return normalizePlatformFaqSettings(res.rows[0]?.model_policy_json);
  }

  async loadAllSites(platform?: FullFaqSettings): Promise<PortalSiteRecord[]> {
    const plat = platform || (await this.getPlatformSettings());
    const [sitesRes, domainsRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, site_key, name, status, allowed_domains, theme_json, faq_config_json
         FROM sites WHERE tenant_id = $1 ORDER BY is_demo ASC, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT * FROM site_faq_domains WHERE tenant_id = $1 ORDER BY is_primary DESC, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const domMap = new Map<string, SiteFaqDomainInfo[]>();
    for (const r of domainsRes.rows) {
      const info = formatDomainRow(r);
      const list = domMap.get(info.siteId) || [];
      list.push(info);
      domMap.set(info.siteId, list);
    }

    return sitesRes.rows.map((r) => {
      const sid = String(r.id);
      const theme = (r.theme_json || {}) as Record<string, unknown>;
      const allowed = Array.isArray(r.allowed_domains) ? (r.allowed_domains as string[]) : [];
      const domains = domMap.get(sid) || [];
      const primaryDomain = domains.find((d) => d.isPrimary) || domains[0] || null;
      return {
        id: sid,
        siteKey: String(r.site_key),
        name: String(r.name),
        shortName: String(theme.shortName || r.name),
        status: String(r.status || 'active'),
        themeColor: String(theme.themeColor || '#0F62FE'),
        primaryAllowedDomain: allowed[0] || '',
        faqConfig: normalizeSiteFaqConfig(
          r.faq_config_json,
          String(r.name),
          allowed[0] || '',
          plat.defaultThemeKey,
        ),
        domains,
        primaryDomain,
      };
    });
  }

  async resolveSiteByHost(rawHost: string): Promise<{
    site: PortalSiteRecord;
    matchedDomain: SiteFaqDomainInfo;
    platform: FullFaqSettings;
  } | null> {
    const cleanHost = stripPortFromHost(rawHost);
    if (!cleanHost) return null;

    const cacheKey = `faq:domain:${cleanHost}`;
    let siteId: string | null = null;
    try {
      const cached = await this.redis.client.get(cacheKey);
      if (cached === '__NONE__') return null;
      if (cached) siteId = cached;
    } catch {
      // Redis optional fallback
    }

    if (!siteId) {
      const res = await this.db.pool.query(
        `SELECT site_id FROM site_faq_domains WHERE tenant_id = $1 AND domain = $2 LIMIT 1`,
        [DEFAULT_TENANT_ID, cleanHost],
      );
      siteId = res.rows[0]?.site_id ? String(res.rows[0].site_id) : null;
      try {
        await this.redis.client.set(cacheKey, siteId || '__NONE__', 'EX', siteId ? 30 : 10);
      } catch {
        // ignore cache error
      }
      if (!siteId) return null;
    }

    const platform = await this.getPlatformSettings();
    const sites = await this.loadAllSites(platform);
    const site = sites.find((s) => s.id === siteId);
    if (!site) return null;
    const matchedDomain = site.domains.find((d) => d.domain === cleanHost) || site.primaryDomain;
    if (!matchedDomain) return null;
    return { site, matchedDomain, platform };
  }

  async isCustomDomainAllowedForTls(rawDomain: string): Promise<boolean> {
    const cleanHost = stripPortFromHost(rawDomain);
    if (!cleanHost) return false;
    const res = await this.db.pool.query(
      `SELECT 1 FROM site_faq_domains d
       JOIN sites s ON s.id = d.site_id
       WHERE d.tenant_id = $1 AND d.domain = $2
       UNION ALL
       SELECT 1 FROM site_chat_domains cd
       JOIN sites s ON s.id = cd.site_id
       WHERE cd.tenant_id = $1 AND cd.domain = $2
       LIMIT 1`,
      [DEFAULT_TENANT_ID, cleanHost],
    );
    return Boolean(res.rows[0]);
  }

  private buildPaths(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    themeKey: string,
    releaseNo: string,
  ): FaqPortalPaths {
    const basePath =
      reqMeta.mode === 'custom_domain'
        ? ''
        : site
          ? `/faq/site/${encodeURIComponent(site.siteKey)}`
          : '/faq';
    return {
      mode: reqMeta.mode,
      basePath,
      home: basePath || '/',
      list: `${basePath}/list`,
      sitemap:
        reqMeta.mode === 'custom_domain'
          ? '/sitemap.xml'
          : site
            ? `/faq/site/${encodeURIComponent(site.siteKey)}/sitemap.xml`
            : '/sitemap-faq.xml',
      assetBase: `/faq-assets/${themeKey}`,
      assetVersion: releaseNo,
      feedbackApiBase: '/api/v1/public/faqs',
      widgetScriptUrl: '/widget/omnidesk.js',
    };
  }

  private buildOrigin(reqMeta: PortalRequestMeta, site: PortalSiteRecord | null): string {
    if (reqMeta.mode === 'custom_domain') {
      return `${reqMeta.protocol}://${reqMeta.host}`;
    }
    if (site?.primaryDomain && site.faqConfig.forcePrimaryDomain) {
      return `${site.primaryDomain.protocol}://${site.primaryDomain.domain}`;
    }
    return `${reqMeta.protocol}://${reqMeta.host}`;
  }

  private buildSiteView(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
  ): FaqPortalSiteView {
    if (!site) {
      return {
        id: null,
        siteKey: null,
        name: '猎看Agent客服系统',
        shortName: 'AIChat',
        portalTitle: '猎看Agent客服系统 · 帮助中心',
        portalSubtitle: '多站点官方常见问题与权威操作指南，由 猎看Agent客服系统（AIChat）持续维护更新',
        themeColor: '#0F62FE',
        logoUrl: '',
        faviconUrl: '',
        homeUrl: '',
        footerText: `© ${new Date().getFullYear()} 猎看Agent客服系统 (AIChat) · 自进化 FAQ 帮助中心`,
        headerLinks: [],
        embedWidget: false,
        isGlobalHub: true,
        isCustomDomain: false,
        primaryDomain: null,
      };
    }
    return {
      id: site.id,
      siteKey: site.siteKey,
      name: site.name,
      shortName: site.shortName,
      portalTitle: site.faqConfig.portalTitle,
      portalSubtitle: site.faqConfig.portalSubtitle,
      themeColor: site.themeColor,
      logoUrl: site.faqConfig.logoUrl,
      faviconUrl: site.faqConfig.faviconUrl,
      homeUrl: site.faqConfig.homeUrl,
      footerText: site.faqConfig.footerText,
      headerLinks: site.faqConfig.headerLinks,
      embedWidget: site.faqConfig.embedWidget,
      isGlobalHub: false,
      isCustomDomain: reqMeta.mode === 'custom_domain',
      primaryDomain: site.primaryDomain?.domain || null,
    };
  }

  private buildDisabledOutcome(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    action: DisabledPortalAction,
    redirectUrl: string,
    redirectStatus: 301 | 302,
    preservePath: boolean,
    themeKey: string,
  ): PortalRenderOutcome {
    if (action === 'redirect' && redirectUrl) {
      if (!isRedirectSelfLoop(redirectUrl, reqMeta.host, reqMeta.requestPath, preservePath)) {
        const sitePrefix = site ? `/faq/site/${site.siteKey}` : '';
        const mappedPath =
          reqMeta.mode === 'site_path' && sitePrefix && reqMeta.requestPath.startsWith(sitePrefix)
            ? reqMeta.requestPath.slice(sitePrefix.length) || '/'
            : reqMeta.requestPath;
        const location = buildRedirectTargetUrl(
          redirectUrl,
          mappedPath,
          reqMeta.queryString,
          preservePath,
        );
        return { kind: 'redirect', status: redirectStatus, location };
      }
      console.warn(
        `[omnidesk-faq-portal] Blocked self-redirect loop for host=${reqMeta.host} -> ${redirectUrl}`,
      );
    }

    if (action === 'maintenance') {
      const siteView = this.buildSiteView(reqMeta, site);
      const paths = this.buildPaths(reqMeta, site, themeKey, '1');
      const ctx: FaqPortalUnavailableContext = {
        pageType: 'unavailable',
        themeKey,
        releaseNo: '1',
        site: siteView,
        paths,
        seo: {
          title: `帮助中心暂未开放 - ${siteView.name}`,
          description: '当前帮助中心正在维护或暂未对外开放',
          keywords: [],
          canonicalUrl: `${reqMeta.protocol}://${reqMeta.host}${reqMeta.requestPath}`,
          robots: 'noindex,nofollow',
          ogType: 'website',
          jsonLd: [],
        },
        customCss: site?.faqConfig.customCss || '',
        nowYear: new Date().getFullYear(),
        unavailable: {
          headline: '帮助中心暂未开放',
          message: '当前站点暂未开启在线 FAQ 帮助中心或正在维护升级中，请返回官网获取支持。',
          homeUrl: siteView.homeUrl,
          homeLabel: siteView.homeUrl ? '返回官网' : '',
        },
      };
      return {
        kind: 'html',
        status: 503,
        html: this.renderWithFallback(themeKey, ctx),
        noindex: true,
      };
    }

    return { kind: 'not_found', message: 'FAQ portal is disabled' };
  }

  evaluateAccess(
    reqMeta: PortalRequestMeta,
    platform: FullFaqSettings,
    site: PortalSiteRecord | null,
    subPathForPrimaryRedirect: string,
  ): PortalRenderOutcome | null {
    const themeKey = site?.faqConfig.themeKey || platform.defaultThemeKey || 'default';

    // 1. Platform module switch
    if (!platform.moduleEnabled || !platform.publicPortalEnabled) {
      return this.buildDisabledOutcome(
        reqMeta,
        site,
        platform.disabledPortalAction,
        platform.disabledRedirectUrl,
        platform.disabledRedirectStatus,
        false,
        themeKey,
      );
    }

    // 2. Platform global hub switch
    if (reqMeta.mode === 'global_hub' && !platform.globalHubEnabled) {
      return this.buildDisabledOutcome(
        reqMeta,
        null,
        platform.disabledPortalAction,
        platform.disabledRedirectUrl,
        platform.disabledRedirectStatus,
        false,
        themeKey,
      );
    }

    // 3. Site-level switches
    if (site) {
      if (site.status === 'paused' || !site.faqConfig.faqEnabled || !site.faqConfig.portalEnabled) {
        return this.buildDisabledOutcome(
          reqMeta,
          site,
          site.faqConfig.disabledAction,
          site.faqConfig.redirectUrl,
          site.faqConfig.redirectStatus,
          site.faqConfig.preservePathOnRedirect,
          themeKey,
        );
      }

      // 4. Default path access restriction / primary domain canonicalization
      const primary = site.primaryDomain;
      const reqCleanHost = stripPortFromHost(reqMeta.host);

      if (reqMeta.mode === 'site_path' && !site.faqConfig.allowDefaultPathAccess) {
        if (primary && site.faqConfig.forcePrimaryDomain) {
          const qs = reqMeta.queryString ? `?${reqMeta.queryString}` : '';
          return {
            kind: 'redirect',
            status: 301,
            location: `${primary.protocol}://${primary.domain}${subPathForPrimaryRedirect}${qs}`,
          };
        }
        return { kind: 'not_found', message: 'Default path access is disabled for this site' };
      }

      if (primary && site.faqConfig.forcePrimaryDomain && reqCleanHost !== primary.domain) {
        const qs = reqMeta.queryString ? `?${reqMeta.queryString}` : '';
        return {
          kind: 'redirect',
          status: 301,
          location: `${primary.protocol}://${primary.domain}${subPathForPrimaryRedirect}${qs}`,
        };
      }
    }

    return null;
  }

  private buildFaqScopeSql(
    site: PortalSiteRecord | null,
    params: unknown[],
    tableAlias = '',
  ): string {
    const p = tableAlias ? `${tableAlias}.` : '';
    if (!site) return '';
    params.push(site.id);
    if (site.faqConfig.includeGlobalFaqs) {
      return ` AND (${p}site_id = $${params.length} OR ${p}site_id IS NULL)`;
    }
    return ` AND ${p}site_id = $${params.length}`;
  }

  private mapFaqRowToCard(
    row: Record<string, unknown>,
    siteMap: Map<string, PortalSiteRecord>,
    basePath: string,
  ): FaqCardItem {
    const sMeta = row.site_id ? siteMap.get(String(row.site_id)) : null;
    const category = String(row.category || '常见问题');
    const updatedIso = new Date(String(row.updated_at || Date.now())).toISOString();
    const cleanBase = basePath.replace(/\/+$/, '');
    return {
      id: String(row.id),
      slug: String(row.slug),
      url: `${cleanBase}/p/${encodeURIComponent(String(row.slug))}`,
      question: String(row.question),
      summary: String(row.summary || String(row.answer_md || '').replace(/[#>*`\n]+/g, ' ').trim().slice(0, 140)),
      category,
      categoryUrl: `${cleanBase}/category/${encodeURIComponent(category)}`,
      keywords: Array.isArray(row.keywords) ? (row.keywords as string[]).slice(0, 5) : [],
      siteName: sMeta?.name || '全部站点通用',
      siteShortName: sMeta?.shortName || '通用',
      siteKey: sMeta?.siteKey || null,
      version: Number(row.version ?? 1),
      pageViews: Number(row.page_views ?? 0),
      questionHitCount: Number(row.question_hit_count ?? 1),
      helpfulYes: Number(row.helpful_yes ?? 0),
      helpfulNo: Number(row.helpful_no ?? 0),
      updatedAt: updatedIso,
      updatedDate: updatedIso.slice(0, 10),
    };
  }

  async renderHome(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    platform: FullFaqSettings,
    allSites: PortalSiteRecord[],
    options?: { skipAccessCheck?: boolean },
  ): Promise<PortalRenderOutcome> {
    if (!options?.skipAccessCheck) {
      const blocked = this.evaluateAccess(reqMeta, platform, site, '/');
      if (blocked) return blocked;
    }

    const themeKey = site?.faqConfig.themeKey || platform.defaultThemeKey || 'default';
    const paths = this.buildPaths(reqMeta, site, themeKey, '1');
    const siteView = this.buildSiteView(reqMeta, site);
    const origin = this.buildOrigin(reqMeta, site);
    const siteMap = new Map(allSites.map((s) => [s.id, s]));

    const params: unknown[] = [DEFAULT_TENANT_ID];
    const scopeSql = this.buildFaqScopeSql(site, params);
    const baseWhere = `tenant_id = $1 AND status = 'published' AND audience = 'public'${scopeSql}`;

    const kwParams: unknown[] = [DEFAULT_TENANT_ID];
    const kwScopeSql = site
      ? (kwParams.push(site.id), ` AND (site_id = $${kwParams.length} OR site_id IS NULL)`)
      : '';

    const [catRes, featuredRes, recentRes, kwRes] = await Promise.all([
      this.db.pool.query(
        `SELECT COALESCE(NULLIF(TRIM(category), ''), '常见问题') AS category, COUNT(*)::int AS cnt
         FROM faq_documents
         WHERE ${baseWhere}
         GROUP BY 1
         ORDER BY cnt DESC, category ASC`,
        params,
      ),
      this.db.pool.query(
        `SELECT * FROM faq_documents
         WHERE ${baseWhere}
         ORDER BY question_hit_count DESC, page_views DESC, updated_at DESC
         LIMIT 8`,
        params,
      ),
      this.db.pool.query(
        `SELECT * FROM faq_documents
         WHERE ${baseWhere}
         ORDER BY updated_at DESC
         LIMIT 6`,
        params,
      ),
      this.db.pool.query(
        `SELECT keyword, hit_count FROM business_keywords
         WHERE tenant_id = $1 AND enabled = TRUE${kwScopeSql}
         ORDER BY hit_count DESC, updated_at DESC
         LIMIT 8`,
        kwParams,
      ),
    ]);

    const cleanBase = paths.basePath.replace(/\/+$/, '');
    const categories: FaqCategorySummary[] = catRes.rows.map((r) => ({
      name: String(r.category),
      count: Number(r.cnt),
      url: `${cleanBase}/category/${encodeURIComponent(String(r.category))}`,
    }));
    const totalFaqs = categories.reduce((acc, c) => acc + c.count, 0);
    const featuredFaqs = featuredRes.rows.map((r) => this.mapFaqRowToCard(r, siteMap, paths.basePath));
    const recentFaqs = recentRes.rows.map((r) => this.mapFaqRowToCard(r, siteMap, paths.basePath));
    const hotKeywords: FaqKeywordTag[] = kwRes.rows.map((r) => ({
      keyword: String(r.keyword),
      count: Number(r.hit_count ?? 0),
      url: `${cleanBase}/tag/${encodeURIComponent(String(r.keyword))}`,
    }));

    const sitePills: FaqSiteNavPill[] | undefined =
      reqMeta.mode === 'global_hub'
        ? [
            { id: 'all', siteKey: '', name: '全部站点', url: '/faq', active: true },
            ...allSites
              .filter((s) => s.status === 'active' && s.faqConfig.faqEnabled && s.faqConfig.portalEnabled)
              .map((s) => ({
                id: s.id,
                siteKey: s.siteKey,
                name: s.name,
                url:
                  s.primaryDomain && s.faqConfig.forcePrimaryDomain
                    ? `${s.primaryDomain.protocol}://${s.primaryDomain.domain}/`
                    : `/faq/site/${encodeURIComponent(s.siteKey)}`,
                active: false,
              })),
          ]
        : undefined;

    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: featuredFaqs.slice(0, 10).map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.summary },
      })),
    };

    const robots = site ? (site.faqConfig.seoRobotsIndex ? 'index,follow' : 'noindex,nofollow') : 'index,follow';
    const canonicalUrl = `${origin}${paths.home}`;

    const ctx: FaqPortalHomeContext = {
      pageType: 'home',
      themeKey,
      releaseNo: '1',
      site: siteView,
      paths,
      seo: {
        title: siteView.portalTitle,
        description: site?.faqConfig.seoDescription || siteView.portalSubtitle,
        keywords: hotKeywords.map((k) => k.keyword),
        canonicalUrl,
        robots,
        ogType: 'website',
        jsonLd: [faqSchema],
      },
      customCss: site?.faqConfig.customCss || '',
      sitePills,
      nowYear: new Date().getFullYear(),
      home: {
        totalFaqs,
        totalCategories: categories.length,
        hotKeywords,
        categories,
        featuredFaqs,
        recentFaqs,
      },
    };

    return {
      kind: 'html',
      status: 200,
      html: this.renderWithFallback(themeKey, ctx),
      noindex: robots.includes('noindex'),
    };
  }

  async renderList(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    platform: FullFaqSettings,
    allSites: PortalSiteRecord[],
    query: {
      q?: string;
      category?: string;
      tag?: string;
      sort?: string;
      page?: number;
      pageSize?: number;
    },
    options?: { skipAccessCheck?: boolean },
  ): Promise<PortalRenderOutcome> {
    const activeCategory = (query.category || '').trim();
    const activeTag = (query.tag || '').trim();
    const q = (query.q || '').trim();
    const sort: 'hot' | 'newest' | 'helpful' =
      query.sort === 'newest' || query.sort === 'helpful' ? query.sort : 'hot';

    const subPath = activeCategory
      ? `/category/${encodeURIComponent(activeCategory)}`
      : activeTag
        ? `/tag/${encodeURIComponent(activeTag)}`
        : '/list';

    if (!options?.skipAccessCheck) {
      const blocked = this.evaluateAccess(reqMeta, platform, site, subPath);
      if (blocked) return blocked;
    }

    const themeKey = site?.faqConfig.themeKey || platform.defaultThemeKey || 'default';
    const paths = this.buildPaths(reqMeta, site, themeKey, '1');
    const siteView = this.buildSiteView(reqMeta, site);
    const origin = this.buildOrigin(reqMeta, site);
    const siteMap = new Map(allSites.map((s) => [s.id, s]));

    const pageSize = Math.min(
      50,
      Math.max(6, Number(query.pageSize || site?.faqConfig.pageSize || 12)),
    );
    const reqPage = Math.max(1, Number(query.page || 1) || 1);

    // Base scope (for sidebar categories & popular tags)
    const baseParams: unknown[] = [DEFAULT_TENANT_ID];
    const baseScopeSql = this.buildFaqScopeSql(site, baseParams);
    const baseWhere = `tenant_id = $1 AND status = 'published' AND audience = 'public'${baseScopeSql}`;

    // Filtered query params
    const filterParams: unknown[] = [DEFAULT_TENANT_ID];
    const filterScopeSql = this.buildFaqScopeSql(site, filterParams);
    const whereParts = [`tenant_id = $1`, `status = 'published'`, `audience = 'public'`];
    if (filterScopeSql) whereParts.push(filterScopeSql.replace(/^\s*AND\s+/, ''));

    if (activeCategory && activeCategory !== 'all') {
      filterParams.push(activeCategory);
      whereParts.push(`category = $${filterParams.length}`);
    }
    if (activeTag) {
      filterParams.push(activeTag);
      whereParts.push(
        `($${filterParams.length} = ANY(keywords) OR question ILIKE '%' || $${filterParams.length} || '%' OR summary ILIKE '%' || $${filterParams.length} || '%')`,
      );
    }
    if (q) {
      filterParams.push(`%${q}%`);
      whereParts.push(
        `(question ILIKE $${filterParams.length} OR summary ILIKE $${filterParams.length} OR answer_md ILIKE $${filterParams.length} OR array_to_string(keywords, ' ') ILIKE $${filterParams.length})`,
      );
    }

    const orderBy =
      sort === 'newest'
        ? `updated_at DESC, question_hit_count DESC`
        : sort === 'helpful'
          ? `helpful_yes DESC, page_views DESC, updated_at DESC`
          : `question_hit_count DESC, page_views DESC, updated_at DESC`;

    const [catRes, countRes, tagRes] = await Promise.all([
      this.db.pool.query(
        `SELECT COALESCE(NULLIF(TRIM(category), ''), '常见问题') AS category, COUNT(*)::int AS cnt
         FROM faq_documents WHERE ${baseWhere}
         GROUP BY 1 ORDER BY cnt DESC, category ASC`,
        baseParams,
      ),
      this.db.pool.query(
        `SELECT COUNT(*)::int AS total FROM faq_documents WHERE ${whereParts.join(' AND ')}`,
        filterParams,
      ),
      this.db.pool.query(
        `SELECT kw, COUNT(*)::int AS cnt
         FROM faq_documents, unnest(keywords) AS kw
         WHERE ${baseWhere}
         GROUP BY kw
         ORDER BY cnt DESC, kw ASC
         LIMIT 16`,
        baseParams,
      ),
    ]);

    const total = Number(countRes.rows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(reqPage, totalPages);
    const offset = (page - 1) * pageSize;

    const pageParams = [...filterParams, pageSize, offset];
    const itemsRes = await this.db.pool.query(
      `SELECT * FROM faq_documents
       WHERE ${whereParts.join(' AND ')}
       ORDER BY ${orderBy}
       LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
      pageParams,
    );

    const cleanBase = paths.basePath.replace(/\/+$/, '');
    const buildListHref = (overrides: {
      page?: number;
      sort?: string;
      category?: string;
      tag?: string;
      q?: string;
    }) => {
      const nextCat = overrides.category !== undefined ? overrides.category : activeCategory;
      const nextTag = overrides.tag !== undefined ? overrides.tag : activeTag;
      const nextQ = overrides.q !== undefined ? overrides.q : q;
      const nextSort = overrides.sort !== undefined ? overrides.sort : sort;
      const nextPage = overrides.page !== undefined ? overrides.page : 1;

      const qs = new URLSearchParams();
      if (nextQ) qs.set('q', nextQ);
      if (nextCat && (nextTag || nextQ)) qs.set('category', nextCat);
      if (nextTag && (nextCat || nextQ)) qs.set('tag', nextTag);
      if (nextSort && nextSort !== 'hot') qs.set('sort', nextSort);
      if (nextPage > 1) qs.set('page', String(nextPage));

      let baseHref = `${cleanBase}/list`;
      if (nextCat && !nextTag && !nextQ) {
        baseHref = `${cleanBase}/category/${encodeURIComponent(nextCat)}`;
      } else if (nextTag && !nextCat && !nextQ) {
        baseHref = `${cleanBase}/tag/${encodeURIComponent(nextTag)}`;
      }
      const qStr = qs.toString();
      return qStr ? `${baseHref}?${qStr}` : baseHref;
    };

    const categories: FaqCategorySummary[] = catRes.rows.map((r) => {
      const name = String(r.category);
      return {
        name,
        count: Number(r.cnt),
        url: `${cleanBase}/category/${encodeURIComponent(name)}`,
        active: name === activeCategory,
      };
    });

    const popularTags: FaqKeywordTag[] = tagRes.rows.map((r) => {
      const kw = String(r.kw);
      return {
        keyword: kw,
        count: Number(r.cnt),
        url: `${cleanBase}/tag/${encodeURIComponent(kw)}`,
        active: kw === activeTag,
      };
    });

    const startPage = Math.max(1, page - 2);
    const endPage = Math.min(totalPages, startPage + 4);
    const pages: Array<{ number: number; url: string; active: boolean }> = [];
    for (let i = startPage; i <= endPage; i++) {
      pages.push({ number: i, url: buildListHref({ page: i }), active: i === page });
    }

    const prevUrl = page > 1 ? buildListHref({ page: page - 1 }) : null;
    const nextUrl = page < totalPages ? buildListHref({ page: page + 1 }) : null;
    const canonicalPath = buildListHref({ page });
    const robots = site ? (site.faqConfig.seoRobotsIndex ? 'index,follow' : 'noindex,nofollow') : 'index,follow';

    const titlePrefix = activeCategory
      ? `${activeCategory} · 常见问题`
      : activeTag
        ? `#${activeTag} · 常见问题`
        : q
          ? `搜索「${q}」`
          : '全部常见问题';

    const ctx: FaqPortalListContext = {
      pageType: 'list',
      themeKey,
      releaseNo: '1',
      site: siteView,
      paths,
      seo: {
        title: `${titlePrefix} - ${siteView.portalTitle}`,
        description: site?.faqConfig.seoDescription || siteView.portalSubtitle,
        keywords: popularTags.slice(0, 8).map((t) => t.keyword),
        canonicalUrl: `${origin}${canonicalPath}`,
        robots: q ? 'noindex,follow' : robots,
        ogType: 'website',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: siteView.portalTitle, item: `${origin}${paths.home}` },
              { '@type': 'ListItem', position: 2, name: titlePrefix, item: `${origin}${canonicalPath}` },
            ],
          },
        ],
        prevUrl: prevUrl ? `${origin}${prevUrl}` : null,
        nextUrl: nextUrl ? `${origin}${nextUrl}` : null,
      },
      customCss: site?.faqConfig.customCss || '',
      nowYear: new Date().getFullYear(),
      list: {
        query: q,
        activeCategory,
        activeTag,
        sort,
        sortUrls: {
          hot: buildListHref({ sort: 'hot', page: 1 }),
          newest: buildListHref({ sort: 'newest', page: 1 }),
          helpful: buildListHref({ sort: 'helpful', page: 1 }),
        },
        total,
        categories,
        popularTags,
        items: itemsRes.rows.map((r) => this.mapFaqRowToCard(r, siteMap, paths.basePath)),
        pagination: {
          page,
          pageSize,
          total,
          totalPages,
          hasPrev: page > 1,
          hasNext: page < totalPages,
          prevUrl,
          nextUrl,
          pages,
        },
      },
    };

    return {
      kind: 'html',
      status: 200,
      html: this.renderWithFallback(themeKey, ctx),
      noindex: Boolean(q) || robots.includes('noindex'),
    };
  }

  async renderDetail(
    reqMeta: PortalRequestMeta,
    explicitSite: PortalSiteRecord | null,
    slug: string,
    platform: FullFaqSettings,
    allSites: PortalSiteRecord[],
    options?: { incrementViews?: boolean; allowNonPublic?: boolean; skipAccessCheck?: boolean },
  ): Promise<PortalRenderOutcome> {
    const res = await this.db.pool.query(
      options?.allowNonPublic
        ? `SELECT * FROM faq_documents WHERE tenant_id = $1 AND slug = $2 LIMIT 1`
        : `SELECT * FROM faq_documents WHERE tenant_id = $1 AND slug = $2 AND status = 'published' AND audience = 'public' LIMIT 1`,
      [DEFAULT_TENANT_ID, slug],
    );
    const faq = res.rows[0];
    if (!faq) {
      return { kind: 'not_found', message: 'FAQ not found' };
    }

    const siteMap = new Map(allSites.map((s) => [s.id, s]));
    const faqOwnerSite = faq.site_id ? siteMap.get(String(faq.site_id)) || null : null;
    const effectiveSite = explicitSite || faqOwnerSite;

    // Cross-site isolation: on a specific site (custom domain or /faq/site/:siteKey), forbid foreign site FAQs!
    if (explicitSite && !options?.allowNonPublic) {
      const belongsToSite =
        String(faq.site_id || '') === explicitSite.id ||
        (explicitSite.faqConfig.includeGlobalFaqs && !faq.site_id);
      if (!belongsToSite) {
        return { kind: 'not_found', message: 'FAQ does not belong to this site' };
      }
    }

    if (!options?.skipAccessCheck && !options?.allowNonPublic) {
      const blocked = this.evaluateAccess(
        reqMeta,
        platform,
        effectiveSite,
        `/p/${encodeURIComponent(slug)}`,
      );
      if (blocked) return blocked;
    }

    if (options?.incrementViews !== false) {
      await this.db.pool.query(`UPDATE faq_documents SET page_views = page_views + 1 WHERE id = $1`, [
        faq.id,
      ]);
    }

    const themeKey = effectiveSite?.faqConfig.themeKey || platform.defaultThemeKey || 'default';
    const paths = this.buildPaths(reqMeta, effectiveSite, themeKey, '1');
    const siteView = this.buildSiteView(reqMeta, effectiveSite);
    const origin = this.buildOrigin(reqMeta, effectiveSite);
    const cleanBase = paths.basePath.replace(/\/+$/, '');

    // Always render from answer_md so heading anchor IDs & TOC stay 100% consistent for legacy & new FAQs
    const { html: answerHtml, toc } = renderSafeMarkdownWithToc(String(faq.answer_md || ''));

    // Related + adjacent FAQs in same site scope
    const relParams: unknown[] = [DEFAULT_TENANT_ID, faq.id];
    const relScopeSql = this.buildFaqScopeSql(effectiveSite, relParams);
    const orderedParams: unknown[] = [DEFAULT_TENANT_ID];
    const orderedScopeSql = this.buildFaqScopeSql(effectiveSite, orderedParams);

    const [relatedRes, orderedRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM faq_documents
         WHERE tenant_id = $1 AND status = 'published' AND audience = 'public' AND id != $2${relScopeSql}
         ORDER BY (category = $${relParams.length + 1}) DESC, question_hit_count DESC, updated_at DESC
         LIMIT 4`,
        [...relParams, String(faq.category || '常见问题')],
      ),
      this.db.pool.query(
        `SELECT id, slug, question FROM faq_documents
         WHERE tenant_id = $1 AND status = 'published' AND audience = 'public'${orderedScopeSql}
         ORDER BY question_hit_count DESC, updated_at DESC
         LIMIT 100`,
        orderedParams,
      ),
    ]);

    const idx = orderedRes.rows.findIndex((r) => String(r.id) === String(faq.id));
    const prevRow = idx > 0 ? orderedRes.rows[idx - 1] : null;
    const nextRow = idx >= 0 && idx < orderedRes.rows.length - 1 ? orderedRes.rows[idx + 1] : null;

    const category = String(faq.category || '常见问题');
    const categoryUrl = `${cleanBase}/category/${encodeURIComponent(category)}`;
    const kws = Array.isArray(faq.keywords) ? (faq.keywords as string[]) : [];
    const updatedIso = new Date(String(faq.updated_at || Date.now())).toISOString();
    const canonicalPath = `${cleanBase}/p/${encodeURIComponent(String(faq.slug))}`;
    const canonicalUrl = `${origin}${canonicalPath}`;
    const robots = effectiveSite
      ? effectiveSite.faqConfig.seoRobotsIndex
        ? 'index,follow'
        : 'noindex,nofollow'
      : 'index,follow';

    const ctx: FaqPortalDetailContext = {
      pageType: 'detail',
      themeKey,
      releaseNo: '1',
      site: siteView,
      paths,
      seo: {
        title: `${faq.question} - ${siteView.portalTitle}`,
        description: String(faq.summary || String(faq.answer_md || '').slice(0, 155)),
        keywords: kws,
        canonicalUrl,
        robots,
        ogType: 'article',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: String(faq.question),
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: faq.summary ? `${faq.summary}\n\n${faq.answer_md}` : String(faq.answer_md || ''),
                },
              },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: siteView.portalTitle, item: `${origin}${paths.home}` },
              { '@type': 'ListItem', position: 2, name: category, item: `${origin}${categoryUrl}` },
              { '@type': 'ListItem', position: 3, name: String(faq.question), item: canonicalUrl },
            ],
          },
        ],
      },
      customCss: effectiveSite?.faqConfig.customCss || '',
      nowYear: new Date().getFullYear(),
      detail: {
        id: String(faq.id),
        slug: String(faq.slug),
        question: String(faq.question),
        summary: String(faq.summary || ''),
        answerHtml,
        category,
        categoryUrl,
        keywords: kws.map((k) => ({
          keyword: k,
          url: `${cleanBase}/tag/${encodeURIComponent(k)}`,
        })),
        siteName: faqOwnerSite?.name || effectiveSite?.name || '全部站点通用',
        version: Number(faq.version ?? 1),
        pageViews: Number(faq.page_views ?? 0) + (options?.incrementViews !== false ? 1 : 0),
        sourceConversationCount: Array.isArray(faq.source_conversation_ids)
          ? faq.source_conversation_ids.length
          : 0,
        helpfulYes: Number(faq.helpful_yes ?? 0),
        helpfulNo: Number(faq.helpful_no ?? 0),
        updatedAt: updatedIso,
        updatedDate: updatedIso.slice(0, 10),
        toc,
        relatedFaqs: relatedRes.rows.map((r) => this.mapFaqRowToCard(r, siteMap, paths.basePath)),
        prevFaq: prevRow
          ? {
              slug: String(prevRow.slug),
              question: String(prevRow.question),
              url: `${cleanBase}/p/${encodeURIComponent(String(prevRow.slug))}`,
            }
          : null,
        nextFaq: nextRow
          ? {
              slug: String(nextRow.slug),
              question: String(nextRow.question),
              url: `${cleanBase}/p/${encodeURIComponent(String(nextRow.slug))}`,
            }
          : null,
      },
    };

    return {
      kind: 'html',
      status: 200,
      html: this.renderWithFallback(themeKey, ctx),
      noindex: robots.includes('noindex'),
    };
  }

  async renderSitemapXml(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    platform: FullFaqSettings,
  ): Promise<{ status: number; xml: string }> {
    if (!platform.moduleEnabled || !platform.publicPortalEnabled) {
      return { status: 404, xml: '' };
    }
    if (!site && !platform.globalHubEnabled) {
      return { status: 404, xml: '' };
    }
    if (site && (site.status === 'paused' || !site.faqConfig.faqEnabled || !site.faqConfig.portalEnabled || !site.faqConfig.seoRobotsIndex)) {
      return { status: 404, xml: '' };
    }

    const params: unknown[] = [DEFAULT_TENANT_ID];
    const scopeSql = this.buildFaqScopeSql(site, params);
    const res = await this.db.pool.query(
      `SELECT slug, category, updated_at FROM faq_documents
       WHERE tenant_id = $1 AND status = 'published' AND audience = 'public'${scopeSql}
       ORDER BY updated_at DESC`,
      params,
    );

    const origin = this.buildOrigin(reqMeta, site).replace(/\/+$/, '');
    const basePath =
      reqMeta.mode === 'custom_domain'
        ? ''
        : site
          ? `/faq/site/${encodeURIComponent(site.siteKey)}`
          : '/faq';

    const categories = Array.from(new Set(res.rows.map((r) => String(r.category || '常见问题'))));
    const urls = [
      `<url><loc>${escapeHtml(`${origin}${basePath || '/'}`)}</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
      `<url><loc>${escapeHtml(`${origin}${basePath}/list`)}</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`,
      ...categories.map(
        (cat) =>
          `<url><loc>${escapeHtml(`${origin}${basePath}/category/${encodeURIComponent(cat)}`)}</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
      ),
      ...res.rows.map(
        (r) =>
          `<url><loc>${escapeHtml(`${origin}${basePath}/p/${encodeURIComponent(String(r.slug))}`)}</loc><lastmod>${new Date(String(r.updated_at)).toISOString()}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
      ),
    ];

    return {
      status: 200,
      xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`,
    };
  }

  renderRobotsTxt(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    platform: FullFaqSettings,
  ): string {
    const allowed =
      platform.moduleEnabled &&
      platform.publicPortalEnabled &&
      (!site || (site.status === 'active' && site.faqConfig.faqEnabled && site.faqConfig.portalEnabled && site.faqConfig.seoRobotsIndex));

    if (!allowed) {
      return `User-agent: *\nDisallow: /\n`;
    }
    const origin = this.buildOrigin(reqMeta, site).replace(/\/+$/, '');
    return `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`;
  }

  async renderLlmsTxt(
    reqMeta: PortalRequestMeta,
    site: PortalSiteRecord | null,
    platform: FullFaqSettings,
  ): Promise<{ status: number; text: string }> {
    if (
      !platform.moduleEnabled ||
      !platform.publicPortalEnabled ||
      (site && (site.status === 'paused' || !site.faqConfig.faqEnabled || !site.faqConfig.portalEnabled))
    ) {
      return { status: 404, text: '' };
    }
    const params: unknown[] = [DEFAULT_TENANT_ID];
    const scopeSql = this.buildFaqScopeSql(site, params);
    const res = await this.db.pool.query(
      `SELECT slug, question, summary, category FROM faq_documents
       WHERE tenant_id = $1 AND status = 'published' AND audience = 'public'${scopeSql}
       ORDER BY question_hit_count DESC, updated_at DESC
       LIMIT 100`,
      params,
    );
    const origin = this.buildOrigin(reqMeta, site).replace(/\/+$/, '');
    const basePath =
      reqMeta.mode === 'custom_domain'
        ? ''
        : site
          ? `/faq/site/${encodeURIComponent(site.siteKey)}`
          : '/faq';
    const title = site ? site.faqConfig.portalTitle : '猎看Agent客服系统 · 帮助中心';
    const lines = [
      `# ${title}`,
      '',
      `> ${site ? site.faqConfig.portalSubtitle : '官方 FAQ 帮助中心索引'}`,
      '',
      '## FAQ 目录',
      '',
      ...res.rows.map(
        (r) =>
          `- [${r.question}](${origin}${basePath}/p/${encodeURIComponent(String(r.slug))}) (${r.category || '常见问题'}): ${String(r.summary || '').replace(/\n+/g, ' ').slice(0, 160)}`,
      ),
      '',
    ];
    return { status: 200, text: lines.join('\n') };
  }

  /**
   * Builds a live preview data snapshot for CLI `omnidesk faq-portal preview` even when a site's public portal is disabled.
   */
  async buildPreviewSnapshot(siteIdOrKey?: string): Promise<{
    site: PortalSiteRecord | null;
    contexts: {
      home: FaqPortalHomeContext;
      list: FaqPortalListContext;
      detail: FaqPortalDetailContext | null;
      detailsBySlug: Record<string, FaqPortalDetailContext>;
      unavailable: FaqPortalUnavailableContext;
    };
  }> {
    const platform = await this.getPlatformSettings();
    const allSites = await this.loadAllSites(platform);
    const targetSite = siteIdOrKey
      ? allSites.find((s) => s.id === siteIdOrKey || s.siteKey === siteIdOrKey) || null
      : allSites[0] || null;

    const reqMeta: PortalRequestMeta = {
      mode: 'custom_domain',
      host: targetSite?.primaryDomain?.domain || '127.0.0.1:4175',
      protocol: 'http',
      requestPath: '/',
      queryString: '',
    };
    const themeKey = targetSite?.faqConfig.themeKey || platform.defaultThemeKey || 'default';
    const paths = this.buildPaths(reqMeta, targetSite, themeKey, 'PREVIEW');
    const siteView = this.buildSiteView(reqMeta, targetSite);
    const siteMap = new Map(allSites.map((s) => [s.id, s]));

    const params: unknown[] = [DEFAULT_TENANT_ID];
    const scopeSql = this.buildFaqScopeSql(targetSite, params);
    const faqRes = await this.db.pool.query(
      `SELECT * FROM faq_documents
       WHERE tenant_id = $1 AND status = 'published' AND audience = 'public'${scopeSql}
       ORDER BY question_hit_count DESC, updated_at DESC
       LIMIT 40`,
      params,
    );

    const cards = faqRes.rows.map((r) => this.mapFaqRowToCard(r, siteMap, ''));
    const catCount = new Map<string, number>();
    const tagCount = new Map<string, number>();
    for (const c of cards) {
      catCount.set(c.category, (catCount.get(c.category) || 0) + 1);
      for (const k of c.keywords) tagCount.set(k, (tagCount.get(k) || 0) + 1);
    }
    const categories: FaqCategorySummary[] = Array.from(catCount.entries()).map(([name, count]) => ({
      name,
      count,
      url: `/category/${encodeURIComponent(name)}`,
    }));
    const hotKeywords: FaqKeywordTag[] = Array.from(tagCount.entries())
      .slice(0, 10)
      .map(([keyword, count]) => ({
        keyword,
        count,
        url: `/tag/${encodeURIComponent(keyword)}`,
      }));

    const baseCtx = {
      themeKey,
      releaseNo: 'PREVIEW',
      site: siteView,
      paths,
      customCss: sanitizeCustomCss(targetSite?.faqConfig.customCss || ''),
      nowYear: new Date().getFullYear(),
    };

    const home: FaqPortalHomeContext = {
      ...baseCtx,
      pageType: 'home',
      seo: {
        title: siteView.portalTitle,
        description: siteView.portalSubtitle,
        keywords: hotKeywords.map((k) => k.keyword),
        canonicalUrl: `http://${reqMeta.host}/`,
        robots: 'noindex,nofollow',
        ogType: 'website',
        jsonLd: [],
      },
      home: {
        totalFaqs: cards.length,
        totalCategories: categories.length,
        hotKeywords,
        categories,
        featuredFaqs: cards.slice(0, 8),
        recentFaqs: cards.slice(0, 6),
      },
    };

    const list: FaqPortalListContext = {
      ...baseCtx,
      pageType: 'list',
      seo: {
        title: `全部常见问题 - ${siteView.portalTitle}`,
        description: siteView.portalSubtitle,
        keywords: hotKeywords.map((k) => k.keyword),
        canonicalUrl: `http://${reqMeta.host}/list`,
        robots: 'noindex,nofollow',
        ogType: 'website',
        jsonLd: [],
      },
      list: {
        query: '',
        activeCategory: '',
        activeTag: '',
        sort: 'hot',
        sortUrls: { hot: '/list?sort=hot', newest: '/list?sort=newest', helpful: '/list?sort=helpful' },
        total: cards.length,
        categories,
        popularTags: hotKeywords,
        items: cards,
        pagination: {
          page: 1,
          pageSize: 12,
          total: cards.length,
          totalPages: Math.max(1, Math.ceil(cards.length / 12)),
          hasPrev: false,
          hasNext: cards.length > 12,
          prevUrl: null,
          nextUrl: cards.length > 12 ? '/list?page=2' : null,
          pages: [{ number: 1, url: '/list?page=1', active: true }],
        },
      },
    };

    const detailsBySlug: Record<string, FaqPortalDetailContext> = {};
    for (let i = 0; i < Math.min(faqRes.rows.length, 20); i++) {
      const row = faqRes.rows[i];
      const card = cards[i];
      const { html, toc } = renderSafeMarkdownWithToc(String(row.answer_md || ''));
      detailsBySlug[card.slug] = {
        ...baseCtx,
        pageType: 'detail',
        seo: {
          title: `${card.question} - ${siteView.portalTitle}`,
          description: card.summary,
          keywords: card.keywords,
          canonicalUrl: `http://${reqMeta.host}/p/${encodeURIComponent(card.slug)}`,
          robots: 'noindex,nofollow',
          ogType: 'article',
          jsonLd: [],
        },
        detail: {
          id: card.id,
          slug: card.slug,
          question: card.question,
          summary: card.summary,
          answerHtml: html,
          category: card.category,
          categoryUrl: card.categoryUrl,
          keywords: card.keywords.map((k) => ({
            keyword: k,
            url: `/tag/${encodeURIComponent(k)}`,
          })),
          siteName: card.siteName,
          version: card.version,
          pageViews: card.pageViews,
          sourceConversationCount: 0,
          helpfulYes: card.helpfulYes,
          helpfulNo: card.helpfulNo,
          updatedAt: card.updatedAt,
          updatedDate: card.updatedDate,
          toc,
          relatedFaqs: cards.filter((c) => c.slug !== card.slug).slice(0, 4),
          prevFaq: i > 0 ? { slug: cards[i - 1].slug, question: cards[i - 1].question, url: cards[i - 1].url } : null,
          nextFaq: i < cards.length - 1 ? { slug: cards[i + 1].slug, question: cards[i + 1].question, url: cards[i + 1].url } : null,
        },
      };
    }
    const detail: FaqPortalDetailContext | null = cards[0] ? detailsBySlug[cards[0].slug] || null : null;

    const unavailable: FaqPortalUnavailableContext = {
      ...baseCtx,
      pageType: 'unavailable',
      seo: {
        title: `帮助中心暂未开放 - ${siteView.name}`,
        description: '当前帮助中心暂未对外开放',
        keywords: [],
        canonicalUrl: `http://${reqMeta.host}/`,
        robots: 'noindex,nofollow',
        ogType: 'website',
        jsonLd: [],
      },
      unavailable: {
        headline: '帮助中心暂未开放',
        message: '当前站点暂未开启在线 FAQ 帮助中心或正在维护升级中，请返回官网获取支持。',
        homeUrl: siteView.homeUrl,
        homeLabel: siteView.homeUrl ? '返回官网' : '',
      },
    };

    return {
      site: targetSite,
      contexts: { home, list, detail, detailsBySlug, unavailable },
    };
  }
}
