-- Run with privileged Cloud test tooling. Creates no episodes or HTTP requests;
-- private task fixtures are removed in the same atomic block.
DO $$
DECLARE owner_id uuid; feed uuid; task uuid := gen_random_uuid(); other_task uuid := gen_random_uuid();
 token text := 'prf_' || encode(extensions.gen_random_bytes(32), 'hex'); lease_id uuid := gen_random_uuid();
 test_day date := '1900-01-01'; n integer; claimed record;
BEGIN
 SELECT user_id INTO owner_id FROM public.user_roles WHERE role = 'source_owner';
 SELECT id INTO feed FROM public.podcast_feeds WHERE user_id = owner_id ORDER BY id LIMIT 1;
 IF feed IS NULL THEN RAISE EXCEPTION 'Test requires an existing owner subscription'; END IF;
 INSERT INTO public.podcast_refresh_tasks(id,user_id,podcast_feed_id,day,token_hash,expires_at)
 VALUES(task,owner_id,feed,test_day,encode(extensions.digest(token,'sha256'),'hex'),now()+interval '10 minutes');
 INSERT INTO public.podcast_refresh_tasks(user_id,podcast_feed_id,day,token_hash)
 VALUES(owner_id,feed,test_day,'unused') ON CONFLICT(user_id,day,podcast_feed_id) DO NOTHING;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n <> 0 THEN RAISE EXCEPTION 'Daily deduplication failed'; END IF;
 SELECT count(*) INTO n FROM public.claim_podcast_refresh(task,'prf_' || repeat('0',64),lease_id);
 IF n <> 0 THEN RAISE EXCEPTION 'Invalid credential accepted'; END IF;
 UPDATE public.podcast_refresh_tasks SET expires_at=now()-interval '1 second' WHERE id=task;
 SELECT count(*) INTO n FROM public.claim_podcast_refresh(task,token,lease_id);
 IF n <> 0 THEN RAISE EXCEPTION 'Expired credential accepted'; END IF;
 UPDATE public.podcast_refresh_tasks SET expires_at=now()+interval '10 minutes' WHERE id=task;
 SELECT * INTO claimed FROM public.claim_podcast_refresh(task,token,lease_id);
 IF claimed.owner_id IS DISTINCT FROM owner_id OR claimed.feed_id IS DISTINCT FROM feed THEN RAISE EXCEPTION 'Wrong claim scope'; END IF;
 SELECT count(*) INTO n FROM public.claim_podcast_refresh(task,token,gen_random_uuid());
 IF n <> 0 THEN RAISE EXCEPTION 'Consumed credential accepted'; END IF;
 IF EXISTS(SELECT 1 FROM public.podcast_refresh_tasks WHERE id=task AND token_hash IS NOT NULL) THEN RAISE EXCEPTION 'Claim retained token hash'; END IF;
 IF public.finish_podcast_refresh(task,gen_random_uuid(),true) THEN RAISE EXCEPTION 'Wrong lease completed task'; END IF;
 IF NOT public.finish_podcast_refresh(task,lease_id,true) THEN RAISE EXCEPTION 'Valid lease could not complete'; END IF;
 INSERT INTO public.podcast_refresh_tasks(id,user_id,podcast_feed_id,day,token_hash)
 VALUES(other_task,gen_random_uuid(),feed,test_day,encode(extensions.digest(token,'sha256'),'hex'));
 SELECT count(*) INTO n FROM public.claim_podcast_refresh(other_task,token,gen_random_uuid());
 IF n <> 0 THEN RAISE EXCEPTION 'Non-owner task accepted'; END IF;
 IF has_table_privilege('anon','public.podcast_refresh_tasks','SELECT') OR has_table_privilege('authenticated','public.podcast_refresh_tasks','SELECT') THEN RAISE EXCEPTION 'Private task table exposed'; END IF;
 IF has_function_privilege('anon','public.launch_daily_podcast_refresh()','EXECUTE') OR has_function_privilege('authenticated','public.claim_podcast_refresh(uuid,text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Privileged task function exposed'; END IF;
 IF extract(hour FROM now() AT TIME ZONE 'America/New_York') <> 6 THEN
  IF public.launch_daily_podcast_refresh() <> 0 THEN RAISE EXCEPTION 'Off-window launch accepted'; END IF;
 END IF;
 DELETE FROM public.podcast_refresh_tasks WHERE id IN (task,other_task) AND day=test_day;
END $$;
-- Execute the real dispatcher body in a rollback-only block. pg_net sends only
-- after commit, so no external requests or account state escape these fixtures.
DO $check$
DECLARE body text; owner_id uuid; n integer; test_day date := '1900-01-02';
BEGIN
 SELECT p.prosrc INTO body FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='launch_daily_podcast_refresh';
 body := replace(body, 'IF extract(hour FROM now() AT TIME ZONE ''America/New_York'') <> 6 THEN RETURN 0; END IF;', '');
 body := replace(body, 'today := (now() AT TIME ZONE ''America/New_York'')::date;', 'today := ''1900-01-02''::date;');
 body := replace(body, 'RETURN total;', 'RETURN;');
 SELECT user_id INTO owner_id FROM public.user_roles WHERE role='source_owner';
 BEGIN
  EXECUTE 'DO $probe$ ' || body || ' $probe$';
  SELECT count(*) INTO n FROM public.podcast_refresh_tasks WHERE user_id=owner_id AND day=test_day;
  IF n=0 OR n<>(SELECT count(*) FROM public.podcast_feeds WHERE user_id=owner_id) THEN RAISE EXCEPTION 'Dispatcher did not create one task per subscription'; END IF;
  EXECUTE 'DO $probe$ ' || body || ' $probe$';
  IF EXISTS(SELECT 1 FROM public.podcast_refresh_tasks WHERE user_id=owner_id AND day=test_day AND dispatch_attempts<>1) THEN RAISE EXCEPTION 'Unexpired task replayed'; END IF;
  UPDATE public.podcast_refresh_tasks SET state='failed' WHERE user_id=owner_id AND day=test_day;
  EXECUTE 'DO $probe$ ' || body || ' $probe$';
  IF EXISTS(SELECT 1 FROM public.podcast_refresh_tasks WHERE user_id=owner_id AND day=test_day AND (dispatch_attempts<>2 OR state<>'pending')) THEN RAISE EXCEPTION 'Failed dispatch did not retry'; END IF;
  UPDATE public.podcast_refresh_tasks SET state='failed' WHERE user_id=owner_id AND day=test_day;
  EXECUTE 'DO $probe$ ' || body || ' $probe$';
  IF EXISTS(SELECT 1 FROM public.podcast_refresh_tasks WHERE user_id=owner_id AND day=test_day AND state<>'failed') THEN RAISE EXCEPTION 'Dispatch exceeded retry limit'; END IF;
  UPDATE public.podcast_refresh_tasks SET state='done',dispatch_attempts=1 WHERE user_id=owner_id AND day=test_day;
  EXECUTE 'DO $probe$ ' || body || ' $probe$';
  IF EXISTS(SELECT 1 FROM public.podcast_refresh_tasks WHERE user_id=owner_id AND day=test_day AND (state<>'done' OR dispatch_attempts<>1)) THEN RAISE EXCEPTION 'Completed feed replayed'; END IF;
  UPDATE public.podcast_refresh_tasks SET state='working',expires_at=now()-interval '1 second' WHERE user_id=owner_id AND day=test_day;
  EXECUTE 'DO $probe$ ' || body || ' $probe$';
  IF EXISTS(SELECT 1 FROM public.podcast_refresh_tasks WHERE user_id=owner_id AND day=test_day AND (state<>'pending' OR dispatch_attempts<>2)) THEN RAISE EXCEPTION 'Expired claim did not recover'; END IF;
  RAISE EXCEPTION 'refresh_test_rollback';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'refresh_test_rollback' THEN RAISE; END IF;
 END;
END $check$;
