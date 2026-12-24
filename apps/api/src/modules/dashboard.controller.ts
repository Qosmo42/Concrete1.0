import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RequireScopes } from '../common/auth.types.js';
import { normalizePlatformFaqSettings } from '../lib/faq-portal-config.js';
import {
  buildConvAnalyticsSql,
  IDLE_COMPLETE_MINUTES,
  UNCONVERTED_REASON_META,
  type UnconvertedReasonKey,
} from '../lib/unconverted-analytics.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BIZ_TZ = 'Asia/Shanghai';

const SCENE_CATALOG: Array<{ scene: string; label: string; group: string }> = [
  { scene: 'intent_router', label: '意图路由', group: '对话' },
  { scene: 'chat_reply', label: '客户对话回复', group: '对话' },
  { scene: 'agent_copilot', label: '坐席辅助建议', group: '协同' },
  { scene: 'embedding', label: '知识向量化', group: '知识' },
  { scene: 'rerank', label: '检索重排', group: '知识' },
  { scene: 'auto_analysis', label: '会话自动质检', group: '质检' },
  { scene: 'faq_generation', label: 'FAQ 自动沉淀', group: '知识' },
  { scene: 'lead_extraction', label: '线索结构清洗', group: '线索' },
];

const CHANNEL_LABELS: Record<string, string> = {
  inline_card: '会话留资卡',
  chat_auto_extract: '对话自动提取',
  quick_button: '快捷按钮',
  standalone_bar: '独立页极速留电',
  manual: '人工录入',
  webhook_ingest: 'Webhook 接入',
  ai_paste: 'AI 粘贴解析',
};

const KB_TYPE_LABELS: Record<string, string> = {
  sitemap: '站点采集',
  file: '文档文件',
  faq: 'FAQ 条目',
  api: '接口同步',
};

function clampScore(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function round1(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Number(v.toFixed(1));
}

function gradeOf(score: number): 'S' | 'A' | 'B' | 'C' {
  if (score >= 92) return 'S';
  if (score >= 80) return 'A';
  if (score >= 65) return 'B';
  return 'C';
}

/**
 * 动态归一化加权：仅对存在真实样本的维度（score !== null）计算加权平均，
 * 绝不给无数据维度塞入虚假保底分。
 */
function weightedComposite(items: Array<{ weight: number; score: number | null }>): number | null {
  let weightSum = 0;
  let scoreSum = 0;
  for (const it of items) {
    if (it.score !== null && Number.isFinite(it.score)) {
      weightSum += it.weight;
      scoreSum += it.weight * it.score;
    }
  }
  if (weightSum <= 0) return null;
  return clampScore(scoreSum / weightSum);
}

/**
 * 延迟达标分（纯程序化映射）：<=1000ms 为 100 分，1000~4000ms 线性递减至 40 分，>4000ms 最低 20 分。
 */
function latencyToScore(ms: number): number {
  if (ms <= 1000) return 100;
  if (ms <= 4000) return clampScore(100 - ((ms - 1000) / 3000) * 60);
  return 20;
}

@ApiTags('dashboard')
@Controller('v1/dashboard')
export class DashboardController {
  constructor(private readonly db: DatabaseService) {}

  @RequireScopes('read')
  @Get('overview')
  async getOverview(@Query('range') range = '7d', @Query('siteId') rawSiteId?: string) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;
    const normRange = range === '30d' ? '30d' : '7d';
    const rangeLabel = normRange === '30d' ? '30日' : '7日';
    const intervalSql = normRange === '30d' ? `INTERVAL '30 days'` : `INTERVAL '7 days'`;
    const currDayOffset = normRange === '30d' ? 29 : 6;
    const prevStartDayOffset = normRange === '30d' ? 59 : 13;
    const prevEndDayOffset = normRange === '30d' ? 30 : 7;
    const cAnalytics = buildConvAnalyticsSql('c');

    const convParams = siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID];
    const convSiteFilter = siteId ? ` AND site_id = $2` : '';
    const cAliasSiteFilter = siteId ? ` AND c.site_id = $2` : '';
    const lAliasSiteFilter = siteId ? ` AND l.site_id = $2` : '';
    const arrSiteFilter = siteId ? ` AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)` : '';
    const nullableSiteFilter = siteId ? ` AND (site_id = $2 OR site_id IS NULL)` : '';
    const fAliasNullableFilter = siteId ? ` AND (f.site_id = $2 OR f.site_id IS NULL)` : '';

    // 严格互斥的会话归属口径（4 类之和恒等于总会话数）
    const AI_OWNED_EXPR = `(status = 'ai_active' OR (status = 'resolved' AND (resolved_by IS NULL OR resolved_by = 'ai')))`;
    const HUMAN_OWNED_EXPR = `(status IN ('handoff_pending', 'human_active') OR (status = 'resolved' AND resolved_by = 'human'))`;
    const C_AI_OWNED_EXPR = `(c.status = 'ai_active' OR (c.status = 'resolved' AND (c.resolved_by IS NULL OR c.resolved_by = 'ai')))`;
    const C_HUMAN_OWNED_EXPR = `(c.status IN ('handoff_pending', 'human_active') OR (c.status = 'resolved' AND c.resolved_by = 'human'))`;

    const [
      convStats,
      siteRows,
      kbCountRes,
      procCountRes,
      qaStats,
      extraStats,
      latencyRes,
      trendRes,
      tenantPolicyRes,
      msgStatsRes,
      leadFunnelRes,
      leadChannelRes,
      qaIntentsRes,
      qaGapsRes,
      keywordsRes,
      faqDocsRes,
      kbTypesRes,
      chunkEmbedRes,
      aiProvidersRes,
      aiSceneRoutesRes,
      aiUsageBySceneRes,
      connectorsRes,
      heatmapRes,
      releasesRes,
      auditsRes,
      jobsRes,
      unconvertedAggRes,
      unconvertedSamplesRes,
    ] = await Promise.all([
      // 1. 会话全局聚合（严格互斥状态 + 真实中文/英文情绪枚举 + 东八区今日边界）
      this.db.pool.query(
        `SELECT
          COUNT(*)::int AS total,
          COUNT(DISTINCT visitor_id)::int AS engaged_visitors,
          COUNT(*) FILTER (WHERE (created_at AT TIME ZONE '${BIZ_TZ}')::date = (NOW() AT TIME ZONE '${BIZ_TZ}')::date)::int AS today_total,
          COUNT(*) FILTER (WHERE status = 'ai_active')::int AS ai_active,
          COUNT(*) FILTER (WHERE status = 'resolved' AND (resolved_by IS NULL OR resolved_by = 'ai'))::int AS resolved_ai,
          COUNT(*) FILTER (WHERE status = 'handoff_pending')::int AS pending_handoff,
          COUNT(*) FILTER (WHERE status = 'human_active')::int AS human_active,
          COUNT(*) FILTER (WHERE status = 'resolved' AND resolved_by = 'human')::int AS resolved_human,
          COUNT(*) FILTER (WHERE ${C_AI_OWNED_EXPR})::int AS ai_handled,
          COUNT(*) FILTER (WHERE ${C_HUMAN_OWNED_EXPR})::int AS human_handoff_total,
          COUNT(*) FILTER (WHERE ${cAnalytics.isConverted})::int AS lead_captured_convs,
          COUNT(*) FILTER (
            WHERE LOWER(COALESCE(BTRIM(c.sentiment), '')) IN ('positive', '满意', '正向', '高意向', '积极', '友好', '好评')
          )::int AS sentiment_positive,
          COUNT(*) FILTER (
            WHERE LOWER(COALESCE(BTRIM(c.sentiment), '')) IN ('negative', '焦急', '焦虑', '急迫', '不满', '投诉', '愤怒', '负向', '差评')
          )::int AS sentiment_negative,
          COUNT(*) FILTER (
            WHERE LOWER(COALESCE(BTRIM(c.sentiment), '')) NOT IN (
              'positive', '满意', '正向', '高意向', '积极', '友好', '好评',
              'negative', '焦急', '焦虑', '急迫', '不满', '投诉', '愤怒', '负向', '差评'
            )
          )::int AS sentiment_neutral,
          COUNT(c.ai_confidence_avg)::int AS conf_samples,
          ROUND(AVG(c.ai_confidence_avg) * 100, 1) AS avg_conf_pct
         FROM conversations c WHERE c.tenant_id = $1${cAliasSiteFilter}`,
        convParams,
      ),
      // 2. 多站点维度统计（统一使用互斥归属口径与 NULL 区分无样本）
      this.db.pool.query(
        `SELECT
          s.id, s.name, s.site_key, s.allowed_domains, s.theme_json, s.status, s.is_demo, s.chat_mode,
          COUNT(DISTINCT c.id)::int AS conv_count,
          COUNT(DISTINCT c.id) FILTER (WHERE (c.created_at AT TIME ZONE '${BIZ_TZ}')::date = (NOW() AT TIME ZONE '${BIZ_TZ}')::date)::int AS today_count,
          COUNT(DISTINCT c.id) FILTER (WHERE ${C_AI_OWNED_EXPR})::int AS ai_count,
          COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'handoff_pending')::int AS pending_count,
          COUNT(c.ai_confidence_avg)::int AS conf_samples,
          ROUND(AVG(c.ai_confidence_avg) * 100, 1) AS avg_conf_pct,
          COUNT(DISTINCT c.id) FILTER (WHERE ${cAnalytics.isConverted})::int AS converted_conv_count,
          COUNT(DISTINCT c.id) FILTER (WHERE ${cAnalytics.isUnconverted})::int AS unconverted_conv_count,
          (SELECT COUNT(*)::int FROM leads l WHERE l.tenant_id = $1 AND l.site_id = s.id AND l.status != 'invalid') AS leads_count,
          (SELECT COUNT(*)::int
             FROM qa_evaluations q
             JOIN conversations qc ON qc.id = q.conversation_id
             WHERE q.tenant_id = $1 AND qc.site_id = s.id) AS qa_eval_count,
          (SELECT ROUND(AVG(q.accuracy_score), 1)
             FROM qa_evaluations q
             JOIN conversations qc ON qc.id = q.conversation_id
             WHERE q.tenant_id = $1 AND qc.site_id = s.id) AS qa_accuracy,
          (SELECT COUNT(*)::int FROM faq_documents f WHERE f.tenant_id = $1 AND f.status != 'archived' AND (f.site_id = s.id OR f.site_id IS NULL)) AS faq_count,
          (SELECT COUNT(*)::int FROM knowledge_sources k WHERE k.tenant_id = $1 AND (s.id = ANY(k.site_ids) OR cardinality(k.site_ids) = 0)) AS kb_count,
          (SELECT COUNT(*)::int FROM knowledge_sources k WHERE k.tenant_id = $1 AND k.sync_status = 'synced' AND (s.id = ANY(k.site_ids) OR cardinality(k.site_ids) = 0)) AS kb_synced_count
         FROM sites s
         LEFT JOIN conversations c ON c.site_id = s.id
         WHERE s.tenant_id = $1
         GROUP BY s.id
         ORDER BY s.is_demo ASC, s.created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      // 3. 知识源总数、同步就绪数、切片数
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS cnt,
           COUNT(*) FILTER (WHERE sync_status = 'synced')::int AS synced_cnt,
           COALESCE(SUM(chunk_count), 0)::int AS chunks
         FROM knowledge_sources WHERE tenant_id = $1${arrSiteFilter}`,
        convParams,
      ),
      // 4. AOP 业务流程
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total_cnt,
           COUNT(*) FILTER (WHERE enabled = TRUE)::int AS enabled_cnt
         FROM procedures WHERE tenant_id = $1${arrSiteFilter}`,
        convParams,
      ),
      // 5. AI 自动质检统计（绝不 COALESCE 伪造 95 合规分）
      this.db.pool.query(
        `SELECT
           ROUND(AVG(q.accuracy_score), 1) AS avg_accuracy,
           ROUND(AVG(q.tone_score), 1) AS avg_tone,
           ROUND(AVG(q.compliance_score), 1) AS avg_compliance,
           COUNT(q.compliance_score)::int AS compliance_samples,
           COUNT(*)::int AS eval_count,
           COUNT(DISTINCT q.conversation_id)::int AS evaluated_convs,
           COUNT(*) FILTER (WHERE q.resolved = TRUE)::int AS resolved_eval_count,
           COUNT(*) FILTER (WHERE q.knowledge_gap_topic IS NOT NULL AND BTRIM(q.knowledge_gap_topic) <> '')::int AS gap_count
         FROM qa_evaluations q
         JOIN conversations c ON c.id = q.conversation_id
         WHERE q.tenant_id = $1${cAliasSiteFilter}`,
        convParams,
      ),
      // 6. 侧栏与全局汇总计数
      this.db.pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM ai_providers WHERE tenant_id = $1 AND enabled = TRUE) AS providers_cnt,
           (SELECT COUNT(*)::int FROM agent_prompts WHERE tenant_id = $1 AND enabled = TRUE${arrSiteFilter}) AS prompts_cnt,
           (SELECT COUNT(*)::int FROM faq_candidates WHERE tenant_id = $1 AND status = 'draft'${arrSiteFilter}) AS faq_drafts_cnt,
           (SELECT COUNT(*)::int FROM cli_devices WHERE tenant_id = $1 AND status = 'active') AS cli_devices_cnt,
           (SELECT COUNT(*)::int FROM admin_users WHERE tenant_id = $1) AS total_users_cnt,
           (SELECT COUNT(*)::int FROM admin_users WHERE tenant_id = $1 AND status = 'active') AS active_users_cnt,
           (SELECT COUNT(*)::int FROM leads WHERE tenant_id = $1${convSiteFilter}) AS total_leads_cnt,
           (SELECT COUNT(*)::int FROM leads WHERE tenant_id = $1 AND status = 'new'${convSiteFilter}) AS new_leads_cnt,
           (SELECT COUNT(*)::int FROM visitors WHERE tenant_id = $1${convSiteFilter}) AS total_visitors_cnt,
           (SELECT COALESCE(SUM(total_tokens), 0)::bigint FROM ai_usage_logs WHERE tenant_id = $1${convSiteFilter} AND created_at >= NOW() - INTERVAL '7 days') AS tokens_7d,
           (SELECT COALESCE(SUM(total_tokens), 0)::bigint FROM ai_usage_logs WHERE tenant_id = $1${convSiteFilter} AND created_at >= NOW() - ${intervalSql}) AS tokens_range,
           (SELECT COUNT(*)::int FROM business_keywords WHERE tenant_id = $1 AND enabled = TRUE${nullableSiteFilter}) AS total_keywords,
           (SELECT COUNT(*)::int FROM faq_documents WHERE tenant_id = $1 AND status != 'archived'${nullableSiteFilter}) AS total_faqs,
           (SELECT COUNT(*)::int FROM faq_documents WHERE tenant_id = $1 AND status = 'published'${nullableSiteFilter}) AS published_faqs,
           (
             (SELECT COUNT(*)::int FROM faq_documents WHERE tenant_id = $1 AND status = 'pending_review'${nullableSiteFilter}) +
             (SELECT COUNT(*)::int FROM faq_revisions r JOIN faq_documents f ON f.id = r.faq_id
              WHERE r.tenant_id = $1 AND r.status = 'pending_approval' AND r.action != 'create'${fAliasNullableFilter})
           ) AS pending_faq_reviews,
           (SELECT COUNT(*)::int FROM prompt_optimization_proposals WHERE tenant_id = $1 AND status = 'pending'${nullableSiteFilter}) AS pending_prompt_proposals,
           (SELECT COUNT(*)::int FROM lead_conversation_insights WHERE tenant_id = $1${convSiteFilter}) AS lead_insights_cnt`,
        convParams,
      ),
      // 7. 对话主链路 AI 响应延迟（与 range 联动）
      this.db.pool.query(
        `SELECT COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_ms, COUNT(*)::int AS call_cnt
         FROM ai_usage_logs
         WHERE tenant_id = $1${convSiteFilter} AND scene IN ('chat_reply', 'intent_router')
           AND created_at >= NOW() - ${intervalSql}`,
        convParams,
      ),
      // 8. 会话解决与留资趋势（严格按 Asia/Shanghai 日历切分，互斥归属口径）
      normRange === '30d'
        ? this.db.pool.query(
            `WITH base AS (
               SELECT (NOW() AT TIME ZONE '${BIZ_TZ}')::date AS today_cn
             ),
             buckets AS (
               SELECT
                 idx,
                 (base.today_cn - ((9 - idx) * 3 + 2))::date AS start_day,
                 (base.today_cn - ((9 - idx) * 3))::date AS end_day
               FROM base, generate_series(0, 9) AS idx
             )
             SELECT
               CASE WHEN b.idx = 9 THEN '近3日' ELSE to_char(b.end_day, 'MM/DD') END AS label,
               (SELECT COUNT(*)::int FROM conversations c
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND ${C_AI_OWNED_EXPR}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date BETWEEN b.start_day AND b.end_day) AS ai_solved,
               (SELECT COUNT(*)::int FROM conversations c
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND ${C_HUMAN_OWNED_EXPR}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date BETWEEN b.start_day AND b.end_day) AS human_handoff,
               (SELECT COUNT(*)::int FROM leads l
                  WHERE l.tenant_id = $1${lAliasSiteFilter}
                    AND l.status != 'invalid'
                    AND (l.created_at AT TIME ZONE '${BIZ_TZ}')::date BETWEEN b.start_day AND b.end_day) AS leads_captured,
               (SELECT COUNT(*)::int FROM conversations c
                  JOIN sites s ON s.id = c.site_id
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND COALESCE(s.chat_mode, 'hybrid') IN ('marketing', 'hybrid')
                    AND ${cAnalytics.isUnconverted}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date BETWEEN b.start_day AND b.end_day) AS unconverted_mkt,
               (SELECT COUNT(*)::int FROM conversations c
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND ${cAnalytics.isUnconverted}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date BETWEEN b.start_day AND b.end_day) AS unconverted_all
             FROM buckets b
             ORDER BY b.idx ASC`,
            convParams,
          )
        : this.db.pool.query(
            `WITH base AS (
               SELECT (NOW() AT TIME ZONE '${BIZ_TZ}')::date AS today_cn
             ),
             days AS (
               SELECT (base.today_cn - offs)::date AS day, base.today_cn
               FROM base, generate_series(6, 0, -1) AS offs
             )
             SELECT
               CASE WHEN d.day = d.today_cn THEN '今日' ELSE to_char(d.day, 'MM/DD') END AS label,
               (SELECT COUNT(*)::int FROM conversations c
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND ${C_AI_OWNED_EXPR}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day) AS ai_solved,
               (SELECT COUNT(*)::int FROM conversations c
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND ${C_HUMAN_OWNED_EXPR}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day) AS human_handoff,
               (SELECT COUNT(*)::int FROM leads l
                  WHERE l.tenant_id = $1${lAliasSiteFilter}
                    AND l.status != 'invalid'
                    AND (l.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day) AS leads_captured,
               (SELECT COUNT(*)::int FROM conversations c
                  JOIN sites s ON s.id = c.site_id
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND COALESCE(s.chat_mode, 'hybrid') IN ('marketing', 'hybrid')
                    AND ${cAnalytics.isUnconverted}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day) AS unconverted_mkt,
               (SELECT COUNT(*)::int FROM conversations c
                  WHERE c.tenant_id = $1${cAliasSiteFilter}
                    AND ${cAnalytics.isUnconverted}
                    AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day) AS unconverted_all
             FROM days d
             ORDER BY d.day ASC`,
            convParams,
          ),
      this.db.pool.query(`SELECT model_policy_json FROM tenants WHERE id = $1`, [DEFAULT_TENANT_ID]),
      // 9. 消息互动量
      this.db.pool.query(
        `SELECT
           COUNT(m.id)::int AS total_messages,
           COUNT(m.id) FILTER (WHERE m.sender_type = 'visitor')::int AS visitor_messages,
           COUNT(m.id) FILTER (WHERE m.sender_type = 'ai')::int AS ai_messages,
           COUNT(m.id) FILTER (WHERE m.sender_type = 'agent')::int AS agent_messages
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE c.tenant_id = $1${cAliasSiteFilter}`,
        convParams,
      ),
      // 10. 营销留资漏斗与 AI 清洗状态
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status != 'invalid')::int AS valid_total,
           COUNT(*) FILTER (WHERE status = 'new')::int AS status_new,
           COUNT(*) FILTER (WHERE status = 'contacted')::int AS status_contacted,
           COUNT(*) FILTER (WHERE status = 'qualified')::int AS status_qualified,
           COUNT(*) FILTER (WHERE status = 'closed')::int AS status_closed,
           COUNT(*) FILTER (WHERE status = 'invalid')::int AS status_invalid,
           COUNT(*) FILTER (WHERE status != 'invalid' AND intent_level = 'A')::int AS intent_a,
           COUNT(*) FILTER (WHERE status != 'invalid' AND intent_level = 'B')::int AS intent_b,
           COUNT(*) FILTER (WHERE status != 'invalid' AND intent_level = 'C')::int AS intent_c,
           COUNT(*) FILTER (WHERE clean_status = 'cleaned')::int AS clean_cleaned,
           COUNT(*) FILTER (WHERE clean_status = 'pending')::int AS clean_pending,
           COUNT(*) FILTER (WHERE clean_status = 'needs_review')::int AS clean_review,
           COUNT(*) FILTER (WHERE clean_status = 'invalid')::int AS clean_invalid,
           ROUND(AVG(lead_score) FILTER (WHERE status != 'invalid'), 1) AS avg_lead_score,
           ROUND(AVG(lead_score) FILTER (WHERE clean_status = 'cleaned'), 1) AS cleaned_avg_score
         FROM leads WHERE tenant_id = $1${convSiteFilter}`,
        convParams,
      ),
      this.db.pool.query(
        `SELECT capture_channel AS channel, COUNT(*)::int AS cnt
         FROM leads WHERE tenant_id = $1 AND status != 'invalid'${convSiteFilter}
         GROUP BY capture_channel
         ORDER BY cnt DESC`,
        convParams,
      ),
      // 11. 质检访客意图排行
      this.db.pool.query(
        `SELECT COALESCE(NULLIF(BTRIM(q.intent_category), ''), '未分类') AS intent, COUNT(*)::int AS cnt
         FROM qa_evaluations q
         JOIN conversations c ON c.id = q.conversation_id
         WHERE q.tenant_id = $1${cAliasSiteFilter}
         GROUP BY COALESCE(NULLIF(BTRIM(q.intent_category), ''), '未分类')
         ORDER BY cnt DESC
         LIMIT 8`,
        convParams,
      ),
      // 12. 质检知识缺口排行
      this.db.pool.query(
        `SELECT
           q.knowledge_gap_topic AS topic,
           COUNT(*)::int AS occurrences,
           MAX(q.suggested_faq_question) AS suggested_question
         FROM qa_evaluations q
         JOIN conversations c ON c.id = q.conversation_id
         WHERE q.tenant_id = $1${cAliasSiteFilter}
           AND q.knowledge_gap_topic IS NOT NULL
           AND BTRIM(q.knowledge_gap_topic) <> ''
         GROUP BY q.knowledge_gap_topic
         ORDER BY occurrences DESC, MAX(q.created_at) DESC
         LIMIT 6`,
        convParams,
      ),
      // 13. 业务关键词库
      this.db.pool.query(
        `SELECT id, keyword, category, priority, hit_count, enabled
         FROM business_keywords
         WHERE tenant_id = $1 AND enabled = TRUE${nullableSiteFilter}
         ORDER BY hit_count DESC, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, updated_at DESC`,
        convParams,
      ),
      // 14. FAQ 文档状态与公开浏览/有用率
      this.db.pool.query(
        `SELECT id, status, keywords, keyword_ids, page_views, helpful_yes, helpful_no
         FROM faq_documents
         WHERE tenant_id = $1${nullableSiteFilter}`,
        convParams,
      ),
      // 15. 知识源类型构成
      this.db.pool.query(
        `SELECT type, COUNT(*)::int AS cnt, COALESCE(SUM(chunk_count), 0)::int AS chunks
         FROM knowledge_sources
         WHERE tenant_id = $1${arrSiteFilter}
         GROUP BY type
         ORDER BY cnt DESC`,
        convParams,
      ),
      // 16. 知识切片向量化真实进度
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total_chunks,
           COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS embedded_chunks
         FROM knowledge_chunks
         WHERE tenant_id = $1${arrSiteFilter}`,
        convParams,
      ),
      // 17. AI 供应商
      this.db.pool.query(
        `SELECT id, name, provider_type, enabled, health_status, last_latency_ms
         FROM ai_providers WHERE tenant_id = $1 ORDER BY created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      // 18. AI 8 大场景路由
      this.db.pool.query(
        `SELECT r.scene, r.site_id, r.primary_provider_id, r.primary_model, r.enabled, p.name AS provider_name
         FROM ai_scene_routes r
         LEFT JOIN ai_providers p ON p.id = r.primary_provider_id
         WHERE r.tenant_id = $1${siteId ? ` AND (r.site_id = $2 OR r.site_id IS NULL)` : ` AND r.site_id IS NULL`}`,
        convParams,
      ),
      // 19. AI 场景调用统计（与 range 联动）
      this.db.pool.query(
        `SELECT
           scene,
           COUNT(*)::int AS calls,
           COALESCE(SUM(total_tokens), 0)::bigint AS tokens,
           COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms,
           COUNT(*) FILTER (WHERE status = 'error' OR status = 'budget_blocked')::int AS error_calls,
           COUNT(*) FILTER (WHERE status = 'fallback_ok')::int AS fallback_calls
         FROM ai_usage_logs
         WHERE tenant_id = $1${convSiteFilter} AND created_at >= NOW() - ${intervalSql}
         GROUP BY scene`,
        convParams,
      ),
      // 20. MCP / REST 连接器
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total_cnt,
           COUNT(*) FILTER (WHERE enabled = TRUE)::int AS enabled_cnt
         FROM connectors WHERE tenant_id = $1${arrSiteFilter}`,
        convParams,
      ),
      // 21. 近 7 日 × 6 时段热力矩阵（严格使用 Asia/Shanghai 日历与小时）
      this.db.pool.query(
        `WITH base AS (
           SELECT (NOW() AT TIME ZONE '${BIZ_TZ}')::date AS today_cn
         ),
         days AS (
           SELECT (base.today_cn - offs)::date AS day, base.today_cn
           FROM base, generate_series(6, 0, -1) AS offs
         ),
         slots AS (
           SELECT generate_series(0, 5) AS slot_idx
         )
         SELECT
           d.day,
           CASE WHEN d.day = d.today_cn THEN '今日' ELSE to_char(d.day, 'MM/DD') END AS day_label,
           s.slot_idx,
           (SELECT COUNT(*)::int FROM messages m
              JOIN conversations c ON c.id = m.conversation_id
              WHERE c.tenant_id = $1${cAliasSiteFilter}
                AND (m.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day
                AND FLOOR(EXTRACT(HOUR FROM (m.created_at AT TIME ZONE '${BIZ_TZ}')) / 4)::int = s.slot_idx) AS msg_cnt,
           (SELECT COUNT(*)::int FROM conversations c
              WHERE c.tenant_id = $1${cAliasSiteFilter}
                AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date = d.day
                AND FLOOR(EXTRACT(HOUR FROM (c.created_at AT TIME ZONE '${BIZ_TZ}')) / 4)::int = s.slot_idx) AS conv_cnt
         FROM days d
         CROSS JOIN slots s
         ORDER BY d.day ASC, s.slot_idx ASC`,
        convParams,
      ),
      // 22. 活跃发布版本
      this.db.pool.query(
        `SELECT DISTINCT ON (target) target, release_no, theme_key, note, deployed_by_label, created_at
         FROM web_releases
         WHERE tenant_id = $1 AND is_active = TRUE
         ORDER BY target, created_at DESC`,
        [DEFAULT_TENANT_ID],
      ),
      // 23. 近期平台审计日志
      this.db.pool.query(
        `SELECT id, actor_type, actor_label, action, resource_type, summary, created_at
         FROM audit_logs
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 6`,
        [DEFAULT_TENANT_ID],
      ),
      // 24. 近期异步任务
      this.db.pool.query(
        `SELECT id, type, status, progress_pct, total_items, processed_items, created_at
         FROM async_jobs
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 4`,
        [DEFAULT_TENANT_ID],
      ),
      // 25. 「聊完但未留资」双视角（获客站点 vs 全部站点）当前周期与上一周期聚合诊断
      this.db.pool.query(
        `WITH cal AS (
           SELECT (NOW() AT TIME ZONE '${BIZ_TZ}')::date AS today_cn
         ),
         conv_base AS (
           SELECT
             c.id,
             COALESCE(s.chat_mode, 'hybrid') IN ('marketing', 'hybrid') AS is_mkt,
             (c.created_at AT TIME ZONE '${BIZ_TZ}')::date >= (cal.today_cn - ${currDayOffset}) AS is_curr,
             (c.created_at AT TIME ZONE '${BIZ_TZ}')::date BETWEEN (cal.today_cn - ${prevStartDayOffset}) AND (cal.today_cn - ${prevEndDayOffset}) AS is_prev,
             c.visitor_turn_count,
             c.lead_card_shown_count,
             COALESCE(c.entry_channel, 'widget_embedded') AS entry_channel,
             (${cAnalytics.isConverted}) AS is_converted,
             (${cAnalytics.isCompleted}) AS is_completed,
             (${cAnalytics.isUnconverted}) AS is_unconverted,
             (${cAnalytics.isShallowBounce}) AS is_shallow,
             (${cAnalytics.isActiveInProgress}) AS is_active_chat,
             (${cAnalytics.reasonObjection}) AS r_objection,
             (${cAnalytics.reasonGapOrHandoff}) AS r_gap_handoff,
             (${cAnalytics.reasonCardIgnored}) AS r_card_ignored,
             (${cAnalytics.reasonNoInvite}) AS r_no_invite
           FROM conversations c
           JOIN sites s ON s.id = c.site_id
           CROSS JOIN cal
           WHERE c.tenant_id = $1${cAliasSiteFilter}
             AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date >= (cal.today_cn - ${prevStartDayOffset})
         )
         SELECT
           sc.scope,
           COUNT(b.id) FILTER (WHERE b.is_curr)::int AS curr_total,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_converted)::int AS curr_converted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_unconverted)::int AS curr_unconverted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_shallow)::int AS curr_shallow,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_active_chat)::int AS curr_active,
           COUNT(b.id) FILTER (WHERE b.is_prev AND b.is_converted)::int AS prev_converted,
           COUNT(b.id) FILTER (WHERE b.is_prev AND b.is_unconverted)::int AS prev_unconverted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.lead_card_shown_count >= 1 AND (b.is_converted OR b.is_completed))::int AS card_shown_completed,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.lead_card_shown_count >= 1 AND NOT b.is_converted AND b.is_completed)::int AS card_ignored_total,
           ROUND(AVG(b.visitor_turn_count) FILTER (WHERE b.is_curr AND b.is_unconverted), 1) AS avg_turns_unconverted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.r_objection)::int AS reason_objection,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.r_gap_handoff)::int AS reason_gap_handoff,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.r_card_ignored)::int AS reason_card_ignored,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.r_no_invite)::int AS reason_no_invite,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_unconverted AND b.visitor_turn_count <= 1)::int AS turn1_hi,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_unconverted AND b.visitor_turn_count = 2)::int AS turn2,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_unconverted AND b.visitor_turn_count BETWEEN 3 AND 4)::int AS turn3_4,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.is_unconverted AND b.visitor_turn_count >= 5)::int AS turn5_plus,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.entry_channel = 'widget_embedded' AND b.is_converted)::int AS emb_converted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.entry_channel = 'widget_embedded' AND b.is_unconverted)::int AS emb_unconverted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.entry_channel != 'widget_embedded' AND b.is_converted)::int AS std_converted,
           COUNT(b.id) FILTER (WHERE b.is_curr AND b.entry_channel != 'widget_embedded' AND b.is_unconverted)::int AS std_unconverted
         FROM (VALUES ('marketing'), ('all')) AS sc(scope)
         LEFT JOIN conv_base b ON (sc.scope = 'all' OR b.is_mkt = TRUE)
         GROUP BY sc.scope`,
        convParams,
      ),
      // 26. 当前统计周期内近期典型「聊完未留资」会话样本
      this.db.pool.query(
        `SELECT
           c.id, c.site_id, c.visitor_turn_count, c.lead_card_shown_count, c.lead_card_first_turn,
           c.entry_channel, c.last_visitor_message, c.summary, c.updated_at,
           s.name AS site_name, s.theme_json AS site_theme_json, s.chat_mode,
           v.name AS visitor_name,
           (${cAnalytics.reasonCaseExpr}) AS reason_key
         FROM conversations c
         JOIN sites s ON s.id = c.site_id
         JOIN visitors v ON v.id = c.visitor_id
         WHERE c.tenant_id = $1${cAliasSiteFilter}
           AND (c.created_at AT TIME ZONE '${BIZ_TZ}')::date >= ((NOW() AT TIME ZONE '${BIZ_TZ}')::date - ${currDayOffset})
           AND ${cAnalytics.isUnconverted}
         ORDER BY c.updated_at DESC
         LIMIT 12`,
        convParams,
      ),
    ]);

    const faqPlatform = normalizePlatformFaqSettings(tenantPolicyRes.rows[0]?.model_policy_json);

    const c = convStats.rows[0] || {
      total: 0,
      engaged_visitors: 0,
      today_total: 0,
      ai_active: 0,
      resolved_ai: 0,
      pending_handoff: 0,
      human_active: 0,
      resolved_human: 0,
      ai_handled: 0,
      human_handoff_total: 0,
      lead_captured_convs: 0,
      sentiment_positive: 0,
      sentiment_negative: 0,
      sentiment_neutral: 0,
      conf_samples: 0,
      avg_conf_pct: null,
    };

    const totalConvs = Number(c.total ?? 0);
    const engagedVisitors = Number(c.engaged_visitors ?? 0);
    const todayTotal = Number(c.today_total ?? 0);
    const pendingHandoff = Number(c.pending_handoff ?? 0);
    const humanActive = Number(c.human_active ?? 0);
    const resolvedHuman = Number(c.resolved_human ?? 0);
    const aiHandled = Number(c.ai_handled ?? 0);
    const humanHandoffTotal = Number(c.human_handoff_total ?? 0);
    const confSamples = Number(c.conf_samples ?? 0);
    const avgConfPct = confSamples > 0 && c.avg_conf_pct !== null ? Number(c.avg_conf_pct) : null;

    // 严格互斥的百分比（总和恒等于 100%）
    const aiRatePct = totalConvs > 0 ? round1((aiHandled / totalConvs) * 100) : null;
    const handoffRatePct = totalConvs > 0 ? round1((humanHandoffTotal / totalConvs) * 100) : null;

    const avgLatencyMs = Number(latencyRes.rows[0]?.avg_ms ?? 0);
    const latencyCalls = Number(latencyRes.rows[0]?.call_cnt ?? 0);
    const avgRespLabel =
      latencyCalls > 0
        ? avgLatencyMs >= 1000
          ? `${(avgLatencyMs / 1000).toFixed(2)}s`
          : `${avgLatencyMs}ms`
        : '--';

    // 关键词 <-> FAQ 真实覆盖率
    const activeFaqs = faqDocsRes.rows.filter((f) => f.status !== 'archived');
    const keywordItems = keywordsRes.rows.map((kw) => {
      const kwLower = String(kw.keyword || '').toLowerCase();
      const matched = activeFaqs.filter((f) => {
        const ids = Array.isArray(f.keyword_ids) ? (f.keyword_ids as string[]) : [];
        const kws = Array.isArray(f.keywords) ? (f.keywords as string[]) : [];
        return ids.includes(kw.id) || kws.some((k) => String(k).toLowerCase() === kwLower);
      });
      return {
        id: String(kw.id),
        keyword: String(kw.keyword),
        category: String(kw.category || '产品能力'),
        priority: String(kw.priority || 'medium') as 'high' | 'medium' | 'low',
        hitCount: Number(kw.hit_count ?? 0),
        coveredFaqCount: matched.length,
        covered: matched.length > 0,
      };
    });
    const keywordTotal = keywordItems.length;
    const keywordCovered = keywordItems.filter((k) => k.covered).length;
    const keywordCoveragePct =
      keywordTotal > 0 ? round1((keywordCovered / keywordTotal) * 100) : null;

    // FAQ 生命周期 & 公开有用率
    let faqPublished = 0;
    let faqPendingReview = 0;
    let faqDraft = 0;
    let faqArchived = 0;
    let faqTotalViews = 0;
    let faqHelpfulYes = 0;
    let faqHelpfulNo = 0;
    for (const f of faqDocsRes.rows) {
      if (f.status === 'published') faqPublished++;
      else if (f.status === 'pending_review') faqPendingReview++;
      else if (f.status === 'archived') faqArchived++;
      else faqDraft++;
      faqTotalViews += Number(f.page_views ?? 0);
      faqHelpfulYes += Number(f.helpful_yes ?? 0);
      faqHelpfulNo += Number(f.helpful_no ?? 0);
    }
    const faqHelpfulTotal = faqHelpfulYes + faqHelpfulNo;
    const faqHelpfulRatePct =
      faqHelpfulTotal > 0 ? round1((faqHelpfulYes / faqHelpfulTotal) * 100) : null;

    // 知识源同步就绪率 & 切片向量化率
    const totalKbSources = Number(kbCountRes.rows[0]?.cnt ?? 0);
    const syncedKbSources = Number(kbCountRes.rows[0]?.synced_cnt ?? 0);
    const kbSyncedPct = totalKbSources > 0 ? round1((syncedKbSources / totalKbSources) * 100) : null;
    const totalChunks = Number(chunkEmbedRes.rows[0]?.total_chunks ?? 0);
    const embeddedChunks = Number(chunkEmbedRes.rows[0]?.embedded_chunks ?? 0);
    const embeddingPct = totalChunks > 0 ? round1((embeddedChunks / totalChunks) * 100) : null;

    // AI 自动质检真实均分（不伪造 95 合规分）
    const qaRow = qaStats.rows[0] || {};
    const evalCount = Number(qaRow.eval_count ?? 0);
    const evaluatedConvs = Number(qaRow.evaluated_convs ?? 0);
    const avgAccuracy = evalCount > 0 && qaRow.avg_accuracy !== null ? Number(qaRow.avg_accuracy) : null;
    const avgTone = evalCount > 0 && qaRow.avg_tone !== null ? Number(qaRow.avg_tone) : null;
    const complianceSamples = Number(qaRow.compliance_samples ?? 0);
    const avgCompliance =
      complianceSamples > 0 && qaRow.avg_compliance !== null ? Number(qaRow.avg_compliance) : null;
    const qaResolvedRatePct =
      evalCount > 0 ? round1((Number(qaRow.resolved_eval_count ?? 0) / evalCount) * 100) : null;
    const gapCount = Number(qaRow.gap_count ?? 0);

    // AI 能力中台调用统计
    const routeMap = new Map<
      string,
      { configured: boolean; providerName: string | null; model: string | null; enabled: boolean }
    >();
    const sortedRouteRows = [...aiSceneRoutesRes.rows].sort((a, b) =>
      a.site_id === null ? -1 : b.site_id === null ? 1 : 0,
    );
    for (const r of sortedRouteRows) {
      routeMap.set(String(r.scene), {
        configured: Boolean(r.primary_provider_id && r.primary_model && r.enabled),
        providerName: r.provider_name ? String(r.provider_name) : null,
        model: r.primary_model ? String(r.primary_model) : null,
        enabled: Boolean(r.enabled),
      });
    }
    const usageMap = new Map<
      string,
      { calls: number; tokens: number; avgLatencyMs: number; errorCalls: number; fallbackCalls: number }
    >();
    let aiTotalCalls = 0;
    let aiTotalTokens = 0;
    let aiErrorCalls = 0;
    let aiFallbackCalls = 0;
    let aiWeightedLatencySum = 0;
    for (const u of aiUsageBySceneRes.rows) {
      const calls = Number(u.calls ?? 0);
      const tokens = Number(u.tokens ?? 0);
      const lat = Number(u.avg_latency_ms ?? 0);
      const errs = Number(u.error_calls ?? 0);
      const fb = Number(u.fallback_calls ?? 0);
      aiTotalCalls += calls;
      aiTotalTokens += tokens;
      aiErrorCalls += errs;
      aiFallbackCalls += fb;
      aiWeightedLatencySum += lat * calls;
      usageMap.set(String(u.scene), {
        calls,
        tokens,
        avgLatencyMs: lat,
        errorCalls: errs,
        fallbackCalls: fb,
      });
    }
    const aiAvgLatencyMs = aiTotalCalls > 0 ? Math.round(aiWeightedLatencySum / aiTotalCalls) : null;
    // 无调用记录时返回 null，绝不虚报 100%
    const aiSuccessRatePct =
      aiTotalCalls > 0 ? round1(((aiTotalCalls - aiErrorCalls) / aiTotalCalls) * 100) : null;

    // 四大健康支柱（纯真实业务公式，无虚假保底分）
    const resolutionScore = aiRatePct !== null ? clampScore(aiRatePct) : null;
    const qualityScore =
      evalCount > 0
        ? weightedComposite([
            { weight: 0.45, score: avgAccuracy },
            { weight: 0.25, score: avgTone },
            { weight: 0.3, score: avgCompliance },
          ])
        : avgConfPct !== null
          ? clampScore(avgConfPct)
          : null;
    const qualitySourceLabel =
      evalCount > 0
        ? `AI 质检（准确 ${avgAccuracy ?? '--'} · 语气 ${avgTone ?? '--'} · 合规 ${avgCompliance ?? '--'}）`
        : avgConfPct !== null
          ? `尚未执行 AI 质检，暂以平均置信度 ${avgConfPct}% 代理`
          : '暂无质检与置信度样本';

    const knowledgeScore = weightedComposite([
      { weight: 0.6, score: keywordCoveragePct },
      { weight: 0.25, score: kbSyncedPct },
      { weight: 0.15, score: embeddingPct },
    ]);

    const lowHandoffScore = handoffRatePct !== null ? clampScore(100 - handoffRatePct) : null;
    const responsivenessScore =
      aiTotalCalls > 0 && aiSuccessRatePct !== null && aiAvgLatencyMs !== null
        ? weightedComposite([
            { weight: 0.5, score: lowHandoffScore },
            { weight: 0.3, score: aiSuccessRatePct },
            { weight: 0.2, score: latencyToScore(aiAvgLatencyMs) },
          ])
        : lowHandoffScore;

    const compositeScore = weightedComposite([
      { weight: 0.35, score: resolutionScore },
      { weight: 0.3, score: qualityScore },
      { weight: 0.2, score: knowledgeScore },
      { weight: 0.15, score: responsivenessScore },
    ]);
    const compositeGrade = compositeScore !== null ? gradeOf(compositeScore) : null;

    const pillars = [
      {
        key: 'resolution',
        label: 'AI 解决力',
        score: resolutionScore,
        color: '#0F62FE',
        detail:
          totalConvs > 0
            ? `AI 独立承接 ${aiHandled}/${totalConvs} 条会话（${aiRatePct}%）`
            : '暂无会话样本',
      },
      {
        key: 'quality',
        label: '质检合规力',
        score: qualityScore,
        color: '#F97316',
        detail: qualitySourceLabel,
      },
      {
        key: 'knowledge',
        label: '知识覆盖力',
        score: knowledgeScore,
        color: '#0E9F6E',
        detail: `核心词 FAQ 覆盖 ${keywordCovered}/${keywordTotal}（${keywordCoveragePct ?? '--'}%）· 知识源就绪 ${syncedKbSources}/${totalKbSources} · 向量化 ${embeddedChunks}/${totalChunks}`,
      },
    ];
    const scoredPillars = pillars.filter((p): p is typeof p & { score: number } => p.score !== null);
    const sortedPillars = [...scoredPillars].sort((a, b) => a.score - b.score);
    const weakestPillar = sortedPillars[0] || null;
    const strongestPillar = sortedPillars[sortedPillars.length - 1] || null;

    const lf = leadFunnelRes.rows[0] || {};
    const leadsTotal = Number(lf.total ?? 0);
    const validLeadsTotal = Number(lf.valid_total ?? 0);
    const invalidLeadsCount = Number(lf.status_invalid ?? 0);
    const contactedOrBeyond =
      Number(lf.status_contacted ?? 0) + Number(lf.status_qualified ?? 0) + Number(lf.status_closed ?? 0);
    const qualifiedOrWon = Number(lf.status_qualified ?? 0) + Number(lf.status_closed ?? 0);
    const closedWon = Number(lf.status_closed ?? 0);
    const cleanedLeadsCount = Number(lf.clean_cleaned ?? 0);
    const avgLeadScore =
      validLeadsTotal > 0 && lf.avg_lead_score !== null ? Number(lf.avg_lead_score) : null;
    const cleanedAvgLeadScore =
      cleanedLeadsCount > 0 && lf.cleaned_avg_score !== null ? Number(lf.cleaned_avg_score) : null;

    let healthHeadline = '等待接入真实会话与知识数据';
    let healthDescription =
      '当前尚无足够业务样本。完成站点接入、知识导入或对话交互后，系统将自动实时计算综合服务指数。';
    if (compositeScore !== null && strongestPillar && weakestPillar) {
      const statusText =
        compositeScore >= 85
          ? '智能客服运行稳健'
          : compositeScore >= 70
            ? '整体服务表现良好'
            : '存在关键提效空间';
      healthHeadline =
        pendingHandoff > 0
          ? `${statusText}，当前有 ${pendingHandoff} 条会话待人工接管`
          : `${statusText}，「${weakestPillar.label}」为当前主要提升点`;
      healthDescription = `「${strongestPillar.label}」表现最佳（${strongestPillar.score} 分），「${weakestPillar.label}」得分 ${weakestPillar.score} 分${
        totalChunks > 0 && embeddedChunks === 0 ? '（知识切片尚未向量化）' : ''
      }。累计处理 ${totalConvs} 条会话、沉淀 ${validLeadsTotal} 条有效留资与 ${activeFaqs.length} 篇 FAQ 文档。`;
    }

    // 多站点真实指标（无拍脑袋乘法、无虚假保底分）
    const allSites = siteRows.rows.map((row) => {
      const theme = (row.theme_json || {}) as Record<string, unknown>;
      const convCount = Number(row.conv_count ?? 0);
      const aiCount = Number(row.ai_count ?? 0);
      const aiRate = convCount > 0 ? round1((aiCount / convCount) * 100) : null;
      const siteConfSamples = Number(row.conf_samples ?? 0);
      const siteConf =
        siteConfSamples > 0 && row.avg_conf_pct !== null ? Number(row.avg_conf_pct) : null;
      const siteQaCount = Number(row.qa_eval_count ?? 0);
      const siteQa =
        siteQaCount > 0 && row.qa_accuracy !== null ? Number(row.qa_accuracy) : null;
      const siteLeads = Number(row.leads_count ?? 0);
      const siteConvertedConvs = Number(row.converted_conv_count ?? 0);
      const siteUnconvertedConvs = Number(row.unconverted_conv_count ?? 0);
      const siteEngagedDone = siteConvertedConvs + siteUnconvertedConvs;
      const siteConvConversionPct =
        siteEngagedDone > 0 ? round1((siteConvertedConvs / siteEngagedDone) * 100) : null;
      const siteKbCount = Number(row.kb_count ?? 0);
      const siteKbSynced = Number(row.kb_synced_count ?? 0);
      const siteKbSyncPct = siteKbCount > 0 ? round1((siteKbSynced / siteKbCount) * 100) : null;

      const siteHealth = weightedComposite([
        { weight: 0.45, score: aiRate },
        { weight: 0.35, score: siteQa ?? siteConf },
        { weight: 0.2, score: siteKbSyncPct },
      ]);

      return {
        id: row.id as string,
        name: String(row.name),
        shortName: String(theme.shortName || String(row.name).slice(0, 4)),
        isDemo: Boolean(row.is_demo) || Boolean(theme.isDemo),
        siteKey: String(row.site_key),
        domain: Array.isArray(row.allowed_domains) ? row.allowed_domains[0] || '' : '',
        themeColor: String(theme.themeColor || '#0F62FE'),
        status: String(row.status),
        chatMode: String(row.chat_mode || 'hybrid') as 'service' | 'marketing' | 'hybrid',
        todayCount: Number(row.today_count ?? 0),
        liveConversations: convCount,
        pendingCount: Number(row.pending_count ?? 0),
        aiRate: aiRate ?? 0,
        hasConversations: convCount > 0,
        avgConfidencePct: siteConf,
        qaAccuracy: siteQa,
        leadsCount: siteLeads,
        convertedConvCount: siteConvertedConvs,
        unconvertedCount: siteUnconvertedConvs,
        convConversionRatePct: siteConvConversionPct,
        faqCount: Number(row.faq_count ?? 0),
        knowledgeCount: siteKbCount,
        healthScore: siteHealth,
      };
    });

    const visibleSites = siteId ? allSites.filter((s) => s.id === siteId) : allSites;
    const activeSite = siteId ? allSites.find((s) => s.id === siteId) || null : null;

    // 趋势数据
    const trends = {
      range: normRange,
      labels: trendRes.rows.map((r) => String(r.label)),
      aiSolved: trendRes.rows.map((r) => Number(r.ai_solved ?? 0)),
      humanHandoff: trendRes.rows.map((r) => Number(r.human_handoff ?? 0)),
      leadsCaptured: trendRes.rows.map((r) => Number(r.leads_captured ?? 0)),
      unconvertedChats: trendRes.rows.map((r) =>
        Number((siteId ? r.unconverted_all : r.unconverted_mkt) ?? 0),
      ),
      unconvertedChatsMarketing: trendRes.rows.map((r) => Number(r.unconverted_mkt ?? 0)),
      unconvertedChatsAll: trendRes.rows.map((r) => Number(r.unconverted_all ?? 0)),
    };

    // 构建「聊完但未留资」双视角结构化诊断快照
    const formattedSamples = unconvertedSamplesRes.rows.map((r) => {
      const theme = (r.site_theme_json || {}) as Record<string, unknown>;
      const rk = (String(r.reason_key || 'no_invite') as UnconvertedReasonKey);
      const meta = UNCONVERTED_REASON_META[rk] || UNCONVERTED_REASON_META.no_invite;
      return {
        id: String(r.id),
        siteId: String(r.site_id),
        siteName: String(r.site_name || ''),
        siteShortName: String(theme.shortName || String(r.site_name || '').slice(0, 6)),
        siteColor: String(theme.themeColor || '#0F62FE'),
        chatMode: String(r.chat_mode || 'hybrid') as 'service' | 'marketing' | 'hybrid',
        visitorName: String(r.visitor_name || '匿名访客'),
        visitorTurnCount: Number(r.visitor_turn_count ?? 1),
        leadCardShownCount: Number(r.lead_card_shown_count ?? 0),
        leadCardFirstTurn:
          r.lead_card_first_turn !== null && r.lead_card_first_turn !== undefined
            ? Number(r.lead_card_first_turn)
            : null,
        reasonKey: meta.key,
        reasonLabel: meta.shortLabel,
        entryChannel: String(r.entry_channel || 'widget_embedded'),
        lastVisitorMessage: String(r.last_visitor_message || ''),
        summary: String(r.summary || ''),
        updatedAt: r.updated_at,
      };
    });

    const buildUnconvertedScopeView = (scopeKey: 'marketing' | 'all') => {
      const row =
        unconvertedAggRes.rows.find((r) => String(r.scope) === scopeKey) || {};
      const totalConversations = Number(row.curr_total ?? 0);
      const convertedCount = Number(row.curr_converted ?? 0);
      const unconvertedCount = Number(row.curr_unconverted ?? 0);
      const shallowBounceCount = Number(row.curr_shallow ?? 0);
      const activeInProgressCount = Number(row.curr_active ?? 0);
      const engagedCompletedTotal = convertedCount + unconvertedCount;
      const completedAllTotal = engagedCompletedTotal + shallowBounceCount;

      const unconvertedRatePct =
        engagedCompletedTotal > 0 ? round1((unconvertedCount / engagedCompletedTotal) * 100) : null;
      const conversionRatePct =
        engagedCompletedTotal > 0 ? round1((convertedCount / engagedCompletedTotal) * 100) : null;

      const prevConverted = Number(row.prev_converted ?? 0);
      const prevUnconverted = Number(row.prev_unconverted ?? 0);
      const prevEngagedTotal = prevConverted + prevUnconverted;
      const prevUnconvertedRatePct =
        prevEngagedTotal > 0 ? round1((prevUnconverted / prevEngagedTotal) * 100) : null;
      const rateDeltaPct =
        unconvertedRatePct !== null && prevUnconvertedRatePct !== null
          ? round1(unconvertedRatePct - prevUnconvertedRatePct)
          : null;

      const cardShownCompletedTotal = Number(row.card_shown_completed ?? 0);
      const cardIgnoredTotal = Number(row.card_ignored_total ?? 0);
      const cardDropRatePct =
        cardShownCompletedTotal > 0
          ? round1((cardIgnoredTotal / cardShownCompletedTotal) * 100)
          : null;
      const shallowBounceRatePct =
        completedAllTotal > 0 ? round1((shallowBounceCount / completedAllTotal) * 100) : null;
      const avgTurnsUnconverted =
        unconvertedCount > 0 && row.avg_turns_unconverted !== null
          ? Number(row.avg_turns_unconverted)
          : null;

      const rawReasons: Array<{ key: UnconvertedReasonKey; count: number }> = [
        { key: 'card_ignored', count: Number(row.reason_card_ignored ?? 0) },
        { key: 'no_invite', count: Number(row.reason_no_invite ?? 0) },
        { key: 'objection', count: Number(row.reason_objection ?? 0) },
        { key: 'gap_or_handoff', count: Number(row.reason_gap_handoff ?? 0) },
      ];
      rawReasons.sort((a, b) => b.count - a.count);

      const reasons = rawReasons.map((item) => {
        const meta = UNCONVERTED_REASON_META[item.key];
        return {
          key: meta.key,
          label: meta.label,
          shortLabel: meta.shortLabel,
          color: meta.color,
          count: item.count,
          sharePct: unconvertedCount > 0 ? round1((item.count / unconvertedCount) * 100) : 0,
          prescription: meta.prescription,
          actionLabel: meta.actionLabel,
          actionTarget: meta.actionTarget,
        };
      });

      const embConv = Number(row.emb_converted ?? 0);
      const embUnconv = Number(row.emb_unconverted ?? 0);
      const embTot = embConv + embUnconv;
      const stdConv = Number(row.std_converted ?? 0);
      const stdUnconv = Number(row.std_unconverted ?? 0);
      const stdTot = stdConv + stdUnconv;

      const samples =
        scopeKey === 'marketing'
          ? formattedSamples.filter((s) => s.chatMode !== 'service').slice(0, 5)
          : formattedSamples.slice(0, 5);

      return {
        totalConversations,
        convertedCount,
        unconvertedCount,
        shallowBounceCount,
        activeInProgressCount,
        engagedCompletedTotal,
        unconvertedRatePct,
        conversionRatePct,
        prevUnconvertedRatePct,
        rateDeltaPct,
        cardShownCompletedTotal,
        cardIgnoredTotal,
        cardDropRatePct,
        shallowBounceRatePct,
        avgTurnsUnconverted,
        turnDepth: {
          turn1HighIntent: Number(row.turn1_hi ?? 0),
          turn2: Number(row.turn2 ?? 0),
          turn3To4: Number(row.turn3_4 ?? 0),
          turn5Plus: Number(row.turn5_plus ?? 0),
        },
        entryComparison: [
          {
            group: 'embedded' as const,
            label: '页内悬浮窗',
            engagedTotal: embTot,
            unconvertedCount: embUnconv,
            convertedCount: embConv,
            unconvertedRatePct: embTot > 0 ? round1((embUnconv / embTot) * 100) : null,
          },
          {
            group: 'standalone' as const,
            label: '独立对话页 / 门户',
            engagedTotal: stdTot,
            unconvertedCount: stdUnconv,
            convertedCount: stdConv,
            unconvertedRatePct: stdTot > 0 ? round1((stdUnconv / stdTot) * 100) : null,
          },
        ],
        reasons,
        recentSamples: samples,
      };
    };

    const mktUnconvertedView = buildUnconvertedScopeView('marketing');
    const allUnconvertedView = buildUnconvertedScopeView('all');
    const defaultUnconvertedScope: 'marketing' | 'all' =
      activeSite && activeSite.chatMode === 'service' ? 'all' : 'marketing';

    const sceneRoutes = SCENE_CATALOG.map((item) => {
      const route = routeMap.get(item.scene);
      const usage = usageMap.get(item.scene);
      return {
        scene: item.scene,
        label: item.label,
        group: item.group,
        configured: Boolean(route?.configured),
        providerName: route?.providerName ?? null,
        model: route?.model ?? null,
        calls: usage?.calls ?? 0,
        tokens: usage?.tokens ?? 0,
        avgLatencyMs: usage?.avgLatencyMs ?? 0,
        errorCalls: usage?.errorCalls ?? 0,
        fallbackCalls: usage?.fallbackCalls ?? 0,
      };
    });

    const providerSummary = {
      total: aiProvidersRes.rows.length,
      enabled: aiProvidersRes.rows.filter((p) => Boolean(p.enabled)).length,
      healthy: aiProvidersRes.rows.filter((p) => p.enabled && p.health_status === 'healthy').length,
      error: aiProvidersRes.rows.filter((p) => p.enabled && p.health_status === 'error').length,
      untested: aiProvidersRes.rows.filter((p) => p.enabled && p.health_status === 'untested').length,
    };

    // 热力图：7 天 × 6 个 4 小时时段
    const slotLabels = ['00-04', '04-08', '08-12', '12-16', '16-20', '20-24'];
    const dayOrder: string[] = [];
    const heatmapMatrixMap = new Map<
      string,
      Array<{ slot: string; messages: number; conversations: number; total: number }>
    >();
    let heatmapMax = 0;
    for (const row of heatmapRes.rows) {
      const dayLabel = String(row.day_label);
      if (!heatmapMatrixMap.has(dayLabel)) {
        dayOrder.push(dayLabel);
        heatmapMatrixMap.set(dayLabel, []);
      }
      const msgCnt = Number(row.msg_cnt ?? 0);
      const convCnt = Number(row.conv_cnt ?? 0);
      const total = msgCnt + convCnt;
      if (total > heatmapMax) heatmapMax = total;
      heatmapMatrixMap.get(dayLabel)!.push({
        slot: slotLabels[Number(row.slot_idx)] || '',
        messages: msgCnt,
        conversations: convCnt,
        total,
      });
    }

    const totalVisitors = Number(extraStats.rows[0]?.total_visitors_cnt ?? 0);
    const totalMessages = Number(msgStatsRes.rows[0]?.total_messages ?? 0);
    const intentTotal = qaIntentsRes.rows.reduce((acc, r) => acc + Number(r.cnt ?? 0), 0);
    const tokensInRange = Number(extraStats.rows[0]?.tokens_range ?? 0);

    // 华夫图真实口径判定（绝不文不对题）
    const waffleMetricType: 'keyword_faq' | 'chunk_embedding' | 'none' =
      keywordTotal > 0 ? 'keyword_faq' : totalChunks > 0 ? 'chunk_embedding' : 'none';
    const waffleReadinessPct =
      waffleMetricType === 'keyword_faq'
        ? keywordCoveragePct ?? 0
        : waffleMetricType === 'chunk_embedding'
          ? embeddingPct ?? 0
          : 0;

    return {
      activeSiteId: siteId,
      activeSiteName: activeSite?.name || null,
      metrics: {
        aiResolutionRate: {
          value: aiRatePct !== null ? `${aiRatePct}%` : '--',
          delta: `共 ${aiHandled} 条`,
          tone: aiRatePct === null || aiRatePct >= 70 ? 'green' : 'amber',
          note:
            evalCount > 0
              ? `AI 质检准确均分 ${avgAccuracy ?? '--'} · 已评 ${evaluatedConvs}/${totalConvs} 会话`
              : '尚未执行 AI 自动质检',
        },
        todaySessions: {
          value: todayTotal.toLocaleString('en-US'),
          delta: `累计 ${totalConvs}`,
          tone: 'blue',
          note: activeSite
            ? `当前聚焦：${activeSite.name}（东八区日历）`
            : `覆盖 ${allSites.length} 个在线站点 · 东八区实时统计`,
        },
        avgFirstResponse: {
          value: avgRespLabel,
          delta: latencyCalls > 0 ? `${rangeLabel} ${latencyCalls} 次` : '待调用',
          tone: latencyCalls > 0 && avgLatencyMs > 2500 ? 'amber' : 'green',
          note: `平均置信度 ${avgConfPct !== null ? `${avgConfPct}%` : '--'} · ${rangeLabel} Token ${tokensInRange.toLocaleString()}`,
        },
        handoffRate: {
          value: handoffRatePct !== null ? `${handoffRatePct}%` : '--',
          delta: pendingHandoff > 0 ? `${pendingHandoff} 待接管` : '无排队',
          tone: pendingHandoff > 0 ? 'amber' : 'green',
          note:
            pendingHandoff > 0
              ? `${pendingHandoff} 条排队待接管 · 累计人工介入 ${humanHandoffTotal} 条`
              : humanHandoffTotal > 0
                ? `当前无排队 · 累计人工介入 ${humanHandoffTotal} 条`
                : '当前无排队会话',
        },
      },
      summaryCounts: {
        pendingHandoff,
        totalSites: allSites.length,
        totalKnowledgeSources: totalKbSources,
        totalKnowledgeChunks: Number(kbCountRes.rows[0]?.chunks ?? 0),
        activeProcedures: Number(procCountRes.rows[0]?.enabled_cnt ?? 0),
        aiProviders: Number(extraStats.rows[0]?.providers_cnt ?? 0),
        totalPrompts: Number(extraStats.rows[0]?.prompts_cnt ?? 0),
        faqDrafts: Number(extraStats.rows[0]?.faq_drafts_cnt ?? 0),
        cliDevices: Number(extraStats.rows[0]?.cli_devices_cnt ?? 0),
        totalUsers: Number(extraStats.rows[0]?.total_users_cnt ?? 0),
        totalLeads: leadsTotal,
        newLeads: Number(extraStats.rows[0]?.new_leads_cnt ?? 0),
        unconvertedChats:
          defaultUnconvertedScope === 'all'
            ? allUnconvertedView.unconvertedCount
            : mktUnconvertedView.unconvertedCount,
        knowledgeGaps: gapCount,
        tokens7d: Number(extraStats.rows[0]?.tokens_7d ?? 0),
        totalKeywords: Number(extraStats.rows[0]?.total_keywords ?? 0),
        totalFaqs: Number(extraStats.rows[0]?.total_faqs ?? 0),
        publishedFaqs: Number(extraStats.rows[0]?.published_faqs ?? 0),
        pendingFaqReviews: Number(extraStats.rows[0]?.pending_faq_reviews ?? 0),
        pendingPromptProposals: Number(extraStats.rows[0]?.pending_prompt_proposals ?? 0),
        leadInsightsCount: Number(extraStats.rows[0]?.lead_insights_cnt ?? 0),
      },
      moduleFlags: {
        faqModuleEnabled: faqPlatform.moduleEnabled,
        faqHideMenuWhenDisabled: faqPlatform.hideMenuWhenDisabled,
        faqPublicPortalEnabled: faqPlatform.publicPortalEnabled,
        faqGlobalHubEnabled: faqPlatform.globalHubEnabled,
        faqDefaultThemeKey: faqPlatform.defaultThemeKey,
      },
      healthScore: {
        score: compositeScore,
        grade: compositeGrade,
        headline: healthHeadline,
        description: healthDescription,
        weakestPillarLabel: weakestPillar?.label || null,
        subScores: {
          resolution: resolutionScore,
          quality: qualityScore,
          knowledge: knowledgeScore,
          responsiveness: responsivenessScore,
        },
        rings: pillars,
      },
      conversationBreakdown: {
        total: totalConvs,
        todayTotal,
        aiActive: Number(c.ai_active ?? 0),
        resolvedAi: Number(c.resolved_ai ?? 0),
        pendingHandoff,
        humanActive,
        resolvedHuman,
        leadCapturedConvs: Number(c.lead_captured_convs ?? 0),
        avgConfidencePct: avgConfPct,
        totalMessages,
        avgMessagesPerConv: totalConvs > 0 ? round1(totalMessages / totalConvs) : 0,
        sentiment: {
          positive: Number(c.sentiment_positive ?? 0),
          neutral: Number(c.sentiment_neutral ?? 0),
          negative: Number(c.sentiment_negative ?? 0),
        },
      },
      leadFunnel: {
        totalVisitors,
        engagedVisitors,
        totalConversations: totalConvs,
        leadsCaptured: validLeadsTotal,
        totalLeadsRaw: leadsTotal,
        contactedOrBeyond,
        qualifiedOrWon,
        closedWon,
        invalidCount: invalidLeadsCount,
        avgLeadScore,
        cleanedAvgLeadScore,
        intentLevels: {
          A: Number(lf.intent_a ?? 0),
          B: Number(lf.intent_b ?? 0),
          C: Number(lf.intent_c ?? 0),
        },
        cleanStats: {
          cleaned: cleanedLeadsCount,
          pending: Number(lf.clean_pending ?? 0),
          needsReview: Number(lf.clean_review ?? 0),
          invalid: Number(lf.clean_invalid ?? 0),
        },
        captureChannels: leadChannelRes.rows.map((r) => ({
          channel: String(r.channel),
          label: CHANNEL_LABELS[String(r.channel)] || String(r.channel),
          count: Number(r.cnt ?? 0),
        })),
      },
      qaRadar: {
        totalEvaluations: evalCount,
        evaluatedConversations: evaluatedConvs,
        benchmark: 80,
        gapCount,
        dimensions: [
          { key: 'accuracy', label: '回答准确度', value: avgAccuracy !== null ? clampScore(avgAccuracy) : null },
          { key: 'tone', label: '服务语气', value: avgTone !== null ? clampScore(avgTone) : null },
          { key: 'compliance', label: '合规护栏', value: avgCompliance !== null ? clampScore(avgCompliance) : null },
          { key: 'resolution', label: '质检解决率', value: qaResolvedRatePct !== null ? clampScore(qaResolvedRatePct) : null },
          { key: 'confidence', label: '平均置信度', value: avgConfPct !== null ? clampScore(avgConfPct) : null },
        ],
      },
      rankings: {
        intents: qaIntentsRes.rows.map((r) => {
          const count = Number(r.cnt ?? 0);
          return {
            intent: String(r.intent),
            count,
            sharePct: intentTotal > 0 ? round1((count / intentTotal) * 100) : 0,
          };
        }),
        keywords: keywordItems.slice(0, 8),
        knowledgeGaps: qaGapsRes.rows.map((r) => ({
          topic: String(r.topic),
          occurrences: Number(r.occurrences ?? 0),
          suggestedQuestion: r.suggested_question ? String(r.suggested_question) : null,
        })),
      },
      knowledgeReadiness: {
        keywordTotal,
        keywordCovered,
        keywordCoveragePct,
        totalKbSources,
        syncedKbSources,
        kbSyncedPct,
        totalChunks,
        embeddedChunks,
        embeddingPct,
        waffleMetricType,
        waffleReadinessPct,
        sourcesByType: kbTypesRes.rows.map((r) => ({
          type: String(r.type),
          label: KB_TYPE_LABELS[String(r.type)] || String(r.type),
          count: Number(r.cnt ?? 0),
          chunks: Number(r.chunks ?? 0),
        })),
        faqStatus: {
          published: faqPublished,
          pendingReview: faqPendingReview,
          draft: faqDraft,
          archived: faqArchived,
          totalViews: faqTotalViews,
          helpfulYes: faqHelpfulYes,
          helpfulNo: faqHelpfulNo,
          helpfulRatePct: faqHelpfulRatePct,
        },
      },
      aiCenter: {
        providers: providerSummary,
        procedures: {
          total: Number(procCountRes.rows[0]?.total_cnt ?? 0),
          enabled: Number(procCountRes.rows[0]?.enabled_cnt ?? 0),
        },
        connectors: {
          total: Number(connectorsRes.rows[0]?.total_cnt ?? 0),
          enabled: Number(connectorsRes.rows[0]?.enabled_cnt ?? 0),
        },
        configuredRoutes: sceneRoutes.filter((r) => r.configured).length,
        totalRoutes: sceneRoutes.length,
        usageSummary: {
          totalCalls: aiTotalCalls,
          totalTokens: aiTotalTokens,
          avgLatencyMs: aiAvgLatencyMs,
          successRatePct: aiSuccessRatePct,
          fallbackCalls: aiFallbackCalls,
          errorCalls: aiErrorCalls,
        },
        sceneRoutes,
      },
      activityHeatmap: {
        slotLabels,
        maxValue: heatmapMax,
        rows: dayOrder.map((dayLabel) => ({
          dayLabel,
          cells: heatmapMatrixMap.get(dayLabel) || [],
        })),
      },
      systemPulse: {
        cliDevicesActive: Number(extraStats.rows[0]?.cli_devices_cnt ?? 0),
        adminUsersTotal: Number(extraStats.rows[0]?.total_users_cnt ?? 0),
        adminUsersActive: Number(extraStats.rows[0]?.active_users_cnt ?? 0),
        activeReleases: releasesRes.rows.map((r) => ({
          target: String(r.target),
          releaseNo: String(r.release_no),
          themeKey: String(r.theme_key || 'default'),
          note: String(r.note || ''),
          deployedBy: r.deployed_by_label ? String(r.deployed_by_label) : 'system',
          createdAt: r.created_at,
        })),
        recentAudits: auditsRes.rows.map((r) => ({
          id: String(r.id),
          actorType: String(r.actor_type),
          actorLabel: String(r.actor_label || 'system'),
          action: String(r.action),
          resourceType: String(r.resource_type),
          summary: String(r.summary || ''),
          createdAt: r.created_at,
        })),
        recentJobs: jobsRes.rows.map((r) => ({
          id: String(r.id),
          type: String(r.type),
          status: String(r.status),
          progressPct: Number(r.progress_pct ?? 0),
          totalItems: Number(r.total_items ?? 0),
          processedItems: Number(r.processed_items ?? 0),
          createdAt: r.created_at,
        })),
      },
      trends,
      unconvertedAnalytics: {
        range: normRange,
        idleThresholdMinutes: IDLE_COMPLETE_MINUTES,
        defaultScope: defaultUnconvertedScope,
        activeSiteChatMode: activeSite?.chatMode || null,
        marketingSitesCount: visibleSites.filter((s) => s.chatMode !== 'service').length,
        serviceSitesCount: visibleSites.filter((s) => s.chatMode === 'service').length,
        marketing: mktUnconvertedView,
        all: allUnconvertedView,
      },
      sites: visibleSites,
    };
  }
}
