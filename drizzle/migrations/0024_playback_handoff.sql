ALTER TABLE public.listening_states ADD COLUMN playback_writer uuid;
CREATE OR REPLACE FUNCTION public.playback_save_internal(p_owner uuid,p_writer uuid,p_episode text,p_position numeric,p_completed boolean,p_queue text[],p_takeover boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE active uuid;
BEGIN
 IF p_writer IS NULL OR p_position IS NULL OR p_position<0 OR p_position>10000000 OR p_position::text IN ('NaN','Infinity','-Infinity') OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') THEN RAISE EXCEPTION 'Invalid playback state'; END IF;
 IF p_episode IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.episodes WHERE id::text=p_episode AND user_id=p_owner AND NOT is_sample) THEN RAISE EXCEPTION 'Invalid playback episode'; END IF;
 IF p_queue IS NOT NULL AND (cardinality(p_queue)>500 OR EXISTS(SELECT 1 FROM unnest(p_queue) q(id) WHERE id IS NULL OR NOT EXISTS(SELECT 1 FROM public.episodes e WHERE e.id::text=q.id AND e.user_id=p_owner AND NOT e.is_sample))) THEN RAISE EXCEPTION 'Invalid playback queue'; END IF;
 INSERT INTO public.listening_states(user_id) VALUES(p_owner) ON CONFLICT(user_id) DO NOTHING;
 SELECT playback_writer INTO active FROM public.listening_states WHERE user_id=p_owner FOR UPDATE;
 IF active IS NOT NULL AND active<>p_writer AND NOT p_takeover THEN RETURN false; END IF;
 IF p_episode IS NOT NULL THEN
 INSERT INTO public.playback_progress(user_id,episode_id,position_seconds,completed,updated_at) VALUES(p_owner,p_episode,round(p_position,3),p_completed,clock_timestamp()) ON CONFLICT(user_id,episode_id) DO UPDATE SET position_seconds=excluded.position_seconds,completed=excluded.completed,updated_at=excluded.updated_at;
 END IF;
 IF p_queue IS NULL THEN
 UPDATE public.listening_states SET episode_id=p_episode,playback_writer=p_writer,updated_at=clock_timestamp() WHERE user_id=p_owner;
 ELSE
 UPDATE public.listening_states SET episode_id=p_episode,queue_ids=p_queue,playback_writer=p_writer,updated_at=clock_timestamp() WHERE user_id=p_owner;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.playback_save_internal(uuid,uuid,text,numeric,boolean,text[],boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.playback_save_internal(uuid,uuid,text,numeric,boolean,text[],boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.playback_save(p_writer uuid,p_episode text,p_position numeric,p_completed boolean,p_queue text[] DEFAULT NULL,p_takeover boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.is_radio_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 RETURN public.playback_save_internal(auth.uid(),p_writer,p_episode,p_position,p_completed,p_queue,p_takeover);
END $$;
REVOKE ALL ON FUNCTION public.playback_save(uuid,text,numeric,boolean,text[],boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.playback_save(uuid,text,numeric,boolean,text[],boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.listener_progress_handoff(p_device uuid,p_episode uuid,p_position numeric,p_completed boolean,p_takeover boolean) RETURNS text LANGUAGE plpgsql SET search_path=public AS $$
DECLARE u uuid;
BEGIN
 SELECT user_id INTO u FROM public.listener_devices WHERE id=p_device AND revoked_at IS NULL FOR UPDATE;
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role='source_owner') OR NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_episode AND user_id=u AND NOT is_sample) THEN RETURN 'unavailable'; END IF;
 IF public.playback_save_internal(u,p_device,p_episode::text,p_position,p_completed,NULL,p_takeover) THEN RETURN 'saved'; END IF;
 RETURN 'conflict';
END $$;
REVOKE ALL ON FUNCTION public.listener_progress_handoff(uuid,uuid,numeric,boolean,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.listener_progress_handoff(uuid,uuid,numeric,boolean,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.listener_progress(p_device uuid,p_episode uuid,p_position numeric,p_completed boolean) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$
BEGIN RETURN public.listener_progress_handoff(p_device,p_episode,p_position,p_completed,true)='saved'; END $$;
CREATE OR REPLACE FUNCTION public.playback_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM realtime.send('{}'::jsonb,'changed','playback:'||NEW.user_id::text,true);
 RETURN NEW;
END $$;
CREATE TRIGGER playback_notify AFTER INSERT OR UPDATE ON public.listening_states FOR EACH ROW EXECUTE FUNCTION public.playback_notify();
CREATE POLICY playback_owner_broadcast ON realtime.messages FOR SELECT TO authenticated USING (realtime.topic()='playback:'||auth.uid()::text AND public.is_radio_owner());
DO $$
DECLARE u uuid; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); e1 uuid:=gen_random_uuid(); e2 uuid:=gen_random_uuid(); v numeric; q text[];
BEGIN
 SELECT user_id INTO u FROM public.user_roles WHERE role='source_owner' LIMIT 1;
 IF u IS NULL THEN RAISE EXCEPTION 'Owner missing for handoff verification'; END IF;
 BEGIN
 INSERT INTO public.episodes(id,user_id,station_id,title,privacy,is_sample) VALUES(e1,u,'curiosity','General handoff fixture one','general',false),(e2,u,'curiosity','General handoff fixture two','general',false);
 IF NOT public.playback_save_internal(u,a,e1::text,123.456,false,ARRAY[e1::text,e2::text],true) THEN RAISE EXCEPTION 'Initial save failed'; END IF;
 IF NOT public.playback_save_internal(u,b,e2::text,45.678,false,NULL,true) THEN RAISE EXCEPTION 'Handoff failed'; END IF;
 IF public.playback_save_internal(u,a,e1::text,999,false,NULL,false) THEN RAISE EXCEPTION 'Stale writer accepted'; END IF;
 SELECT queue_ids INTO q FROM public.listening_states WHERE user_id=u;
 IF q<>ARRAY[e1::text,e2::text] THEN RAISE EXCEPTION 'Queue changed on handoff'; END IF;
 SELECT position_seconds INTO v FROM public.playback_progress WHERE user_id=u AND episode_id=e1::text;
 IF v<>123.456 THEN RAISE EXCEPTION 'Source milliseconds lost'; END IF;
 IF NOT public.playback_save_internal(u,b,e2::text,1.234,false,NULL,false) THEN RAISE EXCEPTION 'Backward seek failed'; END IF;
 SELECT position_seconds INTO v FROM public.playback_progress WHERE user_id=u AND episode_id=e2::text;
 IF v<>1.234 THEN RAISE EXCEPTION 'Backward seek altered'; END IF;
 RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Rollback verification fixtures';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL;
 END;
END $$;