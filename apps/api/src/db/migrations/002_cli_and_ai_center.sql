-- OmniDesk AI 增量迁移 002: CLI 技能化运维 + AI 能力中心 + 异步任务与审计

-- 0. 迁移记录表
CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. 管理员账号表
CREATE TABLE IF NOT EXISTS admin_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin', 'ops', 'agent')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_users_tenant ON admin_users(tenant_id);

-- 2. CLI 已授权设备表
CREATE TABLE IF NOT EXISTS cli_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    admin_user_id UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    hostname TEXT,
    platform TEXT,
    token_prefix TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    scopes TEXT[] NOT NULL DEFAULT ARRAY['read', 'ops:write', 'web:deploy'],
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    last_used_at TIMESTAMPTZ,
    last_ip TEXT,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cli_devices_tenant_status ON cli_devices(tenant_id, status);

-- 3. CLI 设备配对短码表
CREATE TABLE IF NOT EXISTS cli_pairing_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    device_name TEXT NOT NULL,
    hostname TEXT,
    platform TEXT,
    requested_scopes TEXT[] NOT NULL DEFAULT ARRAY['read', 'ops:write', 'web:deploy'],
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'consumed')),
    approved_device_id UUID REFERENCES cli_devices(id) ON DELETE SET NULL,
    poll_secret_hash TEXT NOT NULL,
    issued_token_enc TEXT,
    client_ip TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cli_pairing_codes_status_expires ON cli_pairing_codes(status, expires_at);

-- 4. 前端页面发布版本台账
CREATE TABLE IF NOT EXISTS web_releases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    target TEXT NOT NULL DEFAULT 'console' CHECK (target IN ('console', 'widget')),
    release_no TEXT NOT NULL UNIQUE,
    sha256 TEXT NOT NULL,
    storage_key TEXT NOT NULL,
    file_count INTEGER NOT NULL DEFAULT 0,
    total_bytes BIGINT NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    git_commit TEXT,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    deployed_by_type TEXT NOT NULL DEFAULT 'cli',
    deployed_by_id TEXT,
    deployed_by_label TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_web_releases_tenant_target ON web_releases(tenant_id, target, created_at DESC);

-- 5. 全量操作审计日志表
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    actor_type TEXT NOT NULL CHECK (actor_type IN ('admin', 'cli_device', 'system')),
    actor_id TEXT,
    actor_label TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    summary TEXT NOT NULL,
    meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON audit_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);

-- 6. AI 供应商配置表
CREATE TABLE IF NOT EXISTS ai_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    provider_type TEXT NOT NULL DEFAULT 'openai_compatible' CHECK (provider_type IN ('openai_compatible', 'anthropic', 'gemini')),
    base_url TEXT NOT NULL,
    api_key_enc TEXT NOT NULL,
    api_key_masked TEXT NOT NULL,
    models_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    extra_headers_enc TEXT,
    timeout_ms INTEGER NOT NULL DEFAULT 20000,
    max_retries INTEGER NOT NULL DEFAULT 1,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    health_status TEXT NOT NULL DEFAULT 'untested' CHECK (health_status IN ('untested', 'healthy', 'error')),
    last_latency_ms INTEGER,
    last_error TEXT,
    last_tested_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_providers_tenant ON ai_providers(tenant_id, enabled);

-- 7. 场景化模型路由表（支持租户默认与站点级覆写）
CREATE TABLE IF NOT EXISTS ai_scene_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_id UUID REFERENCES sites(id) ON DELETE CASCADE,
    scene TEXT NOT NULL CHECK (scene IN (
        'intent_router',
        'chat_reply',
        'agent_copilot',
        'embedding',
        'rerank',
        'auto_analysis',
        'faq_generation'
    )),
    primary_provider_id UUID REFERENCES ai_providers(id) ON DELETE SET NULL,
    primary_model TEXT,
    fallback_provider_id UUID REFERENCES ai_providers(id) ON DELETE SET NULL,
    fallback_model TEXT,
    temperature NUMERIC(3, 2) NOT NULL DEFAULT 0.20,
    max_tokens INTEGER NOT NULL DEFAULT 1024,
    timeout_ms INTEGER NOT NULL DEFAULT 20000,
    daily_token_limit INTEGER,
    extra_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_scene_routes_scope
    ON ai_scene_routes(tenant_id, COALESCE(site_id, '00000000-0000-0000-0000-000000000000'::uuid), scene);

-- 8. AI 调用计量与排错日志
CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
    scene TEXT NOT NULL,
    provider_id UUID REFERENCES ai_providers(id) ON DELETE SET NULL,
    provider_name TEXT,
    model TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'fallback_ok', 'error', 'budget_blocked')),
    error_code TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_tenant_created ON ai_usage_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_scene_created ON ai_usage_logs(tenant_id, scene, created_at DESC);

-- 9. FAQ 审核候选池表
CREATE TABLE IF NOT EXISTS faq_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_ids UUID[] NOT NULL DEFAULT '{}',
    audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'authenticated', 'vip')),
    question TEXT NOT NULL,
    similar_questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    answer TEXT NOT NULL,
    origin_type TEXT NOT NULL DEFAULT 'source' CHECK (origin_type IN ('source', 'conversation_mining', 'gap', 'manual')),
    origin_refs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    duplicate_chunk_id UUID REFERENCES knowledge_chunks(id) ON DELETE SET NULL,
    duplicate_score NUMERIC(4, 3),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'published', 'rejected')),
    published_source_id UUID REFERENCES knowledge_sources(id) ON DELETE SET NULL,
    reviewed_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_faq_candidates_tenant_status ON faq_candidates(tenant_id, status, created_at DESC);

-- 10. 异步长任务状态表
CREATE TABLE IF NOT EXISTS async_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('kb_reindex', 'qa_batch', 'faq_generate', 'faq_mine')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    progress_pct INTEGER NOT NULL DEFAULT 0,
    total_items INTEGER NOT NULL DEFAULT 0,
    processed_items INTEGER NOT NULL DEFAULT 0,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    result_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    created_by TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_async_jobs_tenant_created ON async_jobs(tenant_id, created_at DESC);

-- 11. 现有核心表字段扩展
ALTER TABLE knowledge_sources
    ADD COLUMN IF NOT EXISTS embedding_model TEXT,
    ADD COLUMN IF NOT EXISTS last_indexed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS index_error TEXT;

ALTER TABLE knowledge_chunks
    ADD COLUMN IF NOT EXISTS embedding_model TEXT,
    ADD COLUMN IF NOT EXISTS embedding_dim INTEGER;

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_tenant_embed_model
    ON knowledge_chunks(tenant_id, embedding_model);

ALTER TABLE qa_evaluations
    ADD COLUMN IF NOT EXISTS intent_category TEXT,
    ADD COLUMN IF NOT EXISTS tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS compliance_score NUMERIC(4, 2),
    ADD COLUMN IF NOT EXISTS summary TEXT,
    ADD COLUMN IF NOT EXISTS reasoning TEXT,
    ADD COLUMN IF NOT EXISTS suggested_faq_question TEXT,
    ADD COLUMN IF NOT EXISTS analysis_mode TEXT NOT NULL DEFAULT 'ai';
