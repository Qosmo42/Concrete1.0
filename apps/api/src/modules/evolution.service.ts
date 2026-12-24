import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { AuditService } from '../common/audit.service.js';
import {
  AiClientService,
  type LeadAttributionType,
  type PromptTestResult,
} from '../infra/ai-client.service.js';
import { RedisService } from '../infra/redis.service.js';
import {
  normalizeChatMode,
  normalizeMarketingConfig,
  type MarketingConfig,
} from '../lib/marketing-defaults.js';
import {
  AgentPromptProfile,
  normalizePromptCategory,
  normalizePromptVariables,
} from '../lib/prompt-defaults.js';
import {
  buildConvAnalyticsSql,
  buildDirectConvConvertedSql,
  UNCONVERTED_REASON_META,
  type UnconvertedReasonKey,
} from '../lib/unconverted-analytics.js';
import { FaqService } from './faq.service.js';
import { PromptsService } from './prompts.service.js';
import type { RequestActor } from '../common/auth.types.js';

export { buildDirectConvConvertedSql };

const SWEEP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const BOOT_INITIAL_DELAY_MS = 45 * 1000; // 45 seconds after boot
export const LEAD_QUIET_WINDOW_MINUTES = 10;
const AUTO_PROPOSAL_MIN_UNUSED_INSIGHTS = 3;
const AUTO_PROPOSAL_DAILY_CAP_PER_SITE = 3;
const AUTO_PROPOSAL_BACKOFF_SEC = 30 * 60;

const LEAD_RECEIPT_RE = /^已收到您的联系方式[（(]/;
const GUARDRAIL_FORBIDDEN_RE =
  /(?:100%\s*(?:胜诉|包过|成功|退款|有效)|包赢|包过承诺|保过|绝对没有风险|全网最低价)/i;
const RAW_PHONE_RE = /(?<!\d)(?:\+?86[\s\-.]?)?1[3-9]\d[\s\-.]?\d{4}[\s\-.]?\d{4}(?!\d)/;
const CN_PHONE_RE = /一[三四五六七八九][零〇一二两三四五六七八九]{9}/;
const EXTERNAL_URL_RE = /https?:\/\/[^\s"'<>）)]+/gi;

const FIELD_MAX_LENGTHS: Record<string, number> = {
  'agent_prompt:objectionHandling': 1500,
  'agent_prompt:outputStylePrompt': 4000,
  'agent_prompt:rolePrompt': 6000,
  'agent_prompt:knowledgePrompt': 6000,
  'agent_prompt:leadGuidePrompt': 6000,
  'agent_prompt:leadTriggerTiming': 32,
  'site_marketing:valueHook': 200,
  'site_marketing:highIntentKeywords': 1600,
  'site_marketing:leadTriggerTiming': 32,
};

export const TARGET_FIELD_LABELS: Record<string, string> = {
  leadGuidePrompt: '留电引导策略指令',
  objectionHandling: '婉拒/顾虑降压安抚话术',
  knowledgePrompt: '知识引用与答疑表达指令',
  outputStylePrompt: '回复字数与互动风格',
  rolePrompt: '顾问人设与语气设定',
  leadTriggerTiming: '留电引导与弹卡触发时机',
  valueHook: '站点核心留电利益钩子',
  highIntentKeywords: '站点高意向触发词库',
};

export function sanitizePreviewText(raw: string): string {
  return String(raw || '')
    .replace(/\b(?:sk|omd_dev|whsec|pk)_[A-Za-z0-9_\-]{6,}\b/g, '[密钥已脱敏]')
    .replace(/联系方式（[^）\n]{2,40}）/g, '联系方式（[已脱敏]）')
    .replace(/(?<!\d)(?:\+?86[\s\-.]?)?(1[3-9]\d)[\s\-.]?(\d{4})[\s\-.]?(\d{4})(?!\d)/g, '[手机号]')
    .replace(/一[三四五六七八九][零〇一二两三四五六七八九]{9}/g, '[手机号]')
    .replace(/((?:微信|微信号|加微|v信|wechat|vx|wx)\s*(?:号)?\s*[:：是为]?\s*)[a-zA-Z0-9_\-]{5,32}/gi, '$1[微信号]')
    .replace(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g, '[邮箱]')
    .replace(/(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/g, '[身份证号]')
    .replace(/\bORD-[A-Za-z0-9\-]{4,}\b/gi, '[订单号]')
    .replace(/\bSF\d{8,}\b/gi, '[运单号]')
    .replace(/(?<!\d)\d{16,19}(?!\d)/g, '[卡号]')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyPrompt(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const rand = crypto.randomBytes(3).toString('hex');
  return base ? `${base}-${rand}` : `evolved-${rand}`;
}

function readPromptFieldValue(
  row: Record<string, unknown>,
  field: string,
): string {
  const cat = normalizePromptCategory(row.category);
  const vars = normalizePromptVariables(row.variables_json, cat);
  if (field === 'leadGuidePrompt') return String(row.lead_guide_prompt || '');
  if (field === 'knowledgePrompt') return String(row.knowledge_prompt || '');
  if (field === 'outputStylePrompt') return String(row.output_style_prompt || '');
  if (field === 'rolePrompt') return String(row.role_prompt || '');
  if (field === 'objectionHandling') return String(vars.objectionHandling || '');
  if (field === 'leadTriggerTiming') return String(vars.leadTriggerTiming || 'inherit');
  return '';
}

function readMarketingFieldValue(mkt: MarketingConfig, field: string): string {
  if (field === 'valueHook') return String(mkt.valueHook || '');
  if (field === 'leadTriggerTiming') return String(mkt.leadTriggerTiming || 'intent_or_turn2');
  if (field === 'highIntentKeywords') return (mkt.highIntentKeywords || []).join('、');
  return '';
}

function validateProposalFieldValue(
  scope: string,
  field: string,
  value: string,
  curFieldVal: string,
): void {
  if (!value) {
    throw new BadRequestException('采纳内容不能为空');
  }
  const maxLen = FIELD_MAX_LENGTHS[`${scope}:${field}`];
  if (!maxLen) {
    throw new BadRequestException(`不支持的目标字段: ${scope}.${field}`);
  }
  if (value.length > maxLen) {
    throw new BadRequestException(`字段「${TARGET_FIELD_LABELS[field] || field}」长度不能超过 ${maxLen} 字符`);
  }
  if (GUARDRAIL_FORBIDDEN_RE.test(value)) {
    throw new BadRequestException('话术内容触发合规护栏红线（包含绝对化违规承诺词），已阻止写入');
  }
  if (RAW_PHONE_RE.test(value) || CN_PHONE_RE.test(value)) {
    throw new BadRequestException('话术配置中不允许写入真实个人手机号，请使用变量或脱敏占位');
  }
  const baselineUrls = new Set(curFieldVal.match(EXTERNAL_URL_RE) || []);
  const candidateUrls = value.match(EXTERNAL_URL_RE) || [];
  for (const u of candidateUrls) {
    if (!baselineUrls.has(u)) {
      throw new BadRequestException('话术配置中不允许注入未授权外部链接，请将链接维护在知识库或站点设置中');
    }
  }
  if (scope === 'agent_prompt' && field === 'leadTriggerTiming') {
    if (!['inherit', 'first_turn', 'after_answer', 'intent_or_turn2'].includes(value)) {
      throw new BadRequestException('无效的提示词触发时机配置值');
    }
  } else if (scope === 'site_marketing' && field === 'leadTriggerTiming') {
    if (!['first_turn', 'after_answer', 'intent_or_turn2'].includes(value)) {
      throw new BadRequestException('无效的站点留电触发时机');
    }
  } else if (scope === 'site_marketing' && field === 'highIntentKeywords') {
    const kws = Array.from(
      new Set(
        value
          .split(/[、,，\n;；]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    );
    if (kws.length === 0 || kws.length > 40) {
      throw new BadRequestException('站点高意向触发词数量需在 1 ~ 40 个之间');
    }
    if (kws.some((k) => k.length > 40)) {
      throw new BadRequestException('单个高意向触发词长度不能超过 40 字符');
    }
  }
}

/**
 * 构建与 Watchtower 巡检 100% 同口径的待巡检谓词片段（供 runWatchtowerSweep 与 /v1/evolution/summary 共用）
 */
export function buildWatchtowerQueuePredicates(opts: {
  cAlias?: string;
  sAlias?: string;
  includeActiveConverted?: boolean;
  autoFaqEnabled: boolean;
}) {
  const c = opts.cAlias || 'c';
  const s = opts.sAlias || 's';
  const cAnalytics = buildConvAnalyticsSql(c);
  const directConvertedSql = buildDirectConvConvertedSql(c);
  const indexEligibility = `(${c}.visitor_turn_count >= 1 OR ${c}.lead_captured = TRUE)`;

  const convertedQuietExpr = opts.includeActiveConverted
    ? `(${directConvertedSql})`
    : `(${directConvertedSql} AND (${c}.status = 'resolved' OR ${c}.updated_at <= NOW() - INTERVAL '${LEAD_QUIET_WINDOW_MINUTES} minutes'))`;

  const pendingConvertedPred = `(
    ${indexEligibility}
    AND ${convertedQuietExpr}
    AND (
      ${c}.evolution_analyzed_at IS NULL
      OR ${c}.evolution_analyzed_turn < GREATEST(${c}.visitor_turn_count, 1)
      OR NOT EXISTS (
        SELECT 1 FROM lead_conversation_insights li
        WHERE li.tenant_id = ${c}.tenant_id AND li.conversation_id = ${c}.id
      )
    )
  )`;

  const pendingSettledPred = opts.autoFaqEnabled
    ? `(
        ${indexEligibility}
        AND NOT (${directConvertedSql})
        AND COALESCE((${s}.faq_config_json->>'faqEnabled')::boolean, TRUE) = TRUE
        AND ${cAnalytics.isCompleted}
        AND ${cAnalytics.isEngaged}
        AND (
          ${c}.evolution_analyzed_at IS NULL
          OR ${c}.evolution_analyzed_turn + 2 <= ${c}.visitor_turn_count
        )
      )`
    : 'FALSE';

  return {
    directConvertedSql,
    pendingConvertedPred,
    pendingSettledPred,
  };
}

export interface FormattedLeadInsight {
  id: string;
  siteId: string;
  siteName: string;
  conversationId: string;
  leadId: string | null;
  attributionType: LeadAttributionType;
  attributionLabel: string;
  buyerCoreIntent: string;
  convertedAtTurn: number;
  winningUtterance: string;
  visitorTriggerQuote: string;
  effectiveHook: string;
  objectionResolved: string;
  tacticTags: string[];
  coachingTakeaway: string;
  extractedFaqCount: number;
  confidence: number;
  engineMode: string;
  usedInProposal: boolean;
  analyzedTurnCount: number;
  createdAt: string;
  updatedAt: string;
}

const ATTRIBUTION_LABELS: Record<LeadAttributionType, string> = {
  human_closer_win: '真人坐席接管成交',
  agent_persuaded: 'AI 话术促成转化',
  spontaneous_high_intent: '访客首轮自发直留',
};

@Injectable()
export class EvolutionService implements OnModuleInit, OnModuleDestroy {
  private sweepTimer: NodeJS.Timeout | null = null;
  private bootTimer: NodeJS.Timeout | null = null;
  private sweepInFlight = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly ai: AiClientService,
    private readonly faqService: FaqService,
    private readonly promptsService: PromptsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.bootTimer = setTimeout(() => {
      this.runWatchtowerSweep({ limit: 8, autoPropose: true }).catch((err) =>
        console.error('[omnidesk-evolution] Initial Watchtower sweep failed:', err),
      );
    }, BOOT_INITIAL_DELAY_MS);
    this.bootTimer.unref?.();

    this.sweepTimer = setInterval(() => {
      this.runWatchtowerSweep({ limit: 10, autoPropose: true }).catch((err) =>
        console.error('[omnidesk-evolution] Scheduled Watchtower sweep failed:', err),
      );
    }, SWEEP_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.bootTimer) clearTimeout(this.bootTimer);
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  formatInsightRow(row: Record<string, unknown>, siteNameMap?: Map<string, string>): FormattedLeadInsight {
    const attr = (
      ['human_closer_win', 'agent_persuaded', 'spontaneous_high_intent'].includes(
        String(row.attribution_type),
      )
        ? String(row.attribution_type)
        : 'agent_persuaded'
    ) as LeadAttributionType;
    const siteId = String(row.site_id);
    return {
      id: String(row.id),
      siteId,
      siteName:
        (row.site_name ? String(row.site_name) : siteNameMap?.get(siteId)) || '未知站点',
      conversationId: String(row.conversation_id),
      leadId: row.lead_id ? String(row.lead_id) : null,
      attributionType: attr,
      attributionLabel: ATTRIBUTION_LABELS[attr],
      buyerCoreIntent: String(row.buyer_core_intent || ''),
      convertedAtTurn: Number(row.converted_at_turn ?? 1),
      winningUtterance: String(row.winning_utterance || ''),
      visitorTriggerQuote: String(row.visitor_trigger_quote || ''),
      effectiveHook: String(row.effective_hook || ''),
      objectionResolved: String(row.objection_resolved || ''),
      tacticTags: Array.isArray(row.tactic_tags) ? (row.tactic_tags as string[]) : [],
      coachingTakeaway: String(row.coaching_takeaway || ''),
      extractedFaqCount: Number(row.extracted_faq_count ?? 0),
      confidence: Number(row.confidence ?? 0.85),
      engineMode: String(row.engine_mode || 'hybrid-deterministic'),
      usedInProposal: Boolean(row.used_in_proposal),
      analyzedTurnCount: Number(row.analyzed_turn_count ?? 0),
      createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
      updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
    };
  }

  async getInsightForConversation(conversationId: string): Promise<FormattedLeadInsight | null> {
    const directConvertedSql = buildDirectConvConvertedSql('c');
    const res = await this.db.pool.query(
      `SELECT i.*, s.name AS site_name
       FROM lead_conversation_insights i
       JOIN conversations c ON c.id = i.conversation_id
       JOIN sites s ON s.id = i.site_id
       LEFT JOIN leads l ON l.id = i.lead_id
       WHERE i.tenant_id = $1
         AND i.conversation_id = $2
         AND (${directConvertedSql})
         AND (i.lead_id IS NULL OR (l.id IS NOT NULL AND l.status != 'invalid'))
       LIMIT 1`,
      [DEFAULT_TENANT_ID, conversationId],
    );
    return res.rows[0] ? this.formatInsightRow(res.rows[0]) : null;
  }

  /**
   * 后台 Watchtower 自动巡检：
   * 1) 已留资且静默满 10 分钟（或显式结案）的会话 -> 优先提炼买家 FAQ（进待审池）+ 留资制胜基因洞察
   * 2) 未留资但已自然完结（静默满 30 分钟或已结案）的有效互动会话 -> 自动沉淀 FAQ 待审草稿
   * 3) 若某站点新积累满 >= 3 条高价值留资洞察，且当日自动提案 < 3 条 -> 自动生成正反对比话术提案进入待审池
   */
  async runWatchtowerSweep(opts?: {
    siteId?: string | null;
    limit?: number;
    autoPropose?: boolean;
    includeActiveConverted?: boolean;
  }) {
    if (this.sweepInFlight) {
      return {
        skippedByLock: true,
        processedConversations: 0,
        faqCreatedOrUpdated: 0,
        insightsExtracted: 0,
        proposalsGenerated: 0,
      };
    }

    const lockKey = 'evolution:sweep:lock';
    const lockToken = await this.redis.acquireLockToken(lockKey, 180);
    if (!lockToken) {
      return {
        skippedByLock: true,
        processedConversations: 0,
        faqCreatedOrUpdated: 0,
        insightsExtracted: 0,
        proposalsGenerated: 0,
      };
    }

    this.sweepInFlight = true;
    try {
      const limit = Math.min(30, Math.max(1, Number(opts?.limit) || 10));
      const siteId = opts?.siteId || null;
      const faqSettings = await this.faqService.getSettings();
      const autoFaqEnabled = Boolean(faqSettings.moduleEnabled && faqSettings.autoTriggerOnResolve);

      const { directConvertedSql, pendingConvertedPred, pendingSettledPred } =
        buildWatchtowerQueuePredicates({
          cAlias: 'c',
          sAlias: 's',
          includeActiveConverted: Boolean(opts?.includeActiveConverted),
          autoFaqEnabled,
        });

      const params: unknown[] = [DEFAULT_TENANT_ID];
      let siteClause = '';
      if (siteId) {
        params.push(siteId);
        siteClause = ` AND c.site_id = $${params.length}`;
      }
      params.push(limit);

      const candidatesRes = await this.db.pool.query(
        `SELECT
           c.id,
           c.site_id,
           (${directConvertedSql}) AS is_converted
         FROM conversations c
         JOIN sites s ON s.id = c.site_id
         WHERE c.tenant_id = $1${siteClause}
           AND (${pendingConvertedPred} OR ${pendingSettledPred})
         ORDER BY
           CASE WHEN ${directConvertedSql} THEN 0 ELSE 1 END,
           c.updated_at DESC
         LIMIT $${params.length}`,
        params,
      );

      let processedConversations = 0;
      let faqCreatedOrUpdated = 0;
      let insightsExtracted = 0;
      const touchedConvertedSites = new Set<string>();

      for (const row of candidatesRes.rows) {
        const convId = String(row.id);
        const isConv = Boolean(row.is_converted);
        try {
          const out = await this.processConversationEvolution(convId, {
            triggerType: isConv ? 'auto_on_lead' : 'auto_idle_sweep',
            force: false,
          });
          if (!out.skippedByLock) {
            processedConversations++;
            faqCreatedOrUpdated += out.faqMutatedCount;
            if (out.insight) {
              insightsExtracted++;
              touchedConvertedSites.add(String(row.site_id));
            }
          }
        } catch (err) {
          console.warn(`[omnidesk-evolution] Conversation ${convId} sweep skipped:`, err);
        }
      }

      let proposalsGenerated = 0;
      if (opts?.autoPropose !== false) {
        const siteCheckParams: unknown[] = [DEFAULT_TENANT_ID, AUTO_PROPOSAL_MIN_UNUSED_INSIGHTS];
        let siteCheckClause = '';
        if (siteId) {
          siteCheckParams.push(siteId);
          siteCheckClause = ` AND i.site_id = $3`;
        }
        const eligibleSitesRes = await this.db.pool.query(
          `SELECT i.site_id, COUNT(*)::int AS unused_cnt
           FROM lead_conversation_insights i
           JOIN conversations c ON c.id = i.conversation_id
           LEFT JOIN leads l ON l.id = i.lead_id
           WHERE i.tenant_id = $1${siteCheckClause}
             AND i.used_in_proposal = FALSE
             AND i.attribution_type IN ('human_closer_win', 'agent_persuaded')
             AND (${directConvertedSql})
             AND (i.lead_id IS NULL OR (l.id IS NOT NULL AND l.status != 'invalid'))
           GROUP BY i.site_id
           HAVING COUNT(*) >= $2`,
          siteCheckParams,
        );

        for (const sRow of eligibleSitesRes.rows) {
          const sid = String(sRow.site_id);
          const backoffKey = `evolution:propose-backoff:${sid}`;
          try {
            const inBackoff = await this.redis.client.get(backoffKey);
            if (inBackoff) continue;
          } catch {
            // ignore redis read failure
          }

          const todayCntRes = await this.db.pool.query(
            `SELECT COUNT(*)::int AS cnt
             FROM prompt_optimization_proposals
             WHERE tenant_id = $1 AND site_id = $2 AND created_at >= CURRENT_DATE`,
            [DEFAULT_TENANT_ID, sid],
          );
          if (Number(todayCntRes.rows[0]?.cnt ?? 0) >= AUTO_PROPOSAL_DAILY_CAP_PER_SITE) {
            continue;
          }
          const genOut = await this.generateProposalsForSite(sid, {
            maxProposals: 2,
            isAutoSweep: true,
          });
          if (genOut.aiUnavailable) {
            try {
              await this.redis.client.set(backoffKey, '1', 'EX', AUTO_PROPOSAL_BACKOFF_SEC);
            } catch {
              // ignore redis write failure
            }
          }
          proposalsGenerated += genOut.created.length;
        }
      }

      return {
        skippedByLock: false,
        processedConversations,
        faqCreatedOrUpdated,
        insightsExtracted,
        proposalsGenerated,
        touchedSites: Array.from(touchedConvertedSites),
      };
    } finally {
      this.sweepInFlight = false;
      await this.redis.releaseLockToken(lockKey, lockToken);
    }
  }

  /**
   * 对单通会话执行双轨进化提炼：
   * 轨道 A -> FAQ 自动沉淀（留资会话赋予有依据买家权重，后台巡检强制进待审池）
   * 轨道 B -> 若为有效留资会话，提取三类归因与制胜话术基因落库
   */
  async processConversationEvolution(
    conversationId: string,
    opts?: {
      triggerType?: 'auto_on_resolve' | 'auto_idle_sweep' | 'auto_on_lead' | 'manual_conversation';
      force?: boolean;
      generateProposalImmediate?: boolean;
      actor?: Partial<RequestActor>;
    },
  ) {
    const lockKey = `evolution:conv:${conversationId}`;
    let lockToken = await this.redis.acquireLockToken(lockKey, 60);
    if (!lockToken) {
      return {
        skippedByLock: true,
        conversationId,
        faqResults: [],
        faqMutatedCount: 0,
        insight: await this.getInsightForConversation(conversationId),
        generatedProposals: [],
      };
    }

    try {
      const directConvertedSql = buildDirectConvConvertedSql('c');
      const convRes = await this.db.pool.query(
        `SELECT
           c.*,
           (${directConvertedSql}) AS is_converted,
           s.name AS site_name,
           s.chat_mode AS site_chat_mode,
           s.marketing_config_json
         FROM conversations c
         JOIN sites s ON s.id = c.site_id
         WHERE c.id = $1 AND c.tenant_id = $2`,
        [conversationId, DEFAULT_TENANT_ID],
      );
      const conv = convRes.rows[0];
      if (!conv) throw new NotFoundException('会话不存在');

      const isConverted = Boolean(conv.is_converted);
      const siteId = String(conv.site_id);
      const siteName = String(conv.site_name || 'AIChat');
      const chatMode = normalizeChatMode(conv.site_chat_mode);
      const mktCfg = normalizeMarketingConfig(conv.marketing_config_json, siteName, chatMode);

      const [msgRes, leadRes] = await Promise.all([
        this.db.pool.query(
          `SELECT sender_type, content, lead_card_shown, internal_note
           FROM messages
           WHERE conversation_id = $1 AND internal_note = FALSE AND sender_type IN ('visitor', 'ai', 'agent')
           ORDER BY created_at ASC`,
          [conversationId],
        ),
        isConverted
          ? this.db.pool.query(
              `SELECT *
               FROM leads
               WHERE tenant_id = $1
                 AND status != 'invalid'
                 AND (
                   conversation_id = $2
                   OR (
                     conversation_id IS NULL
                     AND visitor_id IS NOT NULL
                     AND visitor_id = $3
                     AND site_id = $4
                     AND created_at >= $5::timestamptz - INTERVAL '2 hours'
                     AND created_at <= $6::timestamptz + INTERVAL '2 hours'
                   )
                 )
               ORDER BY (conversation_id = $2) DESC, updated_at DESC
               LIMIT 1`,
              [
                DEFAULT_TENANT_ID,
                conversationId,
                conv.visitor_id,
                siteId,
                conv.created_at,
                conv.updated_at,
              ],
            )
          : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ]);

      const triggerType = opts?.triggerType || (isConverted ? 'auto_on_lead' : 'manual_conversation');
      let faqResults: Array<Record<string, unknown>> = [];
      let faqMutatedCount = 0;
      let faqTransientFailure = false;

      if (msgRes.rows.length > 0) {
        try {
          const faqOut = await this.faqService.analyzeConversation(
            conversationId,
            triggerType,
            Boolean(opts?.force),
            { buyerConverted: isConverted },
          );
          if ((faqOut as { skippedByLock?: boolean }).skippedByLock) {
            faqTransientFailure = true;
          }
          faqResults = (faqOut.results || []) as Array<Record<string, unknown>>;
          faqMutatedCount = faqResults.filter(
            (r) => r.decision === 'create' || r.decision === 'update',
          ).length;
        } catch (err) {
          faqTransientFailure = true;
          console.warn('[omnidesk-evolution] FAQ track skipped:', err);
        }
      }

      let formattedInsight: FormattedLeadInsight | null = null;
      let insightTransientFailure = false;
      if (isConverted) {
        const leadRow = leadRes.rows[0] || null;
        const messagesPayload = msgRes.rows.map((m) => {
          const content = String(m.content || '');
          return {
            sender: String(m.sender_type),
            content,
            leadCardShown: Boolean(m.lead_card_shown),
            isLeadReceipt: LEAD_RECEIPT_RE.test(content.trim()),
          };
        });

        const aiInsight = await this.ai.analyzeLeadInsight({
          tenantId: DEFAULT_TENANT_ID,
          siteId,
          siteName,
          conversationId,
          messages: messagesPayload,
          leadMeta: {
            captureChannel: String(leadRow?.capture_channel || 'inline_card'),
            intentLevel: String(leadRow?.intent_level || 'B'),
            leadScore: Number(leadRow?.lead_score ?? 75),
            intentSummary: String(leadRow?.intent_summary || conv.summary || ''),
            leadObjectionHit: Boolean(conv.lead_objection_hit),
            visitorTurnCount: Number(conv.visitor_turn_count ?? 1),
            resolvedBy: conv.resolved_by ? String(conv.resolved_by) : null,
          },
          currentValueHook: mktCfg.valueHook,
        });

        if (!aiInsight) {
          insightTransientFailure = true;
        }

        const nonReceiptReplies = messagesPayload.filter(
          (m) => (m.sender === 'agent' || m.sender === 'ai') && !m.isLeadReceipt,
        );
        const hasHuman = nonReceiptReplies.some((m) => m.sender === 'agent');
        const fallbackInsight = aiInsight || {
          attributionType: (hasHuman
            ? 'human_closer_win'
            : Number(conv.visitor_turn_count ?? 1) <= 1
              ? 'spontaneous_high_intent'
              : 'agent_persuaded') as LeadAttributionType,
          buyerCoreIntent: sanitizePreviewText(
            String(leadRow?.intent_summary || conv.last_visitor_message || `咨询「${siteName}」方案`),
          ).slice(0, 140),
          convertedAtTurn: Math.max(1, Number(conv.visitor_turn_count ?? 1)),
          winningUtterance: sanitizePreviewText(
            nonReceiptReplies.slice(-1)[0]?.content || '',
          ).slice(0, 260),
          visitorTriggerQuote: sanitizePreviewText(
            messagesPayload.find((m) => m.sender === 'visitor')?.content || '',
          ).slice(0, 200),
          effectiveHook: mktCfg.valueHook,
          objectionResolved: conv.lead_objection_hit ? '化解留电顾虑后转化' : '',
          tacticTags: hasHuman ? ['真人坐席接管促单'] : ['先答疑后顺势邀号'],
          coachingTakeaway: hasHuman
            ? '人工坐席接管后成功促成留资，建议将应答要点融入 AI 提示词。'
            : '通过专业答疑结合价值钩子自然引导留资。',
          confidence: 0.8,
          engineMode: 'api-local-fallback',
        };

        const analyzedTurn = Math.max(1, Number(conv.visitor_turn_count ?? 1));
        const upserted = await this.db.pool.query(
          `INSERT INTO lead_conversation_insights (
             tenant_id, site_id, conversation_id, lead_id, attribution_type,
             buyer_core_intent, converted_at_turn, winning_utterance, visitor_trigger_quote,
             effective_hook, objection_resolved, tactic_tags, coaching_takeaway,
             extracted_faq_count, confidence, engine_mode, analyzed_turn_count, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9,
             $10, $11, $12::text[], $13,
             GREATEST($14, 0), $15, $16, $17, NOW()
           )
           ON CONFLICT (tenant_id, conversation_id) DO UPDATE SET
             lead_id = COALESCE(EXCLUDED.lead_id, lead_conversation_insights.lead_id),
             attribution_type = EXCLUDED.attribution_type,
             buyer_core_intent = EXCLUDED.buyer_core_intent,
             converted_at_turn = EXCLUDED.converted_at_turn,
             winning_utterance = EXCLUDED.winning_utterance,
             visitor_trigger_quote = EXCLUDED.visitor_trigger_quote,
             effective_hook = EXCLUDED.effective_hook,
             objection_resolved = EXCLUDED.objection_resolved,
             tactic_tags = EXCLUDED.tactic_tags,
             coaching_takeaway = EXCLUDED.coaching_takeaway,
             extracted_faq_count = GREATEST(lead_conversation_insights.extracted_faq_count, EXCLUDED.extracted_faq_count),
             confidence = EXCLUDED.confidence,
             engine_mode = EXCLUDED.engine_mode,
             analyzed_turn_count = EXCLUDED.analyzed_turn_count,
             updated_at = NOW()
           RETURNING *`,
          [
            DEFAULT_TENANT_ID,
            siteId,
            conversationId,
            leadRow?.id || null,
            fallbackInsight.attributionType,
            fallbackInsight.buyerCoreIntent,
            fallbackInsight.convertedAtTurn,
            fallbackInsight.winningUtterance,
            fallbackInsight.visitorTriggerQuote,
            fallbackInsight.effectiveHook,
            fallbackInsight.objectionResolved,
            fallbackInsight.tacticTags,
            fallbackInsight.coachingTakeaway,
            faqMutatedCount,
            fallbackInsight.confidence,
            fallbackInsight.engineMode,
            analyzedTurn,
          ],
        );

        formattedInsight = this.formatInsightRow({
          ...upserted.rows[0],
          site_name: siteName,
        });
      }

      // Only advance cursor watermark when AI extraction did not suffer transient failure
      const shouldAdvanceCursor = isConverted
        ? !insightTransientFailure && !faqTransientFailure
        : !faqTransientFailure;
      if (shouldAdvanceCursor) {
        await this.db.pool.query(
          `UPDATE conversations
           SET evolution_analyzed_at = NOW(),
               evolution_analyzed_turn = GREATEST(visitor_turn_count, 1)
           WHERE id = $1 AND tenant_id = $2`,
          [conversationId, DEFAULT_TENANT_ID],
        );
      }

      // Release per-conversation lock before running site-wide proposal generation
      await this.redis.releaseLockToken(lockKey, lockToken);
      lockToken = null;

      let generatedProposals: Array<Record<string, unknown>> = [];
      if (opts?.generateProposalImmediate) {
        const gen = await this.generateProposalsForSite(siteId, {
          focusConversationId: conversationId,
          maxProposals: 2,
          actor: opts.actor,
        });
        generatedProposals = gen.created;
      }

      return {
        skippedByLock: false,
        conversationId,
        isConverted,
        faqResults,
        faqMutatedCount,
        insight: formattedInsight,
        generatedProposals,
      };
    } finally {
      if (lockToken) {
        await this.redis.releaseLockToken(lockKey, lockToken);
      }
    }
  }

  private async computeSiteConversionWindow(
    siteId: string,
    sinceSql: string,
    extraParams: unknown[] = [],
  ) {
    const cAnalytics = buildConvAnalyticsSql('c');
    const res = await this.db.pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE ${cAnalytics.isConverted})::int AS converted_cnt,
         COUNT(*) FILTER (WHERE ${cAnalytics.isUnconverted})::int AS unconverted_cnt,
         COUNT(*) FILTER (WHERE c.lead_card_shown_count >= 1 AND (${cAnalytics.isConverted} OR ${cAnalytics.isCompleted}))::int AS card_total_cnt,
         COUNT(*) FILTER (WHERE c.lead_card_shown_count >= 1 AND ${cAnalytics.isConverted})::int AS card_conv_cnt
       FROM conversations c
       WHERE c.tenant_id = $1 AND c.site_id = $2 AND ${sinceSql}`,
      [DEFAULT_TENANT_ID, siteId, ...extraParams],
    );
    const r = res.rows[0] || {};
    const convertedCount = Number(r.converted_cnt ?? 0);
    const unconvertedCount = Number(r.unconverted_cnt ?? 0);
    const denom = convertedCount + unconvertedCount;
    const cardTotal = Number(r.card_total_cnt ?? 0);
    const cardConv = Number(r.card_conv_cnt ?? 0);

    return {
      convertedCount,
      unconvertedCount,
      sampleCount: denom,
      conversionRatePct: denom > 0 ? Number(((convertedCount / denom) * 100).toFixed(1)) : null,
      cardConversionPct: cardTotal > 0 ? Number(((cardConv / cardTotal) * 100).toFixed(1)) : null,
    };
  }

  /**
   * 针对指定站点聚合「已留资正样本 + 未留资负样本」，生成靶向字段级话术提案
   */
  async generateProposalsForSite(
    siteId: string,
    opts?: {
      focusConversationId?: string;
      maxProposals?: number;
      actor?: Partial<RequestActor>;
      isAutoSweep?: boolean;
    },
  ): Promise<{
    created: Array<Record<string, unknown>>;
    message: string;
    aiUnavailable?: boolean;
  }> {
    const siteRes = await this.db.pool.query(
      `SELECT * FROM sites WHERE id = $1 AND tenant_id = $2`,
      [siteId, DEFAULT_TENANT_ID],
    );
    const site = siteRes.rows[0];
    if (!site) throw new NotFoundException('目标站点不存在');

    if (opts?.focusConversationId) {
      const focusRes = await this.db.pool.query(
        `SELECT id FROM conversations WHERE id = $1 AND tenant_id = $2 AND site_id = $3 LIMIT 1`,
        [opts.focusConversationId, DEFAULT_TENANT_ID, siteId],
      );
      if (!focusRes.rows[0]) {
        throw new NotFoundException('指定的焦点会话不存在或不属于当前站点');
      }
    }

    const siteName = String(site.name);
    const chatMode = normalizeChatMode(site.chat_mode);
    const mktCfg = normalizeMarketingConfig(site.marketing_config_json, siteName, chatMode);
    const resolvedPrompt = await this.promptsService.resolveEffectivePromptForSite(
      siteId,
      site.prompt_id ? String(site.prompt_id) : null,
    );
    if (!resolvedPrompt.profile) {
      if (opts?.isAutoSweep) {
        return { created: [], message: '当前站点尚无生效提示词模板' };
      }
      throw new BadRequestException('当前站点尚未匹配到可用提示词模板，请先在提示词管理中创建或启用模板');
    }

    const cAnalytics = buildConvAnalyticsSql('c');
    const directConvertedSql = buildDirectConvConvertedSql('c');
    const [insightsRes, negRes, fpRes] = await Promise.all([
      this.db.pool.query(
        `SELECT i.*, l.intent_level, l.lead_score
         FROM lead_conversation_insights i
         JOIN conversations c ON c.id = i.conversation_id
         LEFT JOIN leads l ON l.id = i.lead_id
         WHERE i.tenant_id = $1
           AND i.site_id = $2
           AND (${directConvertedSql})
           AND (i.lead_id IS NULL OR (l.id IS NOT NULL AND l.status != 'invalid'))
         ORDER BY
           CASE WHEN $3::uuid IS NOT NULL AND i.conversation_id = $3::uuid THEN 0 ELSE 1 END,
           CASE WHEN i.used_in_proposal = FALSE THEN 0 ELSE 1 END,
           CASE i.attribution_type WHEN 'human_closer_win' THEN 0 WHEN 'agent_persuaded' THEN 1 ELSE 2 END,
           COALESCE(l.lead_score, 70) DESC,
           i.updated_at DESC
         LIMIT 10`,
        [DEFAULT_TENANT_ID, siteId, opts?.focusConversationId || null],
      ),
      this.db.pool.query(
        `SELECT
           c.id,
           c.visitor_turn_count,
           c.lead_card_shown_count,
           c.lead_objection_hit,
           c.last_visitor_message,
           (${cAnalytics.reasonCaseExpr}) AS unconverted_reason
         FROM conversations c
         WHERE c.tenant_id = $1 AND c.site_id = $2 AND ${cAnalytics.isUnconverted}
         ORDER BY c.updated_at DESC
         LIMIT 6`,
        [DEFAULT_TENANT_ID, siteId],
      ),
      this.db.pool.query(
        `SELECT DISTINCT fingerprint
         FROM prompt_optimization_proposals
         WHERE tenant_id = $1
           AND (site_id = $2 OR site_id IS NULL)
           AND status IN ('pending', 'rejected', 'applied', 'rolled_back')
           AND fingerprint <> ''`,
        [DEFAULT_TENANT_ID, siteId],
      ),
    ]);

    const rawInsights = insightsRes.rows;
    const teachingInsights = rawInsights.filter(
      (r) =>
        r.attribution_type !== 'spontaneous_high_intent' ||
        (opts?.focusConversationId && String(r.conversation_id) === opts.focusConversationId),
    );

    if (teachingInsights.length === 0 && negRes.rows.length === 0) {
      return {
        created: [],
        message: '当前站点暂无可对比的已留资洞察或聊完未留资对话样本，请先巡检沉淀会话后再试',
      };
    }

    const positivePayload = teachingInsights.slice(0, 8).map((r) => ({
      insightId: String(r.id),
      conversationId: String(r.conversation_id),
      leadId: r.lead_id ? String(r.lead_id) : null,
      attributionType: String(r.attribution_type),
      attributionLabel:
        ATTRIBUTION_LABELS[String(r.attribution_type) as LeadAttributionType] || 'AI 话术促成转化',
      intentLevel: String(r.intent_level || 'B'),
      leadScore: Number(r.lead_score ?? 75),
      buyerCoreIntent: sanitizePreviewText(String(r.buyer_core_intent || '')),
      convertedAtTurn: Number(r.converted_at_turn ?? 1),
      winningUtterance: sanitizePreviewText(String(r.winning_utterance || '')),
      visitorTriggerQuote: sanitizePreviewText(String(r.visitor_trigger_quote || '')),
      effectiveHook: sanitizePreviewText(String(r.effective_hook || '')),
      objectionResolved: sanitizePreviewText(String(r.objection_resolved || '')),
      tacticTags: Array.isArray(r.tactic_tags)
        ? (r.tactic_tags as string[]).map((t) => sanitizePreviewText(String(t)))
        : [],
      coachingTakeaway: sanitizePreviewText(String(r.coaching_takeaway || '')),
    }));

    const negativePayload = negRes.rows.map((n) => {
      const rKey = (n.unconverted_reason ? String(n.unconverted_reason) : 'card_ignored') as UnconvertedReasonKey;
      const meta = UNCONVERTED_REASON_META[rKey];
      return {
        conversationId: String(n.id),
        unconvertedReason: rKey,
        reasonLabel: meta?.shortLabel || '未留资完结',
        visitorTurns: Number(n.visitor_turn_count ?? 0),
        leadCardShownCount: Number(n.lead_card_shown_count ?? 0),
        lastVisitorMessage: sanitizePreviewText(String(n.last_visitor_message || '')).slice(0, 240),
      };
    });

    // Extract up to 4 sanitized context turns from top verified same-tenant/same-site conversation
    const primaryConvId =
      opts?.focusConversationId ||
      positivePayload[0]?.conversationId ||
      negativePayload[0]?.conversationId ||
      null;
    let replayHistory: Array<{ sender: 'visitor' | 'ai' | 'agent'; content: string }> = [];
    if (primaryConvId) {
      const histRes = await this.db.pool.query(
        `SELECT m.sender_type, m.content
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE m.conversation_id = $1
           AND c.tenant_id = $2
           AND c.site_id = $3
           AND m.internal_note = FALSE
           AND m.sender_type IN ('visitor', 'ai', 'agent')
         ORDER BY m.created_at ASC
         LIMIT 5`,
        [primaryConvId, DEFAULT_TENANT_ID, siteId],
      );
      const trimmedRows = [...histRes.rows];
      // Ensure history ends on an AI/Agent reply so the upcoming testMessage is a clean visitor turn
      while (trimmedRows.length > 0 && String(trimmedRows[trimmedRows.length - 1].sender_type) === 'visitor') {
        trimmedRows.pop();
      }
      replayHistory = trimmedRows.slice(0, 4).map((m) => ({
        sender: String(m.sender_type) as 'visitor' | 'ai' | 'agent',
        content: sanitizePreviewText(String(m.content || '')).slice(0, 400),
      }));
    }

    const rejectedFps = fpRes.rows.map((r) => String(r.fingerprint));
    const srcInsightIds = positivePayload.map((p) => p.insightId);

    const aiOut = await this.ai.proposePromptPatches({
      tenantId: DEFAULT_TENANT_ID,
      siteId,
      siteName,
      chatMode,
      currentPrompt: resolvedPrompt.profile as unknown as Record<string, unknown>,
      currentMarketing: mktCfg as unknown as Record<string, unknown>,
      positiveInsights: positivePayload,
      negativeSamples: negativePayload,
      rejectedFingerprints: rejectedFps,
      maxProposals: opts?.maxProposals ?? 2,
    });

    if (!aiOut) {
      if (opts?.isAutoSweep) {
        return {
          created: [],
          aiUnavailable: true,
          message: 'AI 进化分析引擎暂不可用，稍后自动重试',
        };
      }
      throw new ServiceUnavailableException('AI 进化分析引擎暂不可达或响应超时，请稍后重试');
    }

    if (!aiOut.items || aiOut.items.length === 0) {
      // Evaluated cleanly with zero new gaps -> mark evaluated insights as consumed so Watchtower never loops every 5m
      if (srcInsightIds.length > 0) {
        await this.db.pool.query(
          `UPDATE lead_conversation_insights
           SET used_in_proposal = TRUE, updated_at = NOW()
           WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND used_in_proposal = FALSE`,
          [DEFAULT_TENANT_ID, srcInsightIds],
        );
      }
      return {
        created: [],
        message: '当前提示词与站点话术已覆盖近期样本要点（或与历史提案重复），无需新增提案',
      };
    }

    const evidenceObj = {
      positiveCount: positivePayload.length,
      negativeCount: negativePayload.length,
      positiveSamples: positivePayload.slice(0, 4),
      negativeSamples: negativePayload.slice(0, 3),
    };
    const srcConvIds = Array.from(
      new Set([
        ...positivePayload.map((p) => p.conversationId),
        ...negativePayload.slice(0, 2).map((n) => n.conversationId),
      ]),
    );

    const created: Array<Record<string, unknown>> = [];
    for (const patch of aiOut.items) {
      const ins = await this.db.pool.query(
        `INSERT INTO prompt_optimization_proposals (
           tenant_id, site_id, prompt_id, target_scope, target_field, patch_mode,
           title, diagnosis_summary, expected_impact, before_value, suggested_value,
           snippet_only, replay_test_message, replay_history_json, evidence_json,
           source_conversation_ids, source_insight_ids, fingerprint, confidence, engine_mode, status
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11,
           $12, $13, $14::jsonb, $15::jsonb,
           $16::uuid[], $17::uuid[], $18, $19, $20, 'pending'
         )
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          siteId,
          resolvedPrompt.profile.id,
          patch.targetScope,
          patch.targetField,
          patch.patchMode,
          patch.title,
          patch.diagnosisSummary,
          patch.expectedImpact,
          patch.beforeValue,
          patch.suggestedValue,
          patch.snippetOnly || '',
          patch.replayTestMessage || '请问你们的方案具体怎么收费？',
          JSON.stringify(replayHistory),
          JSON.stringify(evidenceObj),
          srcConvIds,
          srcInsightIds,
          patch.fingerprint,
          patch.confidence,
          patch.engineMode || aiOut.engineMode,
        ],
      );
      created.push(ins.rows[0]);
    }

    if (created.length > 0 && srcInsightIds.length > 0) {
      await this.db.pool.query(
        `UPDATE lead_conversation_insights
         SET used_in_proposal = TRUE, updated_at = NOW()
         WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
        [DEFAULT_TENANT_ID, srcInsightIds],
      );
    }

    if (opts?.actor && created.length > 0) {
      await this.audit.log({
        actor: opts.actor,
        action: 'evolution.proposals.generate',
        resourceType: 'prompt_optimization_proposal',
        resourceId: String(created[0].id),
        summary: `基于站点「${siteName}」${positivePayload.length} 通留资洞察与 ${negativePayload.length} 通未留资样本生成 ${created.length} 条话术提案`,
      });
    }

    return {
      created: await this.enrichProposals(created),
      message: `已生成 ${created.length} 条待审话术迭代建议`,
    };
  }

  private computeIsPromptShared(
    promptMeta: { siteIds: string[]; isDefault: boolean; boundSiteIds: string[] } | null | undefined,
    siteId: string | null,
  ): boolean {
    if (!promptMeta) return false;
    if (promptMeta.siteIds.length === 0 || promptMeta.isDefault) return true;
    const reachedSites = new Set([...promptMeta.siteIds, ...promptMeta.boundSiteIds]);
    if (!siteId) return reachedSites.size > 1;
    for (const sid of reachedSites) {
      if (sid !== siteId) return true;
    }
    return false;
  }

  private async enrichProposals(rows: Array<Record<string, unknown>>) {
    if (rows.length === 0) return [];
    const [sitesRes, promptsRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, name, theme_json, prompt_id FROM sites WHERE tenant_id = $1`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT * FROM agent_prompts WHERE tenant_id = $1 ORDER BY is_default DESC, updated_at DESC`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const siteMap = new Map<string, { name: string; shortName: string; promptId: string | null }>();
    const boundSitesByPrompt = new Map<string, string[]>();
    for (const s of sitesRes.rows) {
      const sid = String(s.id);
      const theme = (s.theme_json || {}) as Record<string, unknown>;
      const pid = s.prompt_id ? String(s.prompt_id) : null;
      siteMap.set(sid, {
        name: String(s.name),
        shortName: String(theme.shortName || s.name),
        promptId: pid,
      });
      if (pid) {
        const arr = boundSitesByPrompt.get(pid) || [];
        arr.push(sid);
        boundSitesByPrompt.set(pid, arr);
      }
    }

    const promptMap = new Map<
      string,
      {
        id: string;
        name: string;
        siteIds: string[];
        isDefault: boolean;
        enabled: boolean;
        version: number;
        boundSiteIds: string[];
        createdAtMs: number;
        updatedAtMs: number;
        rawRow: Record<string, unknown>;
      }
    >();
    for (const p of promptsRes.rows) {
      const pid = String(p.id);
      const sids = Array.isArray(p.site_ids) ? (p.site_ids as string[]).map(String) : [];
      promptMap.set(pid, {
        id: pid,
        name: String(p.name),
        siteIds: sids,
        isDefault: Boolean(p.is_default),
        enabled: Boolean(p.enabled),
        version: Number(p.version ?? 1),
        boundSiteIds: boundSitesByPrompt.get(pid) || [],
        createdAtMs: p.created_at ? new Date(String(p.created_at)).getTime() : 0,
        updatedAtMs: p.updated_at ? new Date(String(p.updated_at)).getTime() : 0,
        rawRow: p,
      });
    }

    const allPrompts = Array.from(promptMap.values());
    const resolveLivePromptInMemory = (sid: string | null, fallbackPid: string | null) => {
      if (sid) {
        const sMeta = siteMap.get(sid);
        if (sMeta?.promptId) {
          const bound = promptMap.get(sMeta.promptId);
          if (bound?.enabled) return bound;
        }
        const scoped = allPrompts
          .filter((p) => p.enabled && p.siteIds.includes(sid))
          .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.updatedAtMs - a.updatedAtMs)[0];
        if (scoped) return scoped;
        const def = allPrompts
          .filter((p) => p.enabled && p.isDefault)
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0];
        if (def) return def;
        const fb = allPrompts
          .filter((p) => p.enabled && p.siteIds.length === 0)
          .sort((a, b) => a.createdAtMs - b.createdAtMs)[0];
        if (fb) return fb;
      }
      return fallbackPid ? promptMap.get(fallbackPid) || null : null;
    };

    return Promise.all(
      rows.map(async (r) => {
        const sid = r.site_id ? String(r.site_id) : null;
        const storedPid = r.prompt_id ? String(r.prompt_id) : null;
        const sMeta = sid ? siteMap.get(sid) : null;
        // For pending agent_prompt proposals, always reflect the site's CURRENT effective prompt (e.g. after sibling proposal forked)
        const pMeta =
          r.status === 'pending' && r.target_scope === 'agent_prompt'
            ? resolveLivePromptInMemory(sid, storedPid)
            : storedPid
              ? promptMap.get(storedPid) || null
              : null;
        const effectivePid = pMeta?.id || storedPid;

        let postMetrics: Record<string, unknown> | null = null;
        if (r.status === 'applied' && sid && r.reviewed_at) {
          const postWin = await this.computeSiteConversionWindow(
            sid,
            `c.created_at >= $3::timestamptz AND c.created_at <= $3::timestamptz + INTERVAL '7 days'`,
            [r.reviewed_at],
          );
          const baseline = (r.baseline_metrics_json || {}) as Record<string, unknown>;
          const baseRate =
            typeof baseline.conversionRatePct === 'number' ? baseline.conversionRatePct : null;
          const deltaPct =
            baseRate !== null && postWin.conversionRatePct !== null
              ? Number((postWin.conversionRatePct - baseRate).toFixed(1))
              : null;
          const elapsedHours = Math.max(
            0,
            Math.round((Date.now() - new Date(String(r.reviewed_at)).getTime()) / 3600000),
          );
          postMetrics = {
            ...postWin,
            elapsedHours,
            deltaPct,
          };
        }

        const promptSharedAcrossSites =
          r.target_scope === 'agent_prompt' && this.computeIsPromptShared(pMeta, sid);

        // If pending append_snippet proposal's live field moved ahead of stored before_value, preview rebased before/suggested cleanly
        let displayBefore = String(r.before_value || '');
        let displaySuggested = String(r.suggested_value || '');
        if (
          r.status === 'pending' &&
          r.target_scope === 'agent_prompt' &&
          pMeta?.rawRow
        ) {
          const liveVal = readPromptFieldValue(pMeta.rawRow, String(r.target_field));
          if (liveVal !== displayBefore) {
            displayBefore = liveVal;
            const snippet = String(r.snippet_only || '').trim();
            if (r.patch_mode === 'append_snippet' && snippet) {
              displaySuggested = liveVal.includes(snippet)
                ? liveVal
                : liveVal
                  ? `${liveVal}\n\n${snippet}`
                  : snippet;
            }
          }
        }

        return {
          id: String(r.id),
          siteId: sid,
          siteName: sMeta?.shortName || sMeta?.name || '全局通用',
          siteFullName: sMeta?.name || '全局通用',
          promptId: effectivePid,
          promptName: pMeta?.name || null,
          promptVersion: pMeta?.version || null,
          promptSharedAcrossSites,
          targetScope: String(r.target_scope) as 'agent_prompt' | 'site_marketing',
          targetField: String(r.target_field),
          targetFieldLabel: TARGET_FIELD_LABELS[String(r.target_field)] || String(r.target_field),
          patchMode: String(r.patch_mode),
          title: String(r.title),
          diagnosisSummary: String(r.diagnosis_summary || ''),
          expectedImpact: String(r.expected_impact || ''),
          beforeValue: displayBefore,
          suggestedValue: displaySuggested,
          snippetOnly: String(r.snippet_only || ''),
          replayTestMessage: String(r.replay_test_message || ''),
          replayHistory: Array.isArray(r.replay_history_json) ? r.replay_history_json : [],
          evidence: r.evidence_json || {
            positiveCount: 0,
            negativeCount: 0,
            positiveSamples: [],
            negativeSamples: [],
          },
          sourceConversationIds: Array.isArray(r.source_conversation_ids)
            ? (r.source_conversation_ids as string[])
            : [],
          confidence: Number(r.confidence ?? 0.85),
          engineMode: String(r.engine_mode || 'hybrid-deterministic'),
          status: String(r.status) as 'pending' | 'applied' | 'rejected' | 'rolled_back',
          appliedValue: r.applied_value ? String(r.applied_value) : null,
          canRollback: r.status === 'applied' && Boolean(r.prev_snapshot_json),
          baselineMetrics: r.baseline_metrics_json || {},
          postMetrics,
          rejectReason: r.reject_reason ? String(r.reject_reason) : null,
          reviewedBy: r.reviewed_by ? String(r.reviewed_by) : null,
          reviewedAt: r.reviewed_at ? new Date(String(r.reviewed_at)).toISOString() : null,
          createdAt: r.created_at
            ? new Date(String(r.created_at)).toISOString()
            : new Date().toISOString(),
          updatedAt: r.updated_at
            ? new Date(String(r.updated_at)).toISOString()
            : new Date().toISOString(),
        };
      }),
    );
  }

  async listProposals(params: { siteId?: string | null; status?: string; limit?: number }) {
    const qParams: unknown[] = [DEFAULT_TENANT_ID];
    const where: string[] = ['tenant_id = $1'];
    if (params.siteId) {
      qParams.push(params.siteId);
      where.push(`(site_id = $${qParams.length} OR site_id IS NULL)`);
    }
    if (params.status === 'archived') {
      where.push(`status IN ('rejected', 'rolled_back')`);
    } else if (
      params.status &&
      params.status !== 'all' &&
      ['pending', 'applied', 'rejected', 'rolled_back'].includes(params.status)
    ) {
      qParams.push(params.status);
      where.push(`status = $${qParams.length}`);
    }
    const limit = Math.min(80, Math.max(1, Number(params.limit) || 40));
    qParams.push(limit);

    const [rowsRes, countsRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM prompt_optimization_proposals
         WHERE ${where.join(' AND ')}
         ORDER BY
           CASE status WHEN 'pending' THEN 0 WHEN 'applied' THEN 1 WHEN 'rolled_back' THEN 2 ELSE 3 END,
           created_at DESC
         LIMIT $${qParams.length}`,
        qParams,
      ),
      this.db.pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_cnt,
           COUNT(*) FILTER (WHERE status = 'applied')::int AS applied_cnt,
           COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_cnt,
           COUNT(*) FILTER (WHERE status = 'rolled_back')::int AS rolled_back_cnt
         FROM prompt_optimization_proposals
         WHERE tenant_id = $1${params.siteId ? ` AND (site_id = $2 OR site_id IS NULL)` : ''}`,
        params.siteId ? [DEFAULT_TENANT_ID, params.siteId] : [DEFAULT_TENANT_ID],
      ),
    ]);

    const c = countsRes.rows[0] || {};
    return {
      items: await this.enrichProposals(rowsRes.rows),
      counts: {
        pending: Number(c.pending_cnt ?? 0),
        applied: Number(c.applied_cnt ?? 0),
        rejected: Number(c.rejected_cnt ?? 0),
        rolledBack: Number(c.rolled_back_cnt ?? 0),
      },
    };
  }

  async listInsights(params: { siteId?: string | null; attributionType?: string; limit?: number }) {
    const directConvertedSql = buildDirectConvConvertedSql('c');
    const validFilter = `(${directConvertedSql}) AND (i.lead_id IS NULL OR (l.id IS NOT NULL AND l.status != 'invalid'))`;
    const qParams: unknown[] = [DEFAULT_TENANT_ID];
    const where: string[] = ['i.tenant_id = $1', validFilter];
    if (params.siteId) {
      qParams.push(params.siteId);
      where.push(`i.site_id = $${qParams.length}`);
    }
    if (
      params.attributionType &&
      ['human_closer_win', 'agent_persuaded', 'spontaneous_high_intent'].includes(
        params.attributionType,
      )
    ) {
      qParams.push(params.attributionType);
      where.push(`i.attribution_type = $${qParams.length}`);
    }
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 40));
    qParams.push(limit);

    const [rowsRes, summaryRes] = await Promise.all([
      this.db.pool.query(
        `SELECT i.*, s.name AS site_name
         FROM lead_conversation_insights i
         JOIN conversations c ON c.id = i.conversation_id
         JOIN sites s ON s.id = i.site_id
         LEFT JOIN leads l ON l.id = i.lead_id
         WHERE ${where.join(' AND ')}
         ORDER BY i.updated_at DESC
         LIMIT $${qParams.length}`,
        qParams,
      ),
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE i.attribution_type = 'human_closer_win')::int AS human_win_cnt,
           COUNT(*) FILTER (WHERE i.attribution_type = 'agent_persuaded')::int AS agent_persuaded_cnt,
           COUNT(*) FILTER (WHERE i.attribution_type = 'spontaneous_high_intent')::int AS spontaneous_cnt,
           COUNT(*) FILTER (WHERE i.used_in_proposal = FALSE AND i.attribution_type IN ('human_closer_win', 'agent_persuaded'))::int AS unused_teaching_cnt
         FROM lead_conversation_insights i
         JOIN conversations c ON c.id = i.conversation_id
         LEFT JOIN leads l ON l.id = i.lead_id
         WHERE i.tenant_id = $1${params.siteId ? ` AND i.site_id = $2` : ''} AND ${validFilter}`,
        params.siteId ? [DEFAULT_TENANT_ID, params.siteId] : [DEFAULT_TENANT_ID],
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    return {
      items: rowsRes.rows.map((r) => this.formatInsightRow(r)),
      summary: {
        total: Number(s.total ?? 0),
        humanCloserWin: Number(s.human_win_cnt ?? 0),
        agentPersuaded: Number(s.agent_persuaded_cnt ?? 0),
        spontaneousHighIntent: Number(s.spontaneous_cnt ?? 0),
        unusedTeachingCount: Number(s.unused_teaching_cnt ?? 0),
      },
    };
  }

  /**
   * 提案一键沙盒 A/B 并排回测（使用同一套站点知识库与真实脱敏访客提问，并行对比当前线上配置 vs 提案修订草稿）
   */
  async previewProposalAbTest(
    proposalId: string,
    input?: { message?: string; editedValue?: string },
  ): Promise<{
    testMessage: string;
    siteName: string;
    before: PromptTestResult;
    after: PromptTestResult;
  }> {
    const propRes = await this.db.pool.query(
      `SELECT * FROM prompt_optimization_proposals WHERE id = $1 AND tenant_id = $2`,
      [proposalId, DEFAULT_TENANT_ID],
    );
    const prop = propRes.rows[0];
    if (!prop) throw new NotFoundException('话术提案不存在');

    let site: Record<string, unknown> | null = null;
    if (prop.site_id) {
      const sRes = await this.db.pool.query(
        `SELECT * FROM sites WHERE id = $1 AND tenant_id = $2`,
        [prop.site_id, DEFAULT_TENANT_ID],
      );
      site = sRes.rows[0] || null;
    }
    if (!site) {
      const sRes = await this.db.pool.query(
        `SELECT * FROM sites WHERE tenant_id = $1 ORDER BY is_demo ASC, created_at ASC LIMIT 1`,
        [DEFAULT_TENANT_ID],
      );
      site = sRes.rows[0] || null;
    }

    const siteId = site ? String(site.id) : '00000000-0000-0000-0000-000000000000';
    const siteName = site ? String(site.name) : '示例站点';
    const chatMode = normalizeChatMode(site?.chat_mode);
    const liveMarketing: MarketingConfig = normalizeMarketingConfig(
      site?.marketing_config_json,
      siteName,
      chatMode,
    );

    // Resolve site's CURRENT effective prompt first so sibling adopted forks are reflected in A/B baseline
    let livePrompt: AgentPromptProfile | null = null;
    if (site) {
      const eff = await this.promptsService.resolveEffectivePromptForSite(
        siteId,
        site.prompt_id ? String(site.prompt_id) : null,
      );
      livePrompt = eff.profile;
    }
    if (!livePrompt && prop.prompt_id) {
      const pRes = await this.db.pool.query(
        `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2`,
        [prop.prompt_id, DEFAULT_TENANT_ID],
      );
      if (pRes.rows[0]) livePrompt = this.promptsService.toProfile(pRes.rows[0]);
    }
    if (!livePrompt) {
      throw new BadRequestException('未找到关联的提示词模板，无法执行沙盒回测');
    }

    const scope = String(prop.target_scope);
    const field = String(prop.target_field);
    let draftVal = (input?.editedValue ?? String(prop.suggested_value || '')).trim();
    const isUnedited =
      input?.editedValue === undefined ||
      input.editedValue.trim() === String(prop.suggested_value || '').trim();

    if (isUnedited && scope === 'agent_prompt' && prop.patch_mode === 'append_snippet') {
      const snippet = String(prop.snippet_only || '').trim();
      const curLiveVal =
        field === 'objectionHandling'
          ? String(livePrompt.variables.objectionHandling || '')
          : field === 'leadTriggerTiming'
            ? String(livePrompt.variables.leadTriggerTiming || 'inherit')
            : String((livePrompt as unknown as Record<string, unknown>)[field] || '');
      if (snippet && curLiveVal !== String(prop.before_value || '')) {
        draftVal = curLiveVal.includes(snippet)
          ? curLiveVal
          : curLiveVal
            ? `${curLiveVal}\n\n${snippet}`
            : snippet;
      }
    }

    const draftPrompt: AgentPromptProfile = {
      ...livePrompt,
      variables: { ...livePrompt.variables },
    };
    const draftMarketing: MarketingConfig = {
      ...liveMarketing,
      highIntentKeywords: [...liveMarketing.highIntentKeywords],
    };

    if (scope === 'agent_prompt') {
      if (field === 'leadGuidePrompt') draftPrompt.leadGuidePrompt = draftVal;
      else if (field === 'knowledgePrompt') draftPrompt.knowledgePrompt = draftVal;
      else if (field === 'outputStylePrompt') draftPrompt.outputStylePrompt = draftVal;
      else if (field === 'rolePrompt') draftPrompt.rolePrompt = draftVal;
      else if (field === 'objectionHandling') draftPrompt.variables.objectionHandling = draftVal;
      else if (
        field === 'leadTriggerTiming' &&
        (draftVal === 'inherit' ||
          draftVal === 'first_turn' ||
          draftVal === 'after_answer' ||
          draftVal === 'intent_or_turn2')
      ) {
        draftPrompt.variables.leadTriggerTiming = draftVal;
      }
    } else if (scope === 'site_marketing') {
      if (field === 'valueHook') draftMarketing.valueHook = draftVal;
      else if (
        field === 'leadTriggerTiming' &&
        (draftVal === 'first_turn' || draftVal === 'after_answer' || draftVal === 'intent_or_turn2')
      ) {
        draftMarketing.leadTriggerTiming = draftVal;
      } else if (field === 'highIntentKeywords') {
        draftMarketing.highIntentKeywords = Array.from(
          new Set(
            draftVal
              .split(/[、,，\n;；]+/)
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        );
      }
    }

    const [tenantRes, procRes] = await Promise.all([
      this.db.pool.query(`SELECT model_policy_json FROM tenants WHERE id = $1`, [DEFAULT_TENANT_ID]),
      site
        ? this.db.pool.query(
            `SELECT name, trigger_desc, steps_md, require_auth, guardrails_json
             FROM procedures
             WHERE tenant_id = $1 AND enabled = TRUE
               AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)
             ORDER BY created_at ASC`,
            [DEFAULT_TENANT_ID, siteId],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    ]);

    const pol = (tenantRes.rows[0]?.model_policy_json || {}) as Record<string, unknown>;
    const policy = {
      routerModel: String(pol.routerModel || 'fast-router'),
      reasonerModel: String(pol.reasonerModel || 'reasoner'),
      confidenceThreshold: Number(pol.confidenceThreshold ?? 72),
      refundCapCny: Number(pol.refundCapCny ?? 500),
      supervisorEnabled: pol.supervisorEnabled !== false,
    };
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

    const testMessage =
      (input?.message && input.message.trim()) ||
      String(prop.replay_test_message || '').trim() ||
      '请问你们这套方案具体怎么收费？';

    const rawHistory = Array.isArray(prop.replay_history_json)
      ? [...(prop.replay_history_json as Array<{ sender: string; content: string }>)]
      : [];
    while (rawHistory.length > 0 && rawHistory[rawHistory.length - 1].sender === 'visitor') {
      rawHistory.pop();
    }
    const forceFirstTurnReplay =
      field === 'highIntentKeywords' ||
      (field === 'leadTriggerTiming' &&
        (draftVal === 'first_turn' ||
          livePrompt.variables.leadTriggerTiming === 'first_turn' ||
          liveMarketing.leadTriggerTiming === 'first_turn'));
    const history = forceFirstTurnReplay ? [] : rawHistory;
    const turnCount = forceFirstTurnReplay
      ? 1
      : Math.max(1, history.filter((h) => h.sender === 'visitor').length + 1);
    const currentUrl = site
      ? `https://${(site.allowed_domains as string[])?.[0] || 'example.com'}/pricing`
      : 'https://example.com/pricing';

    const [before, after] = await Promise.all([
      this.ai.testPrompt({
        tenantId: DEFAULT_TENANT_ID,
        siteId,
        siteName,
        conversationId: 'ab-before',
        message: testMessage,
        hmacVerified: false,
        currentUrl,
        history,
        procedures,
        policy,
        chatMode,
        marketingConfig: liveMarketing as unknown as Record<string, unknown>,
        promptProfile: livePrompt as unknown as Record<string, unknown>,
        leadCaptured: false,
        turnCount,
      }),
      this.ai.testPrompt({
        tenantId: DEFAULT_TENANT_ID,
        siteId,
        siteName,
        conversationId: 'ab-after',
        message: testMessage,
        hmacVerified: false,
        currentUrl,
        history,
        procedures,
        policy,
        chatMode,
        marketingConfig: draftMarketing as unknown as Record<string, unknown>,
        promptProfile: draftPrompt as unknown as Record<string, unknown>,
        leadCaptured: false,
        turnCount,
      }),
    ]);

    return {
      testMessage,
      siteName,
      before,
      after,
    };
  }

  /**
   * 管理员拍板采纳提案：
   * - 事务内 FOR UPDATE 行锁与原子状态扭转，杜绝并发双采纳竞态
   * - 自动定位站点当前生效模板（若前序提案已派生站点专属模板，后续提案自动叠加至同一专属模板并无损 Rebase）
   * - 严格校验合规护栏、未授权外链与字段长度上限
   * - 记录字段级外科手术式回滚快照，撤回时绝不误伤其他字段或后续版本
   */
  async applyProposal(
    proposalId: string,
    body: { editedValue?: string; forkSiteExclusive?: boolean; changeNote?: string },
    actor?: Partial<RequestActor>,
  ) {
    const actorLabel = actor?.actorLabel || 'admin';
    const preCheckRes = await this.db.pool.query(
      `SELECT id, site_id, status FROM prompt_optimization_proposals WHERE id = $1 AND tenant_id = $2`,
      [proposalId, DEFAULT_TENANT_ID],
    );
    const preRow = preCheckRes.rows[0];
    if (!preRow) throw new NotFoundException('话术提案不存在');

    const preSiteId = preRow.site_id ? String(preRow.site_id) : null;
    const baselineMetrics = preSiteId
      ? await this.computeSiteConversionWindow(preSiteId, `c.created_at >= NOW() - INTERVAL '7 days'`)
      : {};

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');

      const propRes = await client.query(
        `SELECT * FROM prompt_optimization_proposals WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [proposalId, DEFAULT_TENANT_ID],
      );
      const prop = propRes.rows[0];
      if (!prop) throw new NotFoundException('话术提案不存在');
      if (prop.status !== 'pending') {
        throw new BadRequestException(`当前提案状态为「${prop.status}」，仅待审提案可执行采纳`);
      }

      const siteId = prop.site_id ? String(prop.site_id) : null;
      const scope = String(prop.target_scope);
      const field = String(prop.target_field);
      const rawSubmitted = (
        body.editedValue !== undefined ? body.editedValue : String(prop.suggested_value || '')
      ).trim();
      const isUneditedSuggestion =
        body.editedValue === undefined ||
        body.editedValue.trim() === String(prop.suggested_value || '').trim();

      let effectiveFinalValue = rawSubmitted;
      let appliedRevisionId: string | null = null;
      let prevSnapshot: Record<string, unknown> = {};
      let appliedTargetPromptId: string | null = prop.prompt_id ? String(prop.prompt_id) : null;

      if (scope === 'agent_prompt') {
        let siteRow: Record<string, unknown> | null = null;
        if (siteId) {
          const sRes = await client.query(
            `SELECT id, name, prompt_id FROM sites WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [siteId, DEFAULT_TENANT_ID],
          );
          siteRow = sRes.rows[0] || null;
        }

        let targetPromptId: string | null = null;
        if (siteRow && siteId) {
          const eff = await this.promptsService.resolveEffectivePromptForSite(
            siteId,
            siteRow.prompt_id ? String(siteRow.prompt_id) : null,
            client,
          );
          targetPromptId = eff.profile?.id || null;
        }
        if (!targetPromptId && prop.prompt_id) {
          targetPromptId = String(prop.prompt_id);
        }

        let curPromptRow: Record<string, unknown> | null = null;
        if (targetPromptId) {
          const pRes = await client.query(
            `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [targetPromptId, DEFAULT_TENANT_ID],
          );
          curPromptRow = pRes.rows[0] || null;
        }
        if (!curPromptRow || !targetPromptId) {
          throw new BadRequestException('未找到待更新的提示词模板');
        }

        const curFieldVal = readPromptFieldValue(curPromptRow, field);
        if (isUneditedSuggestion && curFieldVal !== String(prop.before_value || '')) {
          const snippet = String(prop.snippet_only || '').trim();
          if (prop.patch_mode === 'append_snippet' && snippet) {
            effectiveFinalValue = curFieldVal.includes(snippet)
              ? curFieldVal
              : curFieldVal
                ? `${curFieldVal}\n\n${snippet}`
                : snippet;
          } else {
            throw new ConflictException(
              '该目标字段在提案生成后已被其他更新修改，请刷新对比最新内容后再确认采纳',
            );
          }
        }

        validateProposalFieldValue(scope, field, effectiveFinalValue, curFieldVal);

        // Check whether curPromptRow is actually shared across other sites right now
        const boundRes = await client.query(
          `SELECT id FROM sites WHERE tenant_id = $1 AND prompt_id = $2`,
          [DEFAULT_TENANT_ID, targetPromptId],
        );
        const curSids = Array.isArray(curPromptRow.site_ids)
          ? (curPromptRow.site_ids as string[]).map(String)
          : [];
        const isCurrentlyShared = this.computeIsPromptShared(
          {
            siteIds: curSids,
            isDefault: Boolean(curPromptRow.is_default),
            boundSiteIds: boundRes.rows.map((r) => String(r.id)),
          },
          siteId,
        );
        const shouldFork = Boolean(body.forkSiteExclusive && siteId && siteRow && isCurrentlyShared);

        const cat = normalizePromptCategory(curPromptRow.category);
        const curVars = normalizePromptVariables(curPromptRow.variables_json, cat);
        const nextVars = { ...curVars };
        let nextRole = String(curPromptRow.role_prompt || '');
        let nextKb = String(curPromptRow.knowledge_prompt || '');
        let nextLead = String(curPromptRow.lead_guide_prompt || '');
        const nextGuard = String(curPromptRow.guardrail_prompt || '');
        let nextStyle = String(curPromptRow.output_style_prompt || '');

        if (field === 'leadGuidePrompt') nextLead = effectiveFinalValue;
        else if (field === 'knowledgePrompt') nextKb = effectiveFinalValue;
        else if (field === 'outputStylePrompt') nextStyle = effectiveFinalValue;
        else if (field === 'rolePrompt') nextRole = effectiveFinalValue;
        else if (field === 'objectionHandling') nextVars.objectionHandling = effectiveFinalValue;
        else if (field === 'leadTriggerTiming') {
          nextVars.leadTriggerTiming = effectiveFinalValue as typeof nextVars.leadTriggerTiming;
        } else {
          throw new BadRequestException(`不支持修改字段: ${field}`);
        }

        if (shouldFork && siteId && siteRow) {
          const forkName = `${String(siteRow.name || '站点').slice(0, 40)} · 专属进化提示词`;
          const insFork = await client.query(
            `INSERT INTO agent_prompts (
               tenant_id, name, slug, category, description, site_ids,
               is_default, is_builtin, enabled, version,
               role_prompt, knowledge_prompt, lead_guide_prompt, guardrail_prompt, output_style_prompt,
               variables_json, updated_by
             ) VALUES (
               $1, $2, $3, $4, $5, $6::uuid[],
               FALSE, FALSE, TRUE, 1,
               $7, $8, $9, $10, $11,
               $12::jsonb, $13
             )
             RETURNING *`,
            [
              DEFAULT_TENANT_ID,
              forkName,
              slugifyPrompt(forkName),
              cat,
              `基于「${curPromptRow.name}」采纳留资话术建议派生`,
              [siteId],
              nextRole,
              nextKb,
              nextLead,
              nextGuard,
              nextStyle,
              JSON.stringify(nextVars),
              actorLabel,
            ],
          );
          const forkedRow = insFork.rows[0];
          const revRes = await client.query(
            `INSERT INTO agent_prompt_revisions (
               tenant_id, prompt_id, version, change_note, snapshot_json, created_by
             ) VALUES ($1, $2, 1, $3, $4::jsonb, $5)
             RETURNING id`,
            [
              DEFAULT_TENANT_ID,
              forkedRow.id,
              body.changeNote?.trim() || `采纳留资话术建议派生：${prop.title}`,
              JSON.stringify({
                name: forkedRow.name,
                category: cat,
                description: forkedRow.description,
                rolePrompt: nextRole,
                knowledgePrompt: nextKb,
                leadGuidePrompt: nextLead,
                guardrailPrompt: nextGuard,
                outputStylePrompt: nextStyle,
                variables: nextVars,
              }),
              actorLabel,
            ],
          );
          appliedRevisionId = String(revRes.rows[0].id);
          await client.query(
            `UPDATE sites SET prompt_id = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
            [forkedRow.id, siteId, DEFAULT_TENANT_ID],
          );
          // Re-target sibling pending proposals for this site to the newly forked exclusive prompt
          await client.query(
            `UPDATE prompt_optimization_proposals
             SET prompt_id = $1, updated_at = NOW()
             WHERE tenant_id = $2
               AND site_id = $3
               AND status = 'pending'
               AND target_scope = 'agent_prompt'
               AND id <> $4`,
            [forkedRow.id, DEFAULT_TENANT_ID, siteId, proposalId],
          );
          prevSnapshot = {
            scope: 'agent_prompt_fork',
            siteId,
            forkedPromptId: String(forkedRow.id),
            sourcePromptId: targetPromptId,
            prevSitePromptId: siteRow.prompt_id ? String(siteRow.prompt_id) : null,
            targetField: field,
            patchMode: String(prop.patch_mode),
            snippetOnly: String(prop.snippet_only || ''),
            prevFieldValue: curFieldVal,
            appliedFieldValue: effectiveFinalValue,
          };
          appliedTargetPromptId = String(forkedRow.id);
        } else {
          const nextVersion = Number(curPromptRow.version ?? 1) + 1;
          prevSnapshot = {
            scope: 'agent_prompt',
            promptId: targetPromptId,
            targetField: field,
            patchMode: String(prop.patch_mode),
            snippetOnly: String(prop.snippet_only || ''),
            prevFieldValue: curFieldVal,
            appliedFieldValue: effectiveFinalValue,
          };

          await client.query(
            `UPDATE agent_prompts
             SET version = $1,
                 role_prompt = $2,
                 knowledge_prompt = $3,
                 lead_guide_prompt = $4,
                 output_style_prompt = $5,
                 variables_json = $6::jsonb,
                 updated_by = $7,
                 updated_at = NOW()
             WHERE id = $8 AND tenant_id = $9`,
            [
              nextVersion,
              nextRole,
              nextKb,
              nextLead,
              nextStyle,
              JSON.stringify(nextVars),
              actorLabel,
              targetPromptId,
              DEFAULT_TENANT_ID,
            ],
          );

          const revRes = await client.query(
            `INSERT INTO agent_prompt_revisions (
               tenant_id, prompt_id, version, change_note, snapshot_json, created_by
             ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)
             RETURNING id`,
            [
              DEFAULT_TENANT_ID,
              targetPromptId,
              nextVersion,
              body.changeNote?.trim() || `采纳留资话术建议：${prop.title}`,
              JSON.stringify({
                name: curPromptRow.name,
                category: cat,
                description: curPromptRow.description,
                rolePrompt: nextRole,
                knowledgePrompt: nextKb,
                leadGuidePrompt: nextLead,
                guardrailPrompt: nextGuard,
                outputStylePrompt: nextStyle,
                variables: nextVars,
              }),
              actorLabel,
            ],
          );
          appliedRevisionId = String(revRes.rows[0].id);
          appliedTargetPromptId = targetPromptId;
        }
      } else if (scope === 'site_marketing') {
        if (!siteId) throw new BadRequestException('站点营销话术提案缺少关联站点');
        const sRes = await client.query(
          `SELECT * FROM sites WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [siteId, DEFAULT_TENANT_ID],
        );
        const siteRow = sRes.rows[0];
        if (!siteRow) throw new NotFoundException('关联站点不存在');

        const chatMode = normalizeChatMode(siteRow.chat_mode);
        const curMkt = normalizeMarketingConfig(
          siteRow.marketing_config_json,
          String(siteRow.name),
          chatMode,
        );
        const curFieldVal = readMarketingFieldValue(curMkt, field);
        validateProposalFieldValue(scope, field, effectiveFinalValue, curFieldVal);

        const nextMkt: MarketingConfig = {
          ...curMkt,
          highIntentKeywords: [...curMkt.highIntentKeywords],
        };
        if (field === 'valueHook') {
          nextMkt.valueHook = effectiveFinalValue;
        } else if (field === 'leadTriggerTiming') {
          nextMkt.leadTriggerTiming = effectiveFinalValue as MarketingConfig['leadTriggerTiming'];
        } else if (field === 'highIntentKeywords') {
          const parsedKws = Array.from(
            new Set(
              effectiveFinalValue
                .split(/[、,，\n;；]+/)
                .map((s) => s.trim())
                .filter(Boolean),
            ),
          );
          nextMkt.highIntentKeywords = parsedKws;
          effectiveFinalValue = parsedKws.join('、');
        } else {
          throw new BadRequestException(`不支持的站点营销配置字段: ${field}`);
        }

        prevSnapshot = {
          scope: 'site_marketing',
          siteId,
          targetField: field,
          prevFieldValue: curFieldVal,
          prevKeywords: curMkt.highIntentKeywords,
          appliedFieldValue: effectiveFinalValue,
        };

        await client.query(
          `UPDATE sites SET marketing_config_json = $1::jsonb, updated_at = NOW()
           WHERE id = $2 AND tenant_id = $3`,
          [JSON.stringify(nextMkt), siteId, DEFAULT_TENANT_ID],
        );
      }

      const updProp = await client.query(
        `UPDATE prompt_optimization_proposals
         SET status = 'applied',
             prompt_id = COALESCE($1, prompt_id),
             applied_value = $2,
             applied_prompt_revision_id = $3,
             prev_snapshot_json = $4::jsonb,
             baseline_metrics_json = $5::jsonb,
             reviewed_by = $6,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $7 AND tenant_id = $8 AND status = 'pending'
         RETURNING *`,
        [
          appliedTargetPromptId,
          effectiveFinalValue,
          appliedRevisionId,
          JSON.stringify(prevSnapshot),
          JSON.stringify(baselineMetrics),
          actorLabel,
          proposalId,
          DEFAULT_TENANT_ID,
        ],
      );
      if (!updProp.rows[0]) {
        throw new ConflictException('该提案已被其他管理员并发处理，请刷新页面查看最新状态');
      }

      await client.query('COMMIT');

      await this.audit.log({
        actor,
        action: 'evolution.proposal.apply',
        resourceType: 'prompt_optimization_proposal',
        resourceId: proposalId,
        summary: `采纳留资话术迭代建议「${prop.title}」（目标字段：${prop.target_field}）`,
      });

      const enriched = await this.enrichProposals([updProp.rows[0]]);
      return { item: enriched[0] };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async rejectProposal(proposalId: string, reason: string, actor?: Partial<RequestActor>) {
    const actorLabel = actor?.actorLabel || 'admin';
    const upd = await this.db.pool.query(
      `UPDATE prompt_optimization_proposals
       SET status = 'rejected',
           reject_reason = $1,
           reviewed_by = $2,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4 AND status = 'pending'
       RETURNING *`,
      [(reason || '管理员评估暂不采纳').trim().slice(0, 240), actorLabel, proposalId, DEFAULT_TENANT_ID],
    );
    if (!upd.rows[0]) throw new BadRequestException('该提案不存在或已处理');

    await this.audit.log({
      actor,
      action: 'evolution.proposal.reject',
      resourceType: 'prompt_optimization_proposal',
      resourceId: proposalId,
      summary: `驳回留资话术建议「${upd.rows[0].title}」`,
    });

    const enriched = await this.enrichProposals([upd.rows[0]]);
    return { item: enriched[0] };
  }

  private async surgicallyRevertPromptField(
    client: { query: (text: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> },
    cur: Record<string, unknown>,
    snap: Record<string, unknown>,
    proposalTitle: string,
    actorLabel: string,
  ): Promise<void> {
    const promptId = String(cur.id);
    const cat = normalizePromptCategory(cur.category);
    const curVars = normalizePromptVariables(cur.variables_json, cat);
    const nextVars = { ...curVars };
    let nextRole = String(cur.role_prompt || '');
    let nextKb = String(cur.knowledge_prompt || '');
    let nextLead = String(cur.lead_guide_prompt || '');
    const liveGuard = String(cur.guardrail_prompt || '');
    let nextStyle = String(cur.output_style_prompt || '');

    if (snap.targetField && snap.prevFieldValue !== undefined) {
      const field = String(snap.targetField);
      const liveFieldVal = readPromptFieldValue(cur, field);
      const appliedFieldVal = String(snap.appliedFieldValue ?? '');
      let revertedVal: string;

      if (liveFieldVal === appliedFieldVal) {
        revertedVal = String(snap.prevFieldValue);
      } else {
        const snippet = String(snap.snippetOnly || '').trim();
        if (snap.patchMode === 'append_snippet' && snippet && liveFieldVal.includes(snippet)) {
          revertedVal = liveFieldVal
            .replace(snippet, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        } else {
          throw new ConflictException(
            '该目标字段在采纳后已被后续版本再次修改，为避免覆盖最新配置，请前往「版本历史」核对后手动回滚',
          );
        }
      }

      if (field === 'leadGuidePrompt') nextLead = revertedVal;
      else if (field === 'knowledgePrompt') nextKb = revertedVal;
      else if (field === 'outputStylePrompt') nextStyle = revertedVal;
      else if (field === 'rolePrompt') nextRole = revertedVal;
      else if (field === 'objectionHandling') nextVars.objectionHandling = revertedVal;
      else if (field === 'leadTriggerTiming') {
        nextVars.leadTriggerTiming = (
          ['inherit', 'first_turn', 'after_answer', 'intent_or_turn2'].includes(revertedVal)
            ? revertedVal
            : 'inherit'
        ) as typeof nextVars.leadTriggerTiming;
      }
    } else if (snap.prevSnapshot) {
      // Legacy fallback if prevSnapshot object was stored before surgical metadata
      const prev = snap.prevSnapshot as Record<string, unknown>;
      nextRole = String(prev.rolePrompt || '');
      nextKb = String(prev.knowledgePrompt || '');
      nextLead = String(prev.leadGuidePrompt || '');
      nextStyle = String(prev.outputStylePrompt || '');
      Object.assign(nextVars, normalizePromptVariables(prev.variables, cat));
    }

    const nextVer = Number(cur.version ?? 1) + 1;
    await client.query(
      `UPDATE agent_prompts
       SET version = $1,
           role_prompt = $2,
           knowledge_prompt = $3,
           lead_guide_prompt = $4,
           output_style_prompt = $5,
           variables_json = $6::jsonb,
           updated_by = $7,
           updated_at = NOW()
       WHERE id = $8 AND tenant_id = $9`,
      [
        nextVer,
        nextRole,
        nextKb,
        nextLead,
        nextStyle,
        JSON.stringify(nextVars),
        actorLabel,
        promptId,
        DEFAULT_TENANT_ID,
      ],
    );
    await client.query(
      `INSERT INTO agent_prompt_revisions (
         tenant_id, prompt_id, version, change_note, snapshot_json, created_by
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        DEFAULT_TENANT_ID,
        promptId,
        nextVer,
        `撤回留资话术建议：${proposalTitle}`,
        JSON.stringify({
          name: cur.name,
          category: cat,
          description: cur.description,
          rolePrompt: nextRole,
          knowledgePrompt: nextKb,
          leadGuidePrompt: nextLead,
          guardrailPrompt: liveGuard,
          outputStylePrompt: nextStyle,
          variables: nextVars,
        }),
        actorLabel,
      ],
    );
  }

  async rollbackProposal(proposalId: string, actor?: Partial<RequestActor>) {
    const actorLabel = actor?.actorLabel || 'admin';
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');

      const propRes = await client.query(
        `SELECT * FROM prompt_optimization_proposals WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [proposalId, DEFAULT_TENANT_ID],
      );
      const prop = propRes.rows[0];
      if (!prop) throw new NotFoundException('话术提案不存在');
      if (prop.status !== 'applied' || !prop.prev_snapshot_json) {
        throw new BadRequestException('仅已采纳且具备历史快照的提案可执行撤回');
      }

      const snap = prop.prev_snapshot_json as Record<string, unknown>;

      if (snap.scope === 'agent_prompt' && snap.promptId) {
        const pRes = await client.query(
          `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [snap.promptId, DEFAULT_TENANT_ID],
        );
        const cur = pRes.rows[0];
        if (cur) {
          await this.surgicallyRevertPromptField(client, cur, snap, String(prop.title), actorLabel);
        }
      } else if (snap.scope === 'agent_prompt_fork' && snap.siteId) {
        const siteRes = await client.query(
          `SELECT id, prompt_id FROM sites WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [snap.siteId, DEFAULT_TENANT_ID],
        );
        const siteRow = siteRes.rows[0];
        const forkedPromptRes = snap.forkedPromptId
          ? await client.query(
              `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
              [snap.forkedPromptId, DEFAULT_TENANT_ID],
            )
          : { rows: [] as Array<Record<string, unknown>> };
        const forkedCur = forkedPromptRes.rows[0] || null;
        const otherBoundRes = snap.forkedPromptId
          ? await client.query(
              `SELECT COUNT(*)::int AS cnt FROM sites WHERE tenant_id = $1 AND prompt_id = $2 AND id <> $3`,
              [DEFAULT_TENANT_ID, snap.forkedPromptId, snap.siteId],
            )
          : { rows: [{ cnt: 0 }] };
        const otherBoundCnt = Number(otherBoundRes.rows[0]?.cnt ?? 0);

        if (
          forkedCur &&
          Number(forkedCur.version ?? 1) === 1 &&
          otherBoundCnt === 0 &&
          (!siteRow?.prompt_id || String(siteRow.prompt_id) === String(snap.forkedPromptId))
        ) {
          // Fork is still untouched at v1 -> cleanly unbind site back to original prompt & disable fork
          await client.query(
            `UPDATE sites SET prompt_id = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
            [snap.prevSitePromptId || null, snap.siteId, DEFAULT_TENANT_ID],
          );
          await client.query(
            `UPDATE agent_prompts SET enabled = FALSE, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
            [snap.forkedPromptId, DEFAULT_TENANT_ID],
          );
          await client.query(
            `UPDATE prompt_optimization_proposals
             SET prompt_id = $1, updated_at = NOW()
             WHERE tenant_id = $2 AND site_id = $3 AND status = 'pending' AND prompt_id = $4`,
            [
              snap.prevSitePromptId || snap.sourcePromptId || null,
              DEFAULT_TENANT_ID,
              snap.siteId,
              snap.forkedPromptId,
            ],
          );
        } else if (forkedCur && snap.targetField && snap.prevFieldValue !== undefined) {
          // Subsequent proposals or edits modified forked prompt (version > 1) -> surgically revert ONLY this proposal's field!
          await this.surgicallyRevertPromptField(client, forkedCur, snap, String(prop.title), actorLabel);
        } else {
          throw new ConflictException(
            '派生提示词已被其他站点绑定或发生结构变更，请前往提示词管理手动调整',
          );
        }
      } else if (snap.scope === 'site_marketing' && snap.siteId) {
        const sRes = await client.query(
          `SELECT * FROM sites WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [snap.siteId, DEFAULT_TENANT_ID],
        );
        const siteRow = sRes.rows[0];
        if (siteRow) {
          const chatMode = normalizeChatMode(siteRow.chat_mode);
          const curMkt = normalizeMarketingConfig(
            siteRow.marketing_config_json,
            String(siteRow.name),
            chatMode,
          );
          const nextMkt: MarketingConfig = {
            ...curMkt,
            highIntentKeywords: [...curMkt.highIntentKeywords],
          };

          if (snap.targetField && snap.prevFieldValue !== undefined) {
            const field = String(snap.targetField);
            const liveVal = readMarketingFieldValue(curMkt, field);
            if (liveVal !== String(snap.appliedFieldValue ?? '')) {
              throw new ConflictException(
                '该站点留电配置字段在采纳后已被手动修改，为避免覆盖最新配置，请前往站点管理手动调整',
              );
            }
            if (field === 'valueHook') {
              nextMkt.valueHook = String(snap.prevFieldValue);
            } else if (field === 'leadTriggerTiming') {
              nextMkt.leadTriggerTiming = (
                ['first_turn', 'after_answer', 'intent_or_turn2'].includes(String(snap.prevFieldValue))
                  ? String(snap.prevFieldValue)
                  : 'intent_or_turn2'
              ) as MarketingConfig['leadTriggerTiming'];
            } else if (field === 'highIntentKeywords') {
              nextMkt.highIntentKeywords = Array.isArray(snap.prevKeywords)
                ? (snap.prevKeywords as string[])
                : String(snap.prevFieldValue)
                    .split(/[、,，\n;；]+/)
                    .map((s) => s.trim())
                    .filter(Boolean);
            }
          } else if (snap.prevMarketingConfig) {
            Object.assign(nextMkt, snap.prevMarketingConfig);
          }

          await client.query(
            `UPDATE sites SET marketing_config_json = $1::jsonb, updated_at = NOW()
             WHERE id = $2 AND tenant_id = $3`,
            [JSON.stringify(nextMkt), snap.siteId, DEFAULT_TENANT_ID],
          );
        }
      }

      const updProp = await client.query(
        `UPDATE prompt_optimization_proposals
         SET status = 'rolled_back',
             reviewed_by = $1,
             updated_at = NOW()
         WHERE id = $2 AND tenant_id = $3 AND status = 'applied'
         RETURNING *`,
        [actorLabel, proposalId, DEFAULT_TENANT_ID],
      );
      if (!updProp.rows[0]) {
        throw new ConflictException('该提案已被并发撤回，请刷新页面查看最新状态');
      }

      await client.query('COMMIT');
      await this.audit.log({
        actor,
        action: 'evolution.proposal.rollback',
        resourceType: 'prompt_optimization_proposal',
        resourceId: proposalId,
        summary: `一键撤回已采纳的留资话术建议「${prop.title}」，恢复采纳前字段值`,
      });

      const enriched = await this.enrichProposals([updProp.rows[0]]);
      return { item: enriched[0] };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
