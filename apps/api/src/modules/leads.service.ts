import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { AiClientService, type LeadCleanResult } from '../infra/ai-client.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import {
  normalizeChatMode,
  normalizeMarketingConfig,
  type LeadCustomField,
} from '../lib/marketing-defaults.js';
import { normalizeEntryChannel, type ChatEntryChannel } from '../lib/chat-page-config.js';

export type LeadCaptureChannel =
  | 'inline_card'
  | 'chat_auto_extract'
  | 'manual'
  | 'quick_button'
  | 'webhook_ingest'
  | 'ai_paste'
  | 'standalone_bar';

export function normalizeChinaPhone(raw?: string): string {
  if (!raw) return '';
  const digits = String(raw)
    .replace(/[\s\-+()（）.]/g, '')
    .replace(/^(?:0086|86)/, '');
  return /^1[3-9]\d{9}$/.test(digits) ? digits : '';
}

export function maskPhone(phone: string): string {
  if (phone.length === 11) return `${phone.slice(0, 3)}****${phone.slice(7)}`;
  return phone;
}

export function mapCaptureChannel(raw?: string): LeadCaptureChannel {
  switch (raw) {
    case 'chat_text':
    case 'chat_auto_extract':
      return 'chat_auto_extract';
    case 'quick_button':
      return 'quick_button';
    case 'manual':
      return 'manual';
    case 'webhook_ingest':
      return 'webhook_ingest';
    case 'ai_paste':
      return 'ai_paste';
    case 'standalone_bar':
      return 'standalone_bar';
    default:
      return 'inline_card';
  }
}

