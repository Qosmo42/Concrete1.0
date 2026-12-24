import { DEFAULT_HIGH_INTENT_KEYWORDS } from './marketing-defaults.js';

/**
 * 会话静默完结判定阈值（分钟）：
 * 超过该时长无新消息或已显式标记 resolved，即视为对话已结束（避免把正在沟通中的在途访客误判为流失）。
 */
export const IDLE_COMPLETE_MINUTES = 30;

export type UnconvertedReasonKey =
  | 'objection'
  | 'gap_or_handoff'
  | 'card_ignored'
  | 'no_invite';

export type ConversationLeadFilter =
  | 'all'
  | 'captured'
  | 'unconverted'
  | 'unconverted_objection'
  | 'unconverted_gap_handoff'
  | 'unconverted_card_ignored'
  | 'unconverted_no_invite'
  | 'shallow_bounce'
  | 'active_chat';

export const UNCONVERTED_REASON_META: Record<
  UnconvertedReasonKey,
  {
    key: UnconvertedReasonKey;
    label: string;
    shortLabel: string;
    color: string;
    prescription: string;
    actionLabel: string;
    actionTarget: 'prompts_objection' | 'analytics_or_flow' | 'prompts_lead_guide' | 'prompts_timing';
  }
> = {
  objection: {
    key: 'objection',
    label: '访客顾虑 / 明确婉拒留电',
    shortLabel: '婉拒留电',
    color: '#F04452',
    prescription: '访客表达防骚扰或暂不方便接电话，建议优化异议降压安抚话术或补充企微二维码轻量承接',
    actionLabel: '优化异议话术',
    actionTarget: 'prompts_objection',
  },
  gap_or_handoff: {
    key: 'gap_or_handoff',
    label: '答疑卡壳 / 知识缺口或转接流失',
    shortLabel: '缺口/转接流失',
    color: '#F97316',
    prescription: 'AI 置信度偏低、命中知识盲区或转人工未闭环，建议先补齐 FAQ 知识切片并检查护栏转接衔接',
    actionLabel: '补知识/查流程',
    actionTarget: 'analytics_or_flow',
  },
  card_ignored: {
    key: 'card_ignored',
    label: '已弹卡引导但未提交',
    shortLabel: '弹卡未填',
    color: '#D97706',
    prescription: '留电卡已触达但未打动访客，建议强化利益钩子（免费诊断/报价清单）、精简表单字段或避免首轮强弹',
    actionLabel: '优化留电钩子',
    actionTarget: 'prompts_lead_guide',
  },
  no_invite: {
    key: 'no_invite',
    label: '多轮互动未触发留电引导',
    shortLabel: '未触发引导',
    color: '#7C5CFC',
    prescription: '访客已多轮咨询但全程未弹出留电卡，建议前移触发时机、扩充高意向触发词或开启留电引导开关',
    actionLabel: '调优触发时机',
    actionTarget: 'prompts_timing',
  },
};

const LEAD_OBJECTION_RE =
  /(?:不想留|不留电话|不留手机|不方便接|不方便留|别打电话|不要打电话|先发文字|先在线|怕骚扰|先看看|暂不留)/i;

const EXTRA_HIGH_INTENT_WORDS = ['怎么买', '试用', '部署', '企业版'];

export function detectLeadObjectionInText(text: string): boolean {
  if (!text) return false;
  return LEAD_OBJECTION_RE.test(text);
}

export function detectHighIntentInText(text: string, customKeywords?: string[]): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  const pool =
    Array.isArray(customKeywords) && customKeywords.length > 0
      ? [...customKeywords, ...EXTRA_HIGH_INTENT_WORDS]
      : [...DEFAULT_HIGH_INTENT_KEYWORDS, ...EXTRA_HIGH_INTENT_WORDS];
  return pool.some((kw) => {
    const clean = String(kw || '').trim().toLowerCase();
    return clean.length > 0 && lower.includes(clean);
  });
}

export function sanitizeLastVisitorPreview(text: string): string {
  return String(text || '')
    .replace(/(?<!\d)(1[3-9]\d)[\s\-.]?(\d{4})[\s\-.]?(\d{4})(?!\d)/g, '$1****$3')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * 构建会话级严格互斥 SQL 谓词片段（看板聚合与 /v1/conversations 筛选共用同一套口径，确保数字 100% 对齐）
 */
export function buildConvAnalyticsSql(cAlias = 'c') {
  const c = cAlias;

  // 1. 是否已沉淀有效留资（兼容对话内留电、同访客 2 小时内独立页留电条/快捷按钮，且剔除被标为 invalid 的无效线索）
  const hasValidLead = `(
    EXISTS (
      SELECT 1 FROM leads l_val
      WHERE l_val.tenant_id = ${c}.tenant_id
        AND l_val.status != 'invalid'
        AND (
          l_val.conversation_id = ${c}.id
          OR (
            l_val.visitor_id IS NOT NULL
            AND l_val.visitor_id = ${c}.visitor_id
            AND l_val.site_id = ${c}.site_id
            AND l_val.created_at >= ${c}.created_at - INTERVAL '2 hours'
            AND l_val.created_at <= ${c}.updated_at + INTERVAL '2 hours'
          )
        )
    )
    OR (
      ${c}.lead_captured = TRUE
      AND NOT EXISTS (
        SELECT 1 FROM leads l_inv
        WHERE l_inv.tenant_id = ${c}.tenant_id
          AND l_inv.conversation_id = ${c}.id
          AND l_inv.status = 'invalid'
      )
    )
  )`;

  // 2. 是否已完结（显式标记 resolved 或最后交互静默 >= 30 分钟）
  const isCompleted = `(${c}.status = 'resolved' OR ${c}.updated_at <= NOW() - INTERVAL '${IDLE_COMPLETE_MINUTES} minutes')`;

  // 3. 是否满足有效互动（“聊完”而非 1 轮普通寒暄秒退）：访客 >= 2 轮，或命中高意向词，或 AI 已弹过留电卡
  const isEngaged = `(${c}.visitor_turn_count >= 2 OR ${c}.high_intent_hit = TRUE OR ${c}.lead_card_shown_count >= 1)`;

  // 四阶严格互斥会话状态（四项之和恒等于总会话数）
  const isConverted = hasValidLead;
  const isActiveInProgress = `(NOT ${hasValidLead} AND NOT ${isCompleted})`;
  const isShallowBounce = `(NOT ${hasValidLead} AND ${isCompleted} AND NOT ${isEngaged})`;
  const isUnconverted = `(NOT ${hasValidLead} AND ${isCompleted} AND ${isEngaged})`;

  // 知识缺口 / 低置信度 / 转接未闭环信号
  const hasGapOrHandoff = `(
    ${c}.status IN ('handoff_pending', 'human_active')
    OR (${c}.ai_confidence_avg IS NOT NULL AND ${c}.ai_confidence_avg < 0.72)
    OR EXISTS (
      SELECT 1 FROM qa_evaluations q_gap
      WHERE q_gap.conversation_id = ${c}.id
        AND q_gap.knowledge_gap_topic IS NOT NULL
        AND BTRIM(q_gap.knowledge_gap_topic) <> ''
    )
  )`;

  // 四大互斥流失根因（四项之和恒等于 isUnconverted）
  const reasonObjection = `(${isUnconverted} AND ${c}.lead_objection_hit = TRUE)`;
  const reasonGapOrHandoff = `(${isUnconverted} AND ${c}.lead_objection_hit = FALSE AND ${hasGapOrHandoff})`;
  const reasonCardIgnored = `(${isUnconverted} AND ${c}.lead_objection_hit = FALSE AND NOT ${hasGapOrHandoff} AND ${c}.lead_card_shown_count >= 1)`;
  const reasonNoInvite = `(${isUnconverted} AND ${c}.lead_objection_hit = FALSE AND NOT ${hasGapOrHandoff} AND ${c}.lead_card_shown_count = 0)`;

  const reasonCaseExpr = `CASE
    WHEN ${reasonObjection} THEN 'objection'
    WHEN ${reasonGapOrHandoff} THEN 'gap_or_handoff'
    WHEN ${reasonCardIgnored} THEN 'card_ignored'
    WHEN ${reasonNoInvite} THEN 'no_invite'
    ELSE NULL
  END`;

  const stateCaseExpr = `CASE
    WHEN ${isConverted} THEN 'converted'
    WHEN ${isActiveInProgress} THEN 'active_chat'
    WHEN ${isShallowBounce} THEN 'shallow_bounce'
    ELSE 'unconverted'
  END`;

  return {
    hasValidLead,
    isCompleted,
    isEngaged,
    isConverted,
    isActiveInProgress,
    isShallowBounce,
    isUnconverted,
    hasGapOrHandoff,
    reasonObjection,
    reasonGapOrHandoff,
    reasonCardIgnored,
    reasonNoInvite,
    reasonCaseExpr,
    stateCaseExpr,
  };
}

/**
 * 严格判定【当前这通会话本身】是否促成了有效留资（防止同一访客 2 小时内另一通未留资会话被误归因为促单成功）
 */
export function buildDirectConvConvertedSql(cAlias = 'c'): string {
  const c = cAlias;
  return `(
    EXISTS (
      SELECT 1 FROM leads l_dir
      WHERE l_dir.tenant_id = ${c}.tenant_id
        AND l_dir.status != 'invalid'
        AND (
          l_dir.conversation_id = ${c}.id
          OR (
            l_dir.conversation_id IS NULL
            AND l_dir.visitor_id IS NOT NULL
            AND l_dir.visitor_id = ${c}.visitor_id
            AND l_dir.site_id = ${c}.site_id
            AND l_dir.created_at >= ${c}.created_at - INTERVAL '2 hours'
            AND l_dir.created_at <= ${c}.updated_at + INTERVAL '2 hours'
          )
        )
    )
    OR (
      ${c}.lead_captured = TRUE
      AND NOT EXISTS (
        SELECT 1 FROM leads l_any
        WHERE l_any.tenant_id = ${c}.tenant_id
          AND l_any.conversation_id = ${c}.id
      )
    )
  )`;
}

export function buildLeadFilterSqlClause(
  filter: string | undefined,
  cAlias = 'c',
): string | null {
  const s = buildConvAnalyticsSql(cAlias);
  switch (filter) {
    case 'captured':
      return s.isConverted;
    case 'unconverted':
      return s.isUnconverted;
    case 'unconverted_objection':
      return s.reasonObjection;
    case 'unconverted_gap_handoff':
      return s.reasonGapOrHandoff;
    case 'unconverted_card_ignored':
      return s.reasonCardIgnored;
    case 'unconverted_no_invite':
      return s.reasonNoInvite;
    case 'shallow_bounce':
      return s.isShallowBounce;
    case 'active_chat':
      return s.isActiveInProgress;
    default:
      return null;
  }
}
