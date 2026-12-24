-- OmniDesk AI 增量迁移 011: Agent 客服提示词管理中心（结构化提示词模板、版本回滚与站点绑定）

CREATE TABLE IF NOT EXISTS agent_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'hybrid'
    CHECK (category IN ('hybrid', 'marketing', 'service', 'custom')),
  description TEXT NOT NULL DEFAULT '',
  site_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  role_prompt TEXT NOT NULL DEFAULT '',
  knowledge_prompt TEXT NOT NULL DEFAULT '',
  lead_guide_prompt TEXT NOT NULL DEFAULT '',
  guardrail_prompt TEXT NOT NULL DEFAULT '',
  output_style_prompt TEXT NOT NULL DEFAULT '',
  variables_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_prompts_tenant_slug
  ON agent_prompts(tenant_id, slug);

CREATE INDEX IF NOT EXISTS idx_agent_prompts_tenant_default
  ON agent_prompts(tenant_id, is_default, enabled);

CREATE TABLE IF NOT EXISTS agent_prompt_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  prompt_id UUID NOT NULL REFERENCES agent_prompts(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  change_note TEXT NOT NULL DEFAULT '',
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_prompt_revisions_prompt
  ON agent_prompt_revisions(prompt_id, version DESC);

ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS prompt_id UUID REFERENCES agent_prompts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sites_prompt_id
  ON sites(prompt_id)
  WHERE prompt_id IS NOT NULL;
