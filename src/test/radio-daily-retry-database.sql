-- Privileged Cloud check: synthetic claims only, no AI/audio calls; all changes rolled back.
DO $check$
DECLARE owner_id uuid; edition uuid; token uuid; d date; accepted boolean; denied boolean := false;
BEGIN
 BEGIN
  SELECT user_id INTO STRICT owner_id FROM public.user_roles WHERE role='source_owner';
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- A block on every successive day must not prevent the next day's automatic attempt.
  FOR i IN 0..3 LOOP
   d := DATE '1999-01-01' + i;
   edition := gen_random_uuid(); token := gen_random_uuid();
   accepted := public.radio_generation_claim(edition, owner_id, 'general-development-fixture', d, token, false);
   IF accepted IS DISTINCT FROM true THEN RAISE EXCEPTION 'Prior-day failure blocked the next day'; END IF;
   accepted := public.radio_generation_claim(edition, owner_id, 'general-development-fixture', d, gen_random_uuid(), false);
   IF accepted IS DISTINCT FROM false THEN RAISE EXCEPTION 'Concurrent claim allowed'; END IF;
   accepted := public.radio_generation_finish(edition, owner_id, token, 'blocked', 'payment_required');
   IF accepted IS DISTINCT FROM true THEN RAISE EXCEPTION 'Fixture block not saved'; END IF;
   accepted := public.radio_generation_claim(gen_random_uuid(), owner_id, 'general-development-fixture', d, gen_random_uuid(), false);
   IF accepted IS DISTINCT FROM false THEN RAISE EXCEPTION 'Same-day provider block ignored'; END IF;
   IF (SELECT attempts FROM public.radio_generation_runs WHERE id=edition)<>1 THEN RAISE EXCEPTION 'Old work was replayed'; END IF;
  END LOOP;
  -- Expired uncertain work remains protected, but tomorrow's edition can start.
  d := DATE '1999-01-05'; edition := gen_random_uuid(); token := gen_random_uuid();
  accepted := public.radio_generation_claim(edition, owner_id, 'general-development-fixture', d, token, false);
  IF accepted IS DISTINCT FROM true THEN RAISE EXCEPTION 'Fresh edition blocked'; END IF;
  UPDATE public.radio_generation_runs SET updated_at=now()-interval '1 hour' WHERE id=edition;
  accepted := public.radio_generation_claim(edition, owner_id, 'general-development-fixture', d, gen_random_uuid(), false);
  IF accepted IS DISTINCT FROM false OR (SELECT state FROM public.radio_generation_runs WHERE id=edition)<>'uncertain' THEN RAISE EXCEPTION 'Uncertain work replayed'; END IF;
  accepted := public.radio_generation_claim(gen_random_uuid(), owner_id, 'general-development-fixture', d+1, gen_random_uuid(), false);
  IF accepted IS DISTINCT FROM true THEN RAISE EXCEPTION 'Interrupted work blocked tomorrow'; END IF;
  BEGIN PERFORM public.radio_generation_claim(gen_random_uuid(), gen_random_uuid(), 'general-development-fixture', d, gen_random_uuid(), false);
  EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Non-owner claim allowed'; END IF;
  IF has_function_privilege('anon','public.radio_generation_claim(uuid,uuid,text,date,uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous claim exposed'; END IF;
  RAISE EXCEPTION 'daily_retry_test_rollback';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'daily_retry_test_rollback' THEN RAISE; END IF;
 END;
END $check$;
