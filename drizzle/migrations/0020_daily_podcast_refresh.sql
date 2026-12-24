CREATE TABLE public.podcast_refresh_tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 podcast_feed_id uuid NOT NULL REFERENCES public.podcast_feeds(id) ON DELETE CASCADE,
 day date NOT NULL,
 token_hash text,
 expires_at timestamptz NOT NULL DEFAULT now() + interval '15 minutes',
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','working','done','failed')),
 lease uuid,
 finished_at timestamptz,
 UNIQUE(user_id, day, podcast_feed_id)
);
GRANT ALL ON public.podcast_refresh_tasks TO service_role;
REVOKE ALL ON public.podcast_refresh_tasks FROM anon, authenticated;
ALTER TABLE public.podcast_refresh_tasks ENABLE ROW LEVEL SECURITY;
CREATE INDEX podcast_refresh_tasks_feed_idx ON public.podcast_refresh_tasks(podcast_feed_id);
CREATE INDEX podcast_refresh_tasks_day_idx ON public.podcast_refresh_tasks(day);

CREATE FUNCTION public.launch_daily_podcast_refresh() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner_id uuid; today date; subscription record; token text; task_id uuid; total integer := 0;
BEGIN
 IF extract(hour FROM now() AT TIME ZONE 'America/New_York') <> 6 THEN RETURN 0; END IF;
 SELECT user_id INTO owner_id FROM public.user_roles WHERE role = 'source_owner';
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Podcast owner unavailable'; END IF;
 today := (now() AT TIME ZONE 'America/New_York')::date;
 PERFORM pg_advisory_xact_lock(hashtextextended('podcast-refresh:' || owner_id::text || ':' || today::text, 0));
 DELETE FROM public.podcast_refresh_tasks WHERE day < today - 30;
 FOR subscription IN SELECT id FROM public.podcast_feeds WHERE user_id = owner_id ORDER BY created_at, id LOOP
  token := 'prf_' || encode(extensions.gen_random_bytes(32), 'hex');
  task_id := NULL;
  INSERT INTO public.podcast_refresh_tasks(user_id, podcast_feed_id, day, token_hash)
   VALUES(owner_id, subscription.id, today, encode(extensions.digest(token, 'sha256'), 'hex'))
   ON CONFLICT(user_id, day, podcast_feed_id) DO NOTHING RETURNING id INTO task_id;
  IF task_id IS NOT NULL THEN
   PERFORM net.http_post(
    url := 'https://mickeyradio.com/api/public/jobs/podcast-refresh-feed',
    body := jsonb_build_object('id', task_id),
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || token),
    timeout_milliseconds := 5000);
   total := total + 1;
  END IF;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.launch_daily_podcast_refresh() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.launch_daily_podcast_refresh() TO service_role;

CREATE FUNCTION public.claim_podcast_refresh(p_id uuid, p_token text, p_lease uuid)
RETURNS TABLE(owner_id uuid, feed_id uuid, feed_url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE task public.podcast_refresh_tasks%ROWTYPE;
BEGIN
 IF p_token IS NULL OR p_token !~ '^prf_[0-9a-f]{64}$' THEN RETURN; END IF;
 SELECT * INTO task FROM public.podcast_refresh_tasks WHERE id = p_id FOR UPDATE;
 IF NOT FOUND OR task.state <> 'pending' OR task.expires_at <= now()
  OR task.token_hash IS DISTINCT FROM encode(extensions.digest(p_token, 'sha256'), 'hex')
  OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = task.user_id AND role = 'source_owner') THEN RETURN; END IF;
 RETURN QUERY SELECT f.user_id, f.id, f.url FROM public.podcast_feeds f WHERE f.id = task.podcast_feed_id AND f.user_id = task.user_id;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.podcast_refresh_tasks SET state = 'working', token_hash = NULL, lease = p_lease WHERE id = task.id;
END $$;
REVOKE ALL ON FUNCTION public.claim_podcast_refresh(uuid,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_podcast_refresh(uuid,text,uuid) TO service_role;

CREATE FUNCTION public.finish_podcast_refresh(p_id uuid, p_lease uuid, p_ok boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 UPDATE public.podcast_refresh_tasks SET state = CASE WHEN p_ok THEN 'done' ELSE 'failed' END, finished_at = now(), lease = NULL
  WHERE id = p_id AND lease = p_lease AND state = 'working';
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.finish_podcast_refresh(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_podcast_refresh(uuid,uuid,boolean) TO service_role;
COMMENT ON TABLE public.podcast_refresh_tasks IS 'Service-only one-use database-webhook tasks; no private feed contents or raw tokens are stored here.';