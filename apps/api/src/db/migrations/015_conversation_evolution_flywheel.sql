-- OmniDesk AI 增量迁移 015: 自动 FAQ 完结巡检游标 + 留资对话制胜洞察 + 管理员人机协同话术迭代提案闭环

-- 1. 扩展 faq_generation_jobs.trigger_type 枚举约束以支持静默完结自动巡检与留资达成自动沉淀（兼容全新空库先执行 SQL 迁移再由 ensureFaqSchema 建表的顺序）
DO $$
DECLARE
  con_rec RECORD;
BEGIN
  IF to_regclass('public.faq_generation_jobs') IS NOT NULL THEN
    FOR con_rec IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      WHERE t.relname = 'faq_generation_jobs'
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%trigger_type%'
    LOOP
      EXECUTE format('ALTER TABLE faq_generation_jobs DROP CONSTRAINT IF EXISTS %I', con_rec.conname);
    END LOOP;

    ALTER TABLE faq_generation_jobs
      ADD CONSTRAINT chk_faq_generation_jobs_trigger_type
      CHECK (trigger_type IN (
        'auto_on_resolve',
        'auto_idle_sweep',
        'auto_on_lead',
        'manual_conversation',
        'batch_scan',
        'manual_question',
        'keyword_gap'
      ));
  END IF;
END $$;

-- 2. 会话自动进化分析游标（避免重复扫描，同时支持访客返场追加对话后增量复盘）
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS evolution_analyzed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS evolution_analyzed_turn INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_conversations_evolution_sweep
  ON conversations(tenant_id, updated_at DESC)
  WHERE visitor_turn_count >= 1 OR lead_captured = TRUE;

-- 2b. 留资会话直接归属与访客时间窗复合索引（支撑 Watchtower 与看板高频 EXISTS 子查询零全表扫描）
DO $$
BEGIN
  IF to_regclass('public.leads') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_leads_tenant_conv
      ON leads(tenant_id, conversation_id)
      WHERE conversation_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_leads_tenant_visitor_window
      ON leads(tenant_id, site_id, visitor_id, created_at)
      WHERE conversation_id IS NULL AND visitor_id IS NOT NULL;
  END IF;
END $$;

-- 3. 单通留资会话制胜基因与归因洞察表（每通留资会话唯一一条最新洞察）
CREATE TABLE IF NOT EXISTS lead_conversation_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  attribution_type TEXT NOT NULL DEFAULT 'agent_persuaded'
    CHECK (attribution_type IN ('human_closer_win', 'agent_persuaded', 'spontaneous_high_intent')),
  buyer_core_intent TEXT NOT NULL DEFAULT '',
  converted_at_turn INTEGER NOT NULL DEFAULT 1,
  winning_utterance TEXT NOT NULL DEFAULT '',
  visitor_trigger_quote TEXT NOT NULL DEFAULT '',
  effective_hook TEXT NOT NULL DEFAULT '',
  objection_resolved TEXT NOT NULL DEFAULT '',
  tactic_tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  coaching_takeaway TEXT NOT NULL DEFAULT '',
  extracted_faq_count INTEGER NOT NULL DEFAULT 0,
  confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.850,
  engine_mode TEXT NOT NULL DEFAULT 'hybrid-deterministic',
  used_in_proposal BOOLEAN NOT NULL DEFAULT FALSE,
  analyzed_turn_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_lead_conversation_insights_conv UNIQUE (tenant_id, conversation_id)
);

CREATE INDEX IF NOT EXISTS idx_lead_conv_insights_site_created
  ON lead_conversation_insights(tenant_id, site_id, attribution_type, created_at DESC);

-- 4. 提示词与站点留资话术迭代提案表（Human-in-the-Loop 管理员审阅 / 沙盒 A/B 回测 / 采纳与一键回滚）
CREATE TABLE IF NOT EXISTS prompt_optimization_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID REFERENCES sites(id) ON DELETE CASCADE,
  prompt_id UUID REFERENCES agent_prompts(id) ON DELETE SET NULL,
  target_scope TEXT NOT NULL
    CHECK (target_scope IN ('agent_prompt', 'site_marketing')),
  target_field TEXT NOT NULL,
  patch_mode TEXT NOT NULL DEFAULT 'replace_section'
    CHECK (patch_mode IN ('append_snippet', 'replace_section', 'update_value')),
  title TEXT NOT NULL,
  diagnosis_summary TEXT NOT NULL DEFAULT '',
  expected_impact TEXT NOT NULL DEFAULT '',
  before_value TEXT NOT NULL DEFAULT '',
  suggested_value TEXT NOT NULL,
  snippet_only TEXT NOT NULL DEFAULT '',
  replay_test_message TEXT NOT NULL DEFAULT '',
  replay_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_conversation_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  source_insight_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  fingerprint TEXT NOT NULL DEFAULT '',
  confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.850,
  engine_mode TEXT NOT NULL DEFAULT 'hybrid-deterministic',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'applied', 'rejected', 'rolled_back')),
  applied_value TEXT,
  applied_prompt_revision_id UUID REFERENCES agent_prompt_revisions(id) ON DELETE SET NULL,
  prev_snapshot_json JSONB,
  baseline_metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reject_reason TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prompt_opt_proposals_tenant_status
  ON prompt_optimization_proposals(tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prompt_opt_proposals_site_status
  ON prompt_optimization_proposals(tenant_id, site_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prompt_opt_proposals_fingerprint
  ON prompt_optimization_proposals(tenant_id, fingerprint, status);
