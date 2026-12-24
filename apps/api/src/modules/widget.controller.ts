import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { AiClientService, type AiReplyResult } from '../infra/ai-client.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { Public } from '../common/auth.types.js';
import {
  normalizeChatMode,
  normalizeMarketingConfig,
  type ChatMode,
  type MarketingConfig,
} from '../lib/marketing-defaults.js';
import { LeadsService, maskPhone, normalizeChinaPhone } from './leads.service.js';
import { PromptsService } from './prompts.service.js';
import { checkOriginAllowed } from '../lib/site-origin.js';
import {
  formatChatDomainRow,
  normalizeEntryChannel,
  normalizeSiteChatPageConfig,
  resolveStandaloneChatUrl,
  sanitizeSafeHttpUrl,
} from '../lib/chat-page-config.js';
import { ChatPageService } from './chat-page.service.js';
import {
  detectHighIntentInText,
  detectLeadObjectionInText,
  sanitizeLastVisitorPreview,
} from '../lib/unconverted-analytics.js';

function formatSlaPhrase(slaText: string): string {
  const clean = String(slaText || '10 分钟内专属专家回电').trim();
  if (/(回电|联系|回复|响应|跟进)/.test(clean)) {
    return `预计 **${clean}**`;
  }
  return `将在 **${clean}** 与您联系`;
}

const widgetPingSchema = z.object({
  siteKey: z.string().min(1),
  pageUrl: z.string().max(1000).optional(),
  sdkVersion: z.string().max(32).optional(),
});

const widgetChatSchema = z.object({
  siteKey: z.string().min(1),
  message: z.string().min(1).max(3000),
  conversationId: z.string().uuid().optional(),
  visitorUid: z.string().min(4).max(120).optional(),
  visitorName: z.string().max(80).default('网页访客'),
  visitorEmail: z.string().max(120).default('guest@visitor.local'),
  externalUserId: z.string().optional(),
  hmac: z.string().optional(),
  timestamp: z.number().optional(),
  handoffAuthToken: z.string().max(160).optional(),
  currentUrl: z.string().max(1000).optional(),
  entryChannel: z
    .enum(['widget_embedded', 'widget_redirect', 'widget_popout', 'standalone_direct', 'faq_portal'])
    .optional(),
});

const widgetLeadSchema = z.object({
  siteKey: z.string().min(1),
  conversationId: z.string().uuid().optional(),
  visitorUid: z.string().min(4).max(120).optional(),
  phone: z.string().max(40).optional(),
  wechat: z.string().max(80).optional(),
  name: z.string().max(80).optional(),
  company: z.string().max(120).optional(),
  email: z.string().max(120).optional(),
  city: z.string().max(60).optional(),
  budget: z.string().max(80).optional(),
  sourceUrl: z.string().max(1000).optional(),
  captureChannel: z
    .enum([
      'inline_card',
      'chat_auto_extract',
      'manual',
      'chat_text',
      'quick_button',
      'standalone_bar',
    ])
    .default('inline_card'),
  entryChannel: z
    .enum(['widget_embedded', 'widget_redirect', 'widget_popout', 'standalone_direct', 'faq_portal'])
    .optional(),
  intentSummary: z.string().max(500).optional(),
  customFields: z.record(z.unknown()).optional(),
});

const widgetHandoffTicketSchema = z.object({
  siteKey: z.string().min(1),
  visitorUid: z.string().min(4).max(120).optional(),
  conversationId: z.string().uuid().optional(),
  fromUrl: z.string().max(1000).optional(),
  fromTitle: z.string().max(160).optional(),
  entryChannel: z
    .enum(['widget_embedded', 'widget_redirect', 'widget_popout', 'standalone_direct', 'faq_portal'])
    .optional(),
  prefill: z.string().max(300).optional(),
  visitorName: z.string().max(80).optional(),
  visitorEmail: z.string().max(120).optional(),
  externalUserId: z.string().max(120).optional(),
  hmac: z.string().max(128).optional(),
  timestamp: z.number().optional(),
});

const widgetFeedbackSchema = z.object({
  siteKey: z.string().min(1),
  conversationId: z.string().uuid(),
  messageId: z.string().uuid().optional(),
  helpful: z.boolean(),
});

function hasAdminBackstageAuth(req: Request): boolean {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.trim().length > 10) return true;
  const cookie = req.headers.cookie;
  if (typeof cookie === 'string' && /(?:^|;\s*)omnidesk_(?:token|session)=/i.test(cookie)) {
    return true;
  }
  return false;
}

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.ip || 'unknown';
}

const CN_DIGIT_RE_MAP: Record<string, string> = {
  零: '0', 〇: '0', 一: '1', 幺: '1', 壹: '1', 二: '2', 两: '2', 贰: '2',
  三: '3', 叁: '3', 四: '4', 肆: '4', 五: '5', 伍: '5', 六: '6', 陆: '6',
  七: '7', 柒: '7', 八: '8', 捌: '8', 九: '9', 玖: '9',
};

function detectLeadInText(text: string): { phone?: string; wechat?: string } | null {
  let phone = '';
  const pm = text.match(/(?<!\d)(?:\+?86[\s\-]?)?(1[3-9]\d)[\s\-\.]?(\d{4})[\s\-\.]?(\d{4})(?!\d)/);
  if (pm) {
    phone = `${pm[1]}${pm[2]}${pm[3]}`;
  } else {
    const translated = text.replace(/[零〇一幺壹二两贰三叁四肆五伍六陆七柒八捌九玖]/g, (ch) => CN_DIGIT_RE_MAP[ch] || ch);
    const pmCn = translated.match(/(?<!\d)(1[3-9]\d)[\s\-]?(\d{4})[\s\-]?(\d{4})(?!\d)/);
    if (pmCn) phone = `${pmCn[1]}${pmCn[2]}${pmCn[3]}`;
  }
  let wechat = '';
  if (/(?:微信|vx|wx|wechat|v信)/i.test(text)) {
    const wm = text.match(/(?:微信|微信号|vx|wx|wechat|v信)[\s:：号是]*([a-zA-Z][a-zA-Z0-9_\-]{4,24}|1[3-9]\d{9})/i);
    if (wm) wechat = wm[1].trim();
  }
  if (!wechat && phone && /(微信同号|同微|同微信|手机同微|微信就是手机)/i.test(text)) {
    wechat = phone;
  }
  if (!phone && !wechat) return null;
  const out: { phone?: string; wechat?: string } = {};
  if (phone) out.phone = phone;
  if (wechat) out.wechat = wechat;
  return out;
}

