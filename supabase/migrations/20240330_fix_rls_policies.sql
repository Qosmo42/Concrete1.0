-- FIX RLS POLICIES FOR PUBLIC REGISTRATIONS
-- Path: f:/healthhub-crm/supabase/migrations/20240330_fix_rls_policies.sql

-- Enable RLS (just in case it wasn't)
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hospitals ENABLE ROW LEVEL SECURITY;

-- Allow anyone to insert a new doctor registration
-- Security note: new registrations default to is_active = false
DROP POLICY IF EXISTS "Public can insert doctors" ON public.doctors;
CREATE POLICY "Public can insert doctors" 
ON public.doctors FOR INSERT 
WITH CHECK (true);

-- Allow anyone to insert a new hospital registration
DROP POLICY IF EXISTS "Public can insert hospitals" ON public.hospitals;
CREATE POLICY "Public can insert hospitals" 
ON public.hospitals FOR INSERT 
WITH CHECK (true);
