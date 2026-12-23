-- BrainVault Initial Database Schema, Indexes, Triggers, RLS, and pgvector Search
-- Note on embedding dimension:
-- Verified output of Google Gemini `gemini-embedding-2` when called with
-- outputDimensionality: 1536 is exactly 1536 floats (compatible with pgvector HNSW <= 2000 dims).
-- If switching embedding models, update the vector dimension below and EMBEDDING_DIMENSIONS secret to match.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- ============================================================
-- 1. Helper: automatic updated_at timestamp management
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================
-- 2. Tables
-- ============================================================

-- profiles (linked 1:1 to auth.users; never stores passwords)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 120),
  avatar_url TEXT CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 2048),
  theme_preference TEXT NOT NULL DEFAULT 'light' CHECK (theme_preference IN ('light', 'dark', 'system')),
  notification_preferences JSONB NOT NULL DEFAULT '{"documentProcessed": true, "summaryReady": true, "weeklyDigest": false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- documents
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  original_filename TEXT NOT NULL DEFAULT 'document.pdf' CHECK (char_length(original_filename) <= 255),
  storage_path TEXT NOT NULL UNIQUE CHECK (char_length(storage_path) BETWEEN 1 AND 512),
  file_type TEXT NOT NULL DEFAULT 'application/pdf' CHECK (file_type IN ('application/pdf')),
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  page_count INTEGER NOT NULL DEFAULT 0 CHECK (page_count >= 0),
  chunk_count INTEGER NOT NULL DEFAULT 0 CHECK (chunk_count >= 0),
  processing_status TEXT NOT NULL DEFAULT 'uploading'
    CHECK (processing_status IN ('uploading', 'processing', 'ready', 'failed')),
  error_message TEXT CHECK (error_message IS NULL OR char_length(error_message) <= 1000),
  error_code TEXT CHECK (error_code IS NULL OR char_length(error_code) <= 80),
  is_favourite BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- document_chunks (embeddings stored with pgvector)
CREATE TABLE IF NOT EXISTS public.document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 12000),
  page_number INTEGER NOT NULL CHECK (page_number >= 1),
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  embedding VECTOR(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, chunk_index)
);

-- notes
CREATE TABLE IF NOT EXISTS public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled Note' CHECK (char_length(title) <= 200),
  content TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 100000),
  is_favourite BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Conversation' CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  document_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- messages
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 50000),
  mode TEXT CHECK (mode IS NULL OR mode IN ('ask', 'summarize', 'key_points', 'explain_simple', 'revision_questions', 'flashcards', 'examples')),
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  grounded BOOLEAN NOT NULL DEFAULT TRUE,
  is_favourite BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- summaries
CREATE TABLE IF NOT EXISTS public.summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 220),
  style TEXT NOT NULL DEFAULT 'concise' CHECK (style IN ('concise', 'detailed', 'bullets', 'study_guide')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 60000),
  is_favourite BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. Pagination & Lookup Indexes
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_documents_user_created ON public.documents (user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_documents_user_status ON public.documents (user_id, processing_status);
CREATE INDEX IF NOT EXISTS idx_documents_user_fav ON public.documents (user_id, is_favourite) WHERE is_favourite = TRUE;

CREATE INDEX IF NOT EXISTS idx_chunks_document_order ON public.document_chunks (document_id, chunk_index ASC);
CREATE INDEX IF NOT EXISTS idx_chunks_user_doc ON public.document_chunks (user_id, document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
  ON public.document_chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_notes_user_updated ON public.notes (user_id, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_notes_user_fav ON public.notes (user_id, is_favourite) WHERE is_favourite = TRUE;

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON public.conversations (user_id, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages (conversation_id, created_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_messages_user_fav ON public.messages (user_id, is_favourite) WHERE is_favourite = TRUE;

CREATE INDEX IF NOT EXISTS idx_summaries_user_created ON public.summaries (user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_summaries_document ON public.summaries (document_id);

-- ============================================================
-- 4. Updated-at Triggers
-- ============================================================
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_documents_updated_at ON public.documents;
CREATE TRIGGER trg_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_notes_updated_at ON public.notes;
CREATE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversations;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 5. Secure Profile Creation Trigger on auth.users Signup
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    LEFT(COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, ''), '@', 1), 'BrainVault User'), 120),
    CASE
      WHEN COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '') ~ '^https://'
      THEN LEFT(NEW.raw_user_meta_data ->> 'avatar_url', 2048)
      ELSE NULL
    END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 6. Row Level Security (RLS) on Every User-Owned Table
-- ============================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.summaries ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- documents
CREATE POLICY documents_select_own ON public.documents
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY documents_insert_own ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY documents_update_own ON public.documents
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY documents_delete_own ON public.documents
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- document_chunks (inherits parent document ownership check)
CREATE POLICY document_chunks_select_own ON public.document_chunks
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_chunks.document_id
        AND d.user_id = auth.uid()
    )
  );

