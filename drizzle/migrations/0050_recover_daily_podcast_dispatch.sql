ALTER TABLE public.podcast_refresh_tasks ADD COLUMN dispatch_attempts integer NOT NULL DEFAULT 1 CHECK (dispatch_attempts BETWEEN 1 AND 2);
CREATE OR REPLACE FUNCTION public.launch_daily_podcast_refresh() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
   ON CONFLICT(user_id, day, podcast_feed_id) DO UPDATE
   SET token_hash=excluded.token_hash, expires_at=now()+interval '15 minutes', state='pending', lease=NULL, finished_at=NULL, dispatch_attempts=podcast_refresh_tasks.dispatch_attempts+1
   WHERE podcast_refresh_tasks.dispatch_attempts<2 AND podcast_refresh_tasks.state<>'done'
    AND (podcast_refresh_tasks.state='failed' OR podcast_refresh_tasks.expires_at<=now())
   RETURNING id INTO task_id;
  IF task_id IS NOT NULL THEN
   BEGIN
    PERFORM net.http_post(
     url := 'https://mickeyradio.com/api/public/jobs/podcast-refresh-feed',
     body := jsonb_build_object('id', task_id),
     headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || token),
     timeout_milliseconds := 5000);
    total := total + 1;
   EXCEPTION WHEN OTHERS THEN
    UPDATE public.podcast_refresh_tasks SET state='failed', token_hash=NULL, finished_at=now() WHERE id=task_id;
   END;
  END IF;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.launch_daily_podcast_refresh() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.launch_daily_podcast_refresh() TO service_role;