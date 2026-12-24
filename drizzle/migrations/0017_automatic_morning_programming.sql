CREATE TABLE public.morning_programs (
 user_id uuid NOT NULL, day date NOT NULL, playback_speed numeric NOT NULL DEFAULT 1 CHECK(playback_speed BETWEEN 0.5 AND 3),
 daily_ids uuid[] NOT NULL DEFAULT '{}', drive_ids uuid[] NOT NULL DEFAULT '{}', drive_seconds integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,day)
);
GRANT SELECT ON public.morning_programs TO authenticated;
GRANT ALL ON public.morning_programs TO service_role;
ALTER TABLE public.morning_programs ENABLE ROW LEVEL SECURITY;
CREATE POLICY morning_program_owner_read ON public.morning_programs FOR SELECT TO authenticated USING(user_id=(select auth.uid()) AND (select public.is_radio_owner()));
CREATE TABLE public.morning_source_jobs (
 user_id uuid NOT NULL, day date NOT NULL, source text NOT NULL CHECK(source IN ('calendar','weather','technology')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','working','done','failed')), attempts integer NOT NULL DEFAULT 0,
 lease uuid, lease_until timestamptz, episode_id uuid, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,day,source), FOREIGN KEY(user_id,day) REFERENCES public.morning_programs(user_id,day) ON DELETE CASCADE
);
GRANT SELECT ON public.morning_source_jobs TO authenticated;
GRANT ALL ON public.morning_source_jobs TO service_role;
ALTER TABLE public.morning_source_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY morning_source_owner_read ON public.morning_source_jobs FOR SELECT TO authenticated USING(user_id=(select auth.uid()) AND (select public.is_radio_owner()));
CREATE INDEX morning_source_episode ON public.morning_source_jobs(episode_id);
CREATE FUNCTION public.morning_claim(p_owner uuid,p_day date,p_source text,p_lease uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') OR p_day<>(now() AT TIME ZONE 'America/New_York')::date THEN RAISE EXCEPTION 'Invalid morning owner/day'; END IF;
 INSERT INTO public.morning_programs(user_id,day,playback_speed) SELECT p_owner,p_day,least(3,greatest(0.5,playback_speed)) FROM public.profiles WHERE id=p_owner ON CONFLICT DO NOTHING;
 INSERT INTO public.morning_source_jobs(user_id,day,source) VALUES(p_owner,p_day,p_source) ON CONFLICT DO NOTHING;
 UPDATE public.morning_source_jobs SET state='working',attempts=attempts+1,lease=p_lease,lease_until=now()+interval '2 minutes',updated_at=now()
 WHERE user_id=p_owner AND day=p_day AND source=p_source AND state<>'done' AND attempts<3 AND (state<>'working' OR lease_until<now());
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.morning_claim(uuid,date,text,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.morning_claim(uuid,date,text,uuid) TO service_role;
CREATE FUNCTION public.morning_refresh(p_owner uuid,p_day date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; drive uuid[]:='{}'; budget numeric; used numeric:=0; candidate record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('morning:'||p_owner::text||':'||p_day::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') THEN RETURN; END IF;
 SELECT 1200*playback_speed INTO budget FROM public.morning_programs WHERE user_id=p_owner AND day=p_day;
 IF budget IS NULL THEN RETURN; END IF;
 SELECT coalesce(array_agg(episode_id ORDER BY CASE source WHEN 'calendar' THEN 0 WHEN 'weather' THEN 1 ELSE 2 END),'{}') INTO ids FROM public.morning_source_jobs WHERE user_id=p_owner AND day=p_day AND state='done' AND episode_id IS NOT NULL;
 FOR candidate IN SELECT id,duration_seconds FROM public.episodes WHERE user_id=p_owner AND NOT is_sample AND duration_seconds>0 AND (audio_path IS NOT NULL OR audio_url ~ '^https://') AND (publisher IS NULL OR inbox_state='queued')
 ORDER BY CASE WHEN id=ANY(ids) THEN 0 ELSE 1 END, array_position(ids,id), created_at DESC,id LIMIT 200 LOOP
  IF used+candidate.duration_seconds<=budget THEN drive:=array_append(drive,candidate.id);used:=used+candidate.duration_seconds; END IF;
 END LOOP;
 UPDATE public.morning_programs SET daily_ids=ids,drive_ids=drive,drive_seconds=ceil(used/playback_speed),updated_at=now() WHERE user_id=p_owner AND day=p_day;
END $$;
REVOKE ALL ON FUNCTION public.morning_refresh(uuid,date) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.morning_refresh(uuid,date) TO service_role;
CREATE FUNCTION public.morning_finish(p_owner uuid,p_day date,p_source text,p_lease uuid,p_episode uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_episode IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_episode AND user_id=p_owner AND NOT is_sample) THEN RAISE EXCEPTION 'Invalid morning episode'; END IF;
 UPDATE public.morning_source_jobs SET state=CASE WHEN p_episode IS NULL THEN 'failed' ELSE 'done' END,episode_id=p_episode,lease=NULL,lease_until=NULL,updated_at=now() WHERE user_id=p_owner AND day=p_day AND source=p_source AND state='working' AND lease=p_lease;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM public.morning_refresh(p_owner,p_day);RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.morning_finish(uuid,date,text,uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.morning_finish(uuid,date,text,uuid,uuid) TO service_role;
CREATE FUNCTION public.morning_audio_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.morning_refresh(NEW.user_id,(now() AT TIME ZONE 'America/New_York')::date);RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.morning_audio_changed() FROM public,anon,authenticated;
CREATE TRIGGER morning_ready_audio AFTER UPDATE OF duration_seconds,audio_path,audio_url,inbox_state ON public.episodes FOR EACH ROW WHEN(OLD.duration_seconds IS DISTINCT FROM NEW.duration_seconds OR OLD.audio_path IS DISTINCT FROM NEW.audio_path OR OLD.audio_url IS DISTINCT FROM NEW.audio_url OR OLD.inbox_state IS DISTINCT FROM NEW.inbox_state) EXECUTE FUNCTION public.morning_audio_changed();