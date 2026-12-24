-- Run with privileged Cloud test tooling. Every fixture and queue change is rolled back in the same atomic block.
DO $check$
DECLARE owner_id uuid; dev uuid := gen_random_uuid(); revoked uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
 a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); pod uuid := gen_random_uuid(); sample uuid := gen_random_uuid(); foreign_ep uuid := gen_random_uuid();
 before_episode text; before_writer uuid; now_episode text; now_writer uuid; stamp timestamptz; q text[]; r text; denied boolean := false;
BEGIN
 BEGIN
  SELECT user_id INTO owner_id FROM public.user_roles WHERE role='source_owner';
  INSERT INTO public.listener_devices(id,user_id,name,token_hash,revoked_at) VALUES
   (dev,owner_id,'Queue test fixture',encode(extensions.gen_random_bytes(32),'hex'),NULL),
   (revoked,owner_id,'Revoked test fixture',encode(extensions.gen_random_bytes(32),'hex'),now());
  INSERT INTO public.episodes(id,user_id,station_id,title,publisher,is_sample) VALUES
   (a,owner_id,'curiosity','Fixture A',NULL,false),(b,owner_id,'curiosity','Fixture B',NULL,false),
   (pod,owner_id,'curiosity','Fixture podcast','Fixture publisher',false),(sample,owner_id,'curiosity','Fixture sample',NULL,true),
   (foreign_ep,stranger,'curiosity','Fixture foreign','Fixture publisher',false);
  INSERT INTO public.listening_states(user_id) VALUES(owner_id) ON CONFLICT(user_id) DO NOTHING;
  SELECT episode_id, playback_writer INTO before_episode, before_writer FROM public.listening_states WHERE user_id=owner_id;

  -- Sample, foreign, unknown and repeated IDs are dropped; order is kept; current episode and active device are untouched.
  r := public.listener_queue_save(dev, ARRAY[b::text, sample::text, a::text, foreign_ep::text, gen_random_uuid()::text, b::text], NULL);
  SELECT queue_ids, queue_updated_at, episode_id, playback_writer INTO q, stamp, now_episode, now_writer FROM public.listening_states WHERE user_id=owner_id;
  IF r<>'saved' OR q IS DISTINCT FROM ARRAY[b::text, a::text] THEN RAISE EXCEPTION 'Queue save kept the wrong IDs: % %', r, q; END IF;
  IF now_episode IS DISTINCT FROM before_episode OR now_writer IS DISTINCT FROM before_writer THEN RAISE EXCEPTION 'Queue save changed the current episode or active device'; END IF;

  -- A base older than the last queue change is refused and nothing is written.
  r := public.listener_queue_save(dev, ARRAY[a::text], stamp - interval '1 second');
  IF r<>'conflict' OR (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[b::text, a::text] THEN RAISE EXCEPTION 'Stale queue save was accepted'; END IF;

  -- Progress-only saves do not make a queue base stale, and millisecond-rounded bases are accepted.
  UPDATE public.listening_states SET updated_at=clock_timestamp() WHERE user_id=owner_id;
  r := public.listener_queue_save(dev, ARRAY[a::text], date_trunc('milliseconds', stamp));
  IF r<>'saved' OR (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[a::text] THEN RAISE EXCEPTION 'Current queue base was refused'; END IF;
  IF (SELECT queue_updated_at<=stamp OR updated_at<queue_updated_at FROM public.listening_states WHERE user_id=owner_id) THEN RAISE EXCEPTION 'Queue change time was not advanced'; END IF;

  -- Revoked and unknown devices cannot write.
  IF public.listener_queue_save(revoked, ARRAY[b::text], NULL)<>'unavailable' OR public.listener_queue_save(gen_random_uuid(), ARRAY[b::text], NULL)<>'unavailable'
   THEN RAISE EXCEPTION 'Unlinked device was accepted'; END IF;
  IF (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[a::text] THEN RAISE EXCEPTION 'Unlinked device changed the queue'; END IF;

  -- Podcast curation from a device follows the shared rule and stays inside the owner's episodes.
  -- Each call is its own statement: checks in the same statement would read the state from before the call.
  r := public.listener_curate_podcast(dev, pod, 'queued');
  IF r<>'queued' OR (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[a::text, pod::text]
   OR (SELECT inbox_state FROM public.episodes WHERE id=pod)<>'queued' THEN RAISE EXCEPTION 'Device queueing did not append to the queue'; END IF;
  r := public.listener_curate_podcast(dev, pod, 'archived');
  IF r<>'archived' OR (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[a::text]
   OR (SELECT inbox_state FROM public.episodes WHERE id=pod)<>'archived' THEN RAISE EXCEPTION 'Device archiving did not leave the queue'; END IF;
  IF public.listener_curate_podcast(dev, foreign_ep, 'queued')<>'unavailable' OR public.listener_curate_podcast(dev, a, 'queued')<>'unavailable'
   OR public.listener_curate_podcast(revoked, pod, 'queued')<>'unavailable' THEN RAISE EXCEPTION 'Curation crossed an ownership boundary'; END IF;
  IF (SELECT inbox_state FROM public.episodes WHERE id=foreign_ep)<>'new' OR (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[a::text] THEN RAISE EXCEPTION 'Curation crossed an ownership boundary'; END IF;

  -- Clearing the queue is an ordinary save.
  r := public.listener_queue_save(dev, '{}'::text[], NULL);
  IF r<>'saved' OR cardinality((SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id))<>0 THEN RAISE EXCEPTION 'Queue was not cleared'; END IF;

  -- Only the server may call the device and internal functions; the web owner path keeps its own check.
  IF has_function_privilege('anon','public.listener_queue_save(uuid,text[],timestamptz)','EXECUTE') OR has_function_privilege('authenticated','public.listener_queue_save(uuid,text[],timestamptz)','EXECUTE')
   OR has_function_privilege('anon','public.listener_curate_podcast(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.listener_curate_podcast(uuid,uuid,text)','EXECUTE')
   OR has_function_privilege('anon','public.curate_podcast_episode_internal(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.curate_podcast_episode_internal(uuid,uuid,text)','EXECUTE')
   OR has_function_privilege('anon','public.curate_podcast_episode(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Privileged queue function exposed'; END IF;
  BEGIN PERFORM public.curate_podcast_episode(pod, 'queued'); EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Web curation ran without the owner session'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',owner_id,'role','authenticated','amr',json_build_array(json_build_object('method','oauth')))::text, true);
  r := public.curate_podcast_episode(pod, 'queued');
  IF r<>'queued' OR (SELECT queue_ids FROM public.listening_states WHERE user_id=owner_id) IS DISTINCT FROM ARRAY[pod::text] THEN RAISE EXCEPTION 'Web owner curation stopped working'; END IF;
  RAISE EXCEPTION 'listener_queue_test_rollback';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'listener_queue_test_rollback' THEN RAISE; END IF;
 END;
END $check$;
