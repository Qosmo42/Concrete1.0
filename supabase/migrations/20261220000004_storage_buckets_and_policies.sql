-- 20261220000004_storage_buckets_and_policies.sql
-- Configure Supabase Storage Buckets & RLS Policies

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'learning-materials',
    'learning-materials',
    FALSE,
    26214400, -- 25 MB
    ARRAY[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'question-attachments',
    'question-attachments',
    FALSE,
    10485760, -- 10 MB
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
  ),
  (
    'assessment-attachments',
    'assessment-attachments',
    FALSE,
    26214400, -- 25 MB
    ARRAY[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'student-submissions',
    'student-submissions',
    FALSE,
    26214400, -- 25 MB
    ARRAY[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg'
    ]
  )
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS Policies on storage.objects

-- 1. learning-materials
CREATE POLICY "Admins and Content Managers upload/manage learning-materials"
ON storage.objects FOR ALL TO authenticated
USING (
  bucket_id = 'learning-materials'
  AND public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER'])
)
WITH CHECK (
  bucket_id = 'learning-materials'
  AND public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER'])
);

CREATE POLICY "Enrolled students read published learning-materials"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'learning-materials'
  AND EXISTS (
    SELECT 1 FROM public.learning_materials lm
    WHERE lm.storage_path = storage.objects.name
      AND lm.is_active = TRUE
      AND lm.is_published = TRUE
      AND lm.deleted_at IS NULL
      AND public.is_enrolled(auth.uid(), lm.course_id)
  )
);

-- 2. question-attachments
CREATE POLICY "Staff manage question-attachments"
ON storage.objects FOR ALL TO authenticated
USING (
  bucket_id = 'question-attachments'
  AND public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR'])
)
WITH CHECK (
  bucket_id = 'question-attachments'
  AND public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER'])
);

-- 3. assessment-attachments
CREATE POLICY "Assessment staff manage assessment-attachments"
ON storage.objects FOR ALL TO authenticated
USING (
  bucket_id = 'assessment-attachments'
  AND public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR'])
)
WITH CHECK (
  bucket_id = 'assessment-attachments'
  AND public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER'])
);

-- 4. student-submissions (path convention: <student_uuid>/<attempt_id>/<filename>)
CREATE POLICY "Students upload and read own submissions; evaluators & admins read all"
ON storage.objects FOR ALL TO authenticated
USING (
  bucket_id = 'student-submissions'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','EVALUATOR'])
  )
)
WITH CHECK (
  bucket_id = 'student-submissions'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
