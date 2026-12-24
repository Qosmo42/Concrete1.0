-- Migration: Add availability column to doctors table
ALTER TABLE public.doctors
ADD COLUMN availability jsonb DEFAULT '{}'::jsonb;

-- Notify PostgREST to reload the schema cache so the frontend can immediately start saving the availability column
NOTIFY pgrst, 'reload schema';
