-- 猎看Agent客服系统 (AIChat) 核心数据模型初始化脚本
-- 对应 docs/02-技术架构与技术栈设计.md 第 6 节

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. 租户 / 企业主表
CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'starter',
    model_policy_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. 接入站点表
CREATE TABLE IF NOT EXISTS sites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    allowed_domains TEXT[] NOT NULL DEFAULT '{}',
    hmac_secret_enc TEXT,
    theme_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    proactive_rules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sites_tenant_id ON sites(tenant_id);

-- 3. 访客档案表
CREATE TABLE IF NOT EXISTS visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    external_user_id TEXT,
    hmac_verified BOOLEAN NOT NULL DEFAULT FALSE,
    name TEXT,
    email TEXT,
    attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_page_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_visitors_tenant_site ON visitors(tenant_id, site_id);
CREATE INDEX IF NOT EXISTS idx_visitors_external_user ON visitors(site_id, external_user_id) WHERE external_user_id IS NOT NULL;

-- 4. 会话主表
CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    visitor_id UUID NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'ai_active' CHECK (status IN ('ai_active', 'handoff_pending', 'human_active', 'resolved')),
    assignee_agent_id TEXT,
    ai_confidence_avg NUMERIC(4, 3),
    sentiment TEXT,
    summary TEXT,
    resolved_by TEXT,
    evolution_analyzed_at TIMESTAMPTZ,
    evolution_analyzed_turn INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_status ON conversations(tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_site_visitor ON conversations(site_id, visitor_id);

-- 5. 消息流表
CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_type TEXT NOT NULL CHECK (sender_type IN ('visitor', 'ai', 'agent', 'system')),
    content TEXT NOT NULL,
    citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    tool_calls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    confidence NUMERIC(4, 3),
    internal_note BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages(conversation_id, created_at ASC);

-- 6. 知识源管理表
CREATE TABLE IF NOT EXISTS knowledge_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('sitemap', 'file', 'faq', 'api')),
    title TEXT NOT NULL,
    source_url TEXT,
    raw_content TEXT,
    chunk_mode TEXT NOT NULL DEFAULT 'program' CHECK (chunk_mode IN ('none', 'program', 'model')),
    chunk_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    site_ids UUID[] NOT NULL DEFAULT '{}',
    audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'authenticated', 'vip')),
    sync_status TEXT NOT NULL DEFAULT 'pending',
    chunk_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_knowledge_sources_tenant ON knowledge_sources(tenant_id);

-- 7. 混合检索切片表 (pgvector HNSW + GIN 全文检索)
CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_id UUID NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
    site_ids UUID[] NOT NULL DEFAULT '{}',
    audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'authenticated', 'vip')),
    content TEXT NOT NULL,
    embedding vector(1536),
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content, ''))) STORED,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_tenant_audience ON knowledge_chunks(tenant_id, audience);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_site_ids ON knowledge_chunks USING GIN (site_ids);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_tsv ON knowledge_chunks USING GIN (tsv);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);

-- 8. AOP 自然语言业务流程表
CREATE TABLE IF NOT EXISTS procedures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    site_ids UUID[] NOT NULL DEFAULT '{}',
    require_auth BOOLEAN NOT NULL DEFAULT FALSE,
    trigger_desc TEXT NOT NULL,
    steps_md TEXT NOT NULL,
    tool_ids UUID[] NOT NULL DEFAULT '{}',
    guardrails_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_procedures_tenant_enabled ON procedures(tenant_id, enabled);

-- 9. 外部工具与业务数据连接器表 (MCP / REST)
CREATE TABLE IF NOT EXISTS connectors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('mcp', 'rest')),
    name TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    auth_config_enc TEXT,
    schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    timeout_ms INTEGER NOT NULL DEFAULT 10000,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_connectors_tenant ON connectors(tenant_id);

-- 10. 自动质检与知识缺口闭环表
CREATE TABLE IF NOT EXISTS qa_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    accuracy_score NUMERIC(4, 2),
    tone_score NUMERIC(4, 2),
    resolved BOOLEAN,
    knowledge_gap_topic TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_qa_evaluations_tenant_created ON qa_evaluations(tenant_id, created_at DESC);

-- 11. 业务关键词与核心参考词库表
CREATE TABLE IF NOT EXISTS business_keywords (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_id UUID REFERENCES sites(id) ON DELETE CASCADE,
    keyword TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '产品能力',
    synonyms TEXT[] NOT NULL DEFAULT '{}',
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
    intent_hint TEXT NOT NULL DEFAULT '',
    hit_count INTEGER NOT NULL DEFAULT 0,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_business_keywords_tenant_site ON business_keywords(tenant_id, site_id);
CREATE INDEX IF NOT EXISTS idx_business_keywords_synonyms ON business_keywords USING GIN (synonyms);
CREATE UNIQUE INDEX IF NOT EXISTS uq_business_keywords_tenant_site_kw
    ON business_keywords (tenant_id, COALESCE(site_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(keyword));

-- 12. FAQ 文档与独立公开页面主表
CREATE TABLE IF NOT EXISTS faq_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    site_id UUID REFERENCES sites(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    question TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    answer_md TEXT NOT NULL,
    answer_html TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '常见问题',
    keywords TEXT[] NOT NULL DEFAULT '{}',
    keyword_ids UUID[] NOT NULL DEFAULT '{}',
    audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'authenticated', 'vip')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'archived')),
    version INTEGER NOT NULL DEFAULT 1,
    confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.85,
    source_conversation_ids UUID[] NOT NULL DEFAULT '{}',
    source_kb_ids UUID[] NOT NULL DEFAULT '{}',
    knowledge_source_id UUID REFERENCES knowledge_sources(id) ON DELETE SET NULL,
    storage_md_url TEXT,
    storage_html_url TEXT,
    question_hit_count INTEGER NOT NULL DEFAULT 1,
    page_views INTEGER NOT NULL DEFAULT 0,
    helpful_yes INTEGER NOT NULL DEFAULT 0,
    helpful_no INTEGER NOT NULL DEFAULT 0,
    embedding vector(1536),
    tsv tsvector GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(question, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(answer_md, ''))
    ) STORED,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_faq_documents_tenant_status ON faq_documents(tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_faq_documents_site_audience ON faq_documents(site_id, audience, status);
CREATE INDEX IF NOT EXISTS idx_faq_documents_keywords ON faq_documents USING GIN (keywords);
CREATE INDEX IF NOT EXISTS idx_faq_documents_tsv ON faq_documents USING GIN (tsv);

-- 13. FAQ 演进版本与增量审阅历史表
CREATE TABLE IF NOT EXISTS faq_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    faq_id UUID NOT NULL REFERENCES faq_documents(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('create', 'ai_enrich', 'manual_edit', 'rollback')),
    trigger_source TEXT NOT NULL DEFAULT 'conversation',
    trigger_conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    change_summary TEXT NOT NULL DEFAULT '',
    prev_question TEXT,
    prev_answer_md TEXT,
    new_question TEXT NOT NULL,
    new_answer_md TEXT NOT NULL,
    diff_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'pending_approval', 'rejected')),
    created_by TEXT NOT NULL DEFAULT 'ai-faq-agent',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_faq_revisions_faq_created ON faq_revisions(faq_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_faq_revisions_tenant_status ON faq_revisions(tenant_id, status, created_at DESC);

-- 14. 对话 / 问题 -> FAQ AI 决策审计日志表
CREATE TABLE IF NOT EXISTS faq_generation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    trigger_type TEXT NOT NULL CHECK (trigger_type IN ('auto_on_resolve', 'auto_idle_sweep', 'auto_on_lead', 'manual_conversation', 'batch_scan', 'manual_question', 'keyword_gap')),
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
    analyzed_message_count INTEGER NOT NULL DEFAULT 0,
    input_text TEXT NOT NULL DEFAULT '',
    extracted_question TEXT NOT NULL DEFAULT '',
    matched_keywords TEXT[] NOT NULL DEFAULT '{}',
    candidate_faqs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL CHECK (decision IN ('create', 'update', 'skip')),
    decision_reason TEXT NOT NULL DEFAULT '',
    target_faq_id UUID REFERENCES faq_documents(id) ON DELETE SET NULL,
    revision_id UUID REFERENCES faq_revisions(id) ON DELETE SET NULL,
    confidence NUMERIC(4, 3),
    engine_mode TEXT NOT NULL DEFAULT 'hybrid-rag-deterministic',
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_faq_jobs_tenant_created ON faq_generation_jobs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_faq_jobs_conversation ON faq_generation_jobs(conversation_id, created_at DESC);
