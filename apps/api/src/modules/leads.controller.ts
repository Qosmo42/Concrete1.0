import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { AuditService } from '../common/audit.service.js';
import { Public, RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';
import { formatLeadRow, LeadsService, normalizeChinaPhone } from './leads.service.js';
import { EvolutionService } from './evolution.service.js';
import { buildDirectConvConvertedSql } from '../lib/unconverted-analytics.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const updateLeadSchema = z.object({
  status: z.enum(['new', 'contacted', 'qualified', 'closed', 'invalid']).optional(),
  notes: z.string().max(4000).optional(),
  phone: z.string().max(40).optional(),
  wechat: z.string().max(100).optional(),
  name: z.string().max(100).optional(),
  company: z.string().max(140).optional(),
  email: z.string().max(140).optional(),
  city: z.string().max(80).optional(),
  budget: z.string().max(100).optional(),
  intentSummary: z.string().max(1000).optional(),
  intentLevel: z.enum(['A', 'B', 'C']).optional(),
  leadScore: z.number().int().min(0).max(100).optional(),
  tags: z.array(z.string().max(30)).max(10).optional(),
  customFields: z.record(z.string().max(300)).optional(),
  cleanStatus: z.enum(['pending', 'cleaned', 'needs_review', 'invalid']).optional(),
  ownerName: z.string().max(80).optional(),
  nextFollowUpAt: z.string().nullable().optional(),
});

const createLeadSchema = z.object({
  siteId: z.string().uuid(),
  phone: z.string().max(40).optional(),
  wechat: z.string().max(100).optional(),
  name: z.string().max(100).optional(),
  company: z.string().max(140).optional(),
  email: z.string().max(140).optional(),
  city: z.string().max(80).optional(),
  budget: z.string().max(100).optional(),
  intentSummary: z.string().max(1000).optional(),
  notes: z.string().max(2000).optional(),
  sourceUrl: z.string().max(1000).optional(),
  customFields: z.record(z.unknown()).optional(),
  rawText: z.string().max(6000).optional(),
  captureChannel: z.enum(['manual', 'ai_paste', 'webhook_ingest']).default('manual'),
  useAiClean: z.boolean().default(true),
});

const parsePreviewSchema = z.object({
  siteId: z.string().uuid().optional(),
  rawText: z.string().max(6000).default(''),
  rawForm: z.record(z.unknown()).optional(),
  conversationId: z.string().uuid().optional(),
});

const publicIngestSchema = z.object({
  siteKey: z.string().min(1).max(120),
  phone: z.string().max(40).optional(),
  wechat: z.string().max(100).optional(),
  name: z.string().max(100).optional(),
  company: z.string().max(140).optional(),
  email: z.string().max(140).optional(),
  city: z.string().max(80).optional(),
  budget: z.string().max(100).optional(),
  intentSummary: z.string().max(1000).optional(),
  sourceUrl: z.string().max(1000).optional(),
  rawText: z.string().max(6000).optional(),
  form: z.record(z.unknown()).optional(),
  customFields: z.record(z.unknown()).optional(),
  syncClean: z.boolean().default(true),
});

const batchCleanSchema = z.object({
  siteId: z.string().uuid().optional(),
  leadIds: z.array(z.string().uuid()).max(20).optional(),
  onlyPending: z.boolean().default(true),
});

function csvSafeCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.ip || 'unknown';
}

