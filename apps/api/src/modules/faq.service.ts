import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { isValidThemeKey } from '@omnidesk/faq-engine';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { AiClientService, FaqAnalyzeTopicResult } from '../infra/ai-client.service.js';
import { RedisService } from '../infra/redis.service.js';
import { StorageService } from '../infra/storage.service.js';
import {
  buildSlugCandidate,
  renderSafeMarkdownToHtml,
  splitMarkdownIntoChunks,
} from '../lib/faq-markdown.js';
import {
  normalizePlatformFaqSettings,
  normalizeSiteFaqConfig,
  validateRedirectUrl,
  type FullFaqSettings,
} from '../lib/faq-portal-config.js';
import { FaqPortalRenderService } from './faq-portal-render.service.js';
import { buildConvAnalyticsSql } from '../lib/unconverted-analytics.js';

export type FaqTriggerType =
  | 'auto_on_resolve'
  | 'auto_idle_sweep'
  | 'auto_on_lead'
  | 'manual_conversation'
  | 'batch_scan'
  | 'manual_question'
  | 'keyword_gap';

export type FaqAutomationSettings = FullFaqSettings;

export interface SiteMeta {
  id: string;
  siteKey: string;
  name: string;
  shortName: string;
  themeColor: string;
  brandTitle: string;
  domain: string;
  primaryFaqDomainUrl?: string | null;
  portalEnabled?: boolean;
  faqEnabled?: boolean;
}

@Injectable()
export class FaqService {
  constructor(
    private readonly db: DatabaseService,
    private readonly ai: AiClientService,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
    private readonly portalRender: FaqPortalRenderService,
  ) {}

  async getSettings(): Promise<FullFaqSettings> {
    const res = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    return normalizePlatformFaqSettings(res.rows[0]?.model_policy_json);
  }

  async updateSettings(next: Partial<FullFaqSettings>): Promise<FullFaqSettings> {
    const current = await this.getSettings();
    if (next.defaultThemeKey !== undefined && !isValidThemeKey(next.defaultThemeKey.trim().toLowerCase())) {
      throw new BadRequestException(`默认主题标识格式无效: ${next.defaultThemeKey}`);
    }
    const merged: FullFaqSettings = {
      ...current,
      ...next,
      defaultThemeKey:
        next.defaultThemeKey !== undefined
          ? next.defaultThemeKey.trim().toLowerCase()
          : current.defaultThemeKey,
    };

    if (merged.disabledRedirectUrl) {
      merged.disabledRedirectUrl = validateRedirectUrl(merged.disabledRedirectUrl);
    }
    if (merged.disabledPortalAction === 'redirect' && !merged.disabledRedirectUrl) {
      throw new BadRequestException('平台级关闭行为设为「跳转外部域名」时，必须填写合法的跳转 URL');
    }

    const faqModule = {
      moduleEnabled: merged.moduleEnabled,
      hideMenuWhenDisabled: merged.hideMenuWhenDisabled,
      publicPortalEnabled: merged.publicPortalEnabled,
      globalHubEnabled: merged.globalHubEnabled,
      disabledPortalAction: merged.disabledPortalAction,
      disabledRedirectUrl: merged.disabledRedirectUrl,
      disabledRedirectStatus: merged.disabledRedirectStatus,
      cnameTarget: merged.cnameTarget,
      defaultThemeKey: merged.defaultThemeKey,
    };
    const faqAutomation = {
      autoTriggerOnResolve: merged.autoTriggerOnResolve,
      autoPublishEnabled: merged.autoPublishEnabled,
      autoPublishConfidence: merged.autoPublishConfidence,
      requireReviewForUpdates: merged.requireReviewForUpdates,
      duplicateSimilarityThreshold: merged.duplicateSimilarityThreshold,
      syncToKnowledgeBase: merged.syncToKnowledgeBase,
    };

    await this.db.pool.query(
      `UPDATE tenants
       SET model_policy_json = jsonb_set(
         jsonb_set(
           COALESCE(model_policy_json, '{}'::jsonb),
           '{faqAutomation}',
           $1::jsonb,
           true
         ),
         '{faqModule}',
         $2::jsonb,
         true
       )
       WHERE id = $3`,
      [JSON.stringify(faqAutomation), JSON.stringify(faqModule), DEFAULT_TENANT_ID],
    );
    return merged;
  }

  async getSiteMap(): Promise<Map<string, SiteMeta>> {
    const [res, domRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, site_key, name, allowed_domains, theme_json, faq_config_json
         FROM sites WHERE tenant_id = $1 ORDER BY created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT site_id, domain, protocol, is_primary
         FROM site_faq_domains
         WHERE tenant_id = $1
         ORDER BY is_primary DESC, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const primaryDomMap = new Map<string, string>();
    for (const d of domRes.rows) {
      const sid = String(d.site_id);
      if (!primaryDomMap.has(sid)) {
        primaryDomMap.set(sid, `${d.protocol === 'http' ? 'http' : 'https'}://${d.domain}`);
      }
    }

    return new Map(
      res.rows.map((r) => {
        const sid = String(r.id);
        const theme = (r.theme_json || {}) as Record<string, unknown>;
        const domains = Array.isArray(r.allowed_domains) ? (r.allowed_domains as string[]) : [];
        const faqCfg = normalizeSiteFaqConfig(r.faq_config_json, String(r.name), domains[0] || '');
        return [
          sid,
          {
            id: sid,
            siteKey: String(r.site_key),
            name: String(r.name),
            shortName: String(theme.shortName || r.name),
            themeColor: String(theme.themeColor || '#0F62FE'),
            brandTitle: String(theme.brandTitle || `${r.name} AI 顾问`),
            domain: domains[0] || '',
            primaryFaqDomainUrl: primaryDomMap.get(sid) || null,
            portalEnabled: faqCfg.portalEnabled,
            faqEnabled: faqCfg.faqEnabled,
          },
        ];
      }),
    );
  }

  async allocateUniqueSlug(baseInput: string, preferredSlug?: string, excludeId?: string): Promise<string> {
    const candidate = buildSlugCandidate(baseInput, preferredSlug);
    for (let attempt = 0; attempt < 20; attempt++) {
      const slug = attempt === 0 ? candidate : `${candidate}-${attempt + 1}`;
      const res = await this.db.pool.query(
        excludeId
          ? `SELECT id FROM faq_documents WHERE tenant_id = $1 AND slug = $2 AND id != $3`
          : `SELECT id FROM faq_documents WHERE tenant_id = $1 AND slug = $2`,
        excludeId ? [DEFAULT_TENANT_ID, slug, excludeId] : [DEFAULT_TENANT_ID, slug],
      );
      if (!res.rows[0]) return slug;
    }
    return `${candidate}-${Date.now().toString(36)}`;
  }

  async syncFaqToKnowledgeBase(faqId: string): Promise<string | null> {
    const faqRes = await this.db.pool.query(
      `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [faqId, DEFAULT_TENANT_ID],
    );
    const faq = faqRes.rows[0];
    if (!faq) return null;

    if (faq.status !== 'published') {
      await this.removeFaqFromKnowledgeBase(faqId, faq.knowledge_source_id);
      return null;
    }

    const siteIds = faq.site_id ? [faq.site_id] : [];
    const title = `FAQ：${faq.question}`;
    const publicUrl = `/faq/p/${faq.slug}`;
    const combinedContent = `问题：${faq.question}\n\n摘要：${faq.summary}\n\n${faq.answer_md}`;
    const chunks = splitMarkdownIntoChunks(combinedContent, 420);

    let kbSourceId: string | null = faq.knowledge_source_id || null;
    if (kbSourceId) {
      const existing = await this.db.pool.query(
        `SELECT id FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
        [kbSourceId, DEFAULT_TENANT_ID],
      );
      if (!existing.rows[0]) {
        kbSourceId = null;
      }
    }

    if (kbSourceId) {
      await this.db.pool.query(
        `UPDATE knowledge_sources
         SET title = $1, source_url = $2, raw_content = $3, site_ids = $4, audience = $5, sync_status = 'synced', chunk_count = $6, updated_at = NOW()
         WHERE id = $7`,
        [title, publicUrl, combinedContent, siteIds, faq.audience, chunks.length, kbSourceId],
      );
      await this.db.pool.query(`DELETE FROM knowledge_chunks WHERE source_id = $1`, [kbSourceId]);
    } else {
      const ins = await this.db.pool.query(
        `INSERT INTO knowledge_sources (tenant_id, type, title, source_url, raw_content, chunk_mode, site_ids, audience, sync_status, chunk_count)
         VALUES ($1, 'faq', $2, $3, $4, 'program', $5, $6, 'synced', $7)
         RETURNING id`,
        [DEFAULT_TENANT_ID, title, publicUrl, combinedContent, siteIds, faq.audience, chunks.length],
      );
      kbSourceId = ins.rows[0].id as string;
      await this.db.pool.query(
        `UPDATE faq_documents SET knowledge_source_id = $1 WHERE id = $2`,
        [kbSourceId, faqId],
      );
    }

    for (let i = 0; i < chunks.length; i++) {
      await this.db.pool.query(
        `INSERT INTO knowledge_chunks (tenant_id, source_id, site_ids, audience, content, metadata_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          DEFAULT_TENANT_ID,
          kbSourceId,
          siteIds,
          faq.audience,
          chunks[i],
          JSON.stringify({
            chunkIndex: i + 1,
            sourceTitle: title,
            faqId,
            faqSlug: faq.slug,
            publicUrl,
          }),
        ],
      );
    }

    return kbSourceId;
  }

  async removeFaqFromKnowledgeBase(faqId: string, knowledgeSourceId?: string | null): Promise<void> {
    if (!knowledgeSourceId) return;
    await this.db.pool.query(
      `DELETE FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
      [knowledgeSourceId, DEFAULT_TENANT_ID],
    );
    await this.db.pool.query(
      `UPDATE faq_documents SET knowledge_source_id = NULL WHERE id = $1`,
      [faqId],
    );
  }

  async archiveFaqArtifacts(faqId: string): Promise<{ mdUrl: string | null; htmlUrl: string | null }> {
    const faqRes = await this.db.pool.query(
      `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [faqId, DEFAULT_TENANT_ID],
    );
    const faq = faqRes.rows[0];
    if (!faq) return { mdUrl: null, htmlUrl: null };

    const siteMap = await this.getSiteMap();
    const siteMeta = faq.site_id ? siteMap.get(faq.site_id) : null;
    const siteSegment = siteMeta?.siteKey || 'global';
    const mdContent = [
      `---`,
      `title: "${String(faq.question).replace(/"/g, '\\"')}"`,
      `slug: "${faq.slug}"`,
      `category: "${faq.category}"`,
      `audience: "${faq.audience}"`,
      `version: ${faq.version}`,
      `keywords: ${JSON.stringify(faq.keywords || [])}`,
      `updatedAt: "${new Date(faq.updated_at || Date.now()).toISOString()}"`,
      `---`,
      '',
      `# ${faq.question}`,
      '',
      faq.summary ? `> ${faq.summary}\n` : '',
      faq.answer_md,
    ].join('\n');

    const fullHtml = await this.renderFaqDetailHtml(String(faq.slug), {
      incrementViews: false,
      allowNonPublic: true,
    });

    let mdUrl: string | null = null;
    let htmlUrl: string | null = null;
    try {
      mdUrl = await this.storage.putTextObject(
        `faqs/${siteSegment}/${faq.slug}.md`,
        mdContent,
        'text/markdown; charset=utf-8',
      );
      if (fullHtml) {
        htmlUrl = await this.storage.putTextObject(
          `faqs/${siteSegment}/${faq.slug}.html`,
          fullHtml,
          'text/html; charset=utf-8',
        );
      }
      await this.db.pool.query(
        `UPDATE faq_documents SET storage_md_url = $1, storage_html_url = $2 WHERE id = $3`,
        [mdUrl, htmlUrl, faqId],
      );
    } catch {
      // MinIO archival is best-effort so FAQ publishing stays resilient
    }
    return { mdUrl, htmlUrl };
  }

  private async incrementKeywordHits(keywordIds: string[]): Promise<void> {
    if (!keywordIds || keywordIds.length === 0) return;
    await this.db.pool.query(
      `UPDATE business_keywords SET hit_count = hit_count + 1, updated_at = NOW()
       WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [DEFAULT_TENANT_ID, keywordIds],
    );
  }

  private async applyTopicDecision(params: {
    topic: FaqAnalyzeTopicResult;
    triggerType: FaqTriggerType;
    siteId: string | null;
    conversationId: string | null;
    analyzedMessageCount: number;
    inputText: string;
    settings: FaqAutomationSettings;
    buyerConverted?: boolean;
  }) {
    const {
      topic,
      triggerType,
      siteId,
      conversationId,
      analyzedMessageCount,
      inputText,
      settings,
      buyerConverted = false,
    } = params;
    const triggerSource =
      triggerType === 'manual_question'
        ? 'question'
        : triggerType === 'keyword_gap'
          ? 'keyword_gap'
          : 'conversation';
    const isUnattendedAutoSweep =
      triggerType === 'auto_idle_sweep' || triggerType === 'auto_on_lead';

    let effectiveDecision = topic.decision;
    let targetFaqId: string | null = topic.targetFaqId || null;
    let revisionId: string | null = null;
    let resultingFaq: Record<string, unknown> | null = null;
    let appliedStatus: string | null = null;

    await this.incrementKeywordHits(topic.matchedKeywordIds || []);

    let existingForUpdate: Record<string, unknown> | null = null;
    if (effectiveDecision === 'update' && targetFaqId) {
      const existingRes = await this.db.pool.query(
        `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2 AND site_id IS NOT DISTINCT FROM $3`,
        [targetFaqId, DEFAULT_TENANT_ID, siteId],
      );
      existingForUpdate = existingRes.rows[0] || null;
      if (!existingForUpdate) {
        if ((topic.answerMd || '').trim()) {
          effectiveDecision = 'create';
          targetFaqId = null;
        } else {
          targetFaqId = null;
        }
      }
    }

    if (effectiveDecision === 'create') {
      const question = (topic.question || topic.extractedQuestion || inputText).trim();
      const answerMd = (topic.answerMd || '').trim();
      if (!answerMd) {
        throw new BadRequestException('AI returned empty FAQ content');
      }
      const summary = (topic.summary || answerMd.slice(0, 150)).trim();
      const slug = await this.allocateUniqueSlug(question);
      const html = renderSafeMarkdownToHtml(answerMd);

      const shouldAutoPublish =
        !isUnattendedAutoSweep &&
        settings.autoPublishEnabled &&
        Number(topic.confidence) >= settings.autoPublishConfidence;
      const status = shouldAutoPublish ? 'published' : 'pending_review';
      appliedStatus = status;

      const ins = await this.db.pool.query(
        `INSERT INTO faq_documents (
           tenant_id, site_id, slug, question, summary, answer_md, answer_html,
           category, keywords, keyword_ids, audience, status, version, confidence,
           source_conversation_ids, source_kb_ids, question_hit_count, published_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11, $12, 1, $13,
           $14, $15, 1, $16
         )
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          siteId,
          slug,
          question,
          summary,
          answerMd,
          html,
          topic.category || '常见问题',
          topic.matchedKeywords || [],
          topic.matchedKeywordIds || [],
          topic.audience || 'public',
          status,
          topic.confidence,
          conversationId ? [conversationId] : [],
          topic.sourceKbIds || [],
          shouldAutoPublish ? new Date() : null,
        ],
      );
      const createdRow = ins.rows[0] as Record<string, unknown>;
      resultingFaq = createdRow;
      targetFaqId = String(createdRow.id);

      const rev = await this.db.pool.query(
        `INSERT INTO faq_revisions (
           tenant_id, faq_id, version, action, trigger_source, trigger_conversation_id,
           change_summary, new_question, new_answer_md, diff_meta_json, status, created_by
         )
         VALUES ($1, $2, 1, 'create', $3, $4, $5, $6, $7, $8::jsonb, $9, 'ai-faq-agent')
         RETURNING id`,
        [
          DEFAULT_TENANT_ID,
          targetFaqId,
          triggerSource,
          conversationId,
          topic.changeSummary || 'AI 自动提炼生成新 FAQ 文档与页面',
          question,
          answerMd,
          JSON.stringify({
            keywords: topic.matchedKeywords || [],
            confidence: topic.confidence,
            audience: topic.audience || 'public',
            buyerConverted,
          }),
          shouldAutoPublish ? 'applied' : 'pending_approval',
        ],
      );
      revisionId = rev.rows[0]?.id || null;

      await this.archiveFaqArtifacts(targetFaqId);
      if (shouldAutoPublish && settings.syncToKnowledgeBase) {
        await this.syncFaqToKnowledgeBase(targetFaqId);
      }
    } else if (effectiveDecision === 'update' && targetFaqId && existingForUpdate) {
      const existing = existingForUpdate;
      if (existing) {
        const nextVersion = Number(existing.version || 1) + 1;
        const newQuestion = String(topic.question || existing.question).trim();
        const newAnswerMd = String(topic.answerMd || existing.answer_md).trim();
        const newSummary = String(topic.summary || existing.summary || '').trim();
        const mergedKws = Array.from(
          new Set([...((existing.keywords as string[]) || []), ...(topic.matchedKeywords || [])]),
        ).slice(0, 10);
        const mergedKwIds = Array.from(
          new Set([...((existing.keyword_ids as string[]) || []), ...(topic.matchedKeywordIds || [])]),
        );
        const mergedConvs = conversationId
          ? Array.from(new Set([...((existing.source_conversation_ids as string[]) || []), conversationId]))
          : (existing.source_conversation_ids as string[]) || [];
        const mergedKbs = Array.from(
          new Set([...((existing.source_kb_ids as string[]) || []), ...(topic.sourceKbIds || [])]),
        );

        const audienceRank: Record<string, number> = { public: 0, authenticated: 1, vip: 2 };
        const strictestAudience =
          (audienceRank[topic.audience] ?? 0) > (audienceRank[String(existing.audience)] ?? 0)
            ? topic.audience
            : String(existing.audience);

        const shouldAutoApply =
          !isUnattendedAutoSweep &&
          settings.autoPublishEnabled &&
          !settings.requireReviewForUpdates &&
          Number(topic.confidence) >= settings.autoPublishConfidence;
        appliedStatus = shouldAutoApply ? 'published' : 'pending_approval';

        const rev = await this.db.pool.query(
          `INSERT INTO faq_revisions (
             tenant_id, faq_id, version, action, trigger_source, trigger_conversation_id,
             change_summary, prev_question, prev_answer_md, new_question, new_answer_md,
             diff_meta_json, status, created_by
           )
           VALUES ($1, $2, $3, 'ai_enrich', $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, 'ai-faq-agent')
           RETURNING id`,
          [
            DEFAULT_TENANT_ID,
            targetFaqId,
            nextVersion,
            triggerSource,
            conversationId,
            topic.changeSummary || '基于新对话记录增量完善 FAQ 内容',
            existing.question,
            existing.answer_md,
            newQuestion,
            newAnswerMd,
            JSON.stringify({
              addedKeywords: mergedKws.filter((k) => !((existing.keywords as string[]) || []).includes(k)),
              addedKeywordIds: mergedKwIds.filter((kid) => !((existing.keyword_ids as string[]) || []).includes(kid)),
              confidence: topic.confidence,
              audience: strictestAudience,
              buyerConverted,
            }),
            shouldAutoApply ? 'applied' : 'pending_approval',
          ],
        );
        revisionId = rev.rows[0]?.id || null;

        if (shouldAutoApply) {
          const updated = await this.db.pool.query(
            `UPDATE faq_documents
             SET question = $1, summary = $2, answer_md = $3, answer_html = $4,
                 keywords = $5, keyword_ids = $6, audience = $7, version = $8,
                 confidence = $9, source_conversation_ids = $10, source_kb_ids = $11,
                 question_hit_count = question_hit_count + 1,
                 status = CASE WHEN status = 'draft' THEN 'published' ELSE status END,
                 published_at = COALESCE(published_at, NOW()),
                 updated_at = NOW()
             WHERE id = $12
             RETURNING *`,
            [
              newQuestion,
              newSummary,
              newAnswerMd,
              renderSafeMarkdownToHtml(newAnswerMd),
              mergedKws,
              mergedKwIds,
              strictestAudience,
              nextVersion,
              topic.confidence,
              mergedConvs,
              mergedKbs,
              targetFaqId,
            ],
          );
          resultingFaq = updated.rows[0];
          await this.archiveFaqArtifacts(targetFaqId);
          if (settings.syncToKnowledgeBase) {
            await this.syncFaqToKnowledgeBase(targetFaqId);
          }
        } else {
          // Record the hit & source conversation on FAQ while keeping live text intact until approved
          const touched = await this.db.pool.query(
            `UPDATE faq_documents
             SET source_conversation_ids = $1, question_hit_count = question_hit_count + 1, updated_at = NOW()
             WHERE id = $2
             RETURNING *`,
            [mergedConvs, targetFaqId],
          );
          resultingFaq = touched.rows[0];
        }
      }
    } else if (effectiveDecision === 'skip' && targetFaqId) {
      // Increment hit count and associate conversation with the already-covering same-site or global FAQ
      const existingRes = await this.db.pool.query(
        `SELECT id, slug, question, source_conversation_ids
         FROM faq_documents
         WHERE id = $1 AND tenant_id = $2 AND (site_id IS NOT DISTINCT FROM $3 OR site_id IS NULL)`,
        [targetFaqId, DEFAULT_TENANT_ID, siteId],
      );
      const existing = existingRes.rows[0];
      if (existing) {
        const mergedConvs = conversationId
          ? Array.from(new Set([...(existing.source_conversation_ids || []), conversationId]))
          : existing.source_conversation_ids || [];
        const touched = await this.db.pool.query(
          `UPDATE faq_documents
           SET source_conversation_ids = $1, question_hit_count = question_hit_count + 1, updated_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [mergedConvs, targetFaqId],
        );
        resultingFaq = touched.rows[0];
      } else {
        targetFaqId = null;
      }
    }

    const jobRes = await this.db.pool.query(
      `INSERT INTO faq_generation_jobs (
         tenant_id, trigger_type, conversation_id, site_id, analyzed_message_count,
         input_text, extracted_question, matched_keywords, candidate_faqs_json,
         decision, decision_reason, target_faq_id, revision_id, confidence, engine_mode, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, 'completed')
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        triggerType,
        conversationId,
        siteId,
        analyzedMessageCount,
        inputText.slice(0, 1500),
        topic.extractedQuestion,
        topic.matchedKeywords || [],
        JSON.stringify(topic.candidateFaqs || []),
        effectiveDecision,
        topic.decisionReason,
        targetFaqId,
        revisionId,
        topic.confidence,
        topic.engineMode,
      ],
    );

    return {
      jobId: jobRes.rows[0].id as string,
      decision: effectiveDecision,
      decisionReason: topic.decisionReason,
      extractedQuestion: topic.extractedQuestion,
      matchedKeywords: topic.matchedKeywords || [],
      confidence: topic.confidence,
      appliedStatus,
      targetFaq: resultingFaq
        ? {
            id: String(resultingFaq.id),
            slug: String(resultingFaq.slug),
            question: String(resultingFaq.question),
            status: String(resultingFaq.status),
            version: Number(resultingFaq.version || 1),
            publicUrl:
              resultingFaq.status === 'published' && resultingFaq.audience === 'public'
                ? `/faq/p/${resultingFaq.slug}`
                : null,
          }
        : null,
      revisionId,
    };
  }

  async analyzeConversation(
    conversationId: string,
    triggerType: 'auto_on_resolve' | 'auto_idle_sweep' | 'auto_on_lead' | 'manual_conversation' | 'batch_scan' = 'manual_conversation',
    force = false,
    opts?: { buyerConverted?: boolean },
  ) {
    const lockKey = `faq:conv:${conversationId}`;
    const lockToken = await this.redis.acquireLockToken(lockKey, 45);
    if (!lockToken) {
      return { skippedByLock: true, conversationId, results: [] };
    }

    try {
      const cAnalytics = buildConvAnalyticsSql('c');
      const convRes = await this.db.pool.query(
        `SELECT c.id, c.site_id, (${cAnalytics.isConverted}) AS is_converted, s.name AS site_name, s.faq_config_json
         FROM conversations c
         JOIN sites s ON s.id = c.site_id
         WHERE c.id = $1 AND c.tenant_id = $2`,
        [conversationId, DEFAULT_TENANT_ID],
      );
      const conv = convRes.rows[0];
      if (!conv) throw new NotFoundException('Conversation not found');

      const buyerConverted =
        opts?.buyerConverted !== undefined ? Boolean(opts.buyerConverted) : Boolean(conv.is_converted);

      const settings = await this.getSettings();
      const siteFaqCfg = normalizeSiteFaqConfig(conv.faq_config_json, String(conv.site_name));
      const isAutoTrigger =
        triggerType === 'auto_on_resolve' ||
        triggerType === 'auto_idle_sweep' ||
        triggerType === 'auto_on_lead';
      if (isAutoTrigger && (!settings.moduleEnabled || !siteFaqCfg.faqEnabled || !settings.autoTriggerOnResolve)) {
        return {
          conversationId,
          skippedByModuleSwitch: !settings.moduleEnabled || !siteFaqCfg.faqEnabled,
          skippedByPolicy: !settings.autoTriggerOnResolve,
          results: [],
          message: !settings.autoTriggerOnResolve
            ? '自动会话提炼开关已关闭，已跳过自动沉淀'
            : '平台或站点 FAQ 模块已关闭，已跳过自动沉淀',
        };
      }

      const msgRes = await this.db.pool.query(
        `SELECT sender_type, content, internal_note
         FROM messages
         WHERE conversation_id = $1 AND internal_note = FALSE AND sender_type IN ('visitor', 'ai', 'agent')
         ORDER BY created_at ASC`,
        [conversationId],
      );
      const msgCount = msgRes.rows.length;
      if (msgCount === 0) {
        return { conversationId, results: [], message: '会话暂无可分析消息' };
      }

      // Check incremental watermark unless force=true
      if (!force) {
        const lastJob = await this.db.pool.query(
          `SELECT MAX(analyzed_message_count)::int AS max_cnt
           FROM faq_generation_jobs
           WHERE tenant_id = $1 AND conversation_id = $2 AND status = 'completed'`,
          [DEFAULT_TENANT_ID, conversationId],
        );
        const analyzedCount = Number(lastJob.rows[0]?.max_cnt ?? 0);
        if (analyzedCount >= msgCount) {
          return {
            conversationId,
            alreadyAnalyzed: true,
            analyzedMessageCount: analyzedCount,
            results: [],
          };
        }
      }

      const messages = msgRes.rows.map((m) => ({
        sender: String(m.sender_type),
        content: String(m.content),
      }));

      const aiResp = await this.ai.analyzeForFaq({
        tenantId: DEFAULT_TENANT_ID,
        siteId: conv.site_id,
        siteName: conv.site_name,
        mode: 'conversation',
        conversationId,
        buyerConverted,
        messages,
        policy: {
          duplicateSimilarityThreshold: settings.duplicateSimilarityThreshold,
          autoPublishConfidence: settings.autoPublishConfidence,
        },
      });

      if (!aiResp) {
        throw new BadRequestException('AI 引擎暂时不可用，无法执行 FAQ 智能分析');
      }

      const inputSummary = messages
        .filter((m) => m.sender === 'visitor')
        .map((m) => m.content)
        .join(' / ');

      const results = [];
      for (const topic of aiResp.items) {
        const applied = await this.applyTopicDecision({
          topic,
          triggerType,
          siteId: conv.site_id,
          conversationId,
          analyzedMessageCount: msgCount,
          inputText: inputSummary,
          settings,
          buyerConverted,
        });
        results.push(applied);
      }

      return {
        conversationId,
        engineMode: aiResp.engineMode,
        topicCount: results.length,
        results,
      };
    } finally {
      await this.redis.releaseLockToken(lockKey, lockToken);
    }
  }

  async analyzeDirectQuestion(input: { siteId?: string | null; questionText: string }) {
    const settings = await this.getSettings();
    const siteMap = await this.getSiteMap();
    const siteMeta = input.siteId ? siteMap.get(input.siteId) : null;

    const aiResp = await this.ai.analyzeForFaq({
      tenantId: DEFAULT_TENANT_ID,
      siteId: siteMeta?.id ?? null,
      siteName: siteMeta?.name ?? '全部站点',
      mode: 'question',
      questionText: input.questionText.trim(),
      policy: {
        duplicateSimilarityThreshold: settings.duplicateSimilarityThreshold,
        autoPublishConfidence: settings.autoPublishConfidence,
      },
    });
    if (!aiResp) {
      throw new BadRequestException('AI 引擎暂时不可用，无法生成 FAQ');
    }

    const results = [];
    for (const topic of aiResp.items) {
      const applied = await this.applyTopicDecision({
        topic,
        triggerType: 'manual_question',
        siteId: siteMeta?.id ?? null,
        conversationId: null,
        analyzedMessageCount: 1,
        inputText: input.questionText.trim(),
        settings,
      });
      results.push(applied);
    }
    return { engineMode: aiResp.engineMode, results };
  }

  async analyzeKeywordGap(keywordId: string) {
    const kwRes = await this.db.pool.query(
      `SELECT * FROM business_keywords WHERE id = $1 AND tenant_id = $2`,
      [keywordId, DEFAULT_TENANT_ID],
    );
    const kw = kwRes.rows[0];
    if (!kw) throw new NotFoundException('Business keyword not found');

    const settings = await this.getSettings();
    const siteMap = await this.getSiteMap();
    const siteMeta = kw.site_id ? siteMap.get(kw.site_id) : null;

    const aiResp = await this.ai.analyzeForFaq({
      tenantId: DEFAULT_TENANT_ID,
      siteId: siteMeta?.id ?? null,
      siteName: siteMeta?.name ?? '全部站点',
      mode: 'keyword_gap',
      keywordText: String(kw.keyword),
      keywordCategory: String(kw.category),
      keywordHint: String(kw.intent_hint || ''),
      policy: {
        duplicateSimilarityThreshold: settings.duplicateSimilarityThreshold,
        autoPublishConfidence: settings.autoPublishConfidence,
      },
    });
    if (!aiResp) {
      throw new BadRequestException('AI 引擎暂时不可用，无法围绕关键词生成 FAQ');
    }

    const results = [];
    for (const topic of aiResp.items) {
      // Ensure this keyword is always bound to the generated FAQ
      if (!topic.matchedKeywordIds.includes(kw.id)) {
        topic.matchedKeywordIds = [kw.id, ...topic.matchedKeywordIds];
      }
      if (!topic.matchedKeywords.includes(kw.keyword)) {
        topic.matchedKeywords = [kw.keyword, ...topic.matchedKeywords];
      }
      const applied = await this.applyTopicDecision({
        topic,
        triggerType: 'keyword_gap',
        siteId: siteMeta?.id ?? null,
        conversationId: null,
        analyzedMessageCount: 1,
        inputText: String(kw.keyword),
        settings,
      });
      results.push(applied);
    }
    return { keyword: kw.keyword, engineMode: aiResp.engineMode, results };
  }

  async batchScanConversations(limit = 20, force = false, siteId?: string) {
    const params: unknown[] = [DEFAULT_TENANT_ID];
    let siteCond = '';
    if (siteId && siteId !== 'all') {
      params.push(siteId);
      siteCond = ` AND c.site_id = $${params.length}`;
    }
    params.push(limit);

    const convRes = await this.db.pool.query(
      `SELECT c.id,
              (SELECT COUNT(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.internal_note = FALSE AND m.sender_type IN ('visitor', 'ai', 'agent')) AS msg_cnt,
              COALESCE((SELECT MAX(j.analyzed_message_count) FROM faq_generation_jobs j WHERE j.conversation_id = c.id AND j.status = 'completed'), 0)::int AS analyzed_cnt
       FROM conversations c
       WHERE c.tenant_id = $1${siteCond}
       ORDER BY c.updated_at DESC
       LIMIT $${params.length}`,
      params,
    );

    const summary = {
      scannedConversations: 0,
      skippedUnchanged: 0,
      created: 0,
      updated: 0,
      skippedByAi: 0,
      details: [] as Array<Record<string, unknown>>,
    };

    for (const row of convRes.rows) {
      if (Number(row.msg_cnt) === 0) continue;
      if (!force && Number(row.analyzed_cnt) >= Number(row.msg_cnt)) {
        summary.skippedUnchanged += 1;
        continue;
      }
      summary.scannedConversations += 1;
      const out = await this.analyzeConversation(String(row.id), 'batch_scan', force);
      for (const item of out.results || []) {
        if (item.decision === 'create') summary.created += 1;
        else if (item.decision === 'update') summary.updated += 1;
        else summary.skippedByAi += 1;
        summary.details.push({ conversationId: row.id, ...item });
      }
    }

    return summary;
  }

  async publishFaq(id: string) {
    const settings = await this.getSettings();
    const res = await this.db.pool.query(
      `UPDATE faq_documents
       SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('FAQ not found');

    // Only mark initial 'create' revision as applied; keep pending 'ai_enrich' proposals intact for explicit review!
    await this.db.pool.query(
      `UPDATE faq_revisions SET status = 'applied'
       WHERE faq_id = $1 AND status = 'pending_approval' AND action = 'create'`,
      [id],
    );

    await this.archiveFaqArtifacts(id);
    if (settings.syncToKnowledgeBase) {
      await this.syncFaqToKnowledgeBase(id);
    }
    return res.rows[0];
  }

  async archiveFaq(id: string) {
    const res = await this.db.pool.query(
      `UPDATE faq_documents SET status = 'archived', updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('FAQ not found');
    await this.removeFaqFromKnowledgeBase(id, res.rows[0].knowledge_source_id);
    return res.rows[0];
  }

  async approveRevision(faqId: string, revisionId: string) {
    const revRes = await this.db.pool.query(
      `SELECT * FROM faq_revisions WHERE id = $1 AND faq_id = $2 AND tenant_id = $3`,
      [revisionId, faqId, DEFAULT_TENANT_ID],
    );
    const rev = revRes.rows[0];
    if (!rev) throw new NotFoundException('Revision not found');

    const faqRes = await this.db.pool.query(
      `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [faqId, DEFAULT_TENANT_ID],
    );
    const faq = faqRes.rows[0];
    if (!faq) throw new NotFoundException('FAQ not found');

    const diffMeta = (rev.diff_meta_json || {}) as Record<string, unknown>;
    const addedKws = Array.isArray(diffMeta.addedKeywords) ? (diffMeta.addedKeywords as string[]) : [];
    const addedKwIds = Array.isArray(diffMeta.addedKeywordIds) ? (diffMeta.addedKeywordIds as string[]) : [];
    const mergedKws = Array.from(new Set([...(faq.keywords || []), ...addedKws])).slice(0, 12);
    const mergedKwIds = Array.from(new Set([...(faq.keyword_ids || []), ...addedKwIds]));
    const audienceRank: Record<string, number> = { public: 0, authenticated: 1, vip: 2 };
    const revAudience = typeof diffMeta.audience === 'string' ? diffMeta.audience : String(faq.audience);
    const strictestAudience =
      (audienceRank[revAudience] ?? 0) > (audienceRank[String(faq.audience)] ?? 0)
        ? revAudience
        : String(faq.audience);
    const nextSummary = faq.summary || String(rev.new_answer_md).replace(/[#>*`\n]+/g, ' ').trim().slice(0, 160);

    await this.db.pool.query(
      `UPDATE faq_revisions SET status = 'applied' WHERE id = $1`,
      [revisionId],
    );

    const updated = await this.db.pool.query(
      `UPDATE faq_documents
       SET question = $1, summary = $2, answer_md = $3, answer_html = $4,
           keywords = $5, keyword_ids = $6, audience = $7, version = GREATEST(version, $8),
           status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW()
       WHERE id = $9
       RETURNING *`,
      [
        rev.new_question,
        nextSummary,
        rev.new_answer_md,
        renderSafeMarkdownToHtml(String(rev.new_answer_md)),
        mergedKws,
        mergedKwIds,
        strictestAudience,
        Number(rev.version),
        faqId,
      ],
    );

    const settings = await this.getSettings();
    await this.archiveFaqArtifacts(faqId);
    if (settings.syncToKnowledgeBase) {
      await this.syncFaqToKnowledgeBase(faqId);
    }
    return updated.rows[0];
  }

  async rejectRevision(faqId: string, revisionId: string) {
    const res = await this.db.pool.query(
      `UPDATE faq_revisions SET status = 'rejected'
       WHERE id = $1 AND faq_id = $2 AND tenant_id = $3
       RETURNING *`,
      [revisionId, faqId, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('Revision not found');
    // If rejecting an initial 'create' revision on a pending_review FAQ, move FAQ to draft so review queue clears cleanly
    if (res.rows[0].action === 'create') {
      await this.db.pool.query(
        `UPDATE faq_documents SET status = 'draft', updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2 AND status = 'pending_review'`,
        [faqId, DEFAULT_TENANT_ID],
      );
    }
    return res.rows[0];
  }

  async rollbackToRevision(faqId: string, revisionId: string, actorLabel = '管理员') {
    const revRes = await this.db.pool.query(
      `SELECT * FROM faq_revisions WHERE id = $1 AND faq_id = $2 AND tenant_id = $3`,
      [revisionId, faqId, DEFAULT_TENANT_ID],
    );
    const rev = revRes.rows[0];
    if (!rev) throw new NotFoundException('Revision not found');

    const faqRes = await this.db.pool.query(
      `SELECT * FROM faq_documents WHERE id = $1 AND tenant_id = $2`,
      [faqId, DEFAULT_TENANT_ID],
    );
    const faq = faqRes.rows[0];
    if (!faq) throw new NotFoundException('FAQ not found');

    const nextVersion = Number(faq.version || 1) + 1;
    await this.db.pool.query(
      `INSERT INTO faq_revisions (
         tenant_id, faq_id, version, action, trigger_source, change_summary,
         prev_question, prev_answer_md, new_question, new_answer_md, status, created_by
       )
       VALUES ($1, $2, $3, 'rollback', 'manual', $4, $5, $6, $7, $8, 'applied', $9)`,
      [
        DEFAULT_TENANT_ID,
        faqId,
        nextVersion,
        `回滚至版本 v${rev.version}`,
        faq.question,
        faq.answer_md,
        rev.new_question,
        rev.new_answer_md,
        actorLabel,
      ],
    );

    const updated = await this.db.pool.query(
      `UPDATE faq_documents
       SET question = $1, answer_md = $2, answer_html = $3, version = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [
        rev.new_question,
        rev.new_answer_md,
        renderSafeMarkdownToHtml(String(rev.new_answer_md)),
        nextVersion,
        faqId,
      ],
    );

    const settings = await this.getSettings();
    await this.archiveFaqArtifacts(faqId);
    if (updated.rows[0].status === 'published' && settings.syncToKnowledgeBase) {
      await this.syncFaqToKnowledgeBase(faqId);
    }
    return updated.rows[0];
  }

  // =========================================================================
  // Public SEO / GEO SSR HTML & XML Sitemap Rendering
  // =========================================================================

  async renderFaqDetailHtml(
    slug: string,
    options?: { incrementViews?: boolean; allowNonPublic?: boolean },
  ): Promise<string | null> {
    const platform = await this.portalRender.getPlatformSettings();
    const allSites = await this.portalRender.loadAllSites(platform);
    const outcome = await this.portalRender.renderDetail(
      {
        mode: "global_hub",
        host: "127.0.0.1:8788",
        protocol: "http",
        requestPath: `/faq/p/${encodeURIComponent(slug)}`,
        queryString: "",
      },
      null,
      slug,
      platform,
      allSites,
      {
        incrementViews: options?.incrementViews,
        allowNonPublic: options?.allowNonPublic,
        skipAccessCheck: Boolean(options?.allowNonPublic),
      },
    );
    return outcome.kind === "html" ? outcome.html : null;
  }
}