export function formatLeadRow(r: Record<string, unknown>) {
  const theme = (r.site_theme_json || {}) as Record<string, unknown>;
  const rawPhone = r.phone ? String(r.phone) : '';
  const phone = rawPhone.startsWith('wx:') ? '' : rawPhone;
  const wechat = r.wechat ? String(r.wechat) : rawPhone.startsWith('wx:') ? rawPhone.slice(3) : '';
  const tags = Array.isArray(r.tags_json) ? (r.tags_json as string[]) : [];
  const customFields =
    r.custom_fields_json && typeof r.custom_fields_json === 'object'
      ? (r.custom_fields_json as Record<string, string>)
      : {};
  const rawPayload =
    r.raw_payload_json && typeof r.raw_payload_json === 'object'
      ? (r.raw_payload_json as Record<string, unknown>)
      : {};

  return {
    id: String(r.id),
    siteId: String(r.site_id),
    siteName: String(r.site_name || ''),
    siteShortName: String(theme.shortName || r.site_name || ''),
    siteColor: String(theme.themeColor || '#0F62FE'),
    conversationId: r.conversation_id ? String(r.conversation_id) : null,
    visitorId: r.visitor_id ? String(r.visitor_id) : null,
    phone,
    wechat,
    name: r.name ? String(r.name) : '',
    company: r.company ? String(r.company) : '',
    email: r.email ? String(r.email) : '',
    city: r.city ? String(r.city) : '',
    budget: r.budget ? String(r.budget) : '',
    sourceUrl: r.source_url ? String(r.source_url) : '',
    captureChannel: String(r.capture_channel || 'inline_card'),
    entryChannel: normalizeEntryChannel(r.entry_channel),
    intentSummary: r.intent_summary ? String(r.intent_summary) : '',
    intentLevel: String(r.intent_level || 'B') as 'A' | 'B' | 'C',
    leadScore: Number(r.lead_score ?? 60),
    tags,
    customFields,
    rawPayload,
    cleanStatus: String(r.clean_status || 'pending') as
      | 'pending'
      | 'cleaned'
      | 'needs_review'
      | 'invalid',
    aiConfidence: r.ai_confidence !== null && r.ai_confidence !== undefined ? Number(r.ai_confidence) : null,
    aiCleanedAt: r.ai_cleaned_at || null,
    cleanNotes: r.clean_notes ? String(r.clean_notes) : '',
    cleanMode: r.clean_mode ? String(r.clean_mode) : '',
    ownerName: r.owner_name ? String(r.owner_name) : '',
    nextFollowUpAt: r.next_follow_up_at || null,
    status: String(r.status || 'new'),
    submitCount: Number(r.submit_count ?? 1),
    notes: r.notes ? String(r.notes) : '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

@Injectable()
export class LeadsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly ai: AiClientService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async logActivity(params: {
    leadId: string;
    activityType: 'created' | 'merged' | 'ai_cleaned' | 'status_changed' | 'note_added' | 'edited';
    actorLabel?: string;
    summary: string;
    detail?: Record<string, unknown>;
  }) {
    try {
      await this.db.pool.query(
        `INSERT INTO lead_activities (tenant_id, lead_id, activity_type, actor_label, summary, detail_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          DEFAULT_TENANT_ID,
          params.leadId,
          params.activityType,
          params.actorLabel || 'system',
          params.summary,
          JSON.stringify(params.detail || {}),
        ],
      );
    } catch {
      // non-fatal
    }
  }

  async getSiteCustomFieldDefs(siteId: string): Promise<{
    siteName: string;
    customFieldDefs: LeadCustomField[];
  }> {
    const res = await this.db.pool.query(
      `SELECT name, chat_mode, marketing_config_json FROM sites WHERE id = $1 AND tenant_id = $2`,
      [siteId, DEFAULT_TENANT_ID],
    );
    const site = res.rows[0];
    if (!site) return { siteName: 'AIChat', customFieldDefs: [] };
    const cfg = normalizeMarketingConfig(
      site.marketing_config_json,
      String(site.name),
      normalizeChatMode(site.chat_mode),
    );
    return {
      siteName: String(site.name),
      customFieldDefs: cfg.leadFormConfig.customFields || [],
    };
  }

  async previewClean(params: {
    siteId?: string;
    rawText?: string;
    rawForm?: Record<string, unknown>;
    conversationId?: string;
  }): Promise<LeadCleanResult> {
    let siteName = 'AIChat';
    let customFieldDefs: LeadCustomField[] = [];
    if (params.siteId) {
      const info = await this.getSiteCustomFieldDefs(params.siteId);
      siteName = info.siteName;
      customFieldDefs = info.customFieldDefs;
    }

    let messages: Array<{ senderType: string; content: string; internalNote: boolean }> = [];
    if (params.conversationId) {
      const msgRes = await this.db.pool.query(
        `SELECT sender_type, content, internal_note
         FROM messages WHERE conversation_id = $1 AND internal_note = FALSE
         ORDER BY created_at ASC LIMIT 24`,
        [params.conversationId],
      );
      messages = msgRes.rows.map((m) => ({
        senderType: String(m.sender_type),
        content: String(m.content),
        internalNote: Boolean(m.internal_note),
      }));
    }

    const aiRes = await this.ai.cleanLead({
      tenantId: DEFAULT_TENANT_ID,
      siteId: params.siteId || null,
      siteName,
      rawText: params.rawText || '',
      rawForm: params.rawForm || {},
      messages,
      customFieldDefs,
    });

    if (aiRes) return aiRes;
    return this.buildLocalFallbackClean(params.rawText || '', params.rawForm || {}, siteName);
  }

  private buildLocalFallbackClean(
    rawText: string,
    rawForm: Record<string, unknown>,
    siteName: string,
  ): LeadCleanResult {
    const joined = `${rawText}\n${JSON.stringify(rawForm)}`;
    const phone =
      normalizeChinaPhone(String(rawForm.phone || '')) ||
      (() => {
        const m = joined.match(/(?<!\d)(1[3-9]\d)[\s\-]?(\d{4})[\s\-]?(\d{4})(?!\d)/);
        return m ? `${m[1]}${m[2]}${m[3]}` : '';
      })();
    const rawWx = String(rawForm.wechat || '').trim();
    const sameWx = /(微信同号|同微|同微信|手机同微)/i.test(joined);
    const wechat = rawWx && !sameWx ? rawWx : sameWx && phone ? phone : '';
    const customFields: Record<string, string> = {};
    if (rawForm.customFields && typeof rawForm.customFields === 'object') {
      for (const [k, v] of Object.entries(rawForm.customFields as Record<string, unknown>)) {
        if (v !== null && v !== undefined && String(v).trim()) {
          customFields[k] = String(v).trim();
        }
      }
    }
    return {
      phone,
      wechat,
      name: String(rawForm.name || '').trim(),
      company: String(rawForm.company || '').trim(),
      email: String(rawForm.email || '').trim(),
      city: String(rawForm.city || '').trim(),
      budget: String(rawForm.budget || '').trim(),
      intentSummary:
        String(rawForm.intentSummary || '').trim() ||
        rawText.trim().slice(0, 100) ||
        `在「${siteName}」留资等待跟进`,
      intentLevel: phone ? 'B' : 'C',
      leadScore: phone ? 68 : 45,
      tags: ['待核实线索'],
      customFields,
      cleanStatus: phone || wechat ? 'cleaned' : 'needs_review',
      confidence: 0.6,
      cleanNotes: 'AI 引擎暂不可达，已执行本地基础规则规范化',
      cleanMode: 'api-local-fallback',
    };
  }

  async upsertLead(params: {
    siteId: string;
    siteName: string;
    conversationId?: string | null;
    visitorId?: string | null;
    phone?: string;
    wechat?: string;
    name?: string;
    company?: string;
    email?: string;
    city?: string;
    budget?: string;
    sourceUrl?: string;
    captureChannel: string;
    entryChannel?: ChatEntryChannel | string;
    intentSummary?: string;
    customFields?: Record<string, unknown>;
    rawPayload?: Record<string, unknown>;
    rawText?: string;
    notes?: string;
    actorLabel?: string;
    syncClean?: boolean;
    skipClean?: boolean;
  }) {
    const phone = normalizeChinaPhone(params.phone);
    const wechat = (params.wechat || '').trim().slice(0, 60);
    const name = (params.name || '').trim().slice(0, 80);
    const company = (params.company || '').trim().slice(0, 120);
    const email = (params.email || '').trim().toLowerCase().slice(0, 120);
    const city = (params.city || '').trim().slice(0, 60);
    const budget = (params.budget || '').trim().slice(0, 80);
    const dbChannel = mapCaptureChannel(params.captureChannel);
    const dbEntryChannel = normalizeEntryChannel(params.entryChannel);

    // If neither phone nor wechat nor rawText/customFields provided, reject
    const hasCustomData =
      Boolean(params.rawText?.trim()) ||
      Boolean(params.customFields && Object.keys(params.customFields).length > 0) ||
      Boolean(email);
    if (!phone && !wechat && !hasCustomData) {
      throw new BadRequestException('请提供有效的手机号、微信号或待 AI 解析的表单/文本内容');
    }

    const cleanCustomFields: Record<string, string> = {};
    if (params.customFields && typeof params.customFields === 'object') {
      for (const [k, v] of Object.entries(params.customFields)) {
        if (v !== null && v !== undefined && String(v).trim()) {
          cleanCustomFields[k.slice(0, 40)] = String(v).trim().slice(0, 200);
        }
      }
    }

    const submissionEntry = {
      at: new Date().toISOString(),
      channel: dbChannel,
      phone: params.phone || '',
      wechat: params.wechat || '',
      name: params.name || '',
      company: params.company || '',
      email: params.email || '',
      city: params.city || '',
      budget: params.budget || '',
      intentSummary: params.intentSummary || '',
      customFields: cleanCustomFields,
      rawText: params.rawText || '',
      ...(params.rawPayload ? { extra: params.rawPayload } : {}),
    };

    // Smart deduplication lookup: phone -> wechat -> same conversation/visitor
    let existingRow: Record<string, unknown> | null = null;
    if (phone) {
      const r = await this.db.pool.query(
        `SELECT * FROM leads WHERE tenant_id = $1 AND site_id = $2 AND phone = $3 LIMIT 1`,
        [DEFAULT_TENANT_ID, params.siteId, phone],
      );
      if (r.rows[0]) existingRow = r.rows[0];
    }
    if (!existingRow && wechat) {
      const r = await this.db.pool.query(
        `SELECT * FROM leads WHERE tenant_id = $1 AND site_id = $2 AND wechat = $3 LIMIT 1`,
        [DEFAULT_TENANT_ID, params.siteId, wechat],
      );
      if (r.rows[0]) existingRow = r.rows[0];
    }
    if (!existingRow && params.conversationId) {
      const r = await this.db.pool.query(
        `SELECT * FROM leads WHERE tenant_id = $1 AND site_id = $2 AND conversation_id = $3 ORDER BY updated_at DESC LIMIT 1`,
        [DEFAULT_TENANT_ID, params.siteId, params.conversationId],
      );
      if (r.rows[0]) existingRow = r.rows[0];
    }
    if (!existingRow && params.visitorId) {
      const r = await this.db.pool.query(
        `SELECT * FROM leads WHERE tenant_id = $1 AND site_id = $2 AND visitor_id = $3 ORDER BY updated_at DESC LIMIT 1`,
        [DEFAULT_TENANT_ID, params.siteId, params.visitorId],
      );
      if (r.rows[0]) existingRow = r.rows[0];
    }

    let leadRow: Record<string, unknown>;
    let isMerged = false;

    if (existingRow) {
      isMerged = true;
      const prevRaw =
        existingRow.raw_payload_json && typeof existingRow.raw_payload_json === 'object'
          ? (existingRow.raw_payload_json as Record<string, unknown>)
          : {};
      const prevSubs = Array.isArray(prevRaw.submissions) ? prevRaw.submissions : [];
      const nextRaw = {
        ...prevRaw,
        latest: submissionEntry,
        submissions: [...prevSubs.slice(-9), submissionEntry],
      };
      const prevCustom =
        existingRow.custom_fields_json && typeof existingRow.custom_fields_json === 'object'
          ? (existingRow.custom_fields_json as Record<string, string>)
          : {};
      const mergedCustom = { ...prevCustom, ...cleanCustomFields };

      const upd = await this.db.pool.query(
        `UPDATE leads
         SET submit_count = submit_count + 1,
             phone = COALESCE(NULLIF($1, ''), phone),
             wechat = COALESCE(NULLIF($2, ''), wechat),
             name = COALESCE(NULLIF($3, ''), name),
             company = COALESCE(NULLIF($4, ''), company),
             email = COALESCE(NULLIF($5, ''), email),
             city = COALESCE(NULLIF($6, ''), city),
             budget = COALESCE(NULLIF($7, ''), budget),
             conversation_id = COALESCE($8, conversation_id),
             visitor_id = COALESCE($9, visitor_id),
             source_url = COALESCE(NULLIF($10, ''), source_url),
             intent_summary = COALESCE(NULLIF($11, ''), intent_summary),
             custom_fields_json = $12::jsonb,
             raw_payload_json = $13::jsonb,
             clean_status = CASE WHEN $14 THEN clean_status ELSE 'pending' END,
             updated_at = NOW()
         WHERE id = $15
         RETURNING *`,
        [
          phone,
          wechat,
          name,
          company,
          email,
          city,
          budget,
          params.conversationId || null,
          params.visitorId || null,
          params.sourceUrl || '',
          params.intentSummary || '',
          JSON.stringify(mergedCustom),
          JSON.stringify(nextRaw),
          Boolean(params.skipClean),
          existingRow.id,
        ],
      );
      leadRow = upd.rows[0];
    } else {
      const initialRaw = {
        latest: submissionEntry,
        submissions: [submissionEntry],
      };
      const ins = await this.db.pool.query(
        `INSERT INTO leads (
           tenant_id, site_id, conversation_id, visitor_id, phone, wechat, name,
           company, email, city, budget, source_url, capture_channel, entry_channel, intent_summary,
           custom_fields_json, raw_payload_json, clean_status, status, submit_count, notes
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11, $12, $13, $14, $15,
           $16::jsonb, $17::jsonb, $18, 'new', 1, $19
         )
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          params.siteId,
          params.conversationId || null,
          params.visitorId || null,
          phone,
          wechat,
          name,
          company,
          email,
          city,
          budget,
          params.sourceUrl || '',
          dbChannel,
          dbEntryChannel,
          params.intentSummary || '',
          JSON.stringify(cleanCustomFields),
          JSON.stringify(initialRaw),
          params.skipClean ? 'cleaned' : 'pending',
          params.notes || '',
        ],
      );
      leadRow = ins.rows[0];
    }

    const leadId = String(leadRow.id);
    let effectiveConvId = params.conversationId || (leadRow.conversation_id ? String(leadRow.conversation_id) : null);

    // 若独立页极速留电条 / 快捷按钮仅带了 visitorId 未传 conversationId，自动关联并回写该访客同站点近 2 小时最近会话
    if (!effectiveConvId && params.visitorId) {
      const recentConvRes = await this.db.pool.query(
        `SELECT id FROM conversations
         WHERE tenant_id = $1 AND site_id = $2 AND visitor_id = $3
           AND updated_at >= NOW() - INTERVAL '2 hours'
         ORDER BY updated_at DESC
         LIMIT 1`,
        [DEFAULT_TENANT_ID, params.siteId, params.visitorId],
      );
      if (recentConvRes.rows[0]?.id) {
        effectiveConvId = String(recentConvRes.rows[0].id);
        await this.db.pool.query(
          `UPDATE leads SET conversation_id = COALESCE(conversation_id, $1) WHERE id = $2 AND tenant_id = $3`,
          [effectiveConvId, leadId, DEFAULT_TENANT_ID],
        );
      }
    }

    if (effectiveConvId) {
      await this.db.pool.query(
        `UPDATE conversations
         SET lead_captured = TRUE, sentiment = '高意向', updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2`,
        [effectiveConvId, DEFAULT_TENANT_ID],
      );
    }

    if (params.visitorId && (name || phone || wechat)) {
      await this.db.pool.query(
        `UPDATE visitors
         SET name = CASE WHEN $1 <> '' THEN $1 ELSE name END,
             attributes_json = COALESCE(attributes_json, '{}'::jsonb) || $2::jsonb,
             updated_at = NOW()
         WHERE id = $3`,
        [
          name,
          JSON.stringify({
            ...(phone ? { phone: maskPhone(phone) } : {}),
            ...(wechat ? { wechat } : {}),
          }),
          params.visitorId,
        ],
      );
    }

    await this.logActivity({
      leadId,
      activityType: isMerged ? 'merged' : 'created',
      actorLabel: params.actorLabel || dbChannel,
      summary: isMerged
        ? `合并重复线索提交（第 ${leadRow.submit_count} 次，来源：${dbChannel}）`
        : `通过「${dbChannel}」录入新线索，等待 AI 结构化清洗`,
      detail: { channel: dbChannel, submitCount: Number(leadRow.submit_count ?? 1) },
    });

    this.realtime.emitLeadCaptured({
      leadId,
      siteId: params.siteId,
      siteName: params.siteName,
      conversationId: params.conversationId || null,
      phone: phone ? maskPhone(phone) : '',
      wechat: wechat || '',
      name: name || '',
      captureChannel: dbChannel,
      submitCount: Number(leadRow.submit_count ?? 1),
      cleanStatus: String(leadRow.clean_status || 'pending'),
    });

    if (!params.skipClean) {
      if (params.syncClean) {
        const cleaned = await this.cleanLeadById(
          leadId,
          params.actorLabel || 'AI 自动清洗',
          params.rawText || '',
        );
        if (cleaned) return cleaned;
      } else {
        // Fire-and-forget background AI structured cleaning so widget chat/form stays instant
        void this.cleanLeadById(leadId, 'AI 自动清洗', params.rawText || '').catch(() => {
          // non-fatal
        });
      }
    }

    return this.getLeadWithSiteRow(leadId);
  }

  async getLeadWithSiteRow(leadId: string) {
    const res = await this.db.pool.query(
      `SELECT l.*, s.name AS site_name, s.theme_json AS site_theme_json
       FROM leads l
       JOIN sites s ON s.id = l.site_id
       WHERE l.id = $1 AND l.tenant_id = $2`,
      [leadId, DEFAULT_TENANT_ID],
    );
    return res.rows[0] ? formatLeadRow(res.rows[0]) : null;
  }

  async cleanLeadById(
    leadId: string,
    actorLabel = 'AI 清洗引擎',
    extraRawText = '',
  ) {
    const res = await this.db.pool.query(
      `SELECT l.*, s.name AS site_name, s.chat_mode, s.marketing_config_json
       FROM leads l
       JOIN sites s ON s.id = l.site_id
       WHERE l.id = $1 AND l.tenant_id = $2`,
      [leadId, DEFAULT_TENANT_ID],
    );
    const cur = res.rows[0];
    if (!cur) throw new NotFoundException('Lead not found');

    const siteCfg = normalizeMarketingConfig(
      cur.marketing_config_json,
      String(cur.site_name),
      normalizeChatMode(cur.chat_mode),
    );
    const customFieldDefs = siteCfg.leadFormConfig.customFields || [];

    let messages: Array<{ senderType: string; content: string; internalNote: boolean }> = [];
    if (cur.conversation_id) {
      const msgRes = await this.db.pool.query(
        `SELECT sender_type, content, internal_note
         FROM messages
         WHERE conversation_id = $1 AND internal_note = FALSE
         ORDER BY created_at ASC LIMIT 24`,
        [cur.conversation_id],
      );
      messages = msgRes.rows.map((m) => ({
        senderType: String(m.sender_type),
        content: String(m.content),
        internalNote: Boolean(m.internal_note),
      }));
    }

    const rawPayload =
      cur.raw_payload_json && typeof cur.raw_payload_json === 'object'
        ? (cur.raw_payload_json as Record<string, unknown>)
        : {};
    const latestSub =
      rawPayload.latest && typeof rawPayload.latest === 'object'
        ? (rawPayload.latest as Record<string, unknown>)
        : rawPayload;

    const latestRawText = String(latestSub.rawText || '').trim();
    const trimmedExtra = extraRawText.trim();
    const rawText =
      trimmedExtra && trimmedExtra !== latestRawText
        ? [trimmedExtra, latestRawText].filter(Boolean).join('\n')
        : latestRawText || trimmedExtra;

    const aiRes = await this.ai.cleanLead({
      tenantId: DEFAULT_TENANT_ID,
      siteId: String(cur.site_id),
      siteName: String(cur.site_name),
      rawText,
      rawForm: latestSub,
      messages,
      existingLead: {
        phone: cur.phone || '',
        wechat: cur.wechat || '',
        name: cur.name || '',
        company: cur.company || '',
        email: cur.email || '',
        city: cur.city || '',
        budget: cur.budget || '',
        intentSummary: cur.intent_summary || '',
        customFields: cur.custom_fields_json || {},
      },
      customFieldDefs,
    });

    const cleaned: LeadCleanResult =
      aiRes || this.buildLocalFallbackClean(rawText, latestSub, String(cur.site_name));

    // Guard against unique index conflict if AI extracted a phone that already belongs to another lead
    let safePhone = cleaned.phone || String(cur.phone || '');
    if (safePhone && safePhone !== String(cur.phone || '')) {
      const dupPhone = await this.db.pool.query(
        `SELECT id FROM leads WHERE tenant_id = $1 AND site_id = $2 AND phone = $3 AND id <> $4 LIMIT 1`,
        [DEFAULT_TENANT_ID, cur.site_id, safePhone, leadId],
      );
      if (dupPhone.rows[0]) {
        safePhone = String(cur.phone || '');
      }
    }

    let safeWechat = cleaned.wechat || String(cur.wechat || '');
    if (!safePhone && safeWechat && safeWechat !== String(cur.wechat || '')) {
      const dupWx = await this.db.pool.query(
        `SELECT id FROM leads WHERE tenant_id = $1 AND site_id = $2 AND phone = '' AND wechat = $3 AND id <> $4 LIMIT 1`,
        [DEFAULT_TENANT_ID, cur.site_id, safeWechat, leadId],
      );
      if (dupWx.rows[0]) {
        safeWechat = String(cur.wechat || '');
      }
    }

    const prevCustom =
      cur.custom_fields_json && typeof cur.custom_fields_json === 'object'
        ? (cur.custom_fields_json as Record<string, string>)
        : {};
    const mergedCustom = { ...prevCustom, ...(cleaned.customFields || {}) };

    await this.db.pool.query(
      `UPDATE leads
       SET phone = $1,
           wechat = $2,
           name = COALESCE(NULLIF($3, ''), name),
           company = COALESCE(NULLIF($4, ''), company),
           email = COALESCE(NULLIF($5, ''), email),
           city = COALESCE(NULLIF($6, ''), city),
           budget = COALESCE(NULLIF($7, ''), budget),
           intent_summary = COALESCE(NULLIF($8, ''), intent_summary),
           intent_level = $9,
           lead_score = $10,
           tags_json = $11::jsonb,
           custom_fields_json = $12::jsonb,
           clean_status = $13,
           ai_confidence = $14,
           ai_cleaned_at = NOW(),
           clean_notes = $15,
           clean_mode = $16,
           updated_at = NOW()
       WHERE id = $17 AND tenant_id = $18`,
      [
        safePhone,
        safeWechat,
        cleaned.name,
        cleaned.company,
        cleaned.email,
        cleaned.city,
        cleaned.budget,
        cleaned.intentSummary,
        cleaned.intentLevel,
        cleaned.leadScore,
        JSON.stringify(cleaned.tags || []),
        JSON.stringify(mergedCustom),
        cleaned.cleanStatus,
        cleaned.confidence,
        cleaned.cleanNotes,
        cleaned.cleanMode,
        leadId,
        DEFAULT_TENANT_ID,
      ],
    );

    if (cur.visitor_id && cleaned.name) {
      await this.db.pool.query(
        `UPDATE visitors SET name = CASE WHEN name IN ('网页访客', '匿名访客', '') THEN $1 ELSE name END WHERE id = $2`,
        [cleaned.name, cur.visitor_id],
      );
    }

    await this.logActivity({
      leadId,
      activityType: 'ai_cleaned',
      actorLabel,
      summary: `AI 结构化清洗完成（${cleaned.intentLevel} 类 / ${cleaned.leadScore} 分）：${cleaned.cleanNotes}`,
      detail: {
        cleanStatus: cleaned.cleanStatus,
        cleanMode: cleaned.cleanMode,
        confidence: cleaned.confidence,
        intentLevel: cleaned.intentLevel,
        leadScore: cleaned.leadScore,
      },
    });

    this.realtime.emitLeadCaptured({
      leadId,
      siteId: String(cur.site_id),
      siteName: String(cur.site_name),
      conversationId: cur.conversation_id ? String(cur.conversation_id) : null,
      phone: safePhone ? maskPhone(safePhone) : '',
      wechat: safeWechat,
      name: cleaned.name || String(cur.name || ''),
      cleanStatus: cleaned.cleanStatus,
      cleaned: true,
    });

    return this.getLeadWithSiteRow(leadId);
  }
}
