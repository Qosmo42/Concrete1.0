-- OmniDesk AI 增量迁移 005: 双模式对话策略（客服/营销/双模）、拟人化角色、访客多轮来访关联与线索留资池

-- 1. 站点表新增对话模式与营销/角色/快捷按钮配置
ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS chat_mode TEXT NOT NULL DEFAULT 'hybrid'
    CHECK (chat_mode IN ('service', 'marketing', 'hybrid'));

ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS marketing_config_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. 访客表新增匿名持久访客标识（用于后台串联第 1/2/3 次来访，客户端不落盘聊天正文）与来访次数
ALTER TABLE visitors
  ADD COLUMN IF NOT EXISTS visitor_uid TEXT;

ALTER TABLE visitors
  ADD COLUMN IF NOT EXISTS visit_count INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_visitors_tenant_site_uid
  ON visitors(tenant_id, site_id, visitor_uid)
  WHERE visitor_uid IS NOT NULL;

-- 3. 会话表新增留电标记（一旦留电，AI 自动停止重复索要手机号）
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS lead_captured BOOLEAN NOT NULL DEFAULT FALSE;

-- 4. 留电线索池表（强归属单站点，删站自动级联清理）
CREATE TABLE IF NOT EXISTS leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  visitor_id UUID REFERENCES visitors(id) ON DELETE SET NULL,
  phone TEXT NOT NULL,
  wechat TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  intent_summary TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  capture_channel TEXT NOT NULL DEFAULT 'inline_card'
    CHECK (capture_channel IN ('inline_card', 'chat_auto_extract', 'manual')),
  submit_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'qualified', 'closed')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_tenant_site_phone
  ON leads(tenant_id, site_id, phone);

CREATE INDEX IF NOT EXISTS idx_leads_tenant_site_created
  ON leads(tenant_id, site_id, created_at DESC);
