-- OmniDesk AI 增量迁移 010: 扩展发布台账支持服务端系统代码在线更新与回滚 (target = 'system')

ALTER TABLE web_releases DROP CONSTRAINT IF EXISTS web_releases_target_check;
ALTER TABLE web_releases
  ADD CONSTRAINT web_releases_target_check CHECK (target IN ('console', 'widget', 'faq-portal', 'system'));
