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
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { AuditService } from '../common/audit.service.js';
import { Public, RequireScopes } from '../common/auth.types.js';
import { extractClientIp, type AuthenticatedRequest } from '../common/auth.guard.js';
import { renderSafeMarkdownToHtml } from '../lib/faq-markdown.js';
import { FaqService } from './faq.service.js';
import { FaqPortalRenderService } from './faq-portal-render.service.js';
import { buildDirectConvConvertedSql } from '../lib/unconverted-analytics.js';

const createFaqSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  slug: z.string().max(80).optional(),
  question: z.string().trim().min(3).max(240),
  summary: z.string().max(400).default(''),
  answerMd: z.string().trim().min(5).max(50000),
  category: z.string().trim().min(1).max(60).default('常见问题'),
  keywords: z.array(z.string().trim().min(1).max(80)).default([]),
  audience: z.enum(['public', 'authenticated', 'vip']).default('public'),
  status: z.enum(['draft', 'pending_review', 'published', 'archived']).default('published'),
});

const updateFaqSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  slug: z.string().max(80).optional(),
  question: z.string().trim().min(3).max(240).optional(),
  summary: z.string().max(400).optional(),
  answerMd: z.string().trim().min(5).max(50000).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  keywords: z.array(z.string().trim().min(1).max(80)).optional(),
  audience: z.enum(['public', 'authenticated', 'vip']).optional(),
  status: z.enum(['draft', 'pending_review', 'published', 'archived']).optional(),
  changeSummary: z.string().max(400).optional(),
});

const directQuestionSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  questionText: z.string().trim().min(3).max(2000),
});

const batchScanSchema = z.object({
  limit: z.number().min(1).max(50).default(20),
  force: z.boolean().default(false),
  siteId: z.string().uuid().optional(),
});

const settingsSchema = z.object({
  moduleEnabled: z.boolean().optional(),
  hideMenuWhenDisabled: z.boolean().optional(),
  publicPortalEnabled: z.boolean().optional(),
  globalHubEnabled: z.boolean().optional(),
  disabledPortalAction: z.enum(['not_found', 'redirect', 'maintenance']).optional(),
  disabledRedirectUrl: z.string().max(1000).optional(),
  disabledRedirectStatus: z.union([z.literal(301), z.literal(302)]).optional(),
  cnameTarget: z.string().max(255).optional(),
  defaultThemeKey: z.string().min(1).max(48).optional(),
  autoTriggerOnResolve: z.boolean().optional(),
  autoPublishEnabled: z.boolean().optional(),
  autoPublishConfidence: z.number().min(0.5).max(0.99).optional(),
  requireReviewForUpdates: z.boolean().optional(),
  duplicateSimilarityThreshold: z.number().min(0.35).max(0.92).optional(),
  syncToKnowledgeBase: z.boolean().optional(),
});

const feedbackSchema = z.object({
  helpful: z.boolean(),
});

@ApiTags('faqs')
@Controller('v1')
export class FaqDocsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly faqService: FaqService,
    private readonly portalRender: FaqPortalRenderService,
    private readonly audit: AuditService,
  ) {}

  @RequireScopes('read')
  @Get('faqs')
  async listFaqs(
    @Query('siteId') siteId?: string,
    @Query('scopeMode') scopeMode = 'effective',
    @Query('status') status?: string,
    @Query('audience') audience?: string,
    @Query('q') q?: string,
  ) {
    const [faqRes, siteMap, pendingRevRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM faq_documents WHERE tenant_id = $1 ORDER BY updated_at DESC`,
        [DEFAULT_TENANT_ID],
      ),
      this.faqService.getSiteMap(),
      this.db.pool.query(
        `SELECT faq_id, COUNT(*)::int AS cnt FROM faq_revisions
         WHERE tenant_id = $1 AND status = 'pending_approval' AND action != 'create'
         GROUP BY faq_id`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const referencedConvIds = Array.from(
      new Set(
        faqRes.rows.flatMap((r) =>
          Array.isArray(r.source_conversation_ids)
            ? (r.source_conversation_ids as string[]).filter((cid) => uuidRe.test(String(cid)))
            : [],
        ),
      ),
    );
    const convertedConvsRes =
      referencedConvIds.length > 0
        ? await this.db.pool.query(
            `SELECT c.id::text AS id
             FROM conversations c
             WHERE c.tenant_id = $1
               AND c.id = ANY($2::uuid[])
               AND (${buildDirectConvConvertedSql('c')})`,
            [DEFAULT_TENANT_ID, referencedConvIds],
          )
        : { rows: [] as Array<{ id: string }> };

    const convertedConvSet = new Set<string>(convertedConvsRes.rows.map((r) => String(r.id)));

    const pendingRevMap = new Map<string, number>(
      pendingRevRes.rows.map((r) => [String(r.faq_id), Number(r.cnt)]),
    );

    const all = faqRes.rows.map((r) => {
      const site = r.site_id ? siteMap.get(r.site_id) : null;
      const pendingRevCount = pendingRevMap.get(r.id) || 0;
      const yes = Number(r.helpful_yes ?? 0);
      const no = Number(r.helpful_no ?? 0);
      return {
        id: r.id as string,
        siteId: (r.site_id as string | null) ?? null,
        siteName: site ? site.shortName : '全部站点',
        siteFullName: site ? site.name : '全部站点通用',
        siteKey: site?.siteKey || null,
        slug: String(r.slug),
        publicUrl:
          r.status === 'published' && r.audience === 'public'
            ? site?.primaryFaqDomainUrl
              ? `${site.primaryFaqDomainUrl}/p/${r.slug}`
              : site?.siteKey
                ? `/faq/site/${site.siteKey}/p/${r.slug}`
                : `/faq/p/${r.slug}`
            : null,
        sitePortalEnabled: site ? site.portalEnabled !== false : true,
        question: String(r.question),
        summary: String(r.summary || ''),
        answerMd: String(r.answer_md),
        category: String(r.category || '常见问题'),
        keywords: Array.isArray(r.keywords) ? (r.keywords as string[]) : [],
        audience: String(r.audience),
        status: String(r.status),
        version: Number(r.version ?? 1),
        confidence: Number(r.confidence ?? 0.85),
        sourceConversationCount: Array.isArray(r.source_conversation_ids)
          ? r.source_conversation_ids.length
          : 0,
        buyerSourced: Array.isArray(r.source_conversation_ids)
          ? (r.source_conversation_ids as string[]).some((cid) => convertedConvSet.has(String(cid)))
          : false,
        sourceKbCount: Array.isArray(r.source_kb_ids) ? r.source_kb_ids.length : 0,
        knowledgeSourceId: r.knowledge_source_id || null,
        storageMdUrl: r.storage_md_url || null,
        storageHtmlUrl: r.storage_html_url || null,
        questionHitCount: Number(r.question_hit_count ?? 1),
        pageViews: Number(r.page_views ?? 0),
        helpfulYes: yes,
        helpfulNo: no,
        helpfulRate: yes + no > 0 ? Number(((yes / (yes + no)) * 100).toFixed(1)) : null,
        pendingRevisionCount: pendingRevCount,
        publishedAt: r.published_at,
        updatedAt: r.updated_at,
      };
    });

    const siteScoped = all.filter((f) => {
      if (!siteId || siteId === 'all') return true;
      if (siteId === 'global' || scopeMode === 'global') return f.siteId === null;
      if (scopeMode === 'exclusive') return f.siteId === siteId;
      // Default 'effective': site-specific + global
      return f.siteId === siteId || f.siteId === null;
    });

    const summary = {
      total: siteScoped.length,
      published: siteScoped.filter((f) => f.status === 'published').length,
      publicPages: siteScoped.filter((f) => f.status === 'published' && f.audience === 'public').length,
      pendingReview:
        siteScoped.filter((f) => f.status === 'pending_review').length +
        siteScoped.reduce((acc, f) => acc + (pendingRevMap.get(f.id) || 0), 0),
      totalViews: siteScoped.reduce((a, b) => a + b.pageViews, 0),
      totalQuestionHits: siteScoped.reduce((a, b) => a + b.questionHitCount, 0),
    };

    const items = siteScoped.filter((f) => {
      if (status && status !== 'all' && f.status !== status) return false;
      if (audience && audience !== 'all' && f.audience !== audience) return false;
      if (q && q.trim()) {
        const needle = q.trim().toLowerCase();
        const hay = `${f.question} ${f.summary} ${f.keywords.join(' ')} ${f.category} ${f.slug}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    return { summary, items };
  }

  @RequireScopes('read')
  @Get('faqs/settings')
  async getSettings() {
    return { settings: await this.faqService.getSettings() };
  }

  @RequireScopes('ops:write')
  @Put('faqs/settings')
  async updateSettings(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const updated = await this.faqService.updateSettings(parsed.data);
    await this.audit.log({
      actor: req.actor,
      action: 'faqs.settings.update',
      resourceType: 'faq_settings',
      resourceId: 'tenant_default',
      summary: `更新 FAQ 模块与前台全局策略（module=${updated.moduleEnabled ? '开' : '关'}, portal=${updated.publicPortalEnabled ? '开' : '关'}, hub=${updated.globalHubEnabled ? '开' : '关'}）`,
    });
    return { settings: updated };
  }

  @RequireScopes('read')
  @Get('faqs/portal-preview-data')
  async getPortalPreviewData(@Query('siteId') siteId?: string) {
    return this.portalRender.buildPreviewSnapshot(siteId);
  }

  @RequireScopes('read')
  @Get('faqs/reviews/pending')
  async listPendingRevisions(@Query('siteId') rawSiteId?: string) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId = rawSiteId && rawSiteId !== 'all' && uuidRe.test(rawSiteId) ? rawSiteId : null;
    const params = siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID];
    const siteCond = siteId ? ` AND (f.site_id = $2 OR f.site_id IS NULL)` : '';

    const [revRes, siteMap] = await Promise.all([
      this.db.pool.query(
        `SELECT r.*, f.slug, f.site_id, f.status AS faq_status, f.audience, f.category, f.keywords
         FROM faq_revisions r
         JOIN faq_documents f ON f.id = r.faq_id
         WHERE r.tenant_id = $1 AND r.status = 'pending_approval'${siteCond}
         ORDER BY COALESCE((r.diff_meta_json->>'buyerConverted')::boolean, FALSE) DESC, r.created_at DESC
         LIMIT 50`,
        params,
      ),
      this.faqService.getSiteMap(),
    ]);

    return {
      items: revRes.rows.map((r) => {
        const site = r.site_id ? siteMap.get(r.site_id) : null;
        return {
          id: r.id,
          faqId: r.faq_id,
          slug: r.slug,
          siteName: site ? site.shortName : '全部站点',
          faqStatus: r.faq_status,
          audience: r.audience,
          category: r.category,
          version: Number(r.version),
          action: r.action,
          triggerSource: r.trigger_source,
          triggerConversationId: r.trigger_conversation_id,
          changeSummary: r.change_summary,
          prevQuestion: r.prev_question,
          prevAnswerMd: r.prev_answer_md,
          newQuestion: r.new_question,
          newAnswerMd: r.new_answer_md,
          diffMeta: r.diff_meta_json || {},
          buyerConverted: Boolean((r.diff_meta_json as Record<string, unknown> | null)?.buyerConverted),
          createdBy: r.created_by,
          createdAt: r.created_at,
        };
      }),
    };
  }

  @RequireScopes('read')
  @Get('faqs/jobs')
  async listJobs(@Query('limit') limitRaw = '40', @Query('siteId') rawSiteId?: string) {
    const limit = Math.min(100, Math.max(1, Number(limitRaw) || 40));
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId = rawSiteId && rawSiteId !== 'all' && uuidRe.test(rawSiteId) ? rawSiteId : null;
    const params: unknown[] = siteId ? [DEFAULT_TENANT_ID, siteId, limit] : [DEFAULT_TENANT_ID, limit];
    const siteCond = siteId ? ` AND (j.site_id = $2 OR j.site_id IS NULL)` : '';
    const limitPh = siteId ? '$3' : '$2';

    const [jobsRes, siteMap] = await Promise.all([
      this.db.pool.query(
        `SELECT j.*, f.slug AS target_slug, f.question AS target_question, f.status AS target_status, f.audience AS target_audience
         FROM faq_generation_jobs j
         LEFT JOIN faq_documents f ON f.id = j.target_faq_id
         WHERE j.tenant_id = $1${siteCond}
         ORDER BY j.created_at DESC
         LIMIT ${limitPh}`,
        params,
      ),
      this.faqService.getSiteMap(),
    ]);

    return {
      items: jobsRes.rows.map((r) => {
        const site = r.site_id ? siteMap.get(r.site_id) : null;
        return {
          id: r.id,
          triggerType: r.trigger_type,
          conversationId: r.conversation_id,
          siteId: r.site_id,
          siteName: site ? site.shortName : '全部站点',
          analyzedMessageCount: Number(r.analyzed_message_count ?? 0),
          inputText: r.input_text,
          extractedQuestion: r.extracted_question,
          matchedKeywords: Array.isArray(r.matched_keywords) ? r.matched_keywords : [],
          candidateFaqs: Array.isArray(r.candidate_faqs_json) ? r.candidate_faqs_json : [],
          decision: r.decision,
          decisionReason: r.decision_reason,
          targetFaqId: r.target_faq_id,
          targetSlug: r.target_slug || null,
          targetQuestion: r.target_question || null,
          targetPublicUrl:
            r.target_slug && r.target_status === 'published' && r.target_audience === 'public'
              ? site?.primaryFaqDomainUrl
                ? `${site.primaryFaqDomainUrl}/p/${r.target_slug}`
                : site?.siteKey
                  ? `/faq/site/${site.siteKey}/p/${r.target_slug}`
                  : `/faq/p/${r.target_slug}`
              : null,
          confidence: r.confidence !== null ? Number(r.confidence) : null,
          engineMode: r.engine_mode,
          status: r.status,
          createdAt: r.created_at,
        };
      }),
    };
  }

  @RequireScopes('read')
  @Get('faqs/:id')
  async getFaqDetail(@Param('id') id: string) {
    const [faqRes, revRes, siteMap] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
        [id, DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT * FROM faq_revisions WHERE faq_id = $1 AND tenant_id = $2 ORDER BY created_at DESC LIMIT 30`,
        [id, DEFAULT_TENANT_ID],
      ),
      this.faqService.getSiteMap(),
    ]);

    const f = faqRes.rows[0];
    if (!f) throw new NotFoundException('FAQ not found');

    const site = f.site_id ? siteMap.get(f.site_id) : null;
    const convIds = Array.isArray(f.source_conversation_ids) ? (f.source_conversation_ids as string[]) : [];
    const linkedConvs =
      convIds.length > 0
        ? (
            await this.db.pool.query(
              `SELECT c.id, c.summary, c.status, c.updated_at, v.name AS visitor_name
               FROM conversations c
               JOIN visitors v ON v.id = c.visitor_id
               WHERE c.id = ANY($1::uuid[])
               ORDER BY c.updated_at DESC`,
              [convIds],
            )
          ).rows
        : [];

    return {
      item: {
        id: f.id,
        siteId: f.site_id,
        siteName: site ? site.name : '全部站点通用',
        siteKey: site?.siteKey || null,
        slug: f.slug,
        publicUrl:
          f.status === 'published' && f.audience === 'public'
            ? site?.primaryFaqDomainUrl
              ? `${site.primaryFaqDomainUrl}/p/${f.slug}`
              : site?.siteKey
                ? `/faq/site/${site.siteKey}/p/${f.slug}`
                : `/faq/p/${f.slug}`
            : null,
        question: f.question,
        summary: f.summary,
        answerMd: f.answer_md,
        answerHtml: f.answer_html || renderSafeMarkdownToHtml(String(f.answer_md || '')),
        category: f.category,
        keywords: Array.isArray(f.keywords) ? f.keywords : [],
        audience: f.audience,
        status: f.status,
        version: Number(f.version ?? 1),
        confidence: Number(f.confidence ?? 0.85),
        knowledgeSourceId: f.knowledge_source_id,
        storageMdUrl: f.storage_md_url,
        storageHtmlUrl: f.storage_html_url,
        questionHitCount: Number(f.question_hit_count ?? 1),
        pageViews: Number(f.page_views ?? 0),
        helpfulYes: Number(f.helpful_yes ?? 0),
        helpfulNo: Number(f.helpful_no ?? 0),
        publishedAt: f.published_at,
        updatedAt: f.updated_at,
        revisions: revRes.rows.map((r) => ({
          id: r.id,
          version: Number(r.version),
          action: r.action,
          triggerSource: r.trigger_source,
          triggerConversationId: r.trigger_conversation_id,
          changeSummary: r.change_summary,
          prevQuestion: r.prev_question,
          prevAnswerMd: r.prev_answer_md,
          newQuestion: r.new_question,
          newAnswerMd: r.new_answer_md,
          status: r.status,
          createdBy: r.created_by,
          createdAt: r.created_at,
        })),
        linkedConversations: linkedConvs.map((c) => ({
          id: c.id,
          summary: c.summary,
          status: c.status,
          visitorName: c.visitor_name,
          updatedAt: c.updated_at,
        })),
      },
    };
  }

  @RequireScopes('read')
  @Get('faqs/:id/export')
  async exportFaq(
    @Param('id') id: string,
    @Query('format') format = 'html',
    @Res() res: Response,
  ) {
    const qRes = await this.db.pool.query(
      `SELECT slug, question, summary, answer_md FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const f = qRes.rows[0];
    if (!f) throw new NotFoundException('FAQ not found');

    const safeSlug = String(f.slug).replace(/[^a-zA-Z0-9._-]/g, '-');
    if (format === 'md') {
      const md = `# ${f.question}\n\n${f.summary ? `> ${f.summary}\n\n` : ''}${f.answer_md}`;
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.md"`);
      return res.send(md);
    }
    const html = await this.faqService.renderFaqDetailHtml(String(f.slug), {
      incrementViews: false,
      allowNonPublic: true,
    });
    if (!html) throw new NotFoundException('FAQ render failed');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.html"`);
    return res.send(html);
  }

  @RequireScopes('ops:write')
  @Post('faqs')
  async createFaq(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createFaqSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const actorLabel = req.actor?.actorLabel || '管理员';

    const slug = await this.faqService.allocateUniqueSlug(d.question, d.slug);
    const html = renderSafeMarkdownToHtml(d.answerMd);
    const summary = d.summary.trim() || d.answerMd.replace(/[#>*`\n]+/g, ' ').trim().slice(0, 155);

    const ins = await this.db.pool.query(
      `INSERT INTO faq_documents (
         tenant_id, site_id, slug, question, summary, answer_md, answer_html,
         category, keywords, audience, status, version, confidence, published_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1, 0.99, $12)
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        d.siteId ?? null,
        slug,
        d.question,
        summary,
        d.answerMd,
        html,
        d.category,
        d.keywords,
        d.audience,
        d.status,
        d.status === 'published' ? new Date() : null,
      ],
    );
    const faq = ins.rows[0];

    await this.db.pool.query(
      `INSERT INTO faq_revisions (
         tenant_id, faq_id, version, action, trigger_source, change_summary,
         new_question, new_answer_md, status, created_by
       )
       VALUES ($1, $2, 1, 'create', 'manual', '运营手动创建 FAQ 文档', $3, $4, 'applied', $5)`,
      [DEFAULT_TENANT_ID, faq.id, d.question, d.answerMd, actorLabel],
    );

    await this.faqService.archiveFaqArtifacts(faq.id);
    const settings = await this.faqService.getSettings();
    if (d.status === 'published' && settings.syncToKnowledgeBase) {
      await this.faqService.syncFaqToKnowledgeBase(faq.id);
    }

    await this.audit.log({
      actor: req.actor,
      action: 'faqs.create',
      resourceType: 'faq_document',
      resourceId: String(faq.id),
      summary: `新增 FAQ 文档「${d.question.slice(0, 60)}」`,
    });

    return { item: faq };
  }

  @RequireScopes('ops:write')
  @Patch('faqs/:id')
  async updateFaq(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateFaqSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const actorLabel = req.actor?.actorLabel || '管理员';

    const existingRes = await this.db.pool.query(
      `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const cur = existingRes.rows[0];
    if (!cur) throw new NotFoundException('FAQ not found');

    const nextQuestion = d.question ?? cur.question;
    const nextAnswerMd = d.answerMd ?? cur.answer_md;
    const nextSummary = d.summary !== undefined ? d.summary : cur.summary;
    const nextCategory = d.category ?? cur.category;
    const nextKeywords = d.keywords !== undefined ? d.keywords : cur.keywords;
    const nextAudience = d.audience ?? cur.audience;
    const nextStatus = d.status ?? cur.status;
    const nextSiteId = d.siteId !== undefined ? d.siteId : cur.site_id;
    const nextSlug = d.slug ? await this.faqService.allocateUniqueSlug(nextQuestion, d.slug, id) : cur.slug;
    const contentChanged = nextQuestion !== cur.question || nextAnswerMd !== cur.answer_md;
    const nextVersion = contentChanged ? Number(cur.version || 1) + 1 : Number(cur.version || 1);

    const updated = await this.db.pool.query(
      `UPDATE faq_documents
       SET site_id = $1, slug = $2, question = $3, summary = $4, answer_md = $5, answer_html = $6,
           category = $7, keywords = $8, audience = $9, status = $10, version = $11,
           published_at = CASE WHEN $10 = 'published' THEN COALESCE(published_at, NOW()) ELSE published_at END,
           updated_at = NOW()
       WHERE id = $12 AND tenant_id = $13
       RETURNING *`,
      [
        nextSiteId,
        nextSlug,
        nextQuestion,
        nextSummary,
        nextAnswerMd,
        renderSafeMarkdownToHtml(String(nextAnswerMd)),
        nextCategory,
        nextKeywords,
        nextAudience,
        nextStatus,
        nextVersion,
        id,
        DEFAULT_TENANT_ID,
      ],
    );

    if (contentChanged) {
      await this.db.pool.query(
        `INSERT INTO faq_revisions (
           tenant_id, faq_id, version, action, trigger_source, change_summary,
           prev_question, prev_answer_md, new_question, new_answer_md, status, created_by
         )
         VALUES ($1, $2, $3, 'manual_edit', 'manual', $4, $5, $6, $7, $8, 'applied', $9)`,
        [
          DEFAULT_TENANT_ID,
          id,
          nextVersion,
          d.changeSummary || '人工编辑修订 FAQ 内容',
          cur.question,
          cur.answer_md,
          nextQuestion,
          nextAnswerMd,
          actorLabel,
        ],
      );
    }

    await this.faqService.archiveFaqArtifacts(id);
    const settings = await this.faqService.getSettings();
    if (nextStatus === 'published' && settings.syncToKnowledgeBase) {
      await this.faqService.syncFaqToKnowledgeBase(id);
    } else if (nextStatus !== 'published') {
      await this.faqService.removeFaqFromKnowledgeBase(id, updated.rows[0].knowledge_source_id);
    }

    await this.audit.log({
      actor: req.actor,
      action: 'faqs.update',
      resourceType: 'faq_document',
      resourceId: id,
      summary: `更新 FAQ 文档「${String(nextQuestion).slice(0, 60)}」`,
    });

    return { item: updated.rows[0] };
  }

  @RequireScopes('ops:write')
  @Delete('faqs/:id')
  async deleteFaq(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const existing = await this.db.pool.query(
      `SELECT id, question, knowledge_source_id FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!existing.rows[0]) throw new NotFoundException('FAQ not found');

    if (existing.rows[0].knowledge_source_id) {
      await this.db.pool.query(`DELETE FROM knowledge_sources WHERE id = $1`, [
        existing.rows[0].knowledge_source_id,
      ]);
    }
    await this.db.pool.query(`DELETE FROM faq_documents WHERE id = $1 AND tenant_id = $2`, [
      id,
      DEFAULT_TENANT_ID,
    ]);
    await this.audit.log({
      actor: req.actor,
      action: 'faqs.delete',
      resourceType: 'faq_document',
      resourceId: id,
      summary: `删除 FAQ 文档「${String(existing.rows[0].question || '').slice(0, 60)}」`,
    });
    return { deleted: true, id };
  }

  @RequireScopes('ops:write')
  @Post('faqs/:id/publish')
  async publishFaq(@Param('id') id: string) {
    return { item: await this.faqService.publishFaq(id) };
  }

  @RequireScopes('ops:write')
  @Post('faqs/:id/archive')
  async archiveFaq(@Param('id') id: string) {
    return { item: await this.faqService.archiveFaq(id) };
  }

  @RequireScopes('ops:write')
  @Post('faqs/:id/revisions/:revId/approve')
  async approveRevision(@Param('id') id: string, @Param('revId') revId: string) {
    return { item: await this.faqService.approveRevision(id, revId) };
  }

  @RequireScopes('ops:write')
  @Post('faqs/:id/revisions/:revId/reject')
  async rejectRevision(@Param('id') id: string, @Param('revId') revId: string) {
    return { item: await this.faqService.rejectRevision(id, revId) };
  }

  @RequireScopes('ops:write')
  @Post('faqs/:id/revisions/:revId/rollback')
  async rollbackRevision(
    @Param('id') id: string,
    @Param('revId') revId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return {
      item: await this.faqService.rollbackToRevision(id, revId, req.actor?.actorLabel || '管理员'),
    };
  }

  @RequireScopes('ops:write')
  @Post('faqs/generate/from-conversation/:conversationId')
  async generateFromConversation(
    @Param('conversationId') conversationId: string,
    @Body() body?: { force?: boolean },
  ) {
    return this.faqService.analyzeConversation(
      conversationId,
      'manual_conversation',
      body?.force !== false,
    );
  }

  @RequireScopes('ops:write')
  @Post('faqs/generate/from-question')
  async generateFromQuestion(@Body() body: unknown) {
    const parsed = directQuestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.faqService.analyzeDirectQuestion(parsed.data);
  }

  @RequireScopes('ops:write')
  @Post('faqs/generate/from-keyword/:keywordId')
  async generateFromKeyword(@Param('keywordId') keywordId: string) {
    return this.faqService.analyzeKeywordGap(keywordId);
  }

  @RequireScopes('ops:write')
  @Post('faqs/generate/batch')
  async batchGenerate(@Body() body: unknown) {
    const parsed = batchScanSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.faqService.batchScanConversations(
      parsed.data.limit,
      parsed.data.force,
      parsed.data.siteId,
    );
  }

  // Public JSON & feedback endpoints for external sites / widgets
  @Public()
  @Get('public/faq-domain/allow-tls')
  async checkAllowTls(
    @Query('domain') domain: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    return this.handleAllowTls(domain, req, res);
  }

  @Public()
  @Get('public/custom-domain/allow-tls')
  async checkCustomDomainAllowTls(
    @Query('domain') domain: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    return this.handleAllowTls(domain, req, res);
  }

  private async handleAllowTls(
    domain: string,
    req: AuthenticatedRequest,
    res: Response,
  ) {
    const ip = extractClientIp(req);
    const rl = await this.redis.checkRateLimit(`faq-tls-ask:${ip}`, 120, 60);
    if (!rl.allowed) {
      return res.status(429).json({ allowed: false, message: 'Too many requests' });
    }
    const allowed = await this.portalRender.isCustomDomainAllowedForTls(domain || '');
    if (!allowed) {
      return res.status(404).json({ allowed: false });
    }
    return res.status(200).json({ allowed: true, domain });
  }

  @Public()
  @Get('public/faqs')
  async listPublicFaqs(@Query('siteKey') siteKey?: string, @Query('q') q?: string) {
    const platform = await this.portalRender.getPlatformSettings();
    if (!platform.moduleEnabled || !platform.publicPortalEnabled) {
      throw new NotFoundException('FAQ portal is disabled');
    }

    const allSites = await this.portalRender.loadAllSites(platform);
    const targetSite = siteKey ? allSites.find((s) => s.siteKey === siteKey) || null : null;
    if (siteKey && !targetSite) {
      throw new NotFoundException('Site not found');
    }
    if (!targetSite && !platform.globalHubEnabled) {
      throw new NotFoundException('Global FAQ hub is disabled');
    }
    if (
      targetSite &&
      (targetSite.status === 'paused' ||
        !targetSite.faqConfig.faqEnabled ||
        !targetSite.faqConfig.portalEnabled)
    ) {
      throw new NotFoundException('Site FAQ portal is disabled');
    }

    const params: unknown[] = [DEFAULT_TENANT_ID];
    const where = [`tenant_id = $1`, `status = 'published'`, `audience = 'public'`];
    if (targetSite) {
      params.push(targetSite.id);
      if (targetSite.faqConfig.includeGlobalFaqs) {
        where.push(`(site_id = $${params.length} OR site_id IS NULL)`);
      } else {
        where.push(`site_id = $${params.length}`);
      }
    }
    if (q && q.trim()) {
      params.push(`%${q.trim()}%`);
      where.push(`(question ILIKE $${params.length} OR summary ILIKE $${params.length})`);
    }

    const res = await this.db.pool.query(
      `SELECT id, site_id, slug, question, summary, category, keywords, version, page_views, updated_at
       FROM faq_documents
       WHERE ${where.join(' AND ')}
       ORDER BY question_hit_count DESC, updated_at DESC
       LIMIT 50`,
      params,
    );

    const baseUrl = targetSite?.primaryDomain
      ? `${targetSite.primaryDomain.protocol}://${targetSite.primaryDomain.domain}/p/`
      : targetSite
        ? `/faq/site/${encodeURIComponent(targetSite.siteKey)}/p/`
        : '/faq/p/';

    return {
      items: res.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        url: `${baseUrl}${encodeURIComponent(String(r.slug))}`,
        question: r.question,
        summary: r.summary,
        category: r.category,
        keywords: r.keywords || [],
        version: Number(r.version ?? 1),
        pageViews: Number(r.page_views ?? 0),
        updatedAt: r.updated_at,
      })),
    };
  }

  @Public()
  @Post('public/faqs/:slug/feedback')
  async submitPublicFeedback(
    @Param('slug') slug: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const platform = await this.portalRender.getPlatformSettings();
    if (!platform.moduleEnabled || !platform.publicPortalEnabled) {
      throw new NotFoundException('FAQ portal is disabled');
    }
    const ip = extractClientIp(req);
    const rl = await this.redis.checkRateLimit(`faq-fb:${slug}:${ip}`, 15, 60);
    if (!rl.allowed) {
      throw new HttpException('提交过于频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const checkRes = await this.db.pool.query(
      `SELECT id, site_id FROM faq_documents
       WHERE tenant_id = $1 AND slug = $2 AND status = 'published' AND audience = 'public'
       LIMIT 1`,
      [DEFAULT_TENANT_ID, slug],
    );
    const faqRow = checkRes.rows[0];
    if (!faqRow) throw new NotFoundException('FAQ not found');

    // Enforce custom-domain site isolation when submitted from a bound custom domain Host
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers['host'] || '');
    const boundSite = await this.portalRender.resolveSiteByHost(reqHost);
    if (boundSite) {
      const belongs =
        String(faqRow.site_id || '') === boundSite.site.id ||
        (boundSite.site.faqConfig.includeGlobalFaqs && !faqRow.site_id);
      if (!belongs) {
        throw new NotFoundException('FAQ not found for this domain');
      }
      if (
        boundSite.site.status === 'paused' ||
        !boundSite.site.faqConfig.faqEnabled ||
        !boundSite.site.faqConfig.portalEnabled
      ) {
        throw new NotFoundException('FAQ portal is disabled for this site');
      }
    } else if (faqRow.site_id) {
      const sites = await this.portalRender.loadAllSites(platform);
      const owner = sites.find((s) => s.id === String(faqRow.site_id));
      if (owner && (owner.status === 'paused' || !owner.faqConfig.faqEnabled || !owner.faqConfig.portalEnabled)) {
        throw new NotFoundException('FAQ portal is disabled for this site');
      }
    }

    const col = parsed.data.helpful ? 'helpful_yes' : 'helpful_no';
    const res = await this.db.pool.query(
      `UPDATE faq_documents SET ${col} = ${col} + 1
       WHERE id = $1
       RETURNING helpful_yes, helpful_no`,
      [faqRow.id],
    );
    return {
      ok: true,
      helpfulYes: Number(res.rows[0].helpful_yes),
      helpfulNo: Number(res.rows[0].helpful_no),
    };
  }
}
