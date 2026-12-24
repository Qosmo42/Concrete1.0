-- OmniDesk AI 增量迁移 004: 密码变更时间戳（改密/重置密码后立即失效历史 JWT 会话）

ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ;
