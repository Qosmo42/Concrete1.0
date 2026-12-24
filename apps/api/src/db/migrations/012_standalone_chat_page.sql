-- OmniDesk AI 增量迁移 012: 独立 AI 客服对话页、独立客服域名绑定与全渠道转化归因

-- 1. 站点表新增独立对话页与点击打开模式配置列
ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS chat_page_config_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. 站点独立客服对话域名绑定表（与 site_faq_domains 同构，应用层双向防重）
CREATE TABLE IF NOT EXISTS site_chat_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  protocol TEXT NOT NULL DEFAULT 'https' CHECK (protocol IN ('http', 'https')),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'failed')),
  dns_record_type TEXT NOT NULL DEFAULT 'CNAME' CHECK (dns_record_type IN ('CNAME', 'A')),
  resolved_targets TEXT[] NOT NULL DEFAULT '{}',
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (domain)
);

CREATE INDEX IF NOT EXISTS idx_site_chat_domains_site
  ON site_chat_domains(site_id, is_primary DESC, created_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_site_chat_domains_single_primary
  ON site_chat_domains(site_id) WHERE is_primary = TRUE;

-- 3. 扩展 leads.capture_channel 约束，新增 'standalone_bar'（独立页常驻极速留电条）
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'leads'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%capture_channel%'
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
      'ai_paste',
      'standalone_bar'
    )
  );

-- 4. 会话与线索增加入口形态归因字段（精准对比浮窗 vs 独立页转化率）
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS entry_channel TEXT NOT NULL DEFAULT 'widget_embedded';

ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS entry_channel TEXT NOT NULL DEFAULT 'widget_embedded';

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'conversations'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%entry_channel%'
  LOOP
    EXECUTE format('ALTER TABLE conversations DROP CONSTRAINT %I', c_name);
  END LOOP;
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'leads'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%entry_channel%'
  LOOP
    EXECUTE format('ALTER TABLE leads DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE conversations
  ADD CONSTRAINT conversations_entry_channel_check CHECK (
    entry_channel IN ('widget_embedded', 'widget_redirect', 'widget_popout', 'standalone_direct', 'faq_portal')
  );

ALTER TABLE leads
  ADD CONSTRAINT leads_entry_channel_check CHECK (
    entry_channel IN ('widget_embedded', 'widget_redirect', 'widget_popout', 'standalone_direct', 'faq_portal')
  );

CREATE INDEX IF NOT EXISTS idx_conversations_site_entry_channel
  ON conversations(site_id, entry_channel, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_site_entry_channel
  ON leads(site_id, entry_channel, created_at DESC);
