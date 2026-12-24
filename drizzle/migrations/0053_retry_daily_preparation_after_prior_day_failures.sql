CREATE OR REPLACE FUNCTION public.radio_generation_claim(p_id uuid, p_owner uuid, p_station text, p_day date, p_claim uuid, p_manual boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.radio_generation_runs;
BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (auth.uid() IS DISTINCT FROM p_owner OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') THEN RAISE EXCEPTION 'Unauthorized'; END IF;
-- A provider block stops repeated automatic calls for this edition day only.
-- Each following daily edition gets a fresh bounded attempt, without replaying old work.
IF NOT p_manual AND EXISTS(SELECT 1 FROM public.radio_generation_runs WHERE user_id=p_owner AND day=p_day AND state='blocked') THEN RETURN false; END IF;
INSERT INTO public.radio_generation_runs(id,user_id,station_id,day,state,claim) VALUES(p_id,p_owner,p_station,p_day,'generating',p_claim) ON CONFLICT DO NOTHING;
SELECT * INTO r FROM public.radio_generation_runs WHERE id=p_id FOR UPDATE;
IF r.user_id<>p_owner THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF r.claim=p_claim AND r.state='generating' THEN RETURN true; END IF;
IF r.state='generating' AND r.updated_at<now()-interval '30 minutes' THEN
  UPDATE public.radio_generation_runs SET state='uncertain',error_code='interrupted',updated_at=now() WHERE id=p_id;
  IF NOT p_manual THEN RETURN false; END IF;
  r.state := 'uncertain';
ELSIF r.state='generating' THEN RETURN false;
END IF;
IF (r.state='failed' AND r.attempts<3)
 OR (p_manual AND r.state='blocked')
 OR (p_manual AND r.state='uncertain' AND r.attempts<3
     AND r.updated_at<now()-interval '30 minutes'
     AND NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_id)) THEN
  UPDATE public.radio_generation_runs SET state='generating',claim=p_claim,attempts=attempts+1,error_code=NULL,updated_at=now() WHERE id=p_id;
  RETURN true;
END IF;
RETURN false;
END $function$;
REVOKE EXECUTE ON FUNCTION public.radio_generation_claim(uuid,uuid,text,date,uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.radio_generation_claim(uuid,uuid,text,date,uuid,boolean) TO authenticated, service_role;