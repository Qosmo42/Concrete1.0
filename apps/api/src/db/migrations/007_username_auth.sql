-- OmniDesk AI 增量迁移 007: 管理后台切换为用户名 + 密码登录（邮箱改为可选）

-- 1. 新增 username 字段并允许 email 为空
ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS username TEXT;

ALTER TABLE admin_users
  ALTER COLUMN email DROP NOT NULL;

-- 2. 将已有账号的邮箱平滑回填为简洁用户名（admin@omnidesk.local -> admin），自动处理重名前缀
WITH candidates AS (
  SELECT
    id,
    COALESCE(
      NULLIF(LOWER(SPLIT_PART(COALESCE(email, ''), '@', 1)), ''),
      'user_' || SUBSTRING(id::text FROM 1 FOR 8)
    ) AS base_name,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(
        NULLIF(LOWER(SPLIT_PART(COALESCE(email, ''), '@', 1)), ''),
        'user_' || SUBSTRING(id::text FROM 1 FOR 8)
      )
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM admin_users
  WHERE username IS NULL OR username = ''
)
UPDATE admin_users u
SET username = CASE
  WHEN c.rn = 1 THEN c.base_name
  ELSE c.base_name || '_' || c.rn::text
END
FROM candidates c
WHERE u.id = c.id;

-- 3. 设置 username 非空与唯一索引
ALTER TABLE admin_users
  ALTER COLUMN username SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_users_username
  ON admin_users(username);
