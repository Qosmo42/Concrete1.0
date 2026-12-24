-- OmniDesk AI 增量迁移 008: FAQ 模块分级开关、多站点独立域名绑定与 CLI 主题化热发布

-- 1. 站点表新增 FAQ 前台配置列
ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS faq_config_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. 站点独立 FAQ 域名绑定表（全局域名唯一，O(1) Host 查找）
CREATE TABLE IF NOT EXISTS site_faq_domains (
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
CREATE INDEX IF NOT EXISTS idx_site_faq_domains_site
  ON site_faq_domains(site_id, is_primary DESC, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_site_faq_domains_single_primary
  ON site_faq_domains(site_id) WHERE is_primary = TRUE;

-- 3. 扩展 web_releases 支持 faq-portal 目标与多主题槽位 (theme_key)
ALTER TABLE web_releases
  ADD COLUMN IF NOT EXISTS theme_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE web_releases DROP CONSTRAINT IF EXISTS web_releases_target_check;
ALTER TABLE web_releases
  ADD CONSTRAINT web_releases_target_check CHECK (target IN ('console', 'widget', 'faq-portal'));
CREATE INDEX IF NOT EXISTS idx_web_releases_tenant_target_theme
  ON web_releases(tenant_id, target, theme_key, created_at DESC);
