REVOKE ALL ON public.radio_content_feedback,public.radio_preparation_preferences,public.radio_generation_runs FROM anon;
REVOKE ALL ON public.radio_generation_runs FROM authenticated;
GRANT SELECT ON public.radio_generation_runs TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.radio_content_feedback,public.radio_preparation_preferences TO authenticated;
GRANT ALL ON public.radio_content_feedback,public.radio_preparation_preferences,public.radio_generation_runs TO service_role;