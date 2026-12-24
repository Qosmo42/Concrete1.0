-- OmniDesk AI 增量迁移 013: 「聊完但未留资」流失统计埋点、弹卡轨迹记录与存量会话历史回填

-- 1. 消息表新增 AI 回复弹卡标记（仅管理后台会话协同回放与统计使用，不影响前台展示）
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS lead_card_shown BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. 会话主表新增互动轮次、弹卡统计、高意向/异议信号与末轮访客提问摘要
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS visitor_turn_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_turn_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lead_card_shown_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lead_card_first_turn INTEGER,
  ADD COLUMN IF NOT EXISTS high_intent_hit BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS lead_objection_hit BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_visitor_message TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_conversations_tenant_site_unconverted
  ON conversations(tenant_id, site_id, lead_captured, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_tenant_updated_status
  ON conversations(tenant_id, status, updated_at DESC);

-- 3. 存量历史数据幂等回填：从真实 messages 与 leads 还原轮次、弹卡邀约信号、高意向与婉拒异议
UPDATE messages m
SET lead_card_shown = TRUE
FROM conversations c
JOIN sites s ON s.id = c.site_id
WHERE m.conversation_id = c.id
  AND m.sender_type = 'ai'
  AND m.internal_note = FALSE
  AND m.lead_card_shown = FALSE
  AND COALESCE(s.chat_mode, 'hybrid') IN ('marketing', 'hybrid')
  AND m.content ~ '(留下手机号|留个手机号|下方留|留下您的手机|留下联系方式|留下企业邮箱|安排.{0,12}回电|预约.{0,10}(诊断|评估|试听|沟通))';

WITH msg_agg AS (
  SELECT
    m.conversation_id,
    COUNT(*) FILTER (WHERE m.sender_type = 'visitor' AND m.internal_note = FALSE)::int AS v_turns,
    COUNT(*) FILTER (WHERE m.sender_type IN ('ai', 'agent') AND m.internal_note = FALSE)::int AS a_turns,
    COUNT(*) FILTER (WHERE m.lead_card_shown = TRUE)::int AS card_cnt,
    BOOL_OR(
      m.sender_type = 'visitor'
      AND m.internal_note = FALSE
      AND m.content ~* '(价格|报价|费用|怎么收费|多少钱|方案|私有化|定制|演示|合作|咨询|律师|老师|诊断|预约|评估|电话|联系|怎么买|试用|部署|企业版)'
    ) AS hi_hit,
    BOOL_OR(
      m.sender_type = 'visitor'
      AND m.internal_note = FALSE
      AND m.content ~* '(不想留|不留电话|不留手机|不方便接|不方便留|别打电话|不要打电话|先发文字|先在线|怕骚扰|先看看|暂不留)'
    ) AS obj_hit
  FROM messages m
  GROUP BY m.conversation_id
),
first_card AS (
  SELECT
    sub.conversation_id,
    MIN(sub.v_turn_so_far)::int AS first_turn
  FROM (
    SELECT
      m.conversation_id,
      m.lead_card_shown,
      COUNT(*) FILTER (WHERE m.sender_type = 'visitor' AND m.internal_note = FALSE)
        OVER (PARTITION BY m.conversation_id ORDER BY m.created_at ASC, m.id ASC) AS v_turn_so_far
    FROM messages m
  ) sub
  WHERE sub.lead_card_shown = TRUE
  GROUP BY sub.conversation_id
),
last_v AS (
  SELECT DISTINCT ON (m.conversation_id)
    m.conversation_id,
    LEFT(
      REGEXP_REPLACE(
        REGEXP_REPLACE(BTRIM(m.content), '(1[3-9][0-9])[\s\-\.]?[0-9]{4}[\s\-\.]?([0-9]{4})', '\1****\2', 'g'),
        '\s+',
        ' ',
        'g'
      ),
      240
    ) AS last_msg
  FROM messages m
  WHERE m.sender_type = 'visitor' AND m.internal_note = FALSE
  ORDER BY m.conversation_id, m.created_at DESC, m.id DESC
)
UPDATE conversations c
SET
  visitor_turn_count = COALESCE(ma.v_turns, c.visitor_turn_count, 0),
  ai_turn_count = COALESCE(ma.a_turns, c.ai_turn_count, 0),
  lead_card_shown_count = GREATEST(c.lead_card_shown_count, COALESCE(ma.card_cnt, 0)),
  lead_card_first_turn = COALESCE(c.lead_card_first_turn, GREATEST(1, fc.first_turn)),
  high_intent_hit = (c.high_intent_hit OR COALESCE(ma.hi_hit, FALSE)),
  lead_objection_hit = (c.lead_objection_hit OR COALESCE(ma.obj_hit, FALSE)),
  last_visitor_message = CASE
    WHEN BTRIM(c.last_visitor_message) <> '' THEN c.last_visitor_message
    ELSE COALESCE(lv.last_msg, '')
  END,
  lead_captured = (
    c.lead_captured
    OR EXISTS (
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
  )
FROM msg_agg ma
LEFT JOIN first_card fc ON fc.conversation_id = ma.conversation_id
LEFT JOIN last_v lv ON lv.conversation_id = ma.conversation_id
WHERE c.id = ma.conversation_id;

-- 兜底同步无消息记录但已关联有效线索的会话
UPDATE conversations c
SET lead_captured = TRUE
WHERE c.lead_captured = FALSE
  AND EXISTS (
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
  );
