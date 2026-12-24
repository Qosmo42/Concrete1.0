REVOKE ALL ON public.morning_programs,public.morning_source_jobs FROM anon;
REVOKE ALL ON public.morning_programs,public.morning_source_jobs FROM authenticated;
GRANT SELECT ON public.morning_programs,public.morning_source_jobs TO authenticated;
GRANT ALL ON public.morning_programs,public.morning_source_jobs TO service_role;