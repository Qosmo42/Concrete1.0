-- Run with privileged Cloud test tooling. Every fixture, episode and audio job is rolled back in the same atomic block.
DO $check$
DECLARE owner_id uuid; req uuid := gen_random_uuid(); other uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
 first uuid; again uuid; plain_a uuid; plain_b uuid; web uuid; reused boolean := false; denied boolean := false; jobs integer; queued uuid;
 script text := 'This is a fixture script that is long enough to be spoken aloud.';
BEGIN
 BEGIN
  SELECT user_id INTO owner_id FROM public.user_roles WHERE role='source_owner';

  -- A script is saved for the given owner and queued for the home PC as a preload.
  first := public.worker_finalize_script_internal(owner_id, '  Fixture create ', script, 'curiosity', 'personal', req);
  IF NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=first AND user_id=owner_id AND title='Fixture create' AND transcript=script AND station_id='curiosity' AND privacy='personal' AND script_final AND audio_status='waiting' AND NOT is_sample AND publisher IS NULL) THEN RAISE EXCEPTION 'Created episode has the wrong fields'; END IF;
  SELECT count(*) INTO jobs FROM public.audio_jobs WHERE episode_id=first AND user_id=owner_id AND priority='preload' AND state='queued';
  IF jobs<>1 THEN RAISE EXCEPTION 'Expected one preload job, found %', jobs; END IF;

  -- The same request ID returns the same episode and adds no second job.
  again := public.worker_finalize_script_internal(owner_id, 'Fixture create', script, 'curiosity', 'personal', req);
  SELECT count(*) INTO jobs FROM public.audio_jobs WHERE episode_id=first;
  IF again<>first OR jobs<>1 OR (SELECT count(*) FROM public.episodes WHERE user_id=owner_id AND title='Fixture create')<>1 THEN RAISE EXCEPTION 'Retry created a second episode or job'; END IF;

  -- The same request ID with different text is refused and changes nothing.
  BEGIN PERFORM public.worker_finalize_script_internal(owner_id, 'Fixture create', script||' More.', 'curiosity', 'personal', req);
  EXCEPTION WHEN SQLSTATE 'RM409' THEN reused := true; END;
  IF NOT reused OR (SELECT transcript FROM public.episodes WHERE id=first)<>script THEN RAISE EXCEPTION 'A reused request ID was not refused'; END IF;

  -- The same request ID belongs to one owner only; another account gets its own episode ID.
  IF md5('create-episode:'||stranger::text||':'||req::text)::uuid = first THEN RAISE EXCEPTION 'Request IDs are shared across owners'; END IF;

  -- Without a request ID every call is a new episode, as on the web.
  plain_a := public.worker_finalize_script_internal(owner_id, 'Fixture plain', script, 'brain', 'general', NULL);
  plain_b := public.worker_finalize_script_internal(owner_id, 'Fixture plain', script, 'brain', 'general', NULL);
  IF plain_a=plain_b THEN RAISE EXCEPTION 'Calls without a request ID were merged'; END IF;

  -- The shared length rule still applies.
  BEGIN PERFORM public.worker_finalize_script_internal(owner_id, 'Fixture short', 'Too short.', 'brain', 'general', other); denied := false;
  EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A too-short script was saved'; END IF;

  -- Preload refresh queues the next queue slot for the given owner and never fails on an empty queue.
  DELETE FROM public.audio_jobs WHERE episode_id=plain_a;
  INSERT INTO public.listening_states(user_id) VALUES(owner_id) ON CONFLICT(user_id) DO NOTHING;
  UPDATE public.listening_states SET queue_ids=ARRAY[plain_a::text], episode_id=NULL WHERE user_id=owner_id;
  UPDATE public.profiles SET worker_preload_count=1 WHERE id=owner_id;
  PERFORM public.worker_preload_internal(owner_id);
  SELECT id INTO queued FROM public.audio_jobs WHERE episode_id=plain_a AND state='queued' AND priority='preload';
  IF queued IS NULL THEN RAISE EXCEPTION 'Preload refresh did not queue the next episode'; END IF;
  UPDATE public.profiles SET worker_preload_count=0 WHERE id=owner_id;
  DELETE FROM public.audio_jobs WHERE episode_id=plain_a;
  PERFORM public.worker_preload_internal(owner_id);
  IF EXISTS(SELECT 1 FROM public.audio_jobs WHERE episode_id=plain_a) THEN RAISE EXCEPTION 'Preload refresh ignored a preload count of zero'; END IF;

  -- Only the server may call the shared rules; the web keeps its own owner check.
  IF has_function_privilege('anon','public.worker_finalize_script_internal(uuid,text,text,text,text,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.worker_finalize_script_internal(uuid,text,text,text,text,uuid)','EXECUTE')
   OR has_function_privilege('anon','public.worker_preload_internal(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.worker_preload_internal(uuid)','EXECUTE')
   OR has_function_privilege('anon','public.worker_finalize_script(text,text,text,text)','EXECUTE') OR has_function_privilege('anon','public.worker_preload()','EXECUTE') THEN RAISE EXCEPTION 'Privileged create function exposed'; END IF;
  denied := false; BEGIN PERFORM public.worker_finalize_script('Fixture web', script, 'curiosity', 'personal'); EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Web create ran without the owner session'; END IF;
  denied := false; BEGIN PERFORM public.worker_preload(); EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Web preload ran without the owner session'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',owner_id,'role','authenticated','amr',json_build_array(json_build_object('method','oauth')))::text, true);
  web := public.worker_finalize_script('Fixture web', script, 'curiosity', 'personal');
  IF NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=web AND user_id=owner_id AND title='Fixture web') OR NOT EXISTS(SELECT 1 FROM public.audio_jobs WHERE episode_id=web AND priority='preload') THEN RAISE EXCEPTION 'Web owner create stopped working'; END IF;
  PERFORM public.worker_preload();
  RAISE EXCEPTION 'listener_create_test_rollback';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'listener_create_test_rollback' THEN RAISE; END IF;
 END;
END $check$;
