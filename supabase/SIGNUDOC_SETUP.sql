-- ============================================================================
-- SIGNUDOC SETUP: paste this whole file into Supabase Dashboard > SQL Editor > New query > Run.
-- Safe to run more than once. Creates the SignuDoc tables, security rules, audit trail,
-- permission function and the PRIVATE storage bucket 'signudoc'. (Same content as
-- supabase/migrations/20261201000000_signudoc.sql, kept as a convenient single file.)
-- ============================================================================

-- =====================================================================
-- SignuDoc: reusable e-signature module (MOUs, vendor / employment /
-- business agreements, ...).
--
-- Design rules
--   * Staff access is gated by signudoc_has_permission(): 'signudoc.write'
--     (create/own documents) and 'signudoc.manage' (see all documents).
--     super_admin and admin hold every permission; bdm holds read/write; any other role
--     needs 'signudoc.write' (or 'finance.write') ticked in crm_roles.permissions.
--     It does NOT rely on 'crm.read', which every CRM role holds.
--   * Patients are authenticated users in this same Supabase project, so
--     every policy is permission based, never just "TO authenticated".
--   * Signers never touch these tables directly. The public signing flow
--     goes through the signudoc-sign / signudoc-verify Edge Functions
--     (service role), which validate a hashed one-time token.
--   * Token / OTP hashes are not selectable by clients (column grants).
--   * Clients can only edit documents while status = 'draft'. Every
--     status change after that is made server-side.
--   * The audit trail is append-only and hash chained inside the DB.
--
-- Standalone: it does not require any other CRM migration. Permissions are read from the
-- live CRM role system (crm_user_role_assignments -> crm_roles) and, when present, the
-- legacy crm_has_permission() function. Safe to run more than once.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ---------------------------------------------------------------------
-- Permission check used by every policy and by the Edge Functions.
--   1. Live CRM role system: crm_user_role_assignments -> crm_roles
--        - role_key super_admin / admin           -> every SignuDoc permission
--        - role_key bdm                           -> signudoc.read / signudoc.write
--        - crm_roles.permissions['*'] or ['<perm>'] ticked
--        - 'finance.write' implies signudoc.write, 'finance.read' implies signudoc.read
--          (SignuDoc sits behind the same sidebar gate as Agreements)
--   2. Legacy public.crm_has_permission(uuid, text), when that function exists.
-- A caller may only ask about themselves (service role has no auth.uid()).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.signudoc_has_permission(_uid UUID, _perm TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ok BOOLEAN := FALSE;
  legacy BOOLEAN;
BEGIN
  IF _uid IS NULL THEN RETURN FALSE; END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> _uid THEN RETURN FALSE; END IF;

  IF to_regclass('public.crm_user_role_assignments') IS NOT NULL AND to_regclass('public.crm_roles') IS NOT NULL THEN
    BEGIN
      EXECUTE $q$
        SELECT EXISTS (
          SELECT 1
          FROM public.crm_user_role_assignments a
          JOIN public.crm_roles r ON r.id = a.role_id
          WHERE a.user_id = $1
            AND (
              r.role_key IN ('super_admin', 'admin')
              OR (r.role_key = 'bdm' AND $2 IN ('signudoc.read', 'signudoc.write'))
              OR COALESCE(r.permissions ->> '*', 'false') = 'true'
              OR COALESCE(r.permissions ->> $2, 'false') = 'true'
              OR ($2 = 'signudoc.write' AND COALESCE(r.permissions ->> 'finance.write', 'false') = 'true')
              OR ($2 = 'signudoc.read'  AND COALESCE(r.permissions ->> 'finance.read',  'false') = 'true')
            )
        )
      $q$ INTO ok USING _uid, _perm;
    EXCEPTION WHEN OTHERS THEN
      ok := FALSE;
    END;
  END IF;

  IF NOT COALESCE(ok, FALSE) AND to_regprocedure('public.crm_has_permission(uuid,text)') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT public.crm_has_permission($1, $2)' INTO legacy USING _uid, _perm;
      ok := COALESCE(legacy, FALSE);
    EXCEPTION WHEN OTHERS THEN
      ok := FALSE;
    END;
  END IF;

  RETURN COALESCE(ok, FALSE);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.signudoc_has_permission(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signudoc_has_permission(UUID, TEXT) TO authenticated, service_role;

-- Optional: also record read/write for the legacy BDM permission table, if it exists.
DO $$
BEGIN
  IF to_regclass('public.crm_role_permissions') IS NOT NULL THEN
    BEGIN
      UPDATE public.crm_role_permissions
      SET permissions = permissions || '{"signudoc.read": true, "signudoc.write": true}'::jsonb
      WHERE role::text = 'bdm';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.signudoc_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  doc_type TEXT NOT NULL DEFAULT 'mou'
    CHECK (doc_type IN ('mou', 'vendor_contract', 'employment', 'business_agreement', 'other')),
  description TEXT,
  message TEXT,                                   -- note shown in the invitation email
  source TEXT NOT NULL DEFAULT 'upload' CHECK (source IN ('upload', 'editor')),
  content_text TEXT,                              -- editor source, kept so drafts stay editable
  signing_mode TEXT NOT NULL DEFAULT 'sequential' CHECK (signing_mode IN ('sequential', 'parallel')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'in_progress', 'completed', 'declined', 'cancelled', 'expired')),
  original_path TEXT,
  original_sha256 TEXT,
  final_path TEXT,
  final_sha256 TEXT,
  page_count INTEGER,
  verification_code TEXT NOT NULL UNIQUE
    DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  reference_type TEXT,                            -- e.g. 'medical_lead' (module is generic)
  reference_id TEXT,
  expires_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_signudoc_documents_created_by ON public.signudoc_documents(created_by);
CREATE INDEX IF NOT EXISTS idx_signudoc_documents_status ON public.signudoc_documents(status);
CREATE INDEX IF NOT EXISTS idx_signudoc_documents_reference ON public.signudoc_documents(reference_type, reference_id);

-- ---------------------------------------------------------------------
-- Signers (kind = 'cc' only receives the final signed copy)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.signudoc_signers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.signudoc_documents(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email TEXT NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_label TEXT,                                -- e.g. 'Partner Hospital', 'Authorised Signatory'
  kind TEXT NOT NULL DEFAULT 'signer' CHECK (kind IN ('signer', 'cc')),
  sign_order INTEGER NOT NULL DEFAULT 1 CHECK (sign_order >= 1),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'notified', 'viewed', 'signed', 'declined')),
  token_hash TEXT,                                -- sha256 of the emailed token (never the token)
  token_issued_at TIMESTAMPTZ,
  otp_hash TEXT,
  otp_expires_at TIMESTAMPTZ,
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  otp_last_sent_at TIMESTAMPTZ,
  otp_verified_at TIMESTAMPTZ,
  viewed_at TIMESTAMPTZ,
  signed_at TIMESTAMPTZ,
  signature_type TEXT CHECK (signature_type IN ('typed', 'drawn', 'uploaded')),
  signature_path TEXT,
  signature_sha256 TEXT,
  signed_ip TEXT,
  signed_user_agent TEXT,
  decline_reason TEXT,
  last_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, email)
);
CREATE INDEX IF NOT EXISTS idx_signudoc_signers_document ON public.signudoc_signers(document_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_signudoc_signers_token ON public.signudoc_signers(token_hash) WHERE token_hash IS NOT NULL;

-- ---------------------------------------------------------------------
-- Signature / date / text fields placed on the PDF (coordinates are
-- fractions 0..1 of the page, origin top-left, so they survive zooming)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.signudoc_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.signudoc_documents(id) ON DELETE CASCADE,
  signer_id UUID NOT NULL REFERENCES public.signudoc_signers(id) ON DELETE CASCADE,
  field_type TEXT NOT NULL DEFAULT 'signature' CHECK (field_type IN ('signature', 'date', 'name', 'text')),
  page INTEGER NOT NULL CHECK (page >= 1),
  x NUMERIC NOT NULL CHECK (x >= 0 AND x <= 1),
  y NUMERIC NOT NULL CHECK (y >= 0 AND y <= 1),
  width NUMERIC NOT NULL CHECK (width > 0 AND width <= 1),
  height NUMERIC NOT NULL CHECK (height > 0 AND height <= 1),
  required BOOLEAN NOT NULL DEFAULT TRUE,
  label TEXT,
  value TEXT,
  filled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_signudoc_fields_document ON public.signudoc_fields(document_id);
CREATE INDEX IF NOT EXISTS idx_signudoc_fields_signer ON public.signudoc_fields(signer_id);

-- ---------------------------------------------------------------------
-- Audit trail: append-only, hash chained per document
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.signudoc_audit_events (
  id BIGSERIAL PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES public.signudoc_documents(id) ON DELETE RESTRICT,
  seq INTEGER,
  signer_id UUID,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'signer', 'system')),
  actor_label TEXT,
  ip TEXT,
  user_agent TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash TEXT,
  event_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_signudoc_audit_document ON public.signudoc_audit_events(document_id, seq);

-- Canonical text that is hashed for one audit row.
CREATE OR REPLACE FUNCTION public.signudoc_event_material(e public.signudoc_audit_events)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT concat_ws('|',
    e.prev_hash,
    e.document_id::text,
    e.seq::text,
    COALESCE(e.signer_id::text, ''),
    e.event_type,
    e.actor_type,
    COALESCE(e.actor_label, ''),
    COALESCE(e.ip, ''),
    COALESCE(e.user_agent, ''),
    COALESCE(e.details::text, '{}'),
    to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  );
$$;

CREATE OR REPLACE FUNCTION public.signudoc_audit_chain()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  last_row public.signudoc_audit_events%ROWTYPE;
BEGIN
  -- Serialise writers per document so the chain has one order.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.document_id::text, 0));
  SELECT * INTO last_row FROM public.signudoc_audit_events
   WHERE document_id = NEW.document_id ORDER BY seq DESC LIMIT 1;
  NEW.seq := COALESCE(last_row.seq, 0) + 1;
  NEW.prev_hash := COALESCE(last_row.event_hash, repeat('0', 64));
  NEW.created_at := clock_timestamp();
  NEW.event_hash := encode(extensions.digest(convert_to(public.signudoc_event_material(NEW), 'UTF8'), 'sha256'), 'hex');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_signudoc_audit_chain ON public.signudoc_audit_events;
CREATE TRIGGER trg_signudoc_audit_chain
  BEFORE INSERT ON public.signudoc_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.signudoc_audit_chain();

CREATE OR REPLACE FUNCTION public.signudoc_audit_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'signudoc_audit_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_signudoc_audit_immutable ON public.signudoc_audit_events;
CREATE TRIGGER trg_signudoc_audit_immutable
  BEFORE UPDATE OR DELETE ON public.signudoc_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.signudoc_audit_immutable();

-- Recomputes the chain. valid = false and broken_at = first bad seq if
-- any row was altered, removed or re-ordered.
CREATE OR REPLACE FUNCTION public.signudoc_verify_chain(_doc UUID)
RETURNS TABLE (valid BOOLEAN, events INTEGER, broken_at INTEGER)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  r public.signudoc_audit_events%ROWTYPE;
  expected_prev TEXT := repeat('0', 64);
  expected_seq INTEGER := 1;
  n INTEGER := 0;
BEGIN
  FOR r IN SELECT * FROM public.signudoc_audit_events WHERE document_id = _doc ORDER BY seq LOOP
    n := n + 1;
    IF r.seq IS DISTINCT FROM expected_seq
       OR r.prev_hash IS DISTINCT FROM expected_prev
       OR r.event_hash IS DISTINCT FROM encode(extensions.digest(convert_to(public.signudoc_event_material(r), 'UTF8'), 'sha256'), 'hex') THEN
      RETURN QUERY SELECT FALSE, n, r.seq;
      RETURN;
    END IF;
    expected_prev := r.event_hash;
    expected_seq := expected_seq + 1;
  END LOOP;
  RETURN QUERY SELECT TRUE, n, NULL::INTEGER;
END;
$$;

-- ---------------------------------------------------------------------
-- Helper functions used by the policies
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.signudoc_can_access(_doc UUID, _uid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.signudoc_documents d
    WHERE d.id = _doc
      AND (
        public.signudoc_has_permission(_uid, 'signudoc.manage')
        OR (d.created_by = _uid AND public.signudoc_has_permission(_uid, 'signudoc.write'))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.signudoc_is_draft(_doc UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.signudoc_documents WHERE id = _doc AND status = 'draft');
$$;

-- Clients may not rewrite protected columns of a document. Server code
-- (service_role) and the SQL editor (postgres) are not restricted.
CREATE OR REPLACE FUNCTION public.signudoc_guard_document_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.verification_code IS DISTINCT FROM OLD.verification_code
       OR NEW.original_sha256 IS DISTINCT FROM OLD.original_sha256
       OR NEW.final_path IS DISTINCT FROM OLD.final_path
       OR NEW.final_sha256 IS DISTINCT FROM OLD.final_sha256
       OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      RAISE EXCEPTION 'Protected SignuDoc columns can only be changed by the server';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_signudoc_guard_document_update ON public.signudoc_documents;
CREATE TRIGGER trg_signudoc_guard_document_update
  BEFORE UPDATE ON public.signudoc_documents
  FOR EACH ROW EXECUTE FUNCTION public.signudoc_guard_document_update();

-- ---------------------------------------------------------------------
-- Expiry sweep (called by the signudoc-admin function; can also be
-- scheduled with pg_cron).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.signudoc_expire_due()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d RECORD;
  n INTEGER := 0;
BEGIN
  FOR d IN
    UPDATE public.signudoc_documents
       SET status = 'expired'
     WHERE status IN ('sent', 'in_progress')
       AND expires_at IS NOT NULL AND expires_at < now()
    RETURNING id
  LOOP
    INSERT INTO public.signudoc_audit_events (document_id, event_type, actor_type, actor_label, details)
    VALUES (d.id, 'document_expired', 'system', 'SignuDoc', '{}'::jsonb);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
ALTER TABLE public.signudoc_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signudoc_signers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signudoc_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signudoc_audit_events ENABLE ROW LEVEL SECURITY;

-- documents
DROP POLICY IF EXISTS "signudoc docs select" ON public.signudoc_documents;
CREATE POLICY "signudoc docs select" ON public.signudoc_documents FOR SELECT TO authenticated
  USING (public.signudoc_can_access(id, auth.uid()));

DROP POLICY IF EXISTS "signudoc docs insert" ON public.signudoc_documents;
CREATE POLICY "signudoc docs insert" ON public.signudoc_documents FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND status = 'draft'
    AND public.signudoc_has_permission(auth.uid(), 'signudoc.write')
  );

DROP POLICY IF EXISTS "signudoc docs update draft" ON public.signudoc_documents;
CREATE POLICY "signudoc docs update draft" ON public.signudoc_documents FOR UPDATE TO authenticated
  USING (public.signudoc_can_access(id, auth.uid()) AND status = 'draft')
  WITH CHECK (status = 'draft');

DROP POLICY IF EXISTS "signudoc docs delete draft" ON public.signudoc_documents;
CREATE POLICY "signudoc docs delete draft" ON public.signudoc_documents FOR DELETE TO authenticated
  USING (public.signudoc_can_access(id, auth.uid()) AND status = 'draft');

-- signers
DROP POLICY IF EXISTS "signudoc signers select" ON public.signudoc_signers;
CREATE POLICY "signudoc signers select" ON public.signudoc_signers FOR SELECT TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()));

DROP POLICY IF EXISTS "signudoc signers write draft" ON public.signudoc_signers;
CREATE POLICY "signudoc signers write draft" ON public.signudoc_signers FOR INSERT TO authenticated
  WITH CHECK (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id));

DROP POLICY IF EXISTS "signudoc signers update draft" ON public.signudoc_signers;
CREATE POLICY "signudoc signers update draft" ON public.signudoc_signers FOR UPDATE TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id))
  WITH CHECK (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id));

DROP POLICY IF EXISTS "signudoc signers delete draft" ON public.signudoc_signers;
CREATE POLICY "signudoc signers delete draft" ON public.signudoc_signers FOR DELETE TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id));

-- fields
DROP POLICY IF EXISTS "signudoc fields select" ON public.signudoc_fields;
CREATE POLICY "signudoc fields select" ON public.signudoc_fields FOR SELECT TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()));

DROP POLICY IF EXISTS "signudoc fields insert draft" ON public.signudoc_fields;
CREATE POLICY "signudoc fields insert draft" ON public.signudoc_fields FOR INSERT TO authenticated
  WITH CHECK (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id));

DROP POLICY IF EXISTS "signudoc fields update draft" ON public.signudoc_fields;
CREATE POLICY "signudoc fields update draft" ON public.signudoc_fields FOR UPDATE TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id))
  WITH CHECK (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id));

DROP POLICY IF EXISTS "signudoc fields delete draft" ON public.signudoc_fields;
CREATE POLICY "signudoc fields delete draft" ON public.signudoc_fields FOR DELETE TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()) AND public.signudoc_is_draft(document_id));

-- audit: read only for people who can access the document; no client writes
DROP POLICY IF EXISTS "signudoc audit select" ON public.signudoc_audit_events;
CREATE POLICY "signudoc audit select" ON public.signudoc_audit_events FOR SELECT TO authenticated
  USING (public.signudoc_can_access(document_id, auth.uid()));

-- ---------------------------------------------------------------------
-- Privileges (column level, so hashes / OTP state are never exposed)
-- ---------------------------------------------------------------------
REVOKE ALL ON public.signudoc_documents, public.signudoc_signers, public.signudoc_fields, public.signudoc_audit_events
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.signudoc_audit_events_id_seq FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.signudoc_documents TO authenticated;
GRANT INSERT (id, title, doc_type, description, message, source, content_text, signing_mode, original_path,
              page_count, reference_type, reference_id, expires_at, created_by, status)
  ON public.signudoc_documents TO authenticated;
GRANT UPDATE (title, doc_type, description, message, source, content_text, signing_mode, original_path,
              page_count, reference_type, reference_id, expires_at)
  ON public.signudoc_documents TO authenticated;
GRANT DELETE ON public.signudoc_documents TO authenticated;

GRANT SELECT (id, document_id, name, email, role_label, kind, sign_order, status, viewed_at, signed_at,
              signature_type, decline_reason, last_notified_at, created_at)
  ON public.signudoc_signers TO authenticated;
GRANT INSERT (id, document_id, name, email, role_label, kind, sign_order) ON public.signudoc_signers TO authenticated;
GRANT UPDATE (name, email, role_label, kind, sign_order) ON public.signudoc_signers TO authenticated;
GRANT DELETE ON public.signudoc_signers TO authenticated;

GRANT SELECT ON public.signudoc_fields TO authenticated;
GRANT INSERT (id, document_id, signer_id, field_type, page, x, y, width, height, required, label)
  ON public.signudoc_fields TO authenticated;
GRANT UPDATE (signer_id, field_type, page, x, y, width, height, required, label)
  ON public.signudoc_fields TO authenticated;
GRANT DELETE ON public.signudoc_fields TO authenticated;

GRANT SELECT (id, document_id, seq, signer_id, event_type, actor_type, actor_label, ip, details,
              prev_hash, event_hash, created_at)
  ON public.signudoc_audit_events TO authenticated;

REVOKE EXECUTE ON FUNCTION public.signudoc_verify_chain(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.signudoc_expire_due() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.signudoc_can_access(UUID, UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.signudoc_is_draft(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signudoc_verify_chain(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.signudoc_expire_due() TO service_role;
GRANT EXECUTE ON FUNCTION public.signudoc_can_access(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.signudoc_is_draft(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- Private storage bucket. Layout:
--   originals/<uploader uid>/<uuid>.pdf   uploaded by staff (client)
--   signatures/<doc>/<signer>.png          written by Edge Functions
--   final/<doc>/signed.pdf                 written by Edge Functions
-- There is NO select/update/delete policy for clients: downloads use
-- short-lived signed URLs minted by the signudoc-admin function after
-- an access check.
-- ---------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('signudoc', 'signudoc', FALSE, 26214400, ARRAY['application/pdf', 'image/png'])
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = 26214400,
    allowed_mime_types = ARRAY['application/pdf', 'image/png'];

DROP POLICY IF EXISTS "signudoc staff upload originals" ON storage.objects;
CREATE POLICY "signudoc staff upload originals" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'signudoc'
    AND (storage.foldername(name))[1] = 'originals'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND public.signudoc_has_permission(auth.uid(), 'signudoc.write')
  );

COMMENT ON TABLE public.signudoc_documents IS 'SignuDoc e-signature documents (generic: MOUs, contracts, agreements).';
COMMENT ON TABLE public.signudoc_audit_events IS 'Append-only, hash-chained audit trail for SignuDoc.';

-- Make PostgREST pick up the new tables/functions immediately.
NOTIFY pgrst, 'reload schema';
