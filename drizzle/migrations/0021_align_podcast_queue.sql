CREATE OR REPLACE FUNCTION public.sync_podcast_inbox_from_queue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.episodes e SET inbox_state='queued'
  WHERE e.user_id=NEW.user_id AND e.publisher IS NOT NULL AND e.inbox_state<>'queued' AND e.id::text=ANY(NEW.queue_ids);
 UPDATE public.episodes e SET inbox_state=CASE WHEN EXISTS(SELECT 1 FROM public.playback_progress p WHERE p.user_id=e.user_id AND p.episode_id=e.id::text AND p.completed) THEN 'archived' ELSE 'new' END
  WHERE e.user_id=NEW.user_id AND e.publisher IS NOT NULL AND e.inbox_state='queued' AND NOT (e.id::text=ANY(NEW.queue_ids));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_podcast_inbox_from_queue() FROM public,anon,authenticated;

UPDATE public.listening_states s SET queue_ids=s.queue_ids || ARRAY(
  SELECT e.id::text FROM public.episodes e WHERE e.user_id=s.user_id AND e.publisher IS NOT NULL AND e.inbox_state='queued' AND NOT (e.id::text=ANY(s.queue_ids)) ORDER BY e.published_at DESC NULLS LAST),
 updated_at=now()
WHERE EXISTS(SELECT 1 FROM public.episodes e WHERE e.user_id=s.user_id AND e.publisher IS NOT NULL AND e.inbox_state='queued' AND NOT (e.id::text=ANY(s.queue_ids)));

CREATE TRIGGER listening_states_sync_podcast_inbox AFTER INSERT OR UPDATE OF queue_ids ON public.listening_states
FOR EACH ROW EXECUTE FUNCTION public.sync_podcast_inbox_from_queue();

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