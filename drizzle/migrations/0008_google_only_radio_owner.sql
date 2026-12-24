CREATE OR REPLACE FUNCTION public.radio_google_identity_verified() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id=u.id WHERE u.id=auth.uid() AND lower(u.email)='mickmel@gmail.com' AND u.email_confirmed_at IS NOT NULL AND i.provider='google' AND lower(i.identity_data->>'email')='mickmel@gmail.com') AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a WHERE a->>'method'='oauth');
$$;
CREATE OR REPLACE FUNCTION public.is_radio_owner() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT public.radio_google_identity_verified() AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='source_owner'); $$;
CREATE OR REPLACE FUNCTION public.claim_radio_owner() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.radio_google_identity_verified() THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('radio-owner',0));
 IF EXISTS (SELECT 1 FROM public.user_roles WHERE role='source_owner' AND user_id<>auth.uid()) THEN RETURN false; END IF;
 INSERT INTO public.user_roles(user_id,role) VALUES(auth.uid(),'source_owner') ON CONFLICT(user_id,role) DO NOTHING;
 RETURN public.is_radio_owner();
END; $$;
REVOKE ALL ON FUNCTION public.radio_google_identity_verified(), public.is_radio_owner(), public.claim_radio_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.radio_google_identity_verified(), public.is_radio_owner(), public.claim_radio_owner() TO authenticated, service_role;
DO $$ DECLARE t text; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
 EXECUTE format('CREATE POLICY radio_owner_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select public.is_radio_owner())) WITH CHECK ((select public.is_radio_owner()))',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM anon',t);
 END LOOP;
END $$;
DO $$ DECLARE n text; d text; BEGIN
 FOREACH n IN ARRAY ARRAY['worker_token_manage','worker_enqueue','worker_preload'] LOOP
 SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='public' AND p.proname=n;
 d := replace(d,'IF auth.uid() IS NULL THEN','IF NOT public.is_radio_owner() THEN');
 d := replace(d,'IF u IS NULL THEN','IF NOT public.is_radio_owner() THEN');
 EXECUTE d;
 END LOOP;
END $$;