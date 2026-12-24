-- OmniDesk AI 增量迁移 014: 知识库编辑器原文持久化、切片模式配置与历史切片原文回填

-- 1. 扩展 knowledge_sources 支持原文存储与切片策略配置
ALTER TABLE knowledge_sources
  ADD COLUMN IF NOT EXISTS raw_content TEXT,
  ADD COLUMN IF NOT EXISTS chunk_mode TEXT NOT NULL DEFAULT 'program',
  ADD COLUMN IF NOT EXISTS chunk_config_json JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_knowledge_sources_chunk_mode'
  ) THEN
    ALTER TABLE knowledge_sources
      ADD CONSTRAINT chk_knowledge_sources_chunk_mode
      CHECK (chunk_mode IN ('none', 'program', 'model'));
  END IF;
END $$;

-- 2. 为存量知识源幂等回填 raw_content，确保已有知识库打开编辑器即可直接查看和二次编辑
WITH agg_chunks AS (
  SELECT
    kc.source_id,
    STRING_AGG(
      kc.content,
      E'\n\n'
      ORDER BY
        CASE
          WHEN (kc.metadata_json->>'chunkIndex') ~ '^[0-9]+$'
          THEN (kc.metadata_json->>'chunkIndex')::int
          ELSE 999999
        END ASC,
        kc.created_at ASC,
        kc.id ASC
    ) AS joined_content
  FROM knowledge_chunks kc
  GROUP BY kc.source_id
)
UPDATE knowledge_sources ks
SET raw_content = ac.joined_content
FROM agg_chunks ac
WHERE ks.id = ac.source_id
  AND (ks.raw_content IS NULL OR BTRIM(ks.raw_content) = '');
