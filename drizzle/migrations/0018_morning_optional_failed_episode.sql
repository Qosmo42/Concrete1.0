CREATE OR REPLACE FUNCTION public.morning_finish(p_owner uuid,p_day date,p_source text,p_lease uuid,p_episode uuid DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_episode IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_episode AND user_id=p_owner AND NOT is_sample) THEN RAISE EXCEPTION 'Invalid morning episode'; END IF;
 UPDATE public.morning_source_jobs SET state=CASE WHEN p_episode IS NULL THEN 'failed' ELSE 'done' END,episode_id=p_episode,lease=NULL,lease_until=NULL,updated_at=now() WHERE user_id=p_owner AND day=p_day AND source=p_source AND state='working' AND lease=p_lease;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM public.morning_refresh(p_owner,p_day);RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.morning_finish(uuid,date,text,uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.morning_finish(uuid,date,text,uuid,uuid) TO service_role;