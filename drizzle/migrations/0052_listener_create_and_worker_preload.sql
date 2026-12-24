CREATE OR REPLACE FUNCTION public.worker_finalize_script_internal(u uuid, p_title text, p_script text, p_station text, p_privacy text, p_request uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE eid uuid; e public.episodes;
BEGIN
IF u IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF length(trim(p_title)) NOT BETWEEN 1 AND 120 OR length(trim(p_script)) NOT BETWEEN 20 AND 50000 THEN RAISE EXCEPTION 'Invalid script'; END IF;
IF p_request IS NULL THEN
 eid := gen_random_uuid();
ELSE
 -- Owner/request-stable ID: a retry finds the first attempt's episode instead of creating another.
 eid := md5('create-episode:'||u::text||':'||p_request::text)::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended('create-episode:'||eid::text,0));
 SELECT * INTO e FROM public.episodes WHERE id=eid;
 IF FOUND THEN
  IF e.user_id<>u OR e.title<>trim(p_title) OR e.transcript<>p_script OR e.station_id<>p_station OR e.privacy<>p_privacy THEN
   RAISE EXCEPTION 'Request already used' USING ERRCODE='RM409';
  END IF;
  RETURN eid;
 END IF;
END IF;
INSERT INTO public.episodes(id,user_id,station_id,title,description,transcript,privacy,script_final,audio_status) VALUES(eid,u,p_station,trim(p_title),'Your original episode, narrated by your home PC.',p_script,p_privacy,true,'waiting');
PERFORM public.worker_enqueue_internal(u,eid,'preload',false);
RETURN eid;
END $function$;

CREATE OR REPLACE FUNCTION public.worker_finalize_script(p_title text, p_script text, p_station text, p_privacy text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
IF NOT public.is_radio_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
RETURN public.worker_finalize_script_internal(auth.uid(),p_title,p_script,p_station,p_privacy,NULL);
END $function$;

CREATE OR REPLACE FUNCTION public.worker_preload_internal(u uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE eid text; cnt integer; current_id text; ids text[];
BEGIN
IF u IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
PERFORM public.worker_sweep(u);
SELECT worker_preload_count INTO cnt FROM public.profiles WHERE id=u;
SELECT queue_ids,episode_id INTO ids,current_id FROM public.listening_states WHERE user_id=u;
IF cnt>0 AND ids IS NOT NULL THEN
 FOR eid IN SELECT x FROM unnest(ids) WITH ORDINALITY AS q(x,n) WHERE n>coalesce(array_position(ids,current_id),0) ORDER BY n LIMIT cnt LOOP
  IF eid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND EXISTS(SELECT 1 FROM public.episodes WHERE id=eid::uuid AND user_id=u AND script_final AND NOT is_sample AND publisher IS NULL AND audio_path IS NULL AND audio_url IS NULL AND length(trim(transcript))>=20) THEN
   PERFORM public.worker_enqueue_internal(u,eid::uuid,'preload',false);
  END IF;
 END LOOP;
END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.worker_preload()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
IF NOT public.is_radio_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
PERFORM public.worker_preload_internal(auth.uid());
END $function$;

REVOKE ALL ON FUNCTION public.worker_finalize_script_internal(uuid,text,text,text,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.worker_preload_internal(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.worker_finalize_script_internal(uuid,text,text,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.worker_preload_internal(uuid) TO service_role;