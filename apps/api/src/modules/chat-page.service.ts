import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import {
  formatChatDomainRow,
  normalizeEntryChannel,
  normalizePlatformChatSettings,
  normalizeSiteChatPageConfig,
  sanitizeSafeHttpUrl,
  type ChatEntryChannel,
  type PlatformChatSettings,
  type SiteChatDomainInfo,
  type SiteChatPageConfig,
} from '../lib/chat-page-config.js';
import {
  normalizeChatMode,
  normalizeMarketingConfig,
  type ChatMode,
  type MarketingConfig,
} from '../lib/marketing-defaults.js';
import { normalizeSiteFaqConfig, stripPortFromHost } from '../lib/faq-portal-config.js';

export interface HandoffTicketPayload {
  siteKey: string;
  visitorUid?: string;
  conversationId?: string;
  fromUrl?: string;
  fromTitle?: string;
  entryChannel?: ChatEntryChannel;
  prefill?: string;
  externalUserId?: string;
  visitorName?: string;
  visitorEmail?: string;
  hmacVerified?: boolean;
}

export interface ChatPageResolvedSite {
  id: string;
  siteKey: string;
  name: string;
  status: string;
  themeColor: string;
  brandTitle: string;
  welcome: string;
  quickPrompts: string[];
  chatMode: ChatMode;
  marketingConfig: MarketingConfig;
  chatPageConfig: SiteChatPageConfig;
  chatDomains: SiteChatDomainInfo[];
  primaryChatDomain: SiteChatDomainInfo | null;
  faqPortalBaseUrl: string;
  sidebarFaqs: Array<{
    id: string;
    slug: string;
    question: string;
    category: string;
    url: string;
  }>;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScriptTag(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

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
export class ChatPageService {
  private readonly syncSecret: string;

  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
  ) {
    this.syncSecret =
      process.env.JWT_SECRET ||
      process.env.SESSION_SECRET ||
      process.env.ENCRYPTION_KEY ||
      'omnidesk-widget-sync-fallback-key';
  }

  getWidgetReleaseVersion(): string {
    try {
      const metaPath = path.join(resolveReleasesRoot(), 'widget', 'current', 'release-meta.json');
      if (fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { releaseNo?: string };
        if (meta.releaseNo) return meta.releaseNo;
      }
    } catch {
      // ignore
    }
    return '2.2.0';
  }

  signSyncToken(siteKey: string, conversationId: string, visitorUid: string): string {
    return crypto
      .createHmac('sha256', this.syncSecret)
      .update(`sync:${siteKey}:${conversationId}:${visitorUid}`)
      .digest('hex');
  }

  verifySyncToken(
    siteKey: string,
    conversationId: string,
    visitorUid: string,
    token: string,
  ): boolean {
    if (!siteKey || !conversationId || !visitorUid || !token) return false;
    const expected = this.signSyncToken(siteKey, conversationId, visitorUid);
    const a = Buffer.from(expected);
    const b = Buffer.from(token);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  signHandoffAuthToken(siteKey: string, externalUserId: string, ttlSec = 7200): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const sig = crypto
      .createHmac('sha256', this.syncSecret)
      .update(`hauth:${siteKey}:${externalUserId}:${exp}`)
      .digest('hex');
    return `${exp}.${sig}`;
  }

  verifyHandoffAuthToken(siteKey: string, externalUserId: string, token: string): boolean {
    if (!siteKey || !externalUserId || !token) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const exp = Number(parts[0]);
    if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) return false;
    const expected = crypto
      .createHmac('sha256', this.syncSecret)
      .update(`hauth:${siteKey}:${externalUserId}:${exp}`)
      .digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(parts[1]);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async createHandoffTicket(payload: HandoffTicketPayload): Promise<string> {
    const token = `ct_${crypto.randomBytes(18).toString('hex')}`;
    await this.redis.client.set(
      `od:chat_ticket:${token}`,
      JSON.stringify(payload),
      'EX',
      60,
    );
    return token;
  }

  async consumeHandoffTicket(
    token: string | undefined,
    expectedSiteKey: string,
  ): Promise<HandoffTicketPayload | null> {
    if (!token || !/^ct_[a-f0-9]{16,64}$/i.test(token)) return null;
    const key = `od:chat_ticket:${token}`;
    try {
      const raw = await this.redis.client.get(key);
      if (!raw) return null;
      await this.redis.client.del(key);
      const parsed = JSON.parse(raw) as HandoffTicketPayload;
      if (!parsed || parsed.siteKey !== expectedSiteKey) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async getPlatformChatSettings(): Promise<PlatformChatSettings> {
    const res = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    return normalizePlatformChatSettings(res.rows[0]?.model_policy_json);
  }

  async resolveSiteByChatHost(rawHost: string): Promise<{
    siteKey: string;
    siteId: string;
    matchedDomain: SiteChatDomainInfo;
  } | null> {
    const cleanHost = stripPortFromHost(rawHost);
    if (!cleanHost) return null;

    const cacheKey = `chat:domain:${cleanHost}`;
    try {
      const cached = await this.redis.client.get(cacheKey);
      if (cached === '__NONE__') return null;
      if (cached) {
        const parsed = JSON.parse(cached) as {
          siteKey: string;
          siteId: string;
          matchedDomain: SiteChatDomainInfo;
        };
        if (parsed?.siteKey && parsed?.siteId) return parsed;
      }
    } catch {
      // ignore redis read error
    }

    const res = await this.db.pool.query(
      `SELECT d.*, s.site_key
       FROM site_chat_domains d
       JOIN sites s ON s.id = d.site_id
       WHERE d.tenant_id = $1 AND d.domain = $2
       LIMIT 1`,
      [DEFAULT_TENANT_ID, cleanHost],
    );
    const row = res.rows[0];
    if (!row) {
      await this.redis.client.set(cacheKey, '__NONE__', 'EX', 10).catch(() => {});
      return null;
    }
    const result = {
      siteKey: String(row.site_key),
      siteId: String(row.site_id),
      matchedDomain: formatChatDomainRow(row),
    };
    await this.redis.client
      .set(cacheKey, JSON.stringify(result), 'EX', 30)
      .catch(() => {});
    return result;
  }

  async loadSiteForChatPage(
    siteKey: string,
    requestOrigin: string,
  ): Promise<{ site: ChatPageResolvedSite; platform: PlatformChatSettings } | null> {
    const [siteRes, platform] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM sites WHERE site_key = $1 AND tenant_id = $2 LIMIT 1`,
        [siteKey, DEFAULT_TENANT_ID],
      ),
      this.getPlatformChatSettings(),
    ]);
    const row = siteRes.rows[0];
    if (!row) return null;

    const siteId = String(row.id);
    const [chatDomainsRes, faqDomainsRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM site_chat_domains WHERE tenant_id = $1 AND site_id = $2 ORDER BY is_primary DESC, created_at ASC`,
        [DEFAULT_TENANT_ID, siteId],
      ),
      this.db.pool.query(
        `SELECT domain, protocol, is_primary FROM site_faq_domains WHERE tenant_id = $1 AND site_id = $2 ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
        [DEFAULT_TENANT_ID, siteId],
      ),
    ]);

    const theme = (row.theme_json || {}) as Record<string, unknown>;
    const allowedDomains = Array.isArray(row.allowed_domains)
      ? (row.allowed_domains as string[])
      : [];
    const chatMode = normalizeChatMode(row.chat_mode);
    const marketingConfig = normalizeMarketingConfig(
      row.marketing_config_json,
      String(row.name),
      chatMode,
    );
    const welcome = String(
      theme.welcome ||
        `您好！我是${marketingConfig.personaName}（${marketingConfig.personaTitle}），请问有什么可以帮您？`,
    );
    const chatPageConfig = normalizeSiteChatPageConfig(
      row.chat_page_config_json,
      String(row.name),
      chatMode,
      marketingConfig,
      welcome,
    );
    const faqConfig = normalizeSiteFaqConfig(
      row.faq_config_json,
      String(row.name),
      allowedDomains[0] || '',
    );

    const chatDomains = chatDomainsRes.rows.map((d) => formatChatDomainRow(d));
    const primaryChatDomain = chatDomains.find((d) => d.isPrimary) || chatDomains[0] || null;

    const primaryFaq = faqDomainsRes.rows[0];
    const faqPortalBaseUrl = primaryFaq
      ? `${primaryFaq.protocol === 'http' ? 'http' : 'https'}://${String(primaryFaq.domain)}`
      : `${requestOrigin.replace(/\/+$/, '')}/faq/site/${encodeURIComponent(siteKey)}`;

    let sidebarFaqs: ChatPageResolvedSite['sidebarFaqs'] = [];
    if (chatPageConfig.showSidebar && chatPageConfig.showSidebarFaqs && faqConfig.faqEnabled) {
      const faqParams: unknown[] = [DEFAULT_TENANT_ID, siteId];
      const scopeClause = faqConfig.includeGlobalFaqs
        ? `(site_id = $2 OR site_id IS NULL)`
        : `site_id = $2`;
      const faqsRes = await this.db.pool.query(
        `SELECT id, slug, question, category
         FROM faq_documents
         WHERE tenant_id = $1 AND status = 'published' AND audience = 'public' AND ${scopeClause}
         ORDER BY question_hit_count DESC, page_views DESC, updated_at DESC
         LIMIT 5`,
        faqParams,
      );
      sidebarFaqs = faqsRes.rows.map((f) => ({
        id: String(f.id),
        slug: String(f.slug),
        question: String(f.question),
        category: String(f.category || '常见问题'),
        url: `${faqPortalBaseUrl}/p/${encodeURIComponent(String(f.slug))}`,
      }));
    }

    const siteQuickPrompts = Array.isArray(theme.quickPrompts)
      ? (theme.quickPrompts as unknown[]).map((q) => String(q || '').trim()).filter(Boolean)
      : [];

    return {
      platform,
      site: {
        id: siteId,
        siteKey: String(row.site_key),
        name: String(row.name),
        status: String(row.status || 'active'),
        themeColor: String(theme.themeColor || '#0F62FE'),
        brandTitle: String(theme.brandTitle || `${row.name} AI 顾问`),
        welcome,
        quickPrompts:
          chatPageConfig.quickPrompts.length > 0 ? chatPageConfig.quickPrompts : siteQuickPrompts,
        chatMode,
        marketingConfig,
        chatPageConfig,
        chatDomains,
        primaryChatDomain,
        faqPortalBaseUrl,
        sidebarFaqs,
      },
    };
  }

  async loadHandoffConversation(
    siteId: string,
    siteKey: string,
    conversationId: string,
    visitorUid?: string,
  ): Promise<{
    conversationId: string;
    status: string;
    leadCaptured: boolean;
    assigneeAgentName: string | null;
    syncToken: string;
    messages: Array<{
      id: string;
      sender: 'visitor' | 'ai' | 'agent' | 'system';
      content: string;
      createdAt: string;
      citations: unknown[];
    }>;
  } | null> {
    const convRes = await this.db.pool.query(
      `SELECT c.id, c.status, c.lead_captured, c.assignee_agent_id, v.visitor_uid
       FROM conversations c
       JOIN visitors v ON v.id = c.visitor_id
       WHERE c.id = $1 AND c.site_id = $2 AND c.tenant_id = $3
       LIMIT 1`,
      [conversationId, siteId, DEFAULT_TENANT_ID],
    );
    const conv = convRes.rows[0];
    if (!conv) return null;
    if (visitorUid && conv.visitor_uid && String(conv.visitor_uid) !== visitorUid) {
      return null;
    }

    const msgRes = await this.db.pool.query(
      `SELECT id, sender_type, content, citations_json, created_at
       FROM messages
       WHERE conversation_id = $1 AND internal_note = FALSE
       ORDER BY created_at ASC
       LIMIT 60`,
      [conversationId],
    );

    const effUid = String(conv.visitor_uid || visitorUid || '');
    return {
      conversationId: String(conv.id),
      status: String(conv.status || 'ai_active'),
      leadCaptured: Boolean(conv.lead_captured),
      assigneeAgentName: conv.assignee_agent_id ? String(conv.assignee_agent_id) : null,
      syncToken: effUid ? this.signSyncToken(siteKey, String(conv.id), effUid) : '',
      messages: msgRes.rows.map((m) => ({
        id: String(m.id),
        sender: (['visitor', 'ai', 'agent', 'system'].includes(String(m.sender_type))
          ? String(m.sender_type)
          : 'ai') as 'visitor' | 'ai' | 'agent' | 'system',
        content: String(m.content || ''),
        createdAt: new Date(String(m.created_at)).toISOString(),
        citations: Array.isArray(m.citations_json) ? (m.citations_json as unknown[]) : [],
      })),
    };
  }

  renderChatPageHtml(params: {
    site: ChatPageResolvedSite;
    platform: PlatformChatSettings;
    apiBase: string;
    fromUrl: string;
    fromTitle: string;
    initialVisitorUid: string;
    entryChannel: ChatEntryChannel;
    prefill: string;
    handoffConversation: Awaited<ReturnType<ChatPageService['loadHandoffConversation']>>;
    handoffUser: {
      externalUserId?: string;
      name?: string;
      email?: string;
      hmacVerified?: boolean;
      authToken?: string;
    } | null;
    hadTicket: boolean;
  }): string {
    const { site, platform, apiBase } = params;
    const cfg = site.chatPageConfig;
    const brandColor = cfg.headerColor || site.themeColor || '#0F62FE';
    const releaseVer = this.getWidgetReleaseVersion();
    const poweredByText = cfg.poweredByText || platform.defaultFooterText;

    const bootPayload = {
      apiBase,
      siteKey: site.siteKey,
      siteName: site.name,
      themeColor: brandColor,
      chatMode: site.chatMode,
      welcome: site.welcome,
      quickPrompts: site.quickPrompts,
      marketingConfig: site.marketingConfig,
      chatPageConfig: {
        ...cfg,
        poweredByText,
      },
      sidebarFaqs: site.sidebarFaqs,
      context: {
        fromUrl: sanitizeSafeHttpUrl(params.fromUrl),
        fromTitle: String(params.fromTitle || '').slice(0, 120),
        visitorUid: String(params.initialVisitorUid || '').slice(0, 120),
        entryChannel: normalizeEntryChannel(params.entryChannel),
        prefill: String(params.prefill || '').slice(0, 300),
        hadTicket: params.hadTicket,
      },
      handoffConversation: params.handoffConversation,
      handoffUser: params.handoffUser,
    };

    const faviconLink = cfg.logoUrl
      ? `<link rel="icon" href="${escapeHtml(cfg.logoUrl)}" />`
      : '';

    return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escapeHtml(cfg.pageTitle || `${site.name} - 在线咨询`)}</title>
    ${faviconLink}
    <link rel="stylesheet" href="/widget/chat-page.css?v=${encodeURIComponent(releaseVer)}" />
    <style>
      :root {
        --od-brand: ${escapeHtml(brandColor)};
      }
    </style>
  </head>
  <body class="od-chat-body ${cfg.layoutMode === 'fullscreen' ? 'is-fullscreen' : 'is-centered'}">
    <div id="od-chat-root" class="od-chat-mount">
      <div class="od-boot-loading">
        <div class="od-boot-spinner"></div>
        <span>正在连接 ${escapeHtml(site.name)} 专属顾问…</span>
      </div>
    </div>
    <script>
      window.__OMNIDESK_CHAT_BOOT__ = ${safeJsonForScriptTag(bootPayload)};
    </script>
    <script src="/widget/chat-page.js?v=${encodeURIComponent(releaseVer)}" defer></script>
  </body>
</html>`;
  }

  renderUnavailableHtml(params: {
    title: string;
    heading: string;
    message: string;
    brandColor?: string;
    hotline?: string;
  }): string {
    const color = params.brandColor || '#0F62FE';
    return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escapeHtml(params.title)}</title>
    <style>
      *{box-sizing:border-box;}
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",Inter,sans-serif;color:#0F172A;}
      .card{max-width:460px;width:100%;background:#fff;border-radius:18px;padding:34px 28px;text-align:center;box-shadow:0 20px 50px rgba(15,23,42,.10);border:1px solid rgba(15,23,42,.06);}
      .dot{width:52px;height:52px;border-radius:16px;margin:0 auto 16px;background:${escapeHtml(color)};color:#fff;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;}
      h1{margin:0 0 10px;font-size:20px;line-height:1.35;}
      p{margin:0;font-size:14px;line-height:1.7;color:#475569;}
      .hotline{margin-top:18px;display:inline-flex;align-items:center;gap:8px;padding:9px 18px;border-radius:999px;background:#F8FAFC;border:1px solid #E2E8F0;color:${escapeHtml(color)};font-weight:700;text-decoration:none;font-size:15px;}
    </style>
  </head>
  <body>
    <div class="card">
      <div class="dot">AI</div>
      <h1>${escapeHtml(params.heading)}</h1>
      <p>${escapeHtml(params.message)}</p>
      ${
        params.hotline
          ? `<a class="hotline" href="tel:${escapeHtml(params.hotline.replace(/\s+/g, ''))}">咨询热线：${escapeHtml(params.hotline)}</a>`
          : ''
      }
    </div>
  </body>
</html>`;
  }
}
