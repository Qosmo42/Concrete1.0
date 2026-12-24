-- OmniDesk AI 增量迁移 006: 线索管理独立升级 + AI 自动结构化清洗 + 自定义采集字段 + 跟进时间轴

-- 1. 扩展 ai_scene_routes.scene 允许 'lead_extraction' 专用清洗模型路由
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'ai_scene_routes'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%scene%'
  LOOP
    EXECUTE format('ALTER TABLE ai_scene_routes DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE ai_scene_routes
  ADD CONSTRAINT ai_scene_routes_scene_check CHECK (scene IN (
    'intent_router',
    'chat_reply',
    'agent_copilot',
    'embedding',
    'rerank',
    'auto_analysis',
    'faq_generation',
    'lead_extraction'
  ));

-- 2. 扩展 leads 表的标准画像字段、AI 结构化清洗字段与自定义扩展字段
ALTER TABLE leads
  ALTER COLUMN phone SET DEFAULT '';

ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS company TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS budget TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS intent_level TEXT NOT NULL DEFAULT 'B'
    CHECK (intent_level IN ('A', 'B', 'C')),
  ADD COLUMN IF NOT EXISTS lead_score INTEGER NOT NULL DEFAULT 60
    CHECK (lead_score >= 0 AND lead_score <= 100),
  ADD COLUMN IF NOT EXISTS tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_fields_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS raw_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS clean_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (clean_status IN ('pending', 'cleaned', 'needs_review', 'invalid')),
  ADD COLUMN IF NOT EXISTS ai_confidence NUMERIC(4, 3),
  ADD COLUMN IF NOT EXISTS ai_cleaned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS clean_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS clean_mode TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS owner_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ;

-- 3. 扩展 capture_channel 与 status 约束
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'leads'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%capture_channel%'
        OR pg_get_constraintdef(oid) LIKE '%status%'
      )
      AND pg_get_constraintdef(oid) NOT LIKE '%clean_status%'
  LOOP
    EXECUTE format('ALTER TABLE leads DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE leads
  ADD CONSTRAINT leads_capture_channel_check CHECK (
    capture_channel IN (
      'inline_card',
      'chat_auto_extract',
      'manual',
      'quick_button',
      'webhook_ingest',
      'ai_paste'
    )
  );

ALTER TABLE leads
  ADD CONSTRAINT leads_status_check CHECK (
    status IN ('new', 'contacted', 'qualified', 'closed', 'invalid')
  );

-- 4. 清理旧的 wx: 前缀占位手机号，切换为更灵活的部分唯一索引（支持仅微信或仅手机号或二者智能合并）
DROP INDEX IF EXISTS uq_leads_tenant_site_phone;

UPDATE leads
SET wechat = CASE WHEN wechat = '' THEN SUBSTRING(phone FROM 4) ELSE wechat END,
    phone = ''
WHERE phone LIKE 'wx:%';

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_tenant_site_phone_nonempty
  ON leads(tenant_id, site_id, phone)
  WHERE phone <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_tenant_site_wechat_only
  ON leads(tenant_id, site_id, wechat)
  WHERE wechat <> '' AND phone = '';

CREATE INDEX IF NOT EXISTS idx_leads_tenant_site_status
  ON leads(tenant_id, site_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_tenant_site_clean_status
  ON leads(tenant_id, site_id, clean_status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_tenant_site_intent
  ON leads(tenant_id, site_id, intent_level, lead_score DESC);

-- 5. 线索生命周期与清洗记录时间轴表
CREATE TABLE IF NOT EXISTS lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL CHECK (
    activity_type IN ('created', 'merged', 'ai_cleaned', 'status_changed', 'note_added', 'edited')
  ),
  actor_label TEXT NOT NULL DEFAULT 'system',
  summary TEXT NOT NULL DEFAULT '',
  detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_activities_lead_created
  ON lead_activities(lead_id, created_at DESC);
