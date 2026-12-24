-- ============================================================
-- CRM Hospital Table Schema Update
-- Run this in the Supabase SQL Editor
-- ============================================================

-- Add missing columns to hospitals table
ALTER TABLE public.hospitals
  ADD COLUMN IF NOT EXISTS rating       NUMERIC(3,1)   DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS bed_count    INTEGER        DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS type         TEXT           DEFAULT 'Hospital',
  ADD COLUMN IF NOT EXISTS country      TEXT           DEFAULT NULL;

-- Add a comment to clarify the type values
COMMENT ON COLUMN public.hospitals.type IS 'Facility type: Hospital, Clinic, Laboratory, Pharmacy, Other';

-- Verify the new columns exist
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name   = 'hospitals'
ORDER BY ordinal_position;