@ApiTags('widget')
@Public()
@Controller('v1/widget')
export class WidgetController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly ai: AiClientService,
    private readonly realtime: RealtimeGateway,
    private readonly leadsService: LeadsService,
    private readonly promptsService: PromptsService,
    private readonly chatPageService: ChatPageService,
  ) {}

  private extractRequestOrigin(req: Request): string {
    const proto =
      String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
        .split(',')[0]
        .trim() === 'https'
        ? 'https'
        : 'http';
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:8788')
      .split(',')[0]
      .trim();
    return `${proto}://${host}`;
  }

  private async loadSiteByKey(siteKey: string) {
    const [res, platformChat] = await Promise.all([
      this.db.pool.query(
        `SELECT s.*,
                COALESCE(
                  (SELECT array_agg(d.domain) FROM site_faq_domains d WHERE d.site_id = s.id),
                  '{}'::text[]
                ) AS bound_faq_domains,
                COALESCE(
                  (SELECT array_agg(cd.domain) FROM site_chat_domains cd WHERE cd.site_id = s.id),
                  '{}'::text[]
                ) AS bound_chat_domains
         FROM sites s
         WHERE s.site_key = $1 AND s.tenant_id = $2`,
        [siteKey, DEFAULT_TENANT_ID],
      ),
      this.chatPageService.getPlatformChatSettings(),
    ]);
    const site = res.rows[0];
    if (!site) throw new NotFoundException('Site not found');
    const chatMode: ChatMode = normalizeChatMode(site.chat_mode);
    const marketingConfig: MarketingConfig = normalizeMarketingConfig(
      site.marketing_config_json,
      String(site.name),
      chatMode,
    );
    const theme = (site.theme_json || {}) as Record<string, unknown>;
    const chatPageConfig = normalizeSiteChatPageConfig(
      site.chat_page_config_json,
      String(site.name),
      chatMode,
      marketingConfig,
      typeof theme.welcome === 'string' ? theme.welcome : undefined,
    );
    const boundFaqDomains = Array.isArray(site.bound_faq_domains)
      ? (site.bound_faq_domains as string[]).filter(Boolean)
      : [];
    const boundChatDomains = Array.isArray(site.bound_chat_domains)
      ? (site.bound_chat_domains as string[]).filter(Boolean)
      : [];
    const extraAllowedHosts = [...boundFaqDomains, ...boundChatDomains];
    if (platformChat.publicBaseUrl) {
      try {
        extraAllowedHosts.push(new URL(platformChat.publicBaseUrl).host.toLowerCase());
      } catch {
        // ignore invalid platform URL
      }
    }
    return {
      site,
      chatMode,
      marketingConfig,
      chatPageConfig,
      platformChat,
      boundFaqDomains: extraAllowedHosts,
    };
  }

  private assertOriginAllowed(
    req: Request,
    site: Record<string, unknown>,
    boundFaqDomains: string[],
  ) {
    const allowedDomains = Array.isArray(site.allowed_domains)
      ? (site.allowed_domains as string[])
      : [];
    const check = checkOriginAllowed(req, allowedDomains, boundFaqDomains);
    if (!check.allowed) {
      throw new ForbiddenException({
        code: check.reason || 'ORIGIN_NOT_ALLOWED',
        message: `当前来源域名 (${check.originHost || 'unknown'}) 未在站点「${String(
          site.name || '',
        )}」的允许嵌入白名单中，请在管理后台「站点接入 → 白标与域名」中添加该域名`,
      });
    }
    return check;
  }

  private recordWidgetSeen(
    siteId: string,
    originUrl: string | null,
    pageUrl: string | undefined,
    sdkVersion: string | undefined,
    incrementBoot: boolean,
  ) {
    const cleanOrigin = originUrl ? originUrl.slice(0, 255) : null;
    const cleanPage = pageUrl ? pageUrl.slice(0, 1000) : null;
    const cleanSdk = sdkVersion ? sdkVersion.slice(0, 32) : null;
    // Non-blocking telemetry update so widget bootstrap latency stays minimal
    void this.db.pool
      .query(
        `UPDATE sites
         SET widget_last_seen_at = NOW(),
             widget_last_origin = COALESCE($2, widget_last_origin),
             widget_last_page_url = COALESCE($3, widget_last_page_url),
             widget_sdk_version = COALESCE($4, widget_sdk_version),
             widget_boot_count = widget_boot_count + $5
         WHERE id = $1`,
        [siteId, cleanOrigin, cleanPage, cleanSdk, incrementBoot ? 1 : 0],
      )
      .catch(() => {});
  }

  private async prepareChatSession(d: z.infer<typeof widgetChatSchema>, req: Request) {
    const ip = extractClientIp(req);
    const { site, chatMode, marketingConfig, boundFaqDomains } = await this.loadSiteByKey(d.siteKey);
    this.assertOriginAllowed(req, site, boundFaqDomains);

    if (String(site.status) === 'paused') {
      throw new ForbiddenException({
        code: 'SITE_PAUSED',
        message: '该站点在线客服当前已暂停服务，请稍后再试或联系网站管理员。',
      });
    }

    const rlKey = `chat:${site.id}:${d.visitorUid || d.externalUserId || ip}`;
    const rl = await this.redis.checkRateLimit(rlKey, 35, 60);
    if (!rl.allowed) {
      throw new HttpException('请求过于频繁，请稍后再试 (HTTP 429)', HttpStatus.TOO_MANY_REQUESTS);
    }

    // Strict HMAC-SHA256 verification: NEVER trust externalUserId without valid signature or server-signed handoff token
    const hmacRequired = Boolean((site.theme_json as Record<string, unknown>)?.hmacEnabled);
    let hmacVerified = false;
    if (d.externalUserId && d.hmac && d.timestamp && site.hmac_secret_enc) {
      const expected = crypto
        .createHmac('sha256', String(site.hmac_secret_enc))
        .update(`${d.externalUserId}:${d.timestamp}`)
        .digest('hex');
      const withinWindow = Math.abs(Math.floor(Date.now() / 1000) - d.timestamp) <= 300;
      const a = Buffer.from(expected);
      const b = Buffer.from(d.hmac);
      hmacVerified = withinWindow && a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (d.externalUserId && d.handoffAuthToken) {
      hmacVerified = this.chatPageService.verifyHandoffAuthToken(
        d.siteKey,
        d.externalUserId,
        d.handoffAuthToken,
      );
    }
    const effectiveExternalUserId =
      d.externalUserId && (!hmacRequired || hmacVerified) ? d.externalUserId : null;

    let conversationId = d.conversationId;
    let visitorId: string | null = null;
    let convStatus = 'ai_active';
    let leadCaptured = false;
    let visitCount = 1;

    if (conversationId) {
      const existingConv = await this.db.pool.query(
        `SELECT c.id, c.status, c.visitor_id, c.lead_captured, v.visit_count
         FROM conversations c
         JOIN visitors v ON v.id = c.visitor_id
         WHERE c.id = $1 AND c.site_id = $2`,
        [conversationId, site.id],
      );
      if (existingConv.rows[0]) {
        convStatus = String(existingConv.rows[0].status);
        visitorId = String(existingConv.rows[0].visitor_id);
        leadCaptured = Boolean(existingConv.rows[0].lead_captured);
        visitCount = Number(existingConv.rows[0].visit_count ?? 1);
        if (d.currentUrl) {
          await this.db.pool.query(
            `UPDATE visitors SET last_page_url = $1, updated_at = NOW() WHERE id = $2`,
            [d.currentUrl, visitorId],
          );
        }
      } else {
        conversationId = undefined;
      }
    }

    if (!conversationId) {
      const defaultUrl =
        d.currentUrl || `https://${(site.allowed_domains || ['localhost'])[0]}/`;

      // Reuse visitor row by visitor_uid so backstage links 1st/2nd/3rd visits while client stays fresh!
      if (d.visitorUid) {
        const existingVis = await this.db.pool.query(
          `SELECT id, visit_count FROM visitors
           WHERE tenant_id = $1 AND site_id = $2 AND visitor_uid = $3
           LIMIT 1`,
          [DEFAULT_TENANT_ID, site.id, d.visitorUid],
        );
        if (existingVis.rows[0]) {
          visitorId = String(existingVis.rows[0].id);
          visitCount = Number(existingVis.rows[0].visit_count ?? 1) + 1;
          await this.db.pool.query(
            `UPDATE visitors
             SET visit_count = $1, last_page_url = $2, updated_at = NOW()
             WHERE id = $3`,
            [visitCount, defaultUrl, visitorId],
          );
        }
      }

      if (!visitorId) {
        const visitorRes = await this.db.pool.query(
          `INSERT INTO visitors (
             tenant_id, site_id, external_user_id, visitor_uid, visit_count,
             hmac_verified, name, email, attributes_json, last_page_url
           ) VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8::jsonb, $9)
           RETURNING id`,
          [
            DEFAULT_TENANT_ID,
            site.id,
            effectiveExternalUserId,
            d.visitorUid || null,
            hmacVerified,
            d.visitorName,
            d.visitorEmail,
            JSON.stringify({
              plan: hmacVerified ? '已认证客户' : '网页访客',
              dwellTime: '刚刚访问',
            }),
            defaultUrl,
          ],
        );
        visitorId = String(visitorRes.rows[0].id);
        visitCount = 1;
      }

      // Check if this visitor already submitted a lead recently (e.g., via standalone inline phone bar before chatting)
      if (visitorId) {
        const recentLead = await this.db.pool.query(
          `SELECT id FROM leads
           WHERE tenant_id = $1 AND site_id = $2 AND visitor_id = $3
             AND status != 'invalid' AND updated_at >= NOW() - INTERVAL '2 hours'
           LIMIT 1`,
          [DEFAULT_TENANT_ID, site.id, visitorId],
        );
        if (recentLead.rows[0]) {
          leadCaptured = true;
        }
      }

      const entryChannel = normalizeEntryChannel(d.entryChannel);
      const convRes = await this.db.pool.query(
        `INSERT INTO conversations (tenant_id, site_id, visitor_id, status, sentiment, summary, lead_captured, entry_channel)
         VALUES ($1, $2, $3, 'ai_active', '平和', $4, $5, $6)
         RETURNING id`,
        [
          DEFAULT_TENANT_ID,
          site.id,
          visitorId,
          `访客在 ${site.name} 发起第 ${visitCount} 次对话`,
          leadCaptured,
          entryChannel,
        ],
      );
      conversationId = String(convRes.rows[0].id);
    }

    await this.db.pool.query(
      `INSERT INTO messages (conversation_id, sender_type, content) VALUES ($1, 'visitor', $2)`,
      [conversationId, d.message],
    );

    const isHighIntentNow = detectHighIntentInText(d.message, marketingConfig.highIntentKeywords);
    const isObjectionNow = detectLeadObjectionInText(d.message);
    const cleanVisitorPreview = sanitizeLastVisitorPreview(d.message);

    await this.db.pool.query(
      `UPDATE conversations
       SET visitor_turn_count = visitor_turn_count + 1,
           high_intent_hit = (high_intent_hit OR $1),
           lead_objection_hit = (lead_objection_hit OR $2),
           last_visitor_message = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [isHighIntentNow, isObjectionNow, cleanVisitorPreview, conversationId],
    );

    // Immediate automatic lead detection from visitor text + async AI structured cleaning
    const leadCapturedBeforeTurn = leadCaptured;
    const detected = detectLeadInText(d.message);
    if (detected && (detected.phone || detected.wechat)) {
      try {
        await this.leadsService.upsertLead({
          siteId: String(site.id),
          siteName: String(site.name),
          conversationId,
          visitorId,
          phone: detected.phone,
          wechat: detected.wechat,
          sourceUrl: d.currentUrl,
          captureChannel: 'chat_text',
          entryChannel: normalizeEntryChannel(d.entryChannel),
          intentSummary: d.message.slice(0, 180),
          rawText: d.message,
          syncClean: false,
        });
        leadCaptured = true;
      } catch {
        // Ignore non-fatal lead save error so chat never breaks
      }
    }

    // Load policy, recent multi-turn history, turn count, active AOP procedures, and active Prompt Profile
    const [tenantRes, histRes, procRes, turnRes, effectivePrompt] = await Promise.all([
      this.db.pool.query(`SELECT model_policy_json FROM tenants WHERE id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
      this.db.pool.query(
        `SELECT sender_type, content FROM messages
         WHERE conversation_id = $1 AND internal_note = FALSE AND sender_type IN ('visitor', 'ai', 'agent')
         ORDER BY created_at DESC LIMIT 12`,
        [conversationId],
      ),
      this.db.pool.query(
        `SELECT name, trigger_desc, steps_md, require_auth, guardrails_json
         FROM procedures
         WHERE tenant_id = $1 AND enabled = TRUE
           AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)
         ORDER BY created_at ASC`,
        [DEFAULT_TENANT_ID, site.id],
      ),
      this.db.pool.query(
        `SELECT COUNT(*)::int AS cnt FROM messages WHERE conversation_id = $1 AND sender_type = 'visitor'`,
        [conversationId],
      ),
      this.promptsService.resolveEffectivePromptForSite(
        String(site.id),
        site.prompt_id ? String(site.prompt_id) : null,
      ),
    ]);

    const p = (tenantRes.rows[0]?.model_policy_json || {}) as Record<string, unknown>;
    const policy = {
      routerModel: String(p.routerModel || 'fast-router'),
      reasonerModel: String(p.reasonerModel || 'reasoner'),
      confidenceThreshold: Number(p.confidenceThreshold ?? 72),
      refundCapCny: Number(p.refundCapCny ?? 500),
      supervisorEnabled: p.supervisorEnabled !== false,
    };

    const history = histRes.rows
      .reverse()
      .map((m) => ({ sender: String(m.sender_type), content: String(m.content) }));

    const procedures = procRes.rows.map((pr) => {
      const g = (pr.guardrails_json || {}) as Record<string, unknown>;
      return {
        name: String(pr.name),
        triggerDesc: String(pr.trigger_desc),
        stepsMd: String(pr.steps_md),
        requireAuth: Boolean(pr.require_auth),
        guardrailSummary: String(g.summary || ''),
        toolNames: Array.isArray(g.toolNames) ? (g.toolNames as string[]) : [],
      };
    });

    const turnCount = Number(turnRes.rows[0]?.cnt ?? 1);
    const syncToken =
      d.visitorUid && conversationId
        ? this.chatPageService.signSyncToken(d.siteKey, conversationId, d.visitorUid)
        : '';

    return {
      site,
      chatMode,
      marketingConfig,
      promptProfile: effectivePrompt.profile,
      hmacVerified,
      conversationId,
      syncToken,
      visitorId,
      convStatus,
      leadCaptured,
      leadCapturedBeforeTurn,
      detectedNow: detected,
      visitCount,
      rl,
      policy,
      history,
      procedures,
      turnCount,
    };
  }

  private async persistAiResult(
    conversationId: string,
    aiResult: AiReplyResult,
    alreadyLeadCaptured: boolean,
    turnCount = 1,
  ) {
    const finalLeadCaptured = Boolean(alreadyLeadCaptured || aiResult.detectedLead);
    const effectiveShowLeadCard = Boolean(aiResult.showLeadCard && !finalLeadCaptured);

    const msgRes = await this.db.pool.query(
      `INSERT INTO messages (
         conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, lead_card_shown
       )
       VALUES ($1, 'ai', $2, $3::jsonb, $4::jsonb, $5, $6)
       RETURNING id`,
      [
        conversationId,
        aiResult.reply,
        JSON.stringify(aiResult.citations || []),
        JSON.stringify(aiResult.toolCalls || []),
        aiResult.confidence,
        effectiveShowLeadCard,
      ],
    );
    const messageId = String(msgRes.rows[0].id);

    const nextStatus = aiResult.handoff ? 'handoff_pending' : 'ai_active';
    if (aiResult.handoffReason) {
      // Stored as internal backstage system log (never shown to end-user chat bubble)
      await this.db.pool.query(
        `INSERT INTO messages (conversation_id, sender_type, content, internal_note)
         VALUES ($1, 'system', $2, TRUE)`,
        [conversationId, aiResult.handoffReason],
      );
    }

    await this.db.pool.query(
      `UPDATE conversations
       SET status = $1,
           ai_confidence_avg = $2,
           sentiment = $3,
           summary = $4,
           lead_captured = (lead_captured OR $5),
           ai_turn_count = ai_turn_count + 1,
           lead_card_shown_count = lead_card_shown_count + $6,
           lead_card_first_turn = CASE
             WHEN $7::boolean AND lead_card_first_turn IS NULL THEN $8
             ELSE lead_card_first_turn
           END,
           updated_at = NOW()
       WHERE id = $9`,
      [
        nextStatus,
        aiResult.confidence,
        aiResult.sentiment,
        aiResult.summary,
        finalLeadCaptured,
        effectiveShowLeadCard ? 1 : 0,
        effectiveShowLeadCard,
        Math.max(1, turnCount),
        conversationId,
      ],
    );

    this.realtime.emitConversationUpdated(conversationId, {
      event: aiResult.handoff ? 'handoff_pending' : 'ai_reply',
      status: nextStatus,
      leadCaptured: finalLeadCaptured,
    });

    return { messageId, nextStatus, finalLeadCaptured, effectiveShowLeadCard };
  }

  @Get('bootstrap')
  async bootstrap(
    @Query('siteKey') siteKey: string,
    @Query('pageUrl') pageUrl: string | undefined,
    @Query('sdkVersion') sdkVersion: string | undefined,
    @Query('probe') probe: string | undefined,
    @Req() req: Request,
  ) {
    if (!siteKey) {
      throw new BadRequestException('siteKey is required');
    }
    const { site, chatMode, marketingConfig, chatPageConfig, platformChat, boundFaqDomains } =
      await this.loadSiteByKey(siteKey);
    const originCheck = this.assertOriginAllowed(req, site, boundFaqDomains);
    const status = String(site.status || 'active');

    if (status === 'paused') {
      return {
        siteId: site.id,
        siteKey: site.site_key,
        name: site.name,
        status: 'paused',
        disabledReason: 'SITE_PAUSED',
      };
    }

    const isDryProbe = probe === '1' || probe === 'true' || sdkVersion === 'console-probe';
    if (!isDryProbe) {
      const effectivePageUrl =
        pageUrl || (typeof req.headers.referer === 'string' ? req.headers.referer : undefined);
      this.recordWidgetSeen(
        String(site.id),
        originCheck.originUrl,
        effectivePageUrl,
        sdkVersion,
        true,
      );
    }

    const primaryChatDomainRes = await this.db.pool.query(
      `SELECT * FROM site_chat_domains WHERE tenant_id = $1 AND site_id = $2 ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
      [DEFAULT_TENANT_ID, site.id],
    );
    const primaryChatDomain = primaryChatDomainRes.rows[0]
      ? formatChatDomainRow(primaryChatDomainRes.rows[0])
      : null;
    const standaloneTargetUrl = resolveStandaloneChatUrl({
      siteKey: String(site.site_key),
      config: chatPageConfig,
      platform: platformChat,
      primaryChatDomain,
      fallbackOrigin: this.extractRequestOrigin(req),
    });

    const theme = (site.theme_json || {}) as Record<string, unknown>;
    return {
      siteId: site.id,
      siteKey: site.site_key,
      name: site.name,
      status,
      themeColor: String(theme.themeColor || '#0F62FE'),
      position: String(theme.position || 'right'),
      brandTitle: String(theme.brandTitle || `${site.name} AI 顾问`),
      welcome: String(
        theme.welcome ||
          `您好！我是${marketingConfig.personaName}（${marketingConfig.personaTitle}），请问有什么可以帮您？`,
      ),
      quickPrompts: Array.isArray(theme.quickPrompts) ? theme.quickPrompts : [],
      spaTracking: theme.spaTracking !== false,
      hmacEnabled: Boolean(theme.hmacEnabled),
      routes: Array.isArray(theme.routes) ? theme.routes : [{ path: '/', title: String(site.name) }],
      proactiveRules: Array.isArray(site.proactive_rules_json) ? site.proactive_rules_json : [],
      chatMode,
      marketingConfig,
      chatPage: {
        enabled: chatPageConfig.enabled,
        launchMode: chatPageConfig.enabled ? chatPageConfig.launchMode : 'embedded',
        openTarget: chatPageConfig.openTarget,
        mobileLaunchMode: chatPageConfig.mobileLaunchMode,
        showPopoutButtonInWidget:
          chatPageConfig.enabled && chatPageConfig.showPopoutButtonInWidget,
        targetUrl: standaloneTargetUrl,
      },
    };
  }

  @Post('ping')
  async ping(@Body() body: unknown, @Req() req: Request) {
    const parsed = widgetPingSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { site, boundFaqDomains } = await this.loadSiteByKey(parsed.data.siteKey);
    const originCheck = this.assertOriginAllowed(req, site, boundFaqDomains);
    const status = String(site.status || 'active');
    if (status === 'paused') {
      return { ok: true, status: 'paused' };
    }
    const rl = await this.redis.checkRateLimit(`ping:${site.id}:${extractClientIp(req)}`, 60, 60);
    if (!rl.allowed) {
      return { ok: true, throttled: true };
    }
    this.recordWidgetSeen(
      String(site.id),
      originCheck.originUrl,
      parsed.data.pageUrl || (typeof req.headers.referer === 'string' ? req.headers.referer : undefined),
      parsed.data.sdkVersion,
      false,
    );
    return { ok: true, status };
  }

  @Post('chat')
  async chat(@Body() body: unknown, @Req() req: Request) {
    const parsed = widgetChatSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const session = await this.prepareChatSession(d, req);

    if (session.convStatus === 'human_active') {
      await this.db.pool.query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [
        session.conversationId,
      ]);
      this.realtime.emitConversationUpdated(session.conversationId, { event: 'visitor_message' });
      return {
        conversationId: session.conversationId,
        syncToken: session.syncToken,
        status: 'human_active',
        reply: `您的补充消息已同步给正在跟进您的${session.marketingConfig.personaTitle}，请稍候片刻。`,
        citations: [],
        toolCalls: [],
        confidence: 1,
        handoff: false,
        followups: [],
        showLeadCard: false,
        leadCaptured: session.leadCaptured,
      };
    }

    const aiResult = await this.ai.generateReply({
      tenantId: DEFAULT_TENANT_ID,
      siteId: String(session.site.id),
      siteName: String(session.site.name),
      conversationId: session.conversationId,
      message: d.message,
      hmacVerified: session.hmacVerified,
      currentUrl: d.currentUrl,
      history: session.history,
      procedures: session.procedures,
      policy: session.policy,
      chatMode: session.chatMode,
      marketingConfig: session.marketingConfig as unknown as Record<string, unknown>,
      promptProfile: session.promptProfile as unknown as Record<string, unknown> | null,
      leadCaptured: session.leadCapturedBeforeTurn,
      detectedLeadNow: session.detectedNow,
      turnCount: session.turnCount,
    });

    const { messageId, nextStatus, finalLeadCaptured } = await this.persistAiResult(
      session.conversationId,
      aiResult,
      session.leadCaptured,
      session.turnCount,
    );

    const isAdminPreview = hasAdminBackstageAuth(req);
    return {
      conversationId: session.conversationId,
      syncToken: session.syncToken,
      messageId,
      status: nextStatus,
      reply: aiResult.reply,
      confidence: aiResult.confidence,
      sentiment: aiResult.sentiment,
      handoff: aiResult.handoff,
      handoffReason: isAdminPreview ? aiResult.handoffReason : null,
      citations: aiResult.citations,
      toolCalls: isAdminPreview ? aiResult.toolCalls : [],
      engineMode: isAdminPreview ? aiResult.engineMode : undefined,
      followups: aiResult.followups || [],
      showLeadCard: Boolean(aiResult.showLeadCard && !finalLeadCaptured),
      leadCaptured: finalLeadCaptured,
      detectedLead: aiResult.detectedLead || session.detectedNow || null,
      personaName: aiResult.personaName || session.marketingConfig.personaName,
      personaTitle: aiResult.personaTitle || session.marketingConfig.personaTitle,
      ...(isAdminPreview
        ? {
            promptId: aiResult.promptId || session.promptProfile?.id || null,
            promptName: aiResult.promptName || session.promptProfile?.name || null,
            promptVersion: aiResult.promptVersion || session.promptProfile?.version || null,
            kbHitCount: aiResult.kbHitCount ?? 0,
          }
        : {}),
      rateLimitRemaining: session.rl.remaining,
    };
  }

  @Post('chat/stream')
  async chatStream(@Body() body: unknown, @Req() req: Request, @Res() res: Response) {
    const parsed = widgetChatSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ message: 'Invalid chat payload', issues: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;

    let session: Awaited<ReturnType<WidgetController['prepareChatSession']>>;
    try {
      session = await this.prepareChatSession(d, req);
    } catch (err) {
      const status = err instanceof HttpException ? err.getStatus() : 500;
      const respBody = err instanceof HttpException ? err.getResponse() : null;
      const code =
        respBody && typeof respBody === 'object' && 'code' in respBody
          ? String((respBody as { code?: unknown }).code || '')
          : undefined;
      const msg =
        respBody && typeof respBody === 'object' && 'message' in respBody
          ? String((respBody as { message?: unknown }).message || 'Chat init failed')
          : err instanceof Error
            ? err.message
            : 'Chat init failed';
      res.status(status).json({ message: msg, ...(code ? { code } : {}) });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const writeEvent = (event: string, data: Record<string, unknown>) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    writeEvent('meta', {
      conversationId: session.conversationId,
      syncToken: session.syncToken,
      leadCaptured: session.leadCaptured,
      personaName: session.marketingConfig.personaName,
      personaTitle: session.marketingConfig.personaTitle,
    });

    if (session.convStatus === 'human_active') {
      await this.db.pool.query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [
        session.conversationId,
      ]);
      this.realtime.emitConversationUpdated(session.conversationId, { event: 'visitor_message' });
      const text = `您的补充消息已同步给正在跟进您的${session.marketingConfig.personaTitle}，请稍候片刻。`;
      writeEvent('delta', { text });
      writeEvent('done', {
        conversationId: session.conversationId,
        syncToken: session.syncToken,
        status: 'human_active',
        reply: text,
        citations: [],
        toolCalls: [],
        confidence: 1,
        handoff: false,
        followups: [],
        showLeadCard: false,
        leadCaptured: session.leadCaptured,
      });
      res.end();
      return;
    }

    const aiPayload = {
      tenantId: DEFAULT_TENANT_ID,
      siteId: String(session.site.id),
      siteName: String(session.site.name),
      conversationId: session.conversationId,
      message: d.message,
      hmacVerified: session.hmacVerified,
      currentUrl: d.currentUrl,
      history: session.history,
      procedures: session.procedures,
      policy: session.policy,
      chatMode: session.chatMode,
      marketingConfig: session.marketingConfig as unknown as Record<string, unknown>,
      promptProfile: session.promptProfile as unknown as Record<string, unknown> | null,
      leadCaptured: session.leadCapturedBeforeTurn,
      detectedLeadNow: session.detectedNow,
      turnCount: session.turnCount,
    };

    const upstream = await this.ai.streamReply(aiPayload);
    if (!upstream || !upstream.body) {
      const fallback = await this.ai.generateReply(aiPayload);
      writeEvent('delta', { text: fallback.reply });
      const { messageId, nextStatus, finalLeadCaptured } = await this.persistAiResult(
        session.conversationId,
        fallback,
        session.leadCaptured,
        session.turnCount,
      );
      writeEvent('done', {
        ...fallback,
        conversationId: session.conversationId,
        syncToken: session.syncToken,
        messageId,
        status: nextStatus,
        showLeadCard: Boolean(fallback.showLeadCard && !finalLeadCaptured),
        leadCaptured: finalLeadCaptured,
      });
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let donePayload: AiReplyResult | null = null;
    let streamedText = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let splitIdx = buffer.indexOf('\n\n');
        while (splitIdx !== -1) {
          const rawBlock = buffer.slice(0, splitIdx).trim();
          buffer = buffer.slice(splitIdx + 2);
          splitIdx = buffer.indexOf('\n\n');
          if (!rawBlock) continue;

          let evName = 'message';
          const dataLines: string[] = [];
          for (const line of rawBlock.split('\n')) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          const rawData = dataLines.join('\n');
          if (!rawData) continue;

          let parsedData: Record<string, unknown>;
          try {
            parsedData = JSON.parse(rawData) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (evName === 'status') {
            writeEvent('status', parsedData);
          } else if (evName === 'delta') {
            const chunk = String(parsedData.text || '');
            if (chunk) {
              streamedText += chunk;
              writeEvent('delta', { text: chunk });
            }
          } else if (evName === 'done') {
            donePayload = parsedData as unknown as AiReplyResult;
          }
        }
      }
    } catch {
      // Stream interrupted — persist whatever we received
    }

    const finalAi: AiReplyResult = donePayload || {
      reply:
        streamedText ||
        `您好，我已收到您的问题，正在为您安排${session.marketingConfig.personaTitle}跟进。`,
      confidence: 0.78,
      sentiment: '平和',
      handoff: false,
      handoffReason: null,
      summary: `访客在 ${session.site.name} 咨询：${d.message.slice(0, 48)}`,
      copilotSuggestion: '请结合上下文继续跟进。',
      citations: [],
      toolCalls: [],
      engineMode: 'stream-partial',
      followups: [],
      showLeadCard: false,
      detectedLead: session.detectedNow,
    };

    const { messageId, nextStatus, finalLeadCaptured } = await this.persistAiResult(
      session.conversationId,
      finalAi,
      session.leadCaptured,
      session.turnCount,
    );

    const isAdminPreview = hasAdminBackstageAuth(req);
    writeEvent('done', {
      conversationId: session.conversationId,
      syncToken: session.syncToken,
      messageId,
      status: nextStatus,
      reply: finalAi.reply,
      confidence: finalAi.confidence,
      sentiment: finalAi.sentiment,
      handoff: finalAi.handoff,
      handoffReason: isAdminPreview ? finalAi.handoffReason : null,
      citations: finalAi.citations || [],
      toolCalls: isAdminPreview ? finalAi.toolCalls || [] : [],
      engineMode: isAdminPreview ? finalAi.engineMode : undefined,
      followups: finalAi.followups || [],
      showLeadCard: Boolean(finalAi.showLeadCard && !finalLeadCaptured),
      leadCaptured: finalLeadCaptured,
      detectedLead: finalAi.detectedLead || session.detectedNow || null,
      personaName: finalAi.personaName || session.marketingConfig.personaName,
      personaTitle: finalAi.personaTitle || session.marketingConfig.personaTitle,
      ...(isAdminPreview
        ? {
            promptId: finalAi.promptId || session.promptProfile?.id || null,
            promptName: finalAi.promptName || session.promptProfile?.name || null,
            promptVersion: finalAi.promptVersion || session.promptProfile?.version || null,
            kbHitCount: finalAi.kbHitCount ?? 0,
          }
        : {}),
    });
    res.end();
  }

  @Post('lead')
  async submitLead(@Body() body: unknown, @Req() req: Request) {
    const parsed = widgetLeadSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const { site, marketingConfig, boundFaqDomains } = await this.loadSiteByKey(d.siteKey);
    this.assertOriginAllowed(req, site, boundFaqDomains);
    if (String(site.status) === 'paused') {
      throw new ForbiddenException({
        code: 'SITE_PAUSED',
        message: '该站点在线客服当前已暂停服务，暂无法提交留资',
      });
    }
    const ip = extractClientIp(req);
    const rl = await this.redis.checkRateLimit(`lead:${site.id}:${ip}`, 10, 60);
    if (!rl.allowed) {
      throw new HttpException('提交过于频繁，请 1 分钟后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const phone = normalizeChinaPhone(d.phone);
    const wechat = (d.wechat || '').trim();
    if (!phone && !wechat) {
      throw new BadRequestException('请输入正确的 11 位中国大陆手机号或微信号');
    }

    let visitorId: string | null = null;
    let conversationId: string | null = d.conversationId || null;
    if (conversationId) {
      const convRes = await this.db.pool.query(
        `SELECT id, visitor_id FROM conversations WHERE id = $1 AND site_id = $2`,
        [conversationId, site.id],
      );
      if (convRes.rows[0]) {
        visitorId = String(convRes.rows[0].visitor_id);
      } else {
        conversationId = null;
      }
    } else if (d.visitorUid) {
      const visRes = await this.db.pool.query(
        `SELECT id FROM visitors WHERE tenant_id = $1 AND site_id = $2 AND visitor_uid = $3 LIMIT 1`,
        [DEFAULT_TENANT_ID, site.id, d.visitorUid],
      );
      if (visRes.rows[0]) {
        visitorId = String(visRes.rows[0].id);
      } else {
        const createdVis = await this.db.pool.query(
          `INSERT INTO visitors (
             tenant_id, site_id, visitor_uid, visit_count, hmac_verified, name, email, attributes_json, last_page_url
           ) VALUES ($1, $2, $3, 1, FALSE, $4, 'guest@visitor.local', $5::jsonb, $6)
           RETURNING id`,
          [
            DEFAULT_TENANT_ID,
            site.id,
            d.visitorUid,
            d.name || '网页访客',
            JSON.stringify({ plan: '网页访客', dwellTime: '刚刚访问' }),
            d.sourceUrl || '',
          ],
        );
        visitorId = String(createdVis.rows[0].id);
      }
    }

    const lead = await this.leadsService.upsertLead({
      siteId: String(site.id),
      siteName: String(site.name),
      conversationId,
      visitorId,
      phone,
      wechat,
      name: d.name,
      company: d.company,
      email: d.email,
      city: d.city,
      budget: d.budget,
      sourceUrl: d.sourceUrl,
      captureChannel: d.captureChannel,
      entryChannel: normalizeEntryChannel(d.entryChannel),
      intentSummary:
        d.intentSummary ||
        (d.captureChannel === 'standalone_bar'
          ? '通过独立对话页极速留电栏提交联系方式'
          : `通过${d.captureChannel === 'quick_button' ? '快捷预约' : '留电卡片'}提交联系方式`),
      customFields: d.customFields,
      syncClean: false,
    });
    if (!lead) {
      throw new BadRequestException('线索保存失败，请稍后重试');
    }

    const masked = phone ? maskPhone(phone) : wechat;
    const confirmText = `已收到您的联系方式（${masked}）！我已第一时间同步给资深${marketingConfig.personaTitle}，${formatSlaPhrase(marketingConfig.slaText)}，为您提供 **${marketingConfig.valueHook}**。`;
    const targetConversationId = conversationId || lead.conversationId;

    if (targetConversationId) {
      await this.db.pool.query(
        `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence)
         VALUES ($1, 'ai', $2, '[]'::jsonb, $3::jsonb, 0.98)`,
        [
          targetConversationId,
          confirmText,
          JSON.stringify([
            {
              name: 'lead_card_submit',
              args: `channel='${d.captureChannel}', contact='${masked}'`,
              result: `lead_id='${lead.id}', submit_count=${lead.submitCount}`,
              status: 'ok',
            },
          ]),
        ],
      );
      this.realtime.emitConversationUpdated(targetConversationId, {
        event: 'lead_captured',
        leadCaptured: true,
      });
    }

    return {
      ok: true,
      lead: {
        id: lead.id,
        phone: masked,
        wechat: lead.wechat || '',
        name: lead.name || '',
        submitCount: lead.submitCount,
      },
      maskedPhone: masked,
      confirmText,
    };
  }

  @Post('feedback')
  async submitFeedback(@Body() body: unknown, @Req() req: Request) {
    const parsed = widgetFeedbackSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const { site, boundFaqDomains } = await this.loadSiteByKey(d.siteKey);
    this.assertOriginAllowed(req, site, boundFaqDomains);
    if (String(site.status) === 'paused') {
      throw new ForbiddenException({
        code: 'SITE_PAUSED',
        message: '该站点在线客服当前已暂停服务',
      });
    }
    const rl = await this.redis.checkRateLimit(`fb:${site.id}:${extractClientIp(req)}`, 40, 60);
    if (!rl.allowed) {
      throw new HttpException('操作过于频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    await this.db.pool.query(
      `INSERT INTO messages (conversation_id, sender_type, content, internal_note)
       SELECT c.id, 'system', $2, TRUE
       FROM conversations c
       WHERE c.id = $1 AND c.site_id = $3`,
      [d.conversationId, d.helpful ? '访客对 AI 回复点了「有帮助 👍」' : '访客对 AI 回复点了「需改进 👎」', site.id],
    );

    return { ok: true, helpful: d.helpful };
  }

  @Post('handoff-ticket')
  async createHandoffTicket(@Body() body: unknown, @Req() req: Request) {
    const parsed = widgetHandoffTicketSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const { site, boundFaqDomains } = await this.loadSiteByKey(d.siteKey);
    this.assertOriginAllowed(req, site, boundFaqDomains);
    if (String(site.status) === 'paused') {
      throw new ForbiddenException({
        code: 'SITE_PAUSED',
        message: '该站点在线客服当前已暂停服务',
      });
    }

    const ip = extractClientIp(req);
    const rl = await this.redis.checkRateLimit(`ticket:${site.id}:${ip}`, 30, 60);
    if (!rl.allowed) {
      throw new HttpException('请求过于频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    // Verify HMAC if provided
    const hmacRequired = Boolean((site.theme_json as Record<string, unknown>)?.hmacEnabled);
    let hmacVerified = false;
    if (d.externalUserId && d.hmac && d.timestamp && site.hmac_secret_enc) {
      const expected = crypto
        .createHmac('sha256', String(site.hmac_secret_enc))
        .update(`${d.externalUserId}:${d.timestamp}`)
        .digest('hex');
      const withinWindow = Math.abs(Math.floor(Date.now() / 1000) - d.timestamp) <= 300;
      const a = Buffer.from(expected);
      const b = Buffer.from(d.hmac);
      hmacVerified = withinWindow && a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    const effectiveExternalUserId =
      d.externalUserId && (!hmacRequired || hmacVerified) ? d.externalUserId : undefined;

    // Verify conversation ownership if continuing an in-progress widget conversation
    let verifiedConversationId: string | undefined;
    if (d.conversationId && d.visitorUid) {
      const convCheck = await this.db.pool.query(
        `SELECT c.id FROM conversations c
         JOIN visitors v ON v.id = c.visitor_id
         WHERE c.id = $1 AND c.site_id = $2 AND v.visitor_uid = $3
         LIMIT 1`,
        [d.conversationId, site.id, d.visitorUid],
      );
      if (convCheck.rows[0]) {
        verifiedConversationId = String(convCheck.rows[0].id);
      }
    }

    const ticket = await this.chatPageService.createHandoffTicket({
      siteKey: String(site.site_key),
      visitorUid: d.visitorUid,
      conversationId: verifiedConversationId,
      fromUrl: sanitizeSafeHttpUrl(d.fromUrl),
      fromTitle: d.fromTitle ? d.fromTitle.slice(0, 120) : undefined,
      entryChannel: normalizeEntryChannel(d.entryChannel || 'widget_popout'),
      prefill: d.prefill ? d.prefill.slice(0, 300) : undefined,
      externalUserId: effectiveExternalUserId,
      visitorName: d.visitorName,
      visitorEmail: d.visitorEmail,
      hmacVerified,
    });

    return { ok: true, ticket, expiresIn: 60 };
  }

  @Get('conversations/:id/messages')
  async syncConversationMessages(
    @Param('id') id: string,
    @Query('siteKey') siteKey: string,
    @Query('visitorUid') visitorUid: string,
    @Query('syncToken') syncToken: string,
    @Query('after') after: string | undefined,
    @Req() req: Request,
  ) {
    if (!id || !siteKey || !visitorUid || !syncToken) {
      throw new BadRequestException('siteKey, visitorUid and syncToken are required');
    }
    const { site, boundFaqDomains } = await this.loadSiteByKey(siteKey);
    this.assertOriginAllowed(req, site, boundFaqDomains);

    if (!this.chatPageService.verifySyncToken(siteKey, id, visitorUid, syncToken)) {
      throw new ForbiddenException('Invalid conversation sync token');
    }

    const rl = await this.redis.checkRateLimit(`sync:${site.id}:${visitorUid}`, 40, 60);
    if (!rl.allowed) {
      throw new HttpException('同步频率受限', HttpStatus.TOO_MANY_REQUESTS);
    }

    const convRes = await this.db.pool.query(
      `SELECT c.id, c.status, c.assignee_agent_id, c.lead_captured
       FROM conversations c
       JOIN visitors v ON v.id = c.visitor_id
       WHERE c.id = $1 AND c.site_id = $2 AND v.visitor_uid = $3
       LIMIT 1`,
      [id, site.id, visitorUid],
    );
    const conv = convRes.rows[0];
    if (!conv) {
      throw new NotFoundException('Conversation not found');
    }

    // Window overlap of 2 seconds prevents missing same-millisecond concurrent inserts; client deduplicates by message.id
    let afterDate: Date | null = null;
    if (after) {
      const parsed = new Date(after);
      if (!Number.isNaN(parsed.getTime())) {
        afterDate = new Date(parsed.getTime() - 2000);
      }
    }

    const msgRes = afterDate
      ? await this.db.pool.query(
          `SELECT id, sender_type, content, citations_json, created_at
           FROM messages
           WHERE conversation_id = $1 AND internal_note = FALSE AND created_at >= $2
           ORDER BY created_at ASC
           LIMIT 50`,
          [id, afterDate.toISOString()],
        )
      : await this.db.pool.query(
          `SELECT id, sender_type, content, citations_json, created_at
           FROM messages
           WHERE conversation_id = $1 AND internal_note = FALSE
           ORDER BY created_at ASC
           LIMIT 60`,
          [id],
        );

    return {
      conversationId: String(conv.id),
      status: String(conv.status || 'ai_active'),
      assigneeAgentName: conv.assignee_agent_id ? String(conv.assignee_agent_id) : null,
      leadCaptured: Boolean(conv.lead_captured),
      messages: msgRes.rows.map((m) => ({
        id: String(m.id),
        senderType: String(m.sender_type),
        content: String(m.content || ''),
        citations: Array.isArray(m.citations_json) ? m.citations_json : [],
        createdAt: new Date(String(m.created_at)).toISOString(),
      })),
      serverTime: new Date().toISOString(),
    };
  }
}
