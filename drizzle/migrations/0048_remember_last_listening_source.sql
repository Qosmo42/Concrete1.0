ALTER TABLE public.listening_states ADD COLUMN last_source text CHECK (last_source IN ('episodes','music')), ADD COLUMN last_source_at timestamptz;
CREATE FUNCTION public.playback_save_state(p_writer uuid,p_episode text,p_position numeric,p_completed boolean,p_playing boolean,p_queue text[] DEFAULT NULL,p_takeover boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.is_radio_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF NOT public.playback_save_internal(auth.uid(),p_writer,p_episode,p_position,p_completed,p_queue,p_takeover) THEN RETURN false; END IF;
 IF p_playing AND p_episode IS NOT NULL THEN UPDATE public.listening_states SET last_source='episodes',last_source_at=clock_timestamp() WHERE user_id=auth.uid(); END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.playback_save_state(uuid,text,numeric,boolean,boolean,text[],boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.playback_save_state(uuid,text,numeric,boolean,boolean,text[],boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.listener_progress_handoff(p_device uuid,p_episode uuid,p_position numeric,p_completed boolean,p_takeover boolean) RETURNS text LANGUAGE plpgsql SET search_path=public AS $$
DECLARE u uuid;
BEGIN
 SELECT user_id INTO u FROM public.listener_devices WHERE id=p_device AND revoked_at IS NULL FOR UPDATE;
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role='source_owner') OR NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_episode AND user_id=u AND NOT is_sample) THEN RETURN 'unavailable'; END IF;
 IF NOT public.playback_save_internal(u,p_device,p_episode::text,p_position,p_completed,NULL,p_takeover) THEN RETURN 'conflict'; END IF;
 UPDATE public.listening_states SET last_source='episodes',last_source_at=clock_timestamp() WHERE user_id=u;
 RETURN 'saved';
END $$;
REVOKE ALL ON FUNCTION public.listener_progress_handoff(uuid,uuid,numeric,boolean,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.listener_progress_handoff(uuid,uuid,numeric,boolean,boolean) TO service_role;