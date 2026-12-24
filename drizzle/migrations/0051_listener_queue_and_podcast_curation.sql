ALTER TABLE public.listening_states ADD COLUMN queue_updated_at timestamptz NOT NULL DEFAULT now();
UPDATE public.listening_states SET queue_updated_at = updated_at;

CREATE FUNCTION public.listening_queue_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
 IF TG_OP='INSERT' OR NEW.queue_ids IS DISTINCT FROM OLD.queue_ids THEN
  NEW.queue_updated_at := clock_timestamp();
  IF NEW.updated_at < NEW.queue_updated_at THEN NEW.updated_at := NEW.queue_updated_at; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.listening_queue_stamp() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER listening_states_queue_stamp BEFORE INSERT OR UPDATE ON public.listening_states FOR EACH ROW EXECUTE FUNCTION public.listening_queue_stamp();

CREATE FUNCTION public.listener_queue_save(p_device uuid, p_queue text[], p_base timestamptz DEFAULT NULL) RETURNS text LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE u uuid; stamp timestamptz; clean text[]; fresh integer;
BEGIN
 SELECT user_id INTO u FROM public.listener_devices WHERE id=p_device AND revoked_at IS NULL FOR UPDATE;
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role='source_owner') THEN RETURN 'unavailable'; END IF;
 IF p_queue IS NULL OR cardinality(p_queue)>500 THEN RAISE EXCEPTION 'Invalid queue'; END IF;
 INSERT INTO public.listening_states(user_id) VALUES(u) ON CONFLICT(user_id) DO NOTHING;
 GET DIAGNOSTICS fresh = ROW_COUNT;
 SELECT queue_updated_at INTO stamp FROM public.listening_states WHERE user_id=u FOR UPDATE;
 IF fresh=0 AND p_base IS NOT NULL AND p_base < date_trunc('milliseconds', stamp) THEN RETURN 'conflict'; END IF;
 SELECT coalesce(array_agg(q.id ORDER BY q.first), '{}'::text[]) INTO clean
  FROM (SELECT x.id, min(x.ord) AS first FROM unnest(p_queue) WITH ORDINALITY x(id,ord)
        WHERE EXISTS(SELECT 1 FROM public.episodes e WHERE e.id::text=x.id AND e.user_id=u AND NOT e.is_sample) GROUP BY x.id) q;
 UPDATE public.listening_states SET queue_ids=clean, updated_at=clock_timestamp() WHERE user_id=u AND queue_ids IS DISTINCT FROM clean;
 RETURN 'saved';
END $$;
REVOKE ALL ON FUNCTION public.listener_queue_save(uuid, text[], timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listener_queue_save(uuid, text[], timestamptz) TO service_role;

CREATE FUNCTION public.curate_podcast_episode_internal(_owner uuid, _episode_id uuid, _action text) RETURNS text LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _queue text[];
BEGIN
 IF _owner IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF _action NOT IN ('new','queued','archived') THEN RAISE EXCEPTION 'Invalid action'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=_episode_id AND user_id=_owner AND publisher IS NOT NULL) THEN RAISE EXCEPTION 'Episode not found'; END IF;
 INSERT INTO public.listening_states(user_id) VALUES(_owner) ON CONFLICT(user_id) DO NOTHING;
 SELECT queue_ids INTO _queue FROM public.listening_states WHERE user_id=_owner FOR UPDATE;
 IF _action='queued' AND NOT (_episode_id::text=ANY(_queue)) THEN
  IF cardinality(_queue)>=500 THEN RAISE EXCEPTION 'Queue is full'; END IF;
  UPDATE public.listening_states SET queue_ids=array_append(queue_ids,_episode_id::text),updated_at=now() WHERE user_id=_owner;
 END IF;
 IF _action IN ('archived','new') THEN UPDATE public.listening_states SET queue_ids=array_remove(queue_ids,_episode_id::text),updated_at=now() WHERE user_id=_owner; END IF;
 UPDATE public.episodes SET inbox_state=_action WHERE id=_episode_id AND user_id=_owner;
 RETURN _action;
END $$;
REVOKE ALL ON FUNCTION public.curate_podcast_episode_internal(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.curate_podcast_episode_internal(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.curate_podcast_episode(_episode_id uuid, _action text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF NOT public.is_radio_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 RETURN public.curate_podcast_episode_internal(auth.uid(), _episode_id, _action);
END $$;

CREATE FUNCTION public.listener_curate_podcast(p_device uuid, p_episode uuid, p_action text) RETURNS text LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE u uuid;
BEGIN
 SELECT user_id INTO u FROM public.listener_devices WHERE id=p_device AND revoked_at IS NULL FOR UPDATE;
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role='source_owner')
  OR NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_episode AND user_id=u AND publisher IS NOT NULL AND NOT is_sample) THEN RETURN 'unavailable'; END IF;
 RETURN public.curate_podcast_episode_internal(u, p_episode, p_action);
END $$;
REVOKE ALL ON FUNCTION public.listener_curate_podcast(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listener_curate_podcast(uuid, uuid, text) TO service_role;