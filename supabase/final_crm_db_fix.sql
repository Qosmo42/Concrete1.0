-- ============================================================
-- FINAL CRM DATABASE ALIGNMENT FIX
-- Run this in the Supabase SQL Editor to resolve "Save Errors"
-- ============================================================

-- 1. FIX HOSPITALS TABLE
ALTER TABLE public.hospitals
  ADD COLUMN IF NOT EXISTS address         TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email   TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_phone   TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS facilities      TEXT[]         DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS image_url       TEXT           DEFAULT '';

-- 2. FIX DOCTORS TABLE
ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS email                TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone                TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS doctor_type          TEXT           DEFAULT 'Specialist',
  ADD COLUMN IF NOT EXISTS image_url           TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS languages           TEXT[]         DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS bio                 TEXT           DEFAULT '',
  ADD COLUMN IF NOT EXISTS experience_years    INTEGER        DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consultation_fee    INTEGER        DEFAULT 0,
  ADD COLUMN IF NOT EXISTS available_for_online BOOLEAN        DEFAULT TRUE;

-- 3. REFRESH SCHEMA CACHE (Optional but recommended)
NOTIFY pgrst, 'reload schema';
