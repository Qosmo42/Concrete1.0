CREATE OR REPLACE FUNCTION public.curate_podcast_episode(_episode_id uuid,_action text) RETURNS text LANGUAGE plpgsql SET search_path=public AS $$
DECLARE _owner uuid:=auth.uid(); _queue text[];
BEGIN
 IF NOT public.is_radio_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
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
REVOKE ALL ON FUNCTION public.curate_podcast_episode(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.curate_podcast_episode(uuid,text) TO authenticated,service_role;