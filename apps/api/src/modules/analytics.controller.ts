import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { AuditService } from '../common/audit.service.js';
import { JobsService } from '../common/jobs.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';
import { ConversationsController } from './conversations.controller.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@ApiTags('analytics')
@Controller('v1/analytics')
export class AnalyticsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly audit: AuditService,
    private readonly conversations: ConversationsController,
  ) {}

  @RequireScopes('read')
  @Get('qa')
  async getQaReport(@Query('limit') limitStr = '40', @Query('siteId') rawSiteId?: string) {
    const limit = Math.min(100, Math.max(1, Number(limitStr) || 40));
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;

    const baseParams = siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID];
    const siteCond = siteId ? ` AND c.site_id = $2` : '';
    const listParams = siteId ? [DEFAULT_TENANT_ID, siteId, limit] : [DEFAULT_TENANT_ID, limit];
    const limitPlaceholder = siteId ? '$3' : '$2';

    const [summaryRes, intentsRes, listRes] = await Promise.all([
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total_evals,
           ROUND(COALESCE(AVG(q.accuracy_score), 0), 1) AS avg_accuracy,
           ROUND(COALESCE(AVG(q.tone_score), 0), 1) AS avg_tone,
           ROUND(COALESCE(AVG(COALESCE(q.compliance_score, 95)), 0), 1) AS avg_compliance,
           COUNT(*) FILTER (WHERE q.resolved = TRUE)::int AS resolved_count,
           COUNT(*) FILTER (WHERE q.knowledge_gap_topic IS NOT NULL AND q.knowledge_gap_topic <> '')::int AS gap_count
         FROM qa_evaluations q
         JOIN conversations c ON c.id = q.conversation_id
         WHERE q.tenant_id = $1${siteCond}`,
        baseParams,
      ),
      this.db.pool.query(
        `SELECT COALESCE(q.intent_category, '未分类') AS intent, COUNT(*)::int AS cnt
         FROM qa_evaluations q
         JOIN conversations c ON c.id = q.conversation_id
         WHERE q.tenant_id = $1${siteCond}
         GROUP BY COALESCE(q.intent_category, '未分类')
         ORDER BY cnt DESC
         LIMIT 10`,
        baseParams,
      ),
      this.db.pool.query(
        `SELECT
           q.*, c.site_id, s.name AS site_name, v.name AS visitor_name
         FROM qa_evaluations q
         JOIN conversations c ON c.id = q.conversation_id
         JOIN sites s ON s.id = c.site_id
         JOIN visitors v ON v.id = c.visitor_id
         WHERE q.tenant_id = $1${siteCond}
         ORDER BY q.created_at DESC
         LIMIT ${limitPlaceholder}`,
        listParams,
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    const total = Number(s.total_evals ?? 0);

    return {
      summary: {
        totalEvaluations: total,
        avgAccuracy: Number(s.avg_accuracy ?? 0),
        avgTone: Number(s.avg_tone ?? 0),
        avgCompliance: Number(s.avg_compliance ?? 0),
        resolutionRatePct: total > 0 ? Number(((Number(s.resolved_count ?? 0) / total) * 100).toFixed(1)) : 0,
        gapCount: Number(s.gap_count ?? 0),
      },
      intents: intentsRes.rows.map((r) => ({
        intent: String(r.intent),
        count: Number(r.cnt),
      })),
      items: listRes.rows.map((r) => ({
        id: r.id,
        conversationId: r.conversation_id,
        siteId: r.site_id,
        siteName: r.site_name,
        visitorName: r.visitor_name || '匿名访客',
        accuracyScore: Number(r.accuracy_score ?? 0),
        toneScore: Number(r.tone_score ?? 0),
        complianceScore: r.compliance_score !== null ? Number(r.compliance_score) : null,
        resolved: Boolean(r.resolved),
        intentCategory: r.intent_category || '未分类',
        tags: Array.isArray(r.tags_json) ? r.tags_json : [],
        summary: r.summary || '',
        knowledgeGapTopic: r.knowledge_gap_topic || null,
        suggestedFaqQuestion: r.suggested_faq_question || null,
        reasoning: r.reasoning || null,
        analysisMode: r.analysis_mode || 'ai',
        createdAt: r.created_at,
      })),
    };
  }

  @RequireScopes('read')
  @Get('gaps')
  async getKnowledgeGaps(@Query('siteId') rawSiteId?: string) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;
    const params = siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID];
    const siteCond = siteId ? ` AND c.site_id = $2` : '';

    const res = await this.db.pool.query(
      `SELECT
         q.knowledge_gap_topic AS topic,
         COUNT(*)::int AS occurrences,
         MAX(q.suggested_faq_question) AS suggested_question,
         ARRAY_AGG(DISTINCT q.conversation_id::text) AS conversation_ids,
         ARRAY_AGG(DISTINCT c.site_id::text) AS site_ids,
         ARRAY_AGG(DISTINCT s.name) AS site_names,
         MAX(q.created_at) AS last_seen_at
       FROM qa_evaluations q
       JOIN conversations c ON c.id = q.conversation_id
       JOIN sites s ON s.id = c.site_id
       WHERE q.tenant_id = $1${siteCond}
         AND q.knowledge_gap_topic IS NOT NULL
         AND BTRIM(q.knowledge_gap_topic) <> ''
       GROUP BY q.knowledge_gap_topic
       ORDER BY occurrences DESC, last_seen_at DESC
       LIMIT 30`,
      params,
    );

    return {
      items: res.rows.map((r) => ({
        topic: String(r.topic),
        occurrences: Number(r.occurrences),
        suggestedQuestion: r.suggested_question || null,
        conversationIds: Array.isArray(r.conversation_ids) ? r.conversation_ids : [],
        siteIds: Array.isArray(r.site_ids) ? r.site_ids : [],
        siteNames: Array.isArray(r.site_names) ? r.site_names : [],
        lastSeenAt: r.last_seen_at,
      })),
    };
  }

  @RequireScopes('ops:write')
  @Post('run-batch')
  async runBatchAnalysis(
    @Body() body: { limit?: number; siteId?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    const limit = Math.min(50, Math.max(1, Number(body?.limit) || 20));
    const siteId =
      body?.siteId && body.siteId !== 'all' && UUID_RE.test(body.siteId) ? body.siteId : null;

    const job = await this.jobs.createAndRun(
      'qa_batch',
      { limit, siteId: siteId || 'all' },
      req.actor?.actorLabel || 'system',
      async ({ setProgress }) => {
        const params: unknown[] = [DEFAULT_TENANT_ID];
        let where = `c.tenant_id = $1`;
        if (siteId) {
          params.push(siteId);
          where += ` AND c.site_id = $${params.length}`;
        }
        params.push(limit);

        const targetsRes = await this.db.pool.query(
          `SELECT c.id
           FROM conversations c
           LEFT JOIN qa_evaluations q ON q.conversation_id = c.id AND q.intent_category IS NOT NULL
           WHERE ${where}
           GROUP BY c.id, c.updated_at
           ORDER BY COUNT(q.id) ASC, c.updated_at DESC
           LIMIT $${params.length}`,
          params,
        );
        const ids = targetsRes.rows.map((r) => String(r.id));
        let done = 0;
        let gapsFound = 0;
        for (const cid of ids) {
          const out = await this.conversations.runConversationAnalysis(cid);
          if (out.analysis.knowledgeGapTopic) gapsFound++;
          done++;
          await setProgress(done, ids.length);
        }
        return { analyzed: done, gapsFound };
      },
    );

    await this.audit.log({
      actor: req.actor,
      action: 'analytics.qa_batch',
      resourceType: 'async_job',
      resourceId: job.id,
      summary: `触发批量 AI 质检与缺口分析（上限 ${limit} 条会话${siteId ? `，站点 ${siteId}` : ''}）`,
    });

    return { job };
  }
}
