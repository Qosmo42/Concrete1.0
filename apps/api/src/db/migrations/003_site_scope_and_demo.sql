-- OmniDesk AI 增量迁移 003: 连接器站点归属与示例站点显式标记

-- 1. 连接器补齐多站点生效范围字段（空数组 '{}' 代表动态全局通用）
ALTER TABLE connectors
  ADD COLUMN IF NOT EXISTS site_ids UUID[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_connectors_site_ids
  ON connectors USING GIN (site_ids);

-- 2. 站点表新增显式示例站点标记（便于索引筛选、UI 徽章与一键无损清理）
ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_sites_tenant_demo
  ON sites(tenant_id, is_demo);
