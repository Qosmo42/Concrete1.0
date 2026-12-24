CREATE OR REPLACE FUNCTION public.morning_refresh(p_owner uuid,p_day date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; stations uuid[]; drive uuid[]:='{}'; budget numeric; used numeric:=0; candidate record;
BEGIN
PERFORM pg_advisory_xact_lock(hashtextextended('morning:'||p_owner::text||':'||p_day::text,0));
IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') THEN RETURN; END IF;
SELECT 1200*playback_speed,station_ids INTO budget,stations FROM public.morning_programs WHERE user_id=p_owner AND day=p_day;
IF budget IS NULL THEN RETURN; END IF;
SELECT coalesce(array_agg(DISTINCT episode_id),'{}') INTO ids FROM public.morning_source_jobs WHERE user_id=p_owner AND day=p_day AND state='done' AND episode_id IS NOT NULL;
FOR candidate IN SELECT id,duration_seconds FROM public.episodes WHERE user_id=p_owner AND NOT is_sample AND duration_seconds>0 AND (audio_path IS NOT NULL OR audio_url ~ '^https://') AND (publisher IS NULL OR inbox_state='queued') AND coalesce(source_guid,'') NOT LIKE 'radio-drive:%' AND title !~ '^[0-9]+-Minute Drive' ORDER BY CASE WHEN id=ANY(ids) THEN 0 WHEN id=ANY(stations) THEN 1 ELSE 2 END,array_position(stations,id),created_at DESC,id LIMIT 200 LOOP
IF used+candidate.duration_seconds<=budget THEN drive:=array_append(drive,candidate.id);used:=used+candidate.duration_seconds; END IF;
END LOOP;
UPDATE public.morning_programs SET daily_ids=ids,drive_ids=drive,drive_seconds=ceil(used/playback_speed),updated_at=now() WHERE user_id=p_owner AND day=p_day;
END $$;
REVOKE ALL ON FUNCTION public.morning_refresh(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.morning_refresh(uuid,date) TO service_role;