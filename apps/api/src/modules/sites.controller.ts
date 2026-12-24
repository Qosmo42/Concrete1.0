import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { isValidThemeKey } from '@omnidesk/faq-engine';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { AuditService } from '../common/audit.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';
import { DemoSiteService } from './demo-site.service.js';
import {
  normalizeChatMode,
  normalizeMarketingConfig,
} from '../lib/marketing-defaults.js';
import {
  formatDomainRow,
  normalizeAndValidateCustomDomain,
  normalizePlatformFaqSettings,
  normalizeSiteFaqConfig,
  validateRedirectUrl,
  type SiteFaqConfig,
  type SiteFaqDomainInfo,
} from '../lib/faq-portal-config.js';
import {
  normalizeAllowedDomainEntry,
  normalizeAllowedDomainsList,
} from '../lib/site-origin.js';
import {
  formatChatDomainRow,
  normalizePlatformChatSettings,
  normalizeSiteChatPageConfig,
  resolveStandaloneChatUrl,
  validateChatCustomUrl,
  validatePublicBaseUrl,
  type PlatformChatSettings,
  type SiteChatDomainInfo,
  type SiteChatPageConfig,
} from '../lib/chat-page-config.js';

const BIZ_TZ = 'Asia/Shanghai';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveWidgetReleaseInfo(): { exists: boolean; releaseNo: string | null; bytes: number } {
  const cwd = process.cwd();
  const repoRoot = fs.existsSync(path.join(cwd, 'docker-compose.yml'))
    ? cwd
    : fs.existsSync(path.join(cwd, '../../docker-compose.yml'))
      ? path.resolve(cwd, '../..')
      : cwd;
  const relDir = process.env.RELEASES_DIR
    ? path.isAbsolute(process.env.RELEASES_DIR)
      ? process.env.RELEASES_DIR
      : path.resolve(repoRoot, process.env.RELEASES_DIR)
    : path.resolve(repoRoot, 'data/releases');
  const curDir = path.join(relDir, 'widget', 'current');
  const sdkPath = path.join(curDir, 'omnidesk.js');
  if (!fs.existsSync(sdkPath)) {
    return { exists: false, releaseNo: null, bytes: 0 };
  }
  const bytes = fs.statSync(sdkPath).size;
  let releaseNo: string | null = null;
  const metaPath = path.join(curDir, 'release-meta.json');
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { releaseNo?: string };
      releaseNo = meta.releaseNo || null;
    } catch {
      // ignore
    }
  }
  return { exists: true, releaseNo, bytes };
}

const createSiteSchema = z.object({
  name: z.string().min(1).max(100),
  domain: z.string().min(1).max(200),
  themeColor: z.string().default('#0F62FE'),
  kbScope: z.string().default('公开产品与报价库'),
  brandTitle: z.string().optional(),
  welcome: z.string().optional(),
  chatMode: z.enum(['service', 'marketing', 'hybrid']).default('hybrid'),
});

const faqConfigPatchSchema = z.object({
  faqEnabled: z.boolean().optional(),
  portalEnabled: z.boolean().optional(),
  disabledAction: z.enum(['not_found', 'redirect', 'maintenance']).optional(),
  redirectUrl: z.string().max(1000).optional(),
  redirectStatus: z.union([z.literal(301), z.literal(302)]).optional(),
  preservePathOnRedirect: z.boolean().optional(),
  allowDefaultPathAccess: z.boolean().optional(),
  forcePrimaryDomain: z.boolean().optional(),
  includeGlobalFaqs: z.boolean().optional(),
  pageSize: z.number().int().min(6).max(50).optional(),
  portalTitle: z.string().max(100).optional(),
  portalSubtitle: z.string().max(260).optional(),
  logoUrl: z.string().max(500).optional(),
  faviconUrl: z.string().max(500).optional(),
  homeUrl: z.string().max(500).optional(),
  footerText: z.string().max(240).optional(),
  headerLinks: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        url: z.string().min(1).max(500),
        external: z.boolean().optional(),
      }),
    )
    .max(6)
    .optional(),
  seoDescription: z.string().max(260).optional(),
  seoRobotsIndex: z.boolean().optional(),
  embedWidget: z.boolean().optional(),
  themeKey: z.string().min(1).max(48).optional(),
  customCss: z.string().max(20000).optional(),
});

const chatPageConfigPatchSchema = z.object({
  enabled: z.boolean().optional(),
  launchMode: z.enum(['embedded', 'standalone_redirect', 'responsive_hybrid']).optional(),
  openTarget: z.enum(['new_tab', 'popup_window', 'same_tab']).optional(),
  mobileLaunchMode: z.enum(['embedded', 'same_tab', 'new_tab']).optional(),
  showPopoutButtonInWidget: z.boolean().optional(),
  domainMode: z.enum(['platform', 'custom_domain', 'custom_url']).optional(),
  customUrl: z.string().max(800).optional(),
  allowPlatformPathAccess: z.boolean().optional(),
  forcePrimaryDomain: z.boolean().optional(),
  layoutMode: z.enum(['centered_card', 'fullscreen']).optional(),
  pageTitle: z.string().max(100).optional(),
  headerTitle: z.string().max(100).optional(),
  headerColor: z.string().max(20).optional(),
  logoUrl: z.string().max(600).optional(),
  hotlinePhone: z.string().max(40).optional(),
  soundEnabledDefault: z.boolean().optional(),
  showPoweredBy: z.boolean().optional(),
  poweredByText: z.string().max(120).optional(),
  showNoticeBanner: z.boolean().optional(),
  noticeText: z.string().max(600).optional(),
  showStatusTip: z.boolean().optional(),
  statusTipText: z.string().max(200).optional(),
  openingMessage: z.string().max(1000).optional(),
  showQuickPromptsBar: z.boolean().optional(),
  quickPrompts: z.array(z.string().max(60)).max(6).optional(),
  showInlinePhoneBar: z.boolean().optional(),
  inlinePhonePlaceholder: z.string().max(32).optional(),
  inlinePhoneButtonText: z.string().max(16).optional(),
  showSidebar: z.boolean().optional(),
  sidebarSlides: z
    .array(
      z.object({
        id: z.string().max(40).optional(),
        imageUrl: z.string().min(1).max(600),
        caption: z.string().max(120).optional(),
        linkUrl: z.string().max(800).optional(),
      }),
    )
    .max(5)
    .optional(),
  companyIntro: z.string().max(600).optional(),
  wechatQrUrl: z.string().max(600).optional(),
  wechatQrCaption: z.string().max(60).optional(),
  showSidebarHotline: z.boolean().optional(),
  showSidebarFaqs: z.boolean().optional(),
});

const platformChatSettingsSchema = z.object({
  publicBaseUrl: z.string().max(500).optional(),
  cnameTarget: z.string().max(255).optional(),
  defaultFooterText: z.string().max(120).optional(),
});

const updateSiteSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  allowedDomains: z.array(z.string().min(1)).optional(),
  status: z.enum(['active', 'paused']).optional(),
  themeJson: z.record(z.unknown()).optional(),
  proactiveRulesJson: z.array(z.record(z.unknown())).optional(),
  chatMode: z.enum(['service', 'marketing', 'hybrid']).optional(),
  marketingConfigJson: z.record(z.unknown()).optional(),
  faqConfigJson: faqConfigPatchSchema.optional(),
  chatPageConfigJson: chatPageConfigPatchSchema.optional(),
  promptId: z.string().uuid().nullable().optional(),
});

const addFaqDomainSchema = z.object({
  domain: z.string().min(3).max(255),
  isPrimary: z.boolean().optional(),
  protocol: z.enum(['http', 'https']).default('https'),
  dnsRecordType: z.enum(['CNAME', 'A']).default('CNAME'),
});

export interface SiteAssetCounts {
  knowledge: number;
  knowledgeExclusive: number;
  faqs: number;
  faqsExclusive: number;
  faqsPublished: number;
  keywords: number;
  keywordsExclusive: number;
  conversations: number;
  conversationsToday: number;
  aiRate: number | null;
  pendingHandoff: number;
  leads: number;
  leadsNew: number;
  visitors: number;
  procedures: number;
  proceduresExclusive: number;
  connectors: number;
  connectorsExclusive: number;
}

export interface SiteInstallationTelemetry {
  status: 'connected' | 'preview_only' | 'not_installed';
  lastSeenAt: string | null;
  lastOrigin: string | null;
  lastPageUrl: string | null;
  sdkVersion: string | null;
  bootCount: number;
}

function buildInstallationTelemetry(row: Record<string, unknown>): SiteInstallationTelemetry {
  const lastSeenAt = row.widget_last_seen_at
    ? new Date(String(row.widget_last_seen_at)).toISOString()
    : null;
  const lastOrigin = row.widget_last_origin ? String(row.widget_last_origin) : null;
  const lastPageUrl = row.widget_last_page_url ? String(row.widget_last_page_url) : null;
  const sdkVersion = row.widget_sdk_version ? String(row.widget_sdk_version) : null;
  const bootCount = Number(row.widget_boot_count ?? 0);

  let status: SiteInstallationTelemetry['status'] = 'not_installed';
  if (lastSeenAt) {
    const isPreviewOrLocalConsole = Boolean(
      (lastPageUrl &&
        (lastPageUrl.includes('/widget/preview.html') ||
          lastPageUrl.includes('/chat/') ||
          /\/sites(?:[/?#]|$)/.test(lastPageUrl))) &&
        (!lastOrigin || /127\.0\.0\.1|localhost/i.test(lastOrigin)),
    );
    status = isPreviewOrLocalConsole ? 'preview_only' : 'connected';
  }

  return {
    status,
    lastSeenAt,
    lastOrigin,
    lastPageUrl,
    sdkVersion,
    bootCount,
  };
}

function formatSiteRow(
  row: Record<string, unknown>,
  assetCounts?: SiteAssetCounts,
  faqDomains: SiteFaqDomainInfo[] = [],
  defaultThemeKey = 'default',
  promptMeta?: { boundName: string | null; effectiveName: string | null; effectiveSource: string },
  chatDomains: SiteChatDomainInfo[] = [],
  platformChat?: PlatformChatSettings,
) {
  const theme = (row.theme_json || {}) as Record<string, unknown>;
  const domains = Array.isArray(row.allowed_domains) ? (row.allowed_domains as string[]) : [];
  const isDemo = Boolean(row.is_demo) || Boolean(theme.isDemo);
  const chatMode = normalizeChatMode(row.chat_mode);
  const marketingConfig = normalizeMarketingConfig(
    row.marketing_config_json,
    String(row.name || '站点'),
    chatMode,
  );
  const faqConfig: SiteFaqConfig = normalizeSiteFaqConfig(
    row.faq_config_json,
    String(row.name || '站点'),
    domains[0] || '',
    defaultThemeKey,
  );
  const chatPageConfig: SiteChatPageConfig = normalizeSiteChatPageConfig(
    row.chat_page_config_json,
    String(row.name || '站点'),
    chatMode,
    marketingConfig,
    typeof theme.welcome === 'string' ? theme.welcome : undefined,
  );
  const primaryFaqDomain =
    faqDomains.find((d) => d.isPrimary) || faqDomains[0] || null;
  const primaryChatDomain =
    chatDomains.find((d) => d.isPrimary) || chatDomains[0] || null;
  const effPlatformChat = platformChat || normalizePlatformChatSettings({});
  const standaloneChatUrl = resolveStandaloneChatUrl({
    siteKey: String(row.site_key || ''),
    config: chatPageConfig,
    platform: effPlatformChat,
    primaryChatDomain,
    fallbackOrigin: '',
  });

  return {
    id: row.id,
    siteKey: row.site_key,
    name: row.name,
    shortName: String(theme.shortName || String(row.name || '').slice(0, 4)),
    isDemo,
    domain: domains[0] || '',
    allowedDomains: domains,
    hmacSecret: row.hmac_secret_enc,
    status: row.status,
    chatMode,
    promptId: row.prompt_id ? String(row.prompt_id) : null,
    promptName: promptMeta?.boundName || null,
    effectivePromptName: promptMeta?.effectiveName || null,
    effectivePromptSource: promptMeta?.effectiveSource || 'tenant_default',
    marketingConfig,
    faqConfig,
    faqDomains,
    primaryFaqDomain: primaryFaqDomain
      ? {
          id: primaryFaqDomain.id,
          domain: primaryFaqDomain.domain,
          protocol: primaryFaqDomain.protocol,
          verificationStatus: primaryFaqDomain.verificationStatus,
          url: `${primaryFaqDomain.protocol}://${primaryFaqDomain.domain}`,
        }
      : null,
    chatPageConfig,
    chatDomains,
    primaryChatDomain: primaryChatDomain
      ? {
          id: primaryChatDomain.id,
          domain: primaryChatDomain.domain,
          protocol: primaryChatDomain.protocol,
          verificationStatus: primaryChatDomain.verificationStatus,
          url: `${primaryChatDomain.protocol}://${primaryChatDomain.domain}`,
        }
      : null,
    standaloneChatUrl,
    themeColor: String(theme.themeColor || '#0F62FE'),
    position: String(theme.position || 'right'),
    brandTitle: String(theme.brandTitle || `${row.name} AI 助手`),
    welcome: String(theme.welcome || '您好，我是您的专属 AI 客服顾问，请问有什么可以帮您？'),
    quickPrompts: Array.isArray(theme.quickPrompts) ? theme.quickPrompts : [],
    spaTracking: theme.spaTracking !== false,
    hmacEnabled: Boolean(theme.hmacEnabled),
    kbScope: String(theme.kbScope || '公开产品与报价库'),
    hostStyle: String(theme.hostStyle || 'corp'),
    routes: Array.isArray(theme.routes) ? theme.routes : [{ path: '/', title: String(row.name) }],
    proactiveRules: Array.isArray(row.proactive_rules_json) ? row.proactive_rules_json : [],
    installation: buildInstallationTelemetry(row),
    assetCounts: assetCounts || {
      knowledge: 0,
      knowledgeExclusive: 0,
      faqs: 0,
      faqsExclusive: 0,
      faqsPublished: 0,
      keywords: 0,
      keywordsExclusive: 0,
      conversations: 0,
      conversationsToday: 0,
      aiRate: null,
      pendingHandoff: 0,
      leads: 0,
      leadsNew: 0,
      visitors: 0,
      procedures: 0,
      proceduresExclusive: 0,
      connectors: 0,
      connectorsExclusive: 0,
    },
    updatedAt: row.updated_at,
  };
}

@ApiTags('sites')
@Controller('v1/sites')
export class SitesController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly demoSite: DemoSiteService,
    private readonly audit: AuditService,
  ) {}

  private async getPlatformSettings() {
    const res = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    return normalizePlatformFaqSettings(res.rows[0]?.model_policy_json);
  }

  private async getPlatformChatSettings(): Promise<PlatformChatSettings> {
    const res = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    return normalizePlatformChatSettings(res.rows[0]?.model_policy_json);
  }

  private async loadSiteDomains(siteId: string): Promise<SiteFaqDomainInfo[]> {
    const res = await this.db.pool.query(
      `SELECT * FROM site_faq_domains WHERE tenant_id = $1 AND site_id = $2 ORDER BY is_primary DESC, created_at ASC`,
      [DEFAULT_TENANT_ID, siteId],
    );
    return res.rows.map((r) => formatDomainRow(r));
  }

  private async loadSiteChatDomains(siteId: string): Promise<SiteChatDomainInfo[]> {
    const res = await this.db.pool.query(
      `SELECT * FROM site_chat_domains WHERE tenant_id = $1 AND site_id = $2 ORDER BY is_primary DESC, created_at ASC`,
      [DEFAULT_TENANT_ID, siteId],
    );
    return res.rows.map((r) => formatChatDomainRow(r));
  }

  private async invalidateDomainsCache(domains: string[]): Promise<void> {
    if (!domains.length) return;
    await Promise.all(
      domains.map((d) =>
        this.redis.client.del(`faq:domain:${d.toLowerCase()}`).catch(() => {}),
      ),
    );
  }

  private async invalidateChatDomainsCache(domains: string[]): Promise<void> {
    if (!domains.length) return;
    await Promise.all(
      domains.map((d) =>
        this.redis.client.del(`chat:domain:${d.toLowerCase()}`).catch(() => {}),
      ),
    );
  }

  private validateAndMergeChatPageConfig(
    existingRaw: unknown,
    patch: z.infer<typeof chatPageConfigPatchSchema>,
    siteName: string,
    chatMode: 'service' | 'marketing' | 'hybrid',
    marketing: ReturnType<typeof normalizeMarketingConfig>,
    welcome: string | undefined,
    boundChatDomains: SiteChatDomainInfo[],
  ): SiteChatPageConfig {
    const base = normalizeSiteChatPageConfig(existingRaw, siteName, chatMode, marketing, welcome);
    const mergedRaw = {
      ...base,
      ...patch,
    };
    const normalized = normalizeSiteChatPageConfig(mergedRaw, siteName, chatMode, marketing, welcome);
    if (normalized.customUrl) {
      normalized.customUrl = validateChatCustomUrl(
        normalized.customUrl,
        boundChatDomains.map((d) => d.domain),
      );
    }
    if (normalized.domainMode === 'custom_url' && !normalized.customUrl) {
      throw new BadRequestException('当独立页域名模式为「自定义外部 URL」时，必须填写合法的跳转地址');
    }
    return normalized;
  }

  private validateAndMergeFaqConfig(
    existingRaw: unknown,
    patch: z.infer<typeof faqConfigPatchSchema>,
    siteName: string,
    primarySiteDomain: string,
    boundDomains: SiteFaqDomainInfo[],
    defaultThemeKey: string,
  ): SiteFaqConfig {
    if (patch.themeKey !== undefined && !isValidThemeKey(patch.themeKey.trim().toLowerCase())) {
      throw new BadRequestException(
        `主题标识格式无效（仅支持小写字母、数字与短横线，长度 1-48）：${patch.themeKey}`,
      );
    }

    const base = normalizeSiteFaqConfig(existingRaw, siteName, primarySiteDomain, defaultThemeKey);
    const mergedRaw = {
      ...base,
      ...patch,
      themeKey: patch.themeKey !== undefined ? patch.themeKey.trim().toLowerCase() : base.themeKey,
    };
    const normalized = normalizeSiteFaqConfig(mergedRaw, siteName, primarySiteDomain, defaultThemeKey);

    if (normalized.redirectUrl) {
      normalized.redirectUrl = validateRedirectUrl(
        normalized.redirectUrl,
        boundDomains.map((d) => d.domain),
      );
    }
    if (normalized.disabledAction === 'redirect' && !normalized.redirectUrl) {
      throw new BadRequestException('当关闭行为设为「跳转外部域名」时，必须填写合法的跳转目标 URL');
    }
    return normalized;
  }

  @RequireScopes('read')
  @Get('platform-chat-settings')
  async getPlatformChatConfig() {
    const settings = await this.getPlatformChatSettings();
    return { settings };
  }

  @RequireScopes('ops:write')
  @Patch('platform-chat-settings')
  async updatePlatformChatConfig(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = platformChatSettingsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const curRes = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    const root = (
      curRes.rows[0]?.model_policy_json && typeof curRes.rows[0].model_policy_json === 'object'
        ? curRes.rows[0].model_policy_json
        : {}
    ) as Record<string, unknown>;
    const prev = normalizePlatformChatSettings(root);

    const nextPublicBaseUrl =
      parsed.data.publicBaseUrl !== undefined
        ? validatePublicBaseUrl(parsed.data.publicBaseUrl)
        : prev.publicBaseUrl;
    const nextCnameTarget =
      parsed.data.cnameTarget !== undefined
        ? parsed.data.cnameTarget.trim().toLowerCase().replace(/^https?:\/\//i, '').split('/')[0]
        : prev.cnameTarget;
    const nextFooter =
      parsed.data.defaultFooterText !== undefined
        ? parsed.data.defaultFooterText.trim().slice(0, 120)
        : prev.defaultFooterText;

    const nextPolicy = {
      ...root,
      chatDomain: {
        publicBaseUrl: nextPublicBaseUrl,
        cnameTarget: nextCnameTarget,
        defaultFooterText: nextFooter || '猎看Agent客服提供智能咨询支持',
      },
    };
    await this.db.pool.query(
      `UPDATE tenants SET model_policy_json = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextPolicy), DEFAULT_TENANT_ID],
    );

    const settings = normalizePlatformChatSettings(nextPolicy);
    await this.audit.log({
      actor: req.actor,
      action: 'platform.chat_settings.update',
      resourceType: 'tenant',
      resourceId: DEFAULT_TENANT_ID,
      summary: `更新平台 Agent 客服独立域名设置 (${settings.publicBaseUrl || '默认跟随系统域名'})`,
    });
    return { settings };
  }

  @RequireScopes('read')
  @Get()
  async listSites() {
    const AI_OWNED_EXPR = `(status = 'ai_active' OR (status = 'resolved' AND (resolved_by IS NULL OR resolved_by = 'ai')))`;
    const [
      sitesRes,
      kbRows,
      faqRows,
      kwRows,
      convRows,
      procRows,
      connRows,
      leadRows,
      visitorRows,
      domainRows,
      chatDomainRows,
      promptRows,
      platform,
      platformChat,
    ] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM sites WHERE tenant_id = $1 ORDER BY is_demo ASC, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_ids FROM knowledge_sources WHERE tenant_id = $1`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_id, status FROM faq_documents WHERE tenant_id = $1 AND status != 'archived'`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_id FROM business_keywords WHERE tenant_id = $1 AND enabled = TRUE`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_id,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE (created_at AT TIME ZONE '${BIZ_TZ}')::date = (NOW() AT TIME ZONE '${BIZ_TZ}')::date)::int AS today_total,
                COUNT(*) FILTER (WHERE ${AI_OWNED_EXPR})::int AS ai_owned,
                COUNT(*) FILTER (WHERE status = 'handoff_pending')::int AS pending
         FROM conversations
         WHERE tenant_id = $1
         GROUP BY site_id`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_ids FROM procedures WHERE tenant_id = $1 AND enabled = TRUE`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_ids FROM connectors WHERE tenant_id = $1 AND enabled = TRUE`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_id,
                COUNT(*) FILTER (WHERE status != 'invalid')::int AS valid_total,
                COUNT(*) FILTER (WHERE status = 'new')::int AS new_total
         FROM leads
         WHERE tenant_id = $1
         GROUP BY site_id`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_id, COUNT(*)::int AS total
         FROM visitors
         WHERE tenant_id = $1
         GROUP BY site_id`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT * FROM site_faq_domains WHERE tenant_id = $1 ORDER BY is_primary DESC, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT * FROM site_chat_domains WHERE tenant_id = $1 ORDER BY is_primary DESC, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT id, name, site_ids, is_default, enabled FROM agent_prompts WHERE tenant_id = $1`,
        [DEFAULT_TENANT_ID],
      ),
      this.getPlatformSettings(),
      this.getPlatformChatSettings(),
    ]);

    const promptById = new Map(promptRows.rows.map((p) => [String(p.id), p]));
    const enabledPrompts = promptRows.rows.filter((p) => Boolean(p.enabled));
    const defaultPrompt =
      enabledPrompts.find((p) => Boolean(p.is_default)) ||
      enabledPrompts.find((p) => !Array.isArray(p.site_ids) || p.site_ids.length === 0) ||
      null;

    const domainsBySite = new Map<string, SiteFaqDomainInfo[]>();
    for (const row of domainRows.rows) {
      const info = formatDomainRow(row);
      const list = domainsBySite.get(info.siteId) || [];
      list.push(info);
      domainsBySite.set(info.siteId, list);
    }

    const chatDomainsBySite = new Map<string, SiteChatDomainInfo[]>();
    for (const row of chatDomainRows.rows) {
      const info = formatChatDomainRow(row);
      const list = chatDomainsBySite.get(info.siteId) || [];
      list.push(info);
      chatDomainsBySite.set(info.siteId, list);
    }

    const convMap = new Map(
      convRows.rows.map((r) => [
        String(r.site_id),
        {
          total: Number(r.total ?? 0),
          today: Number(r.today_total ?? 0),
          aiOwned: Number(r.ai_owned ?? 0),
          pending: Number(r.pending ?? 0),
        },
      ]),
    );
    const leadMap = new Map(
      leadRows.rows.map((r) => [
        String(r.site_id),
        { valid: Number(r.valid_total ?? 0), newCount: Number(r.new_total ?? 0) },
      ]),
    );
    const visitorMap = new Map(
      visitorRows.rows.map((r) => [String(r.site_id), Number(r.total ?? 0)]),
    );

    const countArrayScoped = (rows: Array<{ site_ids?: unknown }>, siteId: string) => {
      let exclusive = 0;
      let effective = 0;
      for (const r of rows) {
        const ids = Array.isArray(r.site_ids) ? (r.site_ids as string[]) : [];
        if (ids.length === 0) {
          effective += 1;
        } else if (ids.includes(siteId)) {
          exclusive += 1;
          effective += 1;
        }
      }
      return { exclusive, effective };
    };

    const countNullableScoped = (rows: Array<{ site_id?: unknown; status?: unknown }>, siteId: string) => {
      let exclusive = 0;
      let effective = 0;
      let published = 0;
      for (const r of rows) {
        const inScope = !r.site_id || String(r.site_id) === siteId;
        if (!inScope) continue;
        effective += 1;
        if (r.site_id && String(r.site_id) === siteId) {
          exclusive += 1;
        }
        if (r.status === 'published') {
          published += 1;
        }
      }
      return { exclusive, effective, published };
    };

    return {
      items: sitesRes.rows.map((row) => {
        const sid = String(row.id);
        const kb = countArrayScoped(kbRows.rows, sid);
        const faqs = countNullableScoped(faqRows.rows, sid);
        const kws = countNullableScoped(kwRows.rows, sid);
        const procs = countArrayScoped(procRows.rows, sid);
        const conns = countArrayScoped(connRows.rows, sid);
        const conv = convMap.get(sid) || { total: 0, today: 0, aiOwned: 0, pending: 0 };
        const leads = leadMap.get(sid) || { valid: 0, newCount: 0 };
        const aiRate = conv.total > 0 ? Number(((conv.aiOwned / conv.total) * 100).toFixed(1)) : null;

        const boundPrompt = row.prompt_id ? promptById.get(String(row.prompt_id)) : null;
        const scopedPrompt = enabledPrompts.find(
          (p) => Array.isArray(p.site_ids) && (p.site_ids as string[]).includes(sid),
        );
        const promptMeta =
          boundPrompt && Boolean(boundPrompt.enabled)
            ? {
                boundName: String(boundPrompt.name),
                effectiveName: String(boundPrompt.name),
                effectiveSource: 'site_bound',
              }
            : scopedPrompt
              ? {
                  boundName: boundPrompt ? String(boundPrompt.name) : null,
                  effectiveName: String(scopedPrompt.name),
                  effectiveSource: 'site_scoped',
                }
              : defaultPrompt
                ? {
                    boundName: boundPrompt ? String(boundPrompt.name) : null,
                    effectiveName: String(defaultPrompt.name),
                    effectiveSource: 'tenant_default',
                  }
                : {
                    boundName: null,
                    effectiveName: null,
                    effectiveSource: 'none',
                  };

        return formatSiteRow(
          row,
          {
            knowledge: kb.effective,
            knowledgeExclusive: kb.exclusive,
            faqs: faqs.effective,
            faqsExclusive: faqs.exclusive,
            faqsPublished: faqs.published,
            keywords: kws.effective,
            keywordsExclusive: kws.exclusive,
            conversations: conv.total,
            conversationsToday: conv.today,
            aiRate,
            pendingHandoff: conv.pending,
            leads: leads.valid,
            leadsNew: leads.newCount,
            visitors: visitorMap.get(sid) || 0,
            procedures: procs.effective,
            proceduresExclusive: procs.exclusive,
            connectors: conns.effective,
            connectorsExclusive: conns.exclusive,
          },
          domainsBySite.get(sid) || [],
          platform.defaultThemeKey,
          promptMeta,
          chatDomainsBySite.get(sid) || [],
          platformChat,
        );
      }),
    };
  }

  @RequireScopes('read')
  @Get(':id/diagnostics')
  async getSiteDiagnostics(@Param('id') id: string) {
    if (!UUID_RE.test(id)) {
      throw new BadRequestException('Invalid site id format');
    }
    const [siteRes, domains, chatDomains, kbRes, faqRes, routeRes, providerRes, convRes, promptRes] = await Promise.all([
      this.db.pool.query(`SELECT * FROM sites WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.loadSiteDomains(id),
      this.loadSiteChatDomains(id),
      this.db.pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE sync_status = 'synced')::int AS synced
         FROM knowledge_sources
         WHERE tenant_id = $1 AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`,
        [DEFAULT_TENANT_ID, id],
      ),
      this.db.pool.query(
        `SELECT COUNT(*) FILTER (WHERE status = 'published')::int AS published
         FROM faq_documents
         WHERE tenant_id = $1 AND (site_id = $2 OR site_id IS NULL)`,
        [DEFAULT_TENANT_ID, id],
      ),
      this.db.pool.query(
        `SELECT scene, primary_provider_id, primary_model, enabled
         FROM ai_scene_routes
         WHERE tenant_id = $1 AND (site_id = $2 OR site_id IS NULL) AND scene = 'chat_reply'
         ORDER BY site_id NULLS LAST
         LIMIT 1`,
        [DEFAULT_TENANT_ID, id],
      ),
      this.db.pool.query(
        `SELECT COUNT(*) FILTER (WHERE enabled = TRUE)::int AS enabled_cnt,
                COUNT(*) FILTER (WHERE enabled = TRUE AND health_status = 'healthy')::int AS healthy_cnt
         FROM ai_providers
         WHERE tenant_id = $1`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT COUNT(*)::int AS total FROM conversations WHERE tenant_id = $1 AND site_id = $2`,
        [DEFAULT_TENANT_ID, id],
      ),
      this.db.pool.query(
        `SELECT id, name, site_ids, is_default, enabled
         FROM agent_prompts
         WHERE tenant_id = $1 AND enabled = TRUE
         ORDER BY is_default DESC, updated_at DESC`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found');

    const theme = (site.theme_json || {}) as Record<string, unknown>;
    const allowedDomains = normalizeAllowedDomainsList(
      Array.isArray(site.allowed_domains) ? (site.allowed_domains as string[]) : [],
    );
    const installation = buildInstallationTelemetry(site);
    const widgetInfo = resolveWidgetReleaseInfo();
    const kbTotal = Number(kbRes.rows[0]?.total ?? 0);
    const kbSynced = Number(kbRes.rows[0]?.synced ?? 0);
    const faqPublished = Number(faqRes.rows[0]?.published ?? 0);
    const chatRoute = routeRes.rows[0];
    const llmConfigured = Boolean(
      chatRoute?.enabled && chatRoute?.primary_provider_id && chatRoute?.primary_model,
    );
    const providersEnabled = Number(providerRes.rows[0]?.enabled_cnt ?? 0);
    const convTotal = Number(convRes.rows[0]?.total ?? 0);

    const hasProdDomain = allowedDomains.some(
      (d) => d !== '*' && !/^127\.0\.0\.1|^localhost/i.test(d),
    );
    const hasWildcardAll = allowedDomains.includes('*');

    const enabledPromptsList = promptRes.rows;
    const boundActivePrompt = site.prompt_id
      ? enabledPromptsList.find((p) => String(p.id) === String(site.prompt_id))
      : null;
    const fallbackActivePrompt =
      boundActivePrompt ||
      enabledPromptsList.find(
        (p) => Array.isArray(p.site_ids) && (p.site_ids as string[]).includes(id),
      ) ||
      enabledPromptsList.find((p) => Boolean(p.is_default)) ||
      enabledPromptsList.find((p) => !Array.isArray(p.site_ids) || p.site_ids.length === 0) ||
      null;

    const checks: Array<{
      key: string;
      label: string;
      status: 'pass' | 'warn' | 'fail';
      detail: string;
      actionTab?: 'embed' | 'chatpage' | 'strategy' | 'theme' | 'triggers' | 'faq';
      actionPath?: string;
      actionLabel?: string;
    }> = [
      {
        key: 'site_status',
        label: '站点服务状态',
        status: site.status === 'active' ? 'pass' : 'warn',
        detail:
          site.status === 'active'
            ? '站点处于在线接待状态，挂件脚本与对话接口均正常开放'
            : '站点当前已暂停，嵌入脚本会自动隐藏气泡且接口拒收新对话',
      },
      {
        key: 'widget_bundle',
        label: '挂件 SDK 发布包',
        status: widgetInfo.exists ? 'pass' : 'fail',
        detail: widgetInfo.exists
          ? `生产挂件 /widget/omnidesk.js 就绪（${widgetInfo.releaseNo || 'current'} · ${(
              widgetInfo.bytes / 1024
            ).toFixed(1)} KB）`
          : '未检测到 /widget/omnidesk.js 发布文件，请先构建并发布 Widget 包',
      },
      {
        key: 'domain_allowlist',
        label: '来源域名白名单防护',
        status:
          allowedDomains.length === 0 || hasWildcardAll
            ? 'warn'
            : hasProdDomain
              ? 'pass'
              : 'warn',
        detail:
          allowedDomains.length === 0
            ? '当前白名单为空（开放模式），任何网站均可引用您的 Site Key，建议配置正式域名'
            : hasWildcardAll
              ? '白名单包含通配符 *（全域名放行），上线生产前建议收口为具体业务域名'
              : hasProdDomain
                ? `已启用严格 Origin 校验，放行 ${allowedDomains.length} 个域名规则（${allowedDomains.slice(0, 3).join(', ')}）`
                : `仅配置了本地调试域名（${allowedDomains.join(', ')}），部署到正式官网前请添加业务域名`,
        actionTab: 'theme',
        actionLabel: '配置白名单',
      },
      {
        key: 'installation_telemetry',
        label: '页面接入信号探测',
        status:
          installation.status === 'connected'
            ? 'pass'
            : installation.status === 'preview_only'
              ? 'warn'
              : 'warn',
        detail:
          installation.status === 'connected'
            ? `已检测到真实站点加载（来源 ${installation.lastOrigin || '未知'} · 累计加载 ${installation.bootCount} 次）`
            : installation.status === 'preview_only'
              ? `仅在预览页验证过加载（累计 ${installation.bootCount} 次），尚未检测到客户官网嵌入信号`
              : '尚未收到挂件加载信号，请将嵌入代码粘贴至网站 HTML 或先打开预览页验证',
      },
      {
        key: 'knowledge_readiness',
        label: '知识库与 FAQ 弹药就绪',
        status: kbSynced > 0 || faqPublished > 0 ? 'pass' : 'warn',
        detail:
          kbSynced > 0 || faqPublished > 0
            ? `生效知识源 ${kbTotal} 份（已同步 ${kbSynced} 份），公开 FAQ ${faqPublished} 篇`
            : '当前站点尚无可用知识源与已发布 FAQ，AI 仅能进行通用留电承接',
        actionPath: '/knowledge',
        actionLabel: '前往知识管理',
      },
      {
        key: 'ai_engine_route',
        label: 'AI 对话模型路由',
        status: llmConfigured || providersEnabled > 0 ? 'pass' : 'warn',
        detail: llmConfigured
          ? `对话主路由已绑定模型 ${String(chatRoute.primary_model)}（启用供应商 ${providersEnabled} 个）`
          : providersEnabled > 0
            ? `已启用 ${providersEnabled} 个 AI 供应商，运行时将自动兜底调用可用对话模型（建议在模型配置确认主路由）`
            : '未绑定外部大模型供应商，当前运行在零成本「中文分词检索 + 确定性规则引擎」兜底模式',
        actionPath: '/ai-providers',
        actionLabel: '配置大模型',
      },
      {
        key: 'standalone_chat_page',
        label: '独立 AI 对话页配置',
        status:
          normalizeSiteChatPageConfig(site.chat_page_config_json, String(site.name)).enabled
            ? 'pass'
            : 'warn',
        detail: (() => {
          const cp = normalizeSiteChatPageConfig(site.chat_page_config_json, String(site.name));
          if (!cp.enabled) return '当前未开启独立对话页，访客仅可通过页内悬浮窗咨询';
          const modeLabel =
            cp.launchMode === 'standalone_redirect'
              ? '官网点击自动跳转独立对话页'
              : cp.launchMode === 'responsive_hybrid'
                ? 'PC 独立页 / 移动端自适应分流'
                : '页内悬浮窗为主（支持直链/新窗放大）';
          const domainNote =
            chatDomains.length > 0 ? ` · 已绑独立域 ${chatDomains[0].domain}` : '';
          return `独立对话页已就绪（${modeLabel}${domainNote}）`;
        })(),
        actionTab: 'chatpage',
        actionLabel: '配置独立页',
      },
      {
        key: 'agent_prompt_binding',
        label: 'Agent 提示词与留电引导配置',
        status: fallbackActivePrompt ? 'pass' : 'warn',
        detail: boundActivePrompt
          ? `已绑定专属提示词「${String(boundActivePrompt.name)}」，对话将融合知识库、人设与留电引导策略`
          : fallbackActivePrompt
            ? `当前生效提示词「${String(fallbackActivePrompt.name)}」（继承默认），可在「提示词管理」精调与实时试跑`
            : '当前没有启用中的提示词模板，建议前往「提示词管理」启用或新建模板',
        actionPath: '/prompts',
        actionLabel: '提示词管理',
      },
    ];

    const passed = checks.filter((c) => c.status === 'pass').length;
    const readinessPct = Math.round((passed / checks.length) * 100);

    return {
      siteId: String(site.id),
      siteKey: String(site.site_key),
      status: String(site.status),
      hmacEnabled: Boolean(theme.hmacEnabled),
      hasVerifiedFaqDomain: domains.some((d) => d.verificationStatus === 'verified'),
      conversationsTotal: convTotal,
      widgetReleaseNo: widgetInfo.releaseNo,
      installation,
      readinessPct,
      checks,
      checkedAt: new Date().toISOString(),
    };
  }

  @RequireScopes('ops:write')
  @Post('demo/init')
  async initDemo(@Req() req: AuthenticatedRequest) {
    return this.demoSite.initDemoSite(req.actor);
  }

  @RequireScopes('ops:write')
  @Delete('demo')
  async clearDemo(@Req() req: AuthenticatedRequest) {
    return this.demoSite.clearDemoSite(req.actor);
  }

  @RequireScopes('ops:write')
  @Post()
  async createSite(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createSiteSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const { name, domain, themeColor, kbScope, brandTitle, welcome, chatMode } = parsed.data;
    const cleanDomain = normalizeAllowedDomainEntry(domain);
    if (!cleanDomain) {
      throw new BadRequestException('请输入有效的主域名，例如 www.example.com');
    }
    const allowedDomains = normalizeAllowedDomainsList([cleanDomain, '127.0.0.1:8788']);
    const platform = await this.getPlatformSettings();
    const platformChat = await this.getPlatformChatSettings();
    const siteKey = `sk_live_${crypto.randomBytes(4).toString('hex')}`;
    const hmacSecret = `whsec_${crypto.randomBytes(12).toString('hex')}`;
    const marketingConfig = normalizeMarketingConfig({}, name, chatMode);
    const faqConfig = normalizeSiteFaqConfig({}, name, cleanDomain, platform.defaultThemeKey);
    const welcomeText = welcome || `您好，欢迎访问${name}，请问有什么可以帮您？`;
    const chatPageConfig = normalizeSiteChatPageConfig({}, name, chatMode, marketingConfig, welcomeText);
    const themeJson = {
      shortName: name.slice(0, 4),
      themeColor,
      position: 'right',
      brandTitle: brandTitle || `${name} AI 顾问`,
      welcome: welcomeText,
      quickPrompts: ['产品核心能力介绍', '如何快速接入？', '预约专家免费沟通'],
      spaTracking: true,
      hmacEnabled: false,
      kbScope,
      hostStyle: 'corp',
      routes: [
        { path: '/', title: `${name} · 首页` },
        { path: '/pricing', title: `${name} · 方案与报价` },
      ],
    };

    const res = await this.db.pool.query(
      `INSERT INTO sites (
         tenant_id, site_key, name, allowed_domains, hmac_secret_enc,
         theme_json, proactive_rules_json, chat_mode, marketing_config_json, faq_config_json, chat_page_config_json, status, is_demo
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, '[]'::jsonb, $7, $8::jsonb, $9::jsonb, $10::jsonb, 'active', FALSE)
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        siteKey,
        name,
        allowedDomains,
        hmacSecret,
        JSON.stringify(themeJson),
        chatMode,
        JSON.stringify(marketingConfig),
        JSON.stringify(faqConfig),
        JSON.stringify(chatPageConfig),
      ],
    );
    await this.audit.log({
      actor: req.actor,
      action: 'sites.create',
      resourceType: 'site',
      resourceId: String(res.rows[0].id),
      summary: `新增接入站点「${name}」(${domain})`,
    });
    return { item: formatSiteRow(res.rows[0], undefined, [], platform.defaultThemeKey, undefined, [], platformChat) };
  }

  @RequireScopes('ops:write')
  @Patch(':id')
  async updateSite(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateSiteSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const [existing, boundDomains, boundChatDomains, platform, platformChat] = await Promise.all([
      this.db.pool.query(`SELECT * FROM sites WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.loadSiteDomains(id),
      this.loadSiteChatDomains(id),
      this.getPlatformSettings(),
      this.getPlatformChatSettings(),
    ]);
    if (!existing.rows[0]) {
      throw new NotFoundException('Site not found');
    }

    const cur = existing.rows[0];
    const nextTheme = {
      ...(cur.theme_json || {}),
      ...(parsed.data.themeJson || {}),
    };
    const nextName = parsed.data.name ? parsed.data.name.trim() : cur.name;
    const nextDomains =
      parsed.data.allowedDomains !== undefined
        ? normalizeAllowedDomainsList(parsed.data.allowedDomains)
        : cur.allowed_domains;
    const nextStatus = parsed.data.status ?? cur.status;
    const nextProactive = parsed.data.proactiveRulesJson ?? cur.proactive_rules_json;
    const nextChatMode = normalizeChatMode(parsed.data.chatMode ?? cur.chat_mode);
    const mergedMarketing = parsed.data.marketingConfigJson
      ? normalizeMarketingConfig(
          { ...(cur.marketing_config_json || {}), ...parsed.data.marketingConfigJson },
          String(nextName),
          nextChatMode,
        )
      : normalizeMarketingConfig(cur.marketing_config_json, String(nextName), nextChatMode);
    const mergedFaqConfig = parsed.data.faqConfigJson
      ? this.validateAndMergeFaqConfig(
          cur.faq_config_json,
          parsed.data.faqConfigJson,
          String(nextName),
          Array.isArray(nextDomains) ? String(nextDomains[0] || '') : '',
          boundDomains,
          platform.defaultThemeKey,
        )
      : normalizeSiteFaqConfig(
          cur.faq_config_json,
          String(nextName),
          Array.isArray(nextDomains) ? String(nextDomains[0] || '') : '',
          platform.defaultThemeKey,
        );

    const mergedChatPageConfig = parsed.data.chatPageConfigJson
      ? this.validateAndMergeChatPageConfig(
          cur.chat_page_config_json,
          parsed.data.chatPageConfigJson,
          String(nextName),
          nextChatMode,
          mergedMarketing,
          typeof nextTheme.welcome === 'string' ? nextTheme.welcome : undefined,
          boundChatDomains,
        )
      : normalizeSiteChatPageConfig(
          cur.chat_page_config_json,
          String(nextName),
          nextChatMode,
          mergedMarketing,
          typeof nextTheme.welcome === 'string' ? nextTheme.welcome : undefined,
        );

    let nextPromptId =
      parsed.data.promptId !== undefined ? parsed.data.promptId : cur.prompt_id ?? null;
    let updatedPromptName: string | null = null;
    if (nextPromptId) {
      const pCheck = await this.db.pool.query(
        `SELECT id, name FROM agent_prompts WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [nextPromptId, DEFAULT_TENANT_ID],
      );
      if (!pCheck.rows[0]) {
        if (parsed.data.promptId !== undefined) {
          throw new BadRequestException('指定的提示词模板不存在或已被删除');
        }
        nextPromptId = null;
      } else {
        updatedPromptName = String(pCheck.rows[0].name);
      }
    }

    const updated = await this.db.pool.query(
      `UPDATE sites
       SET name = $1, allowed_domains = $2, status = $3, theme_json = $4::jsonb,
           proactive_rules_json = $5::jsonb, chat_mode = $6, marketing_config_json = $7::jsonb,
           faq_config_json = $8::jsonb, chat_page_config_json = $9::jsonb, prompt_id = $10, updated_at = NOW()
       WHERE id = $11 AND tenant_id = $12
       RETURNING *`,
      [
        nextName,
        nextDomains,
        nextStatus,
        JSON.stringify(nextTheme),
        JSON.stringify(nextProactive),
        nextChatMode,
        JSON.stringify(mergedMarketing),
        JSON.stringify(mergedFaqConfig),
        JSON.stringify(mergedChatPageConfig),
        nextPromptId,
        id,
        DEFAULT_TENANT_ID,
      ],
    );
    await Promise.all([
      this.invalidateDomainsCache(boundDomains.map((d) => d.domain)),
      this.invalidateChatDomainsCache(boundChatDomains.map((d) => d.domain)),
    ]);

    await this.audit.log({
      actor: req.actor,
      action: 'sites.update',
      resourceType: 'site',
      resourceId: id,
      summary: `更新站点「${nextName}」配置`,
    });
    return {
      item: formatSiteRow(
        updated.rows[0],
        undefined,
        boundDomains,
        platform.defaultThemeKey,
        updatedPromptName
          ? {
              boundName: updatedPromptName,
              effectiveName: updatedPromptName,
              effectiveSource: 'site_bound',
            }
          : undefined,
        boundChatDomains,
        platformChat,
      ),
    };
  }

  // ---- Site FAQ Config & Custom Domains ----

  @RequireScopes('read')
  @Get(':id/faq-config')
  async getSiteFaqConfig(@Param('id') id: string) {
    const [siteRes, domains, platform] = await Promise.all([
      this.db.pool.query(`SELECT id, site_key, name, allowed_domains, faq_config_json FROM sites WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.loadSiteDomains(id),
      this.getPlatformSettings(),
    ]);
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found');
    const allowed = Array.isArray(site.allowed_domains) ? (site.allowed_domains as string[]) : [];
    return {
      siteId: String(site.id),
      siteKey: String(site.site_key),
      siteName: String(site.name),
      cnameTarget: platform.cnameTarget,
      faqConfig: normalizeSiteFaqConfig(
        site.faq_config_json,
        String(site.name),
        allowed[0] || '',
        platform.defaultThemeKey,
      ),
      domains,
    };
  }

  @RequireScopes('ops:write')
  @Patch(':id/faq-config')
  async updateSiteFaqConfig(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = faqConfigPatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const [siteRes, domains, platform] = await Promise.all([
      this.db.pool.query(`SELECT * FROM sites WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.loadSiteDomains(id),
      this.getPlatformSettings(),
    ]);
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found');
    const allowed = Array.isArray(site.allowed_domains) ? (site.allowed_domains as string[]) : [];
    const nextConfig = this.validateAndMergeFaqConfig(
      site.faq_config_json,
      parsed.data,
      String(site.name),
      allowed[0] || '',
      domains,
      platform.defaultThemeKey,
    );

    const updated = await this.db.pool.query(
      `UPDATE sites SET faq_config_json = $1::jsonb, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING *`,
      [JSON.stringify(nextConfig), id, DEFAULT_TENANT_ID],
    );
    await this.invalidateDomainsCache(domains.map((d) => d.domain));

    await this.audit.log({
      actor: req.actor,
      action: 'sites.faq_config.update',
      resourceType: 'site',
      resourceId: id,
      summary: `更新站点「${site.name}」FAQ 前台与主题配置（portal=${nextConfig.portalEnabled ? '开' : '关'}, theme=${nextConfig.themeKey}）`,
    });

    return {
      siteId: id,
      faqConfig: nextConfig,
      domains,
      item: formatSiteRow(updated.rows[0], undefined, domains, platform.defaultThemeKey),
    };
  }

  @RequireScopes('read')
  @Get(':id/faq-domains')
  async listFaqDomains(@Param('id') id: string) {
    const [siteRes, domains, platform] = await Promise.all([
      this.db.pool.query(`SELECT id, name FROM sites WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.loadSiteDomains(id),
      this.getPlatformSettings(),
    ]);
    if (!siteRes.rows[0]) throw new NotFoundException('Site not found');
    return {
      siteId: id,
      cnameTarget: platform.cnameTarget,
      items: domains,
    };
  }

  @RequireScopes('ops:write')
  @Post(':id/faq-domains')
  async addFaqDomain(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = addFaqDomainSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const siteRes = await this.db.pool.query(
      `SELECT id, name, faq_config_json FROM sites WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found');

    const normalizedDomain = normalizeAndValidateCustomDomain(parsed.data.domain);

    // Ensure redirectUrl of this site doesn't loop to the newly added domain
    const siteFaqCfg = (site.faq_config_json || {}) as Record<string, unknown>;
    if (typeof siteFaqCfg.redirectUrl === 'string' && siteFaqCfg.redirectUrl.trim()) {
      validateRedirectUrl(siteFaqCfg.redirectUrl, [normalizedDomain]);
    }

    const dup = await this.db.pool.query(
      `SELECT d.id, d.site_id, s.name AS site_name, 'FAQ' AS kind
       FROM site_faq_domains d
       JOIN sites s ON s.id = d.site_id
       WHERE d.domain = $1
       UNION ALL
       SELECT cd.id, cd.site_id, s.name AS site_name, '独立客服' AS kind
       FROM site_chat_domains cd
       JOIN sites s ON s.id = cd.site_id
       WHERE cd.domain = $1
       LIMIT 1`,
      [normalizedDomain],
    );
    if (dup.rows[0]) {
      throw new BadRequestException(
        `域名 ${normalizedDomain} 已被站点「${dup.rows[0].site_name}」绑定为${dup.rows[0].kind}域名，请勿重复绑定`,
      );
    }

    const existingDomains = await this.loadSiteDomains(id);
    const shouldBePrimary =
      parsed.data.isPrimary === true || existingDomains.length === 0;

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      if (shouldBePrimary) {
        await client.query(
          `UPDATE site_faq_domains SET is_primary = FALSE, updated_at = NOW() WHERE site_id = $1`,
          [id],
        );
      }
      const ins = await client.query(
        `INSERT INTO site_faq_domains (
           tenant_id, site_id, domain, is_primary, protocol, dns_record_type, verification_status
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          id,
          normalizedDomain,
          shouldBePrimary,
          parsed.data.protocol,
          parsed.data.dnsRecordType,
        ],
      );
      await client.query('COMMIT');
      await this.invalidateDomainsCache([normalizedDomain]);

      await this.audit.log({
        actor: req.actor,
        action: 'sites.faq_domain.add',
        resourceType: 'site_faq_domain',
        resourceId: String(ins.rows[0].id),
        summary: `为站点「${site.name}」绑定独立 FAQ 域名 ${normalizedDomain}`,
      });
      return { item: formatDomainRow(ins.rows[0]) };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Post(':id/faq-domains/:domainId/verify')
  async verifyFaqDomain(
    @Param('id') id: string,
    @Param('domainId') domainId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const [domRes, platform] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM site_faq_domains WHERE id = $1 AND site_id = $2 AND tenant_id = $3`,
        [domainId, id, DEFAULT_TENANT_ID],
      ),
      this.getPlatformSettings(),
    ]);
    const row = domRes.rows[0];
    if (!row) throw new NotFoundException('域名绑定记录不存在');

    const domain = String(row.domain);
    const expectedTarget = platform.cnameTarget.replace(/\.+$/, '').toLowerCase();
    const resolvedTargets: string[] = [];
    let verified = false;
    let lastError: string | null = null;

    try {
      const cnames = await dns.resolveCname(domain);
      for (const c of cnames) {
        const clean = c.replace(/\.+$/, '').toLowerCase();
        resolvedTargets.push(`CNAME:${clean}`);
        if (clean === expectedTarget || clean.endsWith(`.${expectedTarget}`)) {
          verified = true;
        }
      }
    } catch {
      // CNAME may not exist if using A record
    }

    try {
      const ips = await dns.resolve4(domain);
      for (const ip of ips) {
        resolvedTargets.push(`A:${ip}`);
      }
      if (!verified && ips.length > 0 && row.dns_record_type === 'A') {
        verified = true;
      }
      if (!verified && ips.length > 0 && expectedTarget) {
        try {
          const targetIps = await dns.resolve4(expectedTarget);
          if (ips.some((ip) => targetIps.includes(ip))) {
            verified = true;
          }
        } catch {
          // ignore if cnameTarget itself is placeholder
        }
      }
    } catch (err) {
      if (resolvedTargets.length === 0) {
        lastError = `未检测到有效 DNS 解析记录（${err instanceof Error ? err.message : 'ENOTFOUND'}）`;
      }
    }

    if (!verified && !lastError) {
      lastError = `已解析到 ${resolvedTargets.join(', ')}，但与预期 CNAME 目标 (${expectedTarget}) 不一致`;
    }

    const nextStatus = verified ? 'verified' : 'failed';
    const updated = await this.db.pool.query(
      `UPDATE site_faq_domains
       SET verification_status = $1, resolved_targets = $2, last_checked_at = NOW(), last_error = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [nextStatus, resolvedTargets, lastError, domainId],
    );
    await this.invalidateDomainsCache([domain]);

    await this.audit.log({
      actor: req.actor,
      action: 'sites.faq_domain.verify',
      resourceType: 'site_faq_domain',
      resourceId: domainId,
      summary: `检测 FAQ 域名 ${domain} 解析状态：${nextStatus}`,
    });

    return {
      item: formatDomainRow(updated.rows[0]),
      expectedTarget,
      verified,
    };
  }

  @RequireScopes('ops:write')
  @Post(':id/faq-domains/:domainId/set-primary')
  async setPrimaryFaqDomain(
    @Param('id') id: string,
    @Param('domainId') domainId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const existing = await this.db.pool.query(
      `SELECT id, domain FROM site_faq_domains WHERE id = $1 AND site_id = $2 AND tenant_id = $3`,
      [domainId, id, DEFAULT_TENANT_ID],
    );
    if (!existing.rows[0]) throw new NotFoundException('域名绑定记录不存在');

    const allDomains = await this.loadSiteDomains(id);
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE site_faq_domains SET is_primary = FALSE, updated_at = NOW() WHERE site_id = $1`,
        [id],
      );
      const updated = await client.query(
        `UPDATE site_faq_domains SET is_primary = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [domainId],
      );
      await client.query('COMMIT');
      await this.invalidateDomainsCache(allDomains.map((d) => d.domain));

      await this.audit.log({
        actor: req.actor,
        action: 'sites.faq_domain.set_primary',
        resourceType: 'site_faq_domain',
        resourceId: domainId,
        summary: `设置 ${existing.rows[0].domain} 为站点 FAQ 主域名`,
      });
      return { item: formatDomainRow(updated.rows[0]) };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Delete(':id/faq-domains/:domainId')
  async deleteFaqDomain(
    @Param('id') id: string,
    @Param('domainId') domainId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const del = await this.db.pool.query(
      `DELETE FROM site_faq_domains WHERE id = $1 AND site_id = $2 AND tenant_id = $3 RETURNING domain, is_primary`,
      [domainId, id, DEFAULT_TENANT_ID],
    );
    if (!del.rows[0]) throw new NotFoundException('域名绑定记录不存在');
    const deletedDomain = String(del.rows[0].domain);

    // If primary was deleted, promote oldest remaining domain to primary
    if (del.rows[0].is_primary) {
      await this.db.pool.query(
        `UPDATE site_faq_domains
         SET is_primary = TRUE, updated_at = NOW()
         WHERE id = (
           SELECT id FROM site_faq_domains WHERE site_id = $1 ORDER BY created_at ASC LIMIT 1
         )`,
        [id],
      );
    }

    await this.invalidateDomainsCache([deletedDomain]);

    await this.audit.log({
      actor: req.actor,
      action: 'sites.faq_domain.delete',
      resourceType: 'site_faq_domain',
      resourceId: domainId,
      summary: `解绑站点 FAQ 域名 ${deletedDomain}`,
    });

    return { deleted: true, id: domainId, domain: deletedDomain };
  }

  // ---- Site Standalone Chat Domains ----

  @RequireScopes('read')
  @Get(':id/chat-domains')
  async listChatDomains(@Param('id') id: string) {
    const [siteRes, domains, platformChat] = await Promise.all([
      this.db.pool.query(`SELECT id, name FROM sites WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.loadSiteChatDomains(id),
      this.getPlatformChatSettings(),
    ]);
    if (!siteRes.rows[0]) throw new NotFoundException('Site not found');
    return {
      siteId: id,
      cnameTarget: platformChat.cnameTarget,
      items: domains,
    };
  }

  @RequireScopes('ops:write')
  @Post(':id/chat-domains')
  async addChatDomain(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = addFaqDomainSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const siteRes = await this.db.pool.query(
      `SELECT id, name, chat_page_config_json FROM sites WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found');

    const normalizedDomain = normalizeAndValidateCustomDomain(parsed.data.domain);
    const curChatCfg = (site.chat_page_config_json || {}) as Record<string, unknown>;
    if (typeof curChatCfg.customUrl === 'string' && curChatCfg.customUrl.trim()) {
      validateChatCustomUrl(curChatCfg.customUrl, [normalizedDomain]);
    }

    const dup = await this.db.pool.query(
      `SELECT d.id, d.site_id, s.name AS site_name, '独立客服' AS kind
       FROM site_chat_domains d
       JOIN sites s ON s.id = d.site_id
       WHERE d.domain = $1
       UNION ALL
       SELECT fd.id, fd.site_id, s.name AS site_name, 'FAQ' AS kind
       FROM site_faq_domains fd
       JOIN sites s ON s.id = fd.site_id
       WHERE fd.domain = $1
       LIMIT 1`,
      [normalizedDomain],
    );
    if (dup.rows[0]) {
      throw new BadRequestException(
        `域名 ${normalizedDomain} 已被站点「${dup.rows[0].site_name}」绑定为${dup.rows[0].kind}域名，请勿重复绑定`,
      );
    }

    const existingDomains = await this.loadSiteChatDomains(id);
    const shouldBePrimary = parsed.data.isPrimary === true || existingDomains.length === 0;

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      if (shouldBePrimary) {
        await client.query(
          `UPDATE site_chat_domains SET is_primary = FALSE, updated_at = NOW() WHERE site_id = $1`,
          [id],
        );
      }
      const ins = await client.query(
        `INSERT INTO site_chat_domains (
           tenant_id, site_id, domain, is_primary, protocol, dns_record_type, verification_status
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          id,
          normalizedDomain,
          shouldBePrimary,
          parsed.data.protocol,
          parsed.data.dnsRecordType,
        ],
      );
      await client.query('COMMIT');
      await this.invalidateChatDomainsCache([normalizedDomain]);

      await this.audit.log({
        actor: req.actor,
        action: 'sites.chat_domain.add',
        resourceType: 'site_chat_domain',
        resourceId: String(ins.rows[0].id),
        summary: `为站点「${site.name}」绑定独立客服域名 ${normalizedDomain}`,
      });
      return { item: formatChatDomainRow(ins.rows[0]) };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Post(':id/chat-domains/:domainId/verify')
  async verifyChatDomain(
    @Param('id') id: string,
    @Param('domainId') domainId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const [domRes, platformChat] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM site_chat_domains WHERE id = $1 AND site_id = $2 AND tenant_id = $3`,
        [domainId, id, DEFAULT_TENANT_ID],
      ),
      this.getPlatformChatSettings(),
    ]);
    const row = domRes.rows[0];
    if (!row) throw new NotFoundException('独立客服域名记录不存在');

    const domain = String(row.domain);
    const expectedTarget = platformChat.cnameTarget.replace(/\.+$/, '').toLowerCase();
    const resolvedTargets: string[] = [];
    let verified = false;
    let lastError: string | null = null;

    try {
      const cnames = await dns.resolveCname(domain);
      for (const c of cnames) {
        const clean = c.replace(/\.+$/, '').toLowerCase();
        resolvedTargets.push(`CNAME:${clean}`);
        if (clean === expectedTarget || clean.endsWith(`.${expectedTarget}`)) {
          verified = true;
        }
      }
    } catch {
      // ignore if A record
    }

    try {
      const ips = await dns.resolve4(domain);
      for (const ip of ips) resolvedTargets.push(`A:${ip}`);
      if (!verified && ips.length > 0 && row.dns_record_type === 'A') {
        verified = true;
      }
      if (!verified && ips.length > 0 && expectedTarget) {
        try {
          const targetIps = await dns.resolve4(expectedTarget);
          if (ips.some((ip) => targetIps.includes(ip))) verified = true;
        } catch {
          // ignore
        }
      }
    } catch (err) {
      if (resolvedTargets.length === 0) {
        lastError = `未检测到有效 DNS 解析记录（${err instanceof Error ? err.message : 'ENOTFOUND'}）`;
      }
    }

    if (!verified && !lastError) {
      lastError = `已解析到 ${resolvedTargets.join(', ')}，但与预期 CNAME 目标 (${expectedTarget}) 不一致`;
    }

    const nextStatus = verified ? 'verified' : 'failed';
    const updated = await this.db.pool.query(
      `UPDATE site_chat_domains
       SET verification_status = $1, resolved_targets = $2, last_checked_at = NOW(), last_error = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [nextStatus, resolvedTargets, lastError, domainId],
    );
    await this.invalidateChatDomainsCache([domain]);

    await this.audit.log({
      actor: req.actor,
      action: 'sites.chat_domain.verify',
      resourceType: 'site_chat_domain',
      resourceId: domainId,
      summary: `检测独立客服域名 ${domain} 解析状态：${nextStatus}`,
    });

    return {
      item: formatChatDomainRow(updated.rows[0]),
      expectedTarget,
      verified,
    };
  }

  @RequireScopes('ops:write')
  @Post(':id/chat-domains/:domainId/set-primary')
  async setPrimaryChatDomain(
    @Param('id') id: string,
    @Param('domainId') domainId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const existing = await this.db.pool.query(
      `SELECT id, domain FROM site_chat_domains WHERE id = $1 AND site_id = $2 AND tenant_id = $3`,
      [domainId, id, DEFAULT_TENANT_ID],
    );
    if (!existing.rows[0]) throw new NotFoundException('独立客服域名记录不存在');

    const allDomains = await this.loadSiteChatDomains(id);
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE site_chat_domains SET is_primary = FALSE, updated_at = NOW() WHERE site_id = $1`,
        [id],
      );
      const updated = await client.query(
        `UPDATE site_chat_domains SET is_primary = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [domainId],
      );
      await client.query('COMMIT');
      await this.invalidateChatDomainsCache(allDomains.map((d) => d.domain));

      await this.audit.log({
        actor: req.actor,
        action: 'sites.chat_domain.set_primary',
        resourceType: 'site_chat_domain',
        resourceId: domainId,
        summary: `设置 ${existing.rows[0].domain} 为站点独立客服主域名`,
      });
      return { item: formatChatDomainRow(updated.rows[0]) };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Delete(':id/chat-domains/:domainId')
  async deleteChatDomain(
    @Param('id') id: string,
    @Param('domainId') domainId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const del = await this.db.pool.query(
      `DELETE FROM site_chat_domains WHERE id = $1 AND site_id = $2 AND tenant_id = $3 RETURNING domain, is_primary`,
      [domainId, id, DEFAULT_TENANT_ID],
    );
    if (!del.rows[0]) throw new NotFoundException('独立客服域名记录不存在');
    const deletedDomain = String(del.rows[0].domain);

    if (del.rows[0].is_primary) {
      await this.db.pool.query(
        `UPDATE site_chat_domains
         SET is_primary = TRUE, updated_at = NOW()
         WHERE id = (
           SELECT id FROM site_chat_domains WHERE site_id = $1 ORDER BY created_at ASC LIMIT 1
         )`,
        [id],
      );
    }

    await this.invalidateChatDomainsCache([deletedDomain]);

    await this.audit.log({
      actor: req.actor,
      action: 'sites.chat_domain.delete',
      resourceType: 'site_chat_domain',
      resourceId: domainId,
      summary: `解绑站点独立客服域名 ${deletedDomain}`,
    });

    return { deleted: true, id: domainId, domain: deletedDomain };
  }

  @RequireScopes('ops:write')
  @Post(':id/rotate-secret')
  async rotateSecret(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const nextSecret = `whsec_${crypto.randomBytes(12).toString('hex')}`;
    const res = await this.db.pool.query(
      `UPDATE sites SET hmac_secret_enc = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3 RETURNING *`,
      [nextSecret, id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('Site not found');
    }
    await this.audit.log({
      actor: req.actor,
      action: 'sites.rotate_secret',
      resourceType: 'site',
      resourceId: id,
      summary: `轮换站点「${res.rows[0].name}」HMAC 签名密钥`,
    });
    return { item: formatSiteRow(res.rows[0]) };
  }

  @RequireScopes('ops:write')
  @Delete(':id')
  async deleteSite(
    @Param('id') id: string,
    @Query('exclusiveAssets') exclusiveAssets: string = 'delete',
    @Req() req: AuthenticatedRequest,
  ) {
    const strategy = exclusiveAssets === 'keep_global' ? 'keep_global' : 'delete';
    return this.demoSite.deleteSiteSafely(id, strategy, req.actor);
  }
}
