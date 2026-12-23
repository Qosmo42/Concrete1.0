-- BrainVault Private Storage Bucket & Separate Storage RLS Policies
-- Storage path format: {user_id}/{document_id}/{original_filename.pdf}
-- Bucket is strictly private (public = false). Signed URLs are generated for authorized downloads/previews.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'brainvault-documents',
  'brainvault-documents',
  FALSE,
  15728640, -- 15 MB default; adjust here or in Supabase Dashboard if needed
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Helper note:
-- (storage.foldername(name))[1] extracts {user_id}
-- (storage.foldername(name))[2] extracts {document_id}

-- Allow authenticated users to upload ONLY into their own {user_id}/{document_id}/... path
DROP POLICY IF EXISTS bv_docs_insert_own ON storage.objects;
CREATE POLICY bv_docs_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'brainvault-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND array_length(storage.foldername(name), 1) >= 2
    AND lower(right(name, 4)) = '.pdf'
  );

-- Allow authenticated users to read ONLY their own PDFs backed by an owned document row
DROP POLICY IF EXISTS bv_docs_select_own ON storage.objects;
CREATE POLICY bv_docs_select_own
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'brainvault-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.storage_path = storage.objects.name
        AND d.user_id = auth.uid()
    )
  );

-- Allow authenticated users to replace/update ONLY their own owned PDFs
DROP POLICY IF EXISTS bv_docs_update_own ON storage.objects;
CREATE POLICY bv_docs_update_own
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'brainvault-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.storage_path = storage.objects.name
        AND d.user_id = auth.uid()
    )
  )
  WITH CHECK (
    bucket_id = 'brainvault-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND lower(right(name, 4)) = '.pdf'
  );

-- Allow authenticated users to delete ONLY their own PDFs (including failed uploads before row commit)
DROP POLICY IF EXISTS bv_docs_delete_own ON storage.objects;
CREATE POLICY bv_docs_delete_own
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'brainvault-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