@ApiTags('leads')
@Controller('v1/leads')
export class LeadsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly leadsService: LeadsService,
    private readonly evolutionService: EvolutionService,
  ) {}

  @RequireScopes('read')
  @Get()
  async listLeads(
    @Query('siteId') siteId?: string,
    @Query('status') status?: string,
    @Query('intentLevel') intentLevel?: string,
    @Query('cleanStatus') cleanStatus?: string,
    @Query('captureChannel') captureChannel?: string,
    @Query('q') q?: string,
  ) {
    const params: unknown[] = [DEFAULT_TENANT_ID];
    const where: string[] = ['l.tenant_id = $1'];

    if (siteId && siteId !== 'all' && UUID_RE.test(siteId)) {
      params.push(siteId);
      where.push(`l.site_id = $${params.length}`);
    }
    if (status && status !== 'all') {
      params.push(status);
      where.push(`l.status = $${params.length}`);
    }
    if (intentLevel && ['A', 'B', 'C'].includes(intentLevel)) {
      params.push(intentLevel);
      where.push(`l.intent_level = $${params.length}`);
    }
    if (cleanStatus && cleanStatus !== 'all') {
      params.push(cleanStatus);
      where.push(`l.clean_status = $${params.length}`);
    }
    if (captureChannel && captureChannel !== 'all') {
      params.push(captureChannel);
      where.push(`l.capture_channel = $${params.length}`);
    }
    if (q && q.trim()) {
      params.push(`%${q.trim()}%`);
      where.push(
        `(l.phone ILIKE $${params.length} OR l.wechat ILIKE $${params.length} OR l.name ILIKE $${params.length} OR l.company ILIKE $${params.length} OR l.city ILIKE $${params.length} OR l.email ILIKE $${params.length} OR l.intent_summary ILIKE $${params.length} OR l.tags_json::text ILIKE $${params.length} OR l.custom_fields_json::text ILIKE $${params.length} OR s.name ILIKE $${params.length})`,
      );
    }

    const summaryParams: unknown[] = [DEFAULT_TENANT_ID];
    const summarySiteClause =
      siteId && siteId !== 'all' && UUID_RE.test(siteId)
        ? (summaryParams.push(siteId), ` AND site_id = $2`)
        : '';

    const [rowsRes, summaryRes] = await Promise.all([
      this.db.pool.query(
        `SELECT l.*, s.name AS site_name, s.theme_json AS site_theme_json
         FROM leads l
         JOIN sites s ON s.id = l.site_id
         WHERE ${where.join(' AND ')}
         ORDER BY l.updated_at DESC
         LIMIT 300`,
        params,
      ),
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status = 'new')::int AS new_count,
           COUNT(*) FILTER (WHERE status = 'contacted')::int AS contacted_count,
           COUNT(*) FILTER (WHERE status = 'qualified')::int AS qualified_count,
           COUNT(*) FILTER (WHERE status = 'closed')::int AS won_count,
           COUNT(*) FILTER (WHERE status = 'invalid' OR clean_status = 'invalid')::int AS invalid_count,
           COUNT(*) FILTER (WHERE intent_level = 'A' AND clean_status <> 'invalid')::int AS high_intent_count,
           COUNT(*) FILTER (WHERE clean_status = 'cleaned')::int AS cleaned_count,
           COUNT(*) FILTER (WHERE clean_status = 'pending')::int AS pending_clean_count,
           COUNT(*) FILTER (WHERE clean_status = 'needs_review')::int AS needs_review_count
         FROM leads
         WHERE tenant_id = $1${summarySiteClause}`,
        summaryParams,
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      items: rowsRes.rows.map((r) => formatLeadRow(r)),
      summary: {
        total: Number(s.total ?? 0),
        newCount: Number(s.new_count ?? 0),
        contactedCount: Number(s.contacted_count ?? 0),
        qualifiedCount: Number(s.qualified_count ?? 0),
        wonCount: Number(s.won_count ?? 0),
        invalidCount: Number(s.invalid_count ?? 0),
        highIntentCount: Number(s.high_intent_count ?? 0),
        cleanedCount: Number(s.cleaned_count ?? 0),
        pendingCleanCount: Number(s.pending_clean_count ?? 0),
        needsReviewCount: Number(s.needs_review_count ?? 0),
      },
    };
  }

  @RequireScopes('read')
  @Get('export')
  async exportLeadsCsv(
    @Query('siteId') siteId: string | undefined,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const params: unknown[] = [DEFAULT_TENANT_ID];
    const where: string[] = ['l.tenant_id = $1'];
    if (siteId && siteId !== 'all' && UUID_RE.test(siteId)) {
      params.push(siteId);
      where.push(`l.site_id = $${params.length}`);
    }

    const rowsRes = await this.db.pool.query(
      `SELECT l.*, s.name AS site_name
       FROM leads l
       JOIN sites s ON s.id = l.site_id
       WHERE ${where.join(' AND ')}
       ORDER BY l.updated_at DESC`,
      params,
    );

    const statusLabels: Record<string, string> = {
      new: '待回电',
      contacted: '已联系',
      qualified: '高意向',
      closed: '已成交/归档',
      invalid: '无效/过滤',
    };
    const cleanLabels: Record<string, string> = {
      pending: '待清洗',
      cleaned: 'AI已清洗',
      needs_review: '待复核',
      invalid: '疑似无效',
    };
    const channelLabels: Record<string, string> = {
      inline_card: '内联留电卡',
      chat_auto_extract: '对话自动识别',
      quick_button: '快捷预约按钮',
      standalone_bar: '独立页极速留电',
      webhook_ingest: '外部表单/Agent接入',
      ai_paste: 'AI文本解析录入',
      manual: '人工录入',
    };
    const entryLabels: Record<string, string> = {
      widget_embedded: '页内悬浮窗',
      widget_redirect: '官网跳独立页',
      widget_popout: '浮窗切独立页',
      standalone_direct: '独立页直链',
      faq_portal: 'FAQ帮助中心',
    };

    // Collect union of custom field keys across exported rows
    const customKeys: string[] = [];
    const customKeySet = new Set<string>();
    for (const r of rowsRes.rows) {
      const cf =
        r.custom_fields_json && typeof r.custom_fields_json === 'object'
          ? (r.custom_fields_json as Record<string, unknown>)
          : {};
      for (const k of Object.keys(cf)) {
        if (!customKeySet.has(k)) {
          customKeySet.add(k);
          customKeys.push(k);
        }
      }
    }

    const header = [
      '所属站点',
      '手机号',
      '微信号',
      '称呼',
      '公司/机构',
      '城市',
      '邮箱',
      '预算/规模',
      '意向等级',
      'AI评分',
      '标签',
      '清洗状态',
      'AI清洗说明',
      '跟进状态',
      '负责人',
      '获取渠道',
      '入口形态',
      '提交次数',
      'AI结构化需求摘要',
      '来源页面',
      '跟进备注',
      ...customKeys.map((k) => `自定义:${k}`),
      '首次留资时间',
      '最近更新时间',
    ];
    const lines = [header.map(csvSafeCell).join(',')];
    for (const r of rowsRes.rows) {
      const cf =
        r.custom_fields_json && typeof r.custom_fields_json === 'object'
          ? (r.custom_fields_json as Record<string, unknown>)
          : {};
      const tags = Array.isArray(r.tags_json) ? (r.tags_json as string[]).join(' / ') : '';
      lines.push(
        [
          r.site_name || '',
          r.phone || '',
          r.wechat || '',
          r.name || '',
          r.company || '',
          r.city || '',
          r.email || '',
          r.budget || '',
          r.intent_level || 'B',
          r.lead_score ?? 60,
          tags,
          cleanLabels[String(r.clean_status)] || r.clean_status || '',
          r.clean_notes || '',
          statusLabels[String(r.status)] || r.status,
          r.owner_name || '',
          channelLabels[String(r.capture_channel)] || r.capture_channel,
          entryLabels[String(r.entry_channel || 'widget_embedded')] || r.entry_channel || '页内悬浮窗',
          r.submit_count ?? 1,
          r.intent_summary || '',
          r.source_url || '',
          r.notes || '',
          ...customKeys.map((k) => cf[k] ?? ''),
          r.created_at ? new Date(r.created_at).toISOString() : '',
          r.updated_at ? new Date(r.updated_at).toISOString() : '',
        ]
          .map(csvSafeCell)
          .join(','),
      );
    }

    await this.audit.log({
      actor: req.actor,
      action: 'leads.export',
      resourceType: 'lead',
      summary: `导出线索 CSV（共 ${rowsRes.rows.length} 条）`,
      meta: { siteId: siteId || 'all', count: rowsRes.rows.length },
    });

    const csv = '\uFEFF' + lines.join('\r\n');
    const filename = `omnidesk-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @RequireScopes('read')
  @Get(':id')
  async getLeadDetail(@Param('id') id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid lead id');
    const item = await this.leadsService.getLeadWithSiteRow(id);
    if (!item) throw new NotFoundException('Lead not found');

    const [actRes, siteInfo, leadInsight] = await Promise.all([
      this.db.pool.query(
        `SELECT id, activity_type, actor_label, summary, detail_json, created_at
         FROM lead_activities
         WHERE lead_id = $1 AND tenant_id = $2
         ORDER BY created_at DESC
         LIMIT 50`,
        [id, DEFAULT_TENANT_ID],
      ),
      this.leadsService.getSiteCustomFieldDefs(item.siteId),
      item.conversationId
        ? this.evolutionService.getInsightForConversation(item.conversationId)
        : Promise.resolve(null),
    ]);

    return {
      item,
      leadInsight,
      customFieldDefs: siteInfo.customFieldDefs,
      activities: actRes.rows.map((a) => ({
        id: String(a.id),
        activityType: String(a.activity_type),
        actorLabel: String(a.actor_label || 'system'),
        summary: String(a.summary || ''),
        detail: a.detail_json || {},
        createdAt: a.created_at,
      })),
    };
  }

  @RequireScopes('ops:write')
  @Post('parse-preview')
  async parsePreview(@Body() body: unknown) {
    const parsed = parsePreviewSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const result = await this.leadsService.previewClean({
      siteId: d.siteId,
      rawText: d.rawText,
      rawForm: d.rawForm,
      conversationId: d.conversationId,
    });
    return { result };
  }

  @RequireScopes('ops:write')
  @Post()
  async createLead(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createLeadSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const siteRes = await this.db.pool.query(
      `SELECT id, name FROM sites WHERE id = $1 AND tenant_id = $2`,
      [d.siteId, DEFAULT_TENANT_ID],
    );
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found');

    const item = await this.leadsService.upsertLead({
      siteId: String(site.id),
      siteName: String(site.name),
      phone: d.phone,
      wechat: d.wechat,
      name: d.name,
      company: d.company,
      email: d.email,
      city: d.city,
      budget: d.budget,
      intentSummary: d.intentSummary,
      notes: d.notes,
      sourceUrl: d.sourceUrl,
      customFields: d.customFields,
      rawText: d.rawText,
      captureChannel: d.rawText ? 'ai_paste' : d.captureChannel,
      actorLabel: req.actor?.actorLabel || 'admin',
      syncClean: d.useAiClean,
      skipClean: !d.useAiClean,
    });

    await this.audit.log({
      actor: req.actor,
      action: 'leads.create',
      resourceType: 'lead',
      resourceId: item?.id,
      summary: `后台录入线索 ${item?.phone || item?.wechat || item?.name || item?.id}（AI清洗=${d.useAiClean ? '是' : '否'}）`,
    });

    return { item };
  }

  @Public()
  @Post('ingest')
  async publicIngestLead(@Body() body: unknown, @Req() req: Request) {
    const parsed = publicIngestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const siteRes = await this.db.pool.query(
      `SELECT id, name FROM sites WHERE site_key = $1 AND tenant_id = $2`,
      [d.siteKey, DEFAULT_TENANT_ID],
    );
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('Site not found for siteKey');

    const rl = await this.redis.checkRateLimit(`lead_ingest:${site.id}:${extractClientIp(req)}`, 30, 60);
    if (!rl.allowed) {
      throw new HttpException('线索推送过于频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const extraForm = d.form || {};
    const mergedCustom = {
      ...(extraForm.customFields && typeof extraForm.customFields === 'object'
        ? (extraForm.customFields as Record<string, unknown>)
        : {}),
      ...(d.customFields || {}),
    };

    const item = await this.leadsService.upsertLead({
      siteId: String(site.id),
      siteName: String(site.name),
      phone: d.phone || (extraForm.phone ? String(extraForm.phone) : undefined),
      wechat: d.wechat || (extraForm.wechat ? String(extraForm.wechat) : undefined),
      name: d.name || (extraForm.name ? String(extraForm.name) : undefined),
      company: d.company || (extraForm.company ? String(extraForm.company) : undefined),
      email: d.email || (extraForm.email ? String(extraForm.email) : undefined),
      city: d.city || (extraForm.city ? String(extraForm.city) : undefined),
      budget: d.budget || (extraForm.budget ? String(extraForm.budget) : undefined),
      intentSummary:
        d.intentSummary || (extraForm.intentSummary ? String(extraForm.intentSummary) : undefined),
      sourceUrl: d.sourceUrl || (extraForm.sourceUrl ? String(extraForm.sourceUrl) : undefined),
      customFields: mergedCustom,
      rawPayload: extraForm,
      rawText: d.rawText,
      captureChannel: 'webhook_ingest',
      actorLabel: '外部表单/Agent接入',
      syncClean: d.syncClean,
    });

    return { ok: true, item };
  }

  @RequireScopes('ops:write')
  @Post('batch-clean')
  async batchCleanLeads(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = batchCleanSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    let ids: string[] = [];
    if (d.leadIds && d.leadIds.length > 0) {
      ids = d.leadIds;
    } else {
      const params: unknown[] = [DEFAULT_TENANT_ID];
      const where: string[] = ['tenant_id = $1'];
      if (d.siteId) {
        params.push(d.siteId);
        where.push(`site_id = $${params.length}`);
      }
      if (d.onlyPending) {
        where.push(`clean_status IN ('pending', 'needs_review')`);
      }
      const rows = await this.db.pool.query(
        `SELECT id FROM leads WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 20`,
        params,
      );
      ids = rows.rows.map((r) => String(r.id));
    }

    let cleanedCount = 0;
    const errors: Array<{ id: string; error: string }> = [];
    for (const id of ids) {
      try {
        await this.leadsService.cleanLeadById(id, req.actor?.actorLabel || '批量 AI 清洗');
        cleanedCount++;
      } catch (err) {
        errors.push({ id, error: err instanceof Error ? err.message : 'clean failed' });
      }
    }

    await this.audit.log({
      actor: req.actor,
      action: 'leads.batch_clean',
      resourceType: 'lead',
      summary: `批量执行 AI 线索结构化清洗（成功 ${cleanedCount}/${ids.length} 条）`,
      meta: { total: ids.length, cleanedCount, errors },
    });

    return { total: ids.length, cleanedCount, errors };
  }

  @RequireScopes('ops:write')
  @Post(':id/clean')
  async cleanSingleLead(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid lead id');
    const item = await this.leadsService.cleanLeadById(id, req.actor?.actorLabel || '手动触发 AI 清洗');
    await this.audit.log({
      actor: req.actor,
      action: 'leads.clean',
      resourceType: 'lead',
      resourceId: id,
      summary: `触发单条线索 AI 结构化清洗（${item?.phone || item?.wechat || id}）`,
    });
    return { item };
  }

  @RequireScopes('ops:write')
  @Patch(':id')
  async updateLead(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid lead id');
    const parsed = updateLeadSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const existing = await this.db.pool.query(
      `SELECT * FROM leads WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const cur = existing.rows[0];
    if (!cur) throw new NotFoundException('Lead not found');

    const d = parsed.data;
    const nextPhone = d.phone !== undefined ? normalizeChinaPhone(d.phone) || d.phone.trim() : cur.phone;
    const nextWechat = d.wechat !== undefined ? d.wechat.trim() : cur.wechat;
    const nextStatus = d.status ?? cur.status;
    const nextNotes = d.notes !== undefined ? d.notes : cur.notes;

    if (nextPhone && nextPhone !== cur.phone) {
      const dupPhone = await this.db.pool.query(
        `SELECT id FROM leads WHERE tenant_id = $1 AND site_id = $2 AND phone = $3 AND id <> $4 LIMIT 1`,
        [DEFAULT_TENANT_ID, cur.site_id, nextPhone, id],
      );
      if (dupPhone.rows[0]) {
        throw new BadRequestException('该站点已存在相同手机号的线索，无法重复修改');
      }
    }
    if (!nextPhone && nextWechat && nextWechat !== cur.wechat) {
      const dupWx = await this.db.pool.query(
        `SELECT id FROM leads WHERE tenant_id = $1 AND site_id = $2 AND phone = '' AND wechat = $3 AND id <> $4 LIMIT 1`,
        [DEFAULT_TENANT_ID, cur.site_id, nextWechat, id],
      );
      if (dupWx.rows[0]) {
        throw new BadRequestException('该站点已存在相同微信号的线索，无法重复修改');
      }
    }

    await this.db.pool.query(
      `UPDATE leads
       SET status = $1,
           notes = $2,
           phone = $3,
           wechat = $4,
           name = $5,
           company = $6,
           email = $7,
           city = $8,
           budget = $9,
           intent_summary = $10,
           intent_level = $11,
           lead_score = $12,
           tags_json = $13::jsonb,
           custom_fields_json = $14::jsonb,
           clean_status = $15,
           owner_name = $16,
           next_follow_up_at = $17,
           updated_at = NOW()
       WHERE id = $18 AND tenant_id = $19`,
      [
        nextStatus,
        nextNotes,
        nextPhone,
        nextWechat,
        d.name !== undefined ? d.name.trim() : cur.name,
        d.company !== undefined ? d.company.trim() : cur.company,
        d.email !== undefined ? d.email.trim().toLowerCase() : cur.email,
        d.city !== undefined ? d.city.trim() : cur.city,
        d.budget !== undefined ? d.budget.trim() : cur.budget,
        d.intentSummary !== undefined ? d.intentSummary.trim() : cur.intent_summary,
        d.intentLevel ?? cur.intent_level ?? 'B',
        d.leadScore !== undefined ? d.leadScore : cur.lead_score ?? 60,
        JSON.stringify(d.tags !== undefined ? d.tags : cur.tags_json || []),
        JSON.stringify(d.customFields !== undefined ? d.customFields : cur.custom_fields_json || {}),
        d.cleanStatus ?? cur.clean_status ?? 'pending',
        d.ownerName !== undefined ? d.ownerName.trim() : cur.owner_name || '',
        d.nextFollowUpAt !== undefined ? (d.nextFollowUpAt || null) : cur.next_follow_up_at,
        id,
        DEFAULT_TENANT_ID,
      ],
    );

    const actorLabel = req.actor?.actorLabel || 'admin';
    if (d.status && d.status !== cur.status) {
      if (cur.conversation_id || cur.visitor_id) {
        await this.db.pool.query(
          `UPDATE conversations c
           SET lead_captured = EXISTS (
             SELECT 1 FROM leads l
             WHERE l.tenant_id = c.tenant_id
               AND l.status != 'invalid'
               AND (
                 l.conversation_id = c.id
                 OR (
                   l.visitor_id IS NOT NULL
                   AND l.visitor_id = c.visitor_id
                   AND l.site_id = c.site_id
                   AND l.created_at >= c.created_at - INTERVAL '2 hours'
                   AND l.created_at <= c.updated_at + INTERVAL '2 hours'
                 )
               )
           )
           WHERE c.tenant_id = $1
             AND (
               ($2::uuid IS NOT NULL AND c.id = $2)
               OR ($3::uuid IS NOT NULL AND c.visitor_id = $3 AND c.site_id = $4)
             )`,
          [DEFAULT_TENANT_ID, cur.conversation_id || null, cur.visitor_id || null, cur.site_id],
        );
        await this.db.pool.query(
          `DELETE FROM lead_conversation_insights i
           USING conversations c
           WHERE i.conversation_id = c.id
             AND i.tenant_id = $1
             AND (
               i.lead_id = $2::uuid
               OR ($3::uuid IS NOT NULL AND c.id = $3)
               OR ($4::uuid IS NOT NULL AND c.visitor_id = $4 AND c.site_id = $5)
             )
             AND NOT (${buildDirectConvConvertedSql('c')})`,
          [DEFAULT_TENANT_ID, id, cur.conversation_id || null, cur.visitor_id || null, cur.site_id],
        );
      }
      await this.leadsService.logActivity({
        leadId: id,
        activityType: 'status_changed',
        actorLabel,
        summary: `跟进状态由「${cur.status}」更新为「${d.status}」`,
        detail: { from: cur.status, to: d.status },
      });
    } else if (d.notes !== undefined && d.notes !== cur.notes) {
      await this.leadsService.logActivity({
        leadId: id,
        activityType: 'note_added',
        actorLabel,
        summary: `更新跟进备注：${d.notes.slice(0, 120) || '（已清空）'}`,
      });
    } else {
      await this.leadsService.logActivity({
        leadId: id,
        activityType: 'edited',
        actorLabel,
        summary: '手动修订线索结构化档案字段',
      });
    }

    const item = await this.leadsService.getLeadWithSiteRow(id);

    await this.audit.log({
      actor: req.actor,
      action: 'leads.update',
      resourceType: 'lead',
      resourceId: id,
      summary: `更新线索 ${nextPhone || nextWechat || id}（状态：${nextStatus}）`,
    });

    return { item };
  }

  @RequireScopes('ops:write')
  @Delete(':id')
  async deleteLead(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid lead id');
    const res = await this.db.pool.query(
      `DELETE FROM leads WHERE id = $1 AND tenant_id = $2 RETURNING phone, wechat, site_id, conversation_id, visitor_id`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('Lead not found');
    const delRow = res.rows[0];
    if (delRow.conversation_id || delRow.visitor_id) {
      await this.db.pool.query(
        `UPDATE conversations c
         SET lead_captured = EXISTS (
           SELECT 1 FROM leads l
           WHERE l.tenant_id = c.tenant_id
             AND l.status != 'invalid'
             AND (
               l.conversation_id = c.id
               OR (
                 l.visitor_id IS NOT NULL
                 AND l.visitor_id = c.visitor_id
                 AND l.site_id = c.site_id
                 AND l.created_at >= c.created_at - INTERVAL '2 hours'
                 AND l.created_at <= c.updated_at + INTERVAL '2 hours'
               )
             )
         )
         WHERE c.tenant_id = $1
           AND (
             ($2::uuid IS NOT NULL AND c.id = $2)
             OR ($3::uuid IS NOT NULL AND c.visitor_id = $3 AND c.site_id = $4)
           )`,
        [DEFAULT_TENANT_ID, delRow.conversation_id || null, delRow.visitor_id || null, delRow.site_id],
      );
      await this.db.pool.query(
        `DELETE FROM lead_conversation_insights i
         USING conversations c
         WHERE i.conversation_id = c.id
           AND i.tenant_id = $1
           AND (
             ($2::uuid IS NOT NULL AND c.id = $2)
             OR ($3::uuid IS NOT NULL AND c.visitor_id = $3 AND c.site_id = $4)
           )
           AND NOT (${buildDirectConvConvertedSql('c')})`,
        [DEFAULT_TENANT_ID, delRow.conversation_id || null, delRow.visitor_id || null, delRow.site_id],
      );
    }
    await this.audit.log({
      actor: req.actor,
      action: 'leads.delete',
      resourceType: 'lead',
      resourceId: id,
      summary: `删除线索 ${res.rows[0].phone || res.rows[0].wechat || id}`,
    });
    return { deleted: true, id };
  }
}
