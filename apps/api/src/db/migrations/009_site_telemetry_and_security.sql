-- OmniDesk AI 增量迁移 009: 站点挂件接入遥测与健康检测字段

ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS widget_last_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS widget_last_origin TEXT,
  ADD COLUMN IF NOT EXISTS widget_last_page_url TEXT,
  ADD COLUMN IF NOT EXISTS widget_sdk_version TEXT,
  ADD COLUMN IF NOT EXISTS widget_boot_count BIGINT NOT NULL DEFAULT 0;