CREATE POLICY document_chunks_insert_own ON public.document_chunks
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_chunks.document_id
        AND d.user_id = auth.uid()
    )
  );

CREATE POLICY document_chunks_delete_own ON public.document_chunks
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_chunks.document_id
        AND d.user_id = auth.uid()
    )
  );

-- notes
CREATE POLICY notes_select_own ON public.notes
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY notes_insert_own ON public.notes
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY notes_update_own ON public.notes
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY notes_delete_own ON public.notes
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- conversations
CREATE POLICY conversations_select_own ON public.conversations
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY conversations_insert_own ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY conversations_update_own ON public.conversations
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY conversations_delete_own ON public.conversations
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- messages (enforces parent conversation ownership)
CREATE POLICY messages_select_own ON public.messages
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  );

CREATE POLICY messages_insert_own ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  );

CREATE POLICY messages_update_own ON public.messages
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  );

CREATE POLICY messages_delete_own ON public.messages
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  );

-- summaries (verifies parent document ownership)
CREATE POLICY summaries_select_own ON public.summaries
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY summaries_insert_own ON public.summaries
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = summaries.document_id
        AND d.user_id = auth.uid()
    )
  );

CREATE POLICY summaries_update_own ON public.summaries
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY summaries_delete_own ON public.summaries
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================
-- 7. Secure pgvector Similarity Search Function
-- ============================================================
-- SECURITY INVOKER ensures caller RLS policies are always enforced in Postgres.
CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_embedding VECTOR(1536),
  similarity_threshold DOUBLE PRECISION DEFAULT 0.25,
  match_count INTEGER DEFAULT 6,
  filter_document_ids UUID[] DEFAULT NULL
)
RETURNS TABLE (
  chunk_id UUID,
  document_id UUID,
  document_title TEXT,
  page_number INTEGER,
  content TEXT,
  similarity DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  caller_id UUID := auth.uid();
  safe_limit INTEGER := LEAST(GREATEST(COALESCE(match_count, 6), 1), 25);
  safe_threshold DOUBLE PRECISION := GREATEST(LEAST(COALESCE(similarity_threshold, 0.25), 0.99), 0.0);
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT
    dc.id AS chunk_id,
    dc.document_id,
    d.title AS document_title,
    dc.page_number,
    dc.content,
    (1 - (dc.embedding <=> query_embedding))::DOUBLE PRECISION AS similarity
  FROM public.document_chunks dc
  INNER JOIN public.documents d ON d.id = dc.document_id
  WHERE dc.user_id = caller_id
    AND d.user_id = caller_id
    AND d.processing_status = 'ready'
    AND dc.embedding IS NOT NULL
    AND (
      filter_document_ids IS NULL
      OR cardinality(filter_document_ids) = 0
      OR dc.document_id = ANY(filter_document_ids)
    )
    AND (1 - (dc.embedding <=> query_embedding)) >= safe_threshold
  ORDER BY dc.embedding <=> query_embedding ASC
  LIMIT safe_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.match_document_chunks(VECTOR(1536), DOUBLE PRECISION, INTEGER, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_document_chunks(VECTOR(1536), DOUBLE PRECISION, INTEGER, UUID[]) TO authenticated;
