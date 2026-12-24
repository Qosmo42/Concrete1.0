CREATE FUNCTION public.drive_queue_prepend(p_owner uuid, p_ids text[]) RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE prior text[]; merged text[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') OR (coalesce(auth.role(),'')<>'service_role' AND (auth.uid() IS DISTINCT FROM p_owner OR NOT public.is_radio_owner())) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF p_ids IS NULL OR cardinality(p_ids)>500 OR EXISTS(SELECT 1 FROM unnest(p_ids) q(id) WHERE id IS NULL OR NOT EXISTS(SELECT 1 FROM public.episodes e WHERE e.id::text=q.id AND e.user_id=p_owner AND NOT e.is_sample AND (e.audio_url ~ '^https://' OR (e.audio_path LIKE p_owner::text||'/%')))) THEN RAISE EXCEPTION 'Invalid drive'; END IF;
 IF cardinality(p_ids)=0 THEN SELECT queue_ids INTO prior FROM public.listening_states WHERE user_id=p_owner; RETURN coalesce(prior,ARRAY[]::text[]); END IF;
 INSERT INTO public.listening_states(user_id) VALUES(p_owner) ON CONFLICT(user_id) DO NOTHING;
 SELECT queue_ids INTO prior FROM public.listening_states WHERE user_id=p_owner FOR UPDATE;
 SELECT array_agg(id ORDER BY first_pos) INTO merged FROM (SELECT id,min(pos) first_pos FROM unnest(p_ids||coalesce(prior,ARRAY[]::text[])) WITH ORDINALITY AS q(id,pos) GROUP BY id ORDER BY min(pos) LIMIT 500) unique_ids;
 UPDATE public.listening_states SET queue_ids=merged,episode_id=p_ids[1],updated_at=clock_timestamp() WHERE user_id=p_owner;
 RETURN merged;
END $$;
REVOKE ALL ON FUNCTION public.drive_queue_prepend(uuid,text[]) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.drive_queue_prepend(uuid,text[]) TO authenticated,service_role;
DO $$
DECLARE u uuid; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); q text[]; before_progress jsonb; after_progress jsonb; stamp timestamptz; active uuid;
BEGIN
 SELECT user_id INTO u FROM public.user_roles WHERE role='source_owner' LIMIT 1;
 IF u IS NULL THEN RAISE EXCEPTION 'Owner required for verification'; END IF;
 BEGIN
 PERFORM set_config('request.jwt.claims',json_build_object('role','service_role')::text,true);
 INSERT INTO public.episodes(id,user_id,station_id,title,privacy,is_sample,audio_url,duration_seconds) VALUES(a,u,'curiosity','Drive development fixture A','general',false,'https://example.com/a.mp3',60),(b,u,'curiosity','Drive development fixture B','general',false,'https://example.com/b.mp3',60),(c,u,'curiosity','Drive development fixture C','general',false,'https://example.com/c.mp3',60);
 PERFORM public.playback_save_internal(u,w,c::text,12.345,false,ARRAY[c::text,a::text],true);
 SELECT jsonb_agg(to_jsonb(p) ORDER BY episode_id) INTO before_progress FROM public.playback_progress p WHERE user_id=u;
 q:=public.drive_queue_prepend(u,ARRAY[a::text,b::text,a::text]);
 IF q<>ARRAY[a::text,b::text,c::text] OR (SELECT episode_id FROM public.listening_states WHERE user_id=u)<>a::text THEN RAISE EXCEPTION 'Drive order/current mismatch'; END IF;
 SELECT playback_writer,updated_at INTO active,stamp FROM public.listening_states WHERE user_id=u;
 IF active<>w THEN RAISE EXCEPTION 'Drive claimed playback'; END IF;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY episode_id) INTO after_progress FROM public.playback_progress p WHERE user_id=u;
 IF before_progress IS DISTINCT FROM after_progress THEN RAISE EXCEPTION 'Drive changed progress'; END IF;
 PERFORM public.drive_queue_prepend(u,ARRAY[]::text[]);
 IF (SELECT updated_at FROM public.listening_states WHERE user_id=u)<>stamp THEN RAISE EXCEPTION 'Empty drive mutated state'; END IF;
 IF NOT public.playback_save_internal(u,w,c::text,13.456,false,NULL,false) THEN RAISE EXCEPTION 'Drive caused ownership conflict'; END IF;
 BEGIN PERFORM public.drive_queue_prepend(gen_random_uuid(),ARRAY[a::text]); RAISE EXCEPTION USING ERRCODE='P0003',MESSAGE='Foreign owner accepted'; EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL; END;
 RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Rollback development fixtures';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL;
 END;
END $$;