-- FIX STORAGE POLICIES AND SUPPORT DOCTOR AUTH
-- Path: f:/healthhub-crm/supabase/migrations/20240330_fix_storage_and_registration.sql

-- 1. Ensure the 'medical-docs' bucket exists and is PUBLIC
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'medical-docs', 
  'medical-docs', 
  true, 
  5242880, -- 5MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 2. Add Storage Policies for public uploads during registration
-- Clear existing policies if they conflict (optional, but safer)
DROP POLICY IF EXISTS "Public Access" ON storage.objects;
DROP POLICY IF EXISTS "Anonymous Upload" ON storage.objects;

-- Policy to allow ANYONE to see files in medical-docs
CREATE POLICY "Public Access" 
ON storage.objects FOR SELECT 
USING (bucket_id = 'medical-docs');

-- Policy to allow ANYONE (including anonymous) to upload to medical-docs (required for registration)
CREATE POLICY "Anonymous Upload" 
ON storage.objects FOR INSERT 
WITH CHECK (bucket_id = 'medical-docs');

-- 3. Enhance Doctors table with user_id and email
-- Add user_id column if it doesn't exist
ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
-- Add email column if it doesn't exist (useful for notifications)
ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS email TEXT;

-- 4. Enhance Hospitals table if needed (it already has contact_email, but ensure 'email' exists for consistency or use contact_email)
-- In our schema, we'll use 'contact_email' for hospitals as it's already there.

-- 5. Add unique constraint to doctors.user_id if one doctor per account
-- CREATE UNIQUE INDEX IF NOT EXISTS doctors_user_id_idx ON public.doctors(user_id);
