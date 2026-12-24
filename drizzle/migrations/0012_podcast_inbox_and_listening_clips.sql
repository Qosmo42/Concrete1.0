CREATE TABLE public.podcast_feeds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 url text NOT NULL,
 title text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 last_refreshed_at timestamptz,
 UNIQUE(user_id,url)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.podcast_feeds TO authenticated;
GRANT ALL ON public.podcast_feeds TO service_role;
ALTER TABLE public.podcast_feeds ENABLE ROW LEVEL SECURITY;
CREATE POLICY podcast_feeds_owner ON public.podcast_feeds FOR ALL TO authenticated USING (user_id=(select auth.uid()) AND (select public.is_radio_owner())) WITH CHECK (user_id=(select auth.uid()) AND (select public.is_radio_owner()));
CREATE INDEX podcast_feeds_user_created ON public.podcast_feeds(user_id,created_at DESC);
ALTER TABLE public.episodes ADD COLUMN podcast_feed_id uuid REFERENCES public.podcast_feeds(id) ON DELETE SET NULL;
ALTER TABLE public.episodes ADD COLUMN published_at timestamptz;
ALTER TABLE public.episodes ADD COLUMN inbox_state text NOT NULL DEFAULT 'new';
ALTER TABLE public.episodes ADD CONSTRAINT episodes_inbox_state_valid CHECK (inbox_state IN ('new','queued','archived'));
CREATE INDEX episodes_podcast_inbox ON public.episodes(user_id,inbox_state,published_at DESC) WHERE publisher IS NOT NULL;
CREATE INDEX episodes_podcast_feed ON public.episodes(podcast_feed_id);
INSERT INTO public.podcast_feeds(user_id,url,title) SELECT DISTINCT user_id,'https://feeds.npr.org/510289/podcast.xml','Planet Money' FROM public.episodes WHERE publisher='NPR · Planet Money' ON CONFLICT(user_id,url) DO NOTHING;
UPDATE public.episodes e SET podcast_feed_id=f.id FROM public.podcast_feeds f WHERE e.user_id=f.user_id AND e.publisher='NPR · Planet Money' AND f.url='https://feeds.npr.org/510289/podcast.xml';
UPDATE public.episodes e SET inbox_state='queued' FROM public.listening_states s WHERE e.user_id=s.user_id AND e.publisher IS NOT NULL AND e.id::text=ANY(s.queue_ids);
CREATE TABLE public.listening_clips (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
 position_seconds numeric(12,3) NOT NULL CHECK(position_seconds>=0 AND position_seconds<=172800),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=4000),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.listening_clips TO authenticated;
GRANT ALL ON public.listening_clips TO service_role;
ALTER TABLE public.listening_clips ENABLE ROW LEVEL SECURITY;
CREATE POLICY listening_clips_owner ON public.listening_clips FOR ALL TO authenticated USING(user_id=(select auth.uid()) AND (select public.is_radio_owner())) WITH CHECK(user_id=(select auth.uid()) AND (select public.is_radio_owner()) AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.id=episode_id AND e.user_id=(select auth.uid())));
CREATE INDEX listening_clips_user_created ON public.listening_clips(user_id,created_at DESC);
CREATE INDEX listening_clips_episode ON public.listening_clips(episode_id);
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
 IF _action='archived' THEN UPDATE public.listening_states SET queue_ids=array_remove(queue_ids,_episode_id::text),updated_at=now() WHERE user_id=_owner; END IF;
 UPDATE public.episodes SET inbox_state=_action WHERE id=_episode_id AND user_id=_owner;
 RETURN _action;
END $$;
REVOKE ALL ON FUNCTION public.curate_podcast_episode(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.curate_podcast_episode(uuid,text) TO authenticated,service_role;