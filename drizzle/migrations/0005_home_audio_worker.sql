ALTER TABLE public.profiles ADD COLUMN worker_preload_count integer NOT NULL DEFAULT 3 CHECK (worker_preload_count BETWEEN 0 AND 10), ADD COLUMN worker_paused boolean NOT NULL DEFAULT false;
ALTER TABLE public.episodes ADD COLUMN script_final boolean NOT NULL DEFAULT true, ADD COLUMN audio_status text NOT NULL DEFAULT 'ready' CHECK (audio_status IN ('waiting','making','ready','failed')), ADD COLUMN audio_error text;
UPDATE public.episodes SET audio_status='waiting' WHERE audio_path IS NULL AND audio_url IS NULL;
CREATE TABLE public.worker_tokens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, token_hash text NOT NULL UNIQUE CHECK (length(token_hash)=64), created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz, last_seen_at timestamptz, model text, app_version text);
GRANT SELECT (id,user_id,created_at,revoked_at,last_seen_at,model,app_version) ON public.worker_tokens TO authenticated;
GRANT ALL ON public.worker_tokens TO service_role;
ALTER TABLE public.worker_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY worker_token_owner_read ON public.worker_tokens FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE UNIQUE INDEX worker_one_active_token ON public.worker_tokens(user_id) WHERE revoked_at IS NULL;
CREATE TABLE public.audio_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE, kind text NOT NULL DEFAULT 'tts' CHECK(kind='tts'), priority text NOT NULL CHECK(priority IN ('now','preload')), state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','done','failed')), voice text NOT NULL DEFAULT 'af_heart', speed numeric NOT NULL DEFAULT 1.0, created_at timestamptz NOT NULL DEFAULT now(), queued_at timestamptz NOT NULL DEFAULT now(), claimed_at timestamptz, attempt_id uuid, attempt_count integer NOT NULL DEFAULT 0, failures integer NOT NULL DEFAULT 0, worker_token_id uuid REFERENCES public.worker_tokens(id), lease_hash text, lease_expires_at timestamptz, deadline_at timestamptz, storage_path text, last_error text);
GRANT SELECT (id,user_id,episode_id,kind,priority,state,voice,speed,created_at,queued_at,claimed_at,attempt_id,attempt_count,failures,lease_expires_at,deadline_at,last_error) ON public.audio_jobs TO authenticated;
GRANT ALL ON public.audio_jobs TO service_role;
ALTER TABLE public.audio_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY audio_job_owner_read ON public.audio_jobs FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
CREATE UNIQUE INDEX audio_one_active_episode ON public.audio_jobs(episode_id) WHERE state IN ('queued','leased');
CREATE INDEX audio_jobs_owner_queue ON public.audio_jobs(user_id,state,priority,created_at);
CREATE INDEX audio_jobs_worker_token ON public.audio_jobs(worker_token_id);
CREATE INDEX audio_jobs_episode ON public.audio_jobs(episode_id,created_at DESC);
CREATE TABLE public.audio_job_results (user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, idempotency_key text NOT NULL, job_id uuid NOT NULL REFERENCES public.audio_jobs(id) ON DELETE CASCADE, attempt_id uuid NOT NULL, lease_hash text NOT NULL, action text NOT NULL CHECK(action IN ('complete','fail')), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,idempotency_key));
GRANT ALL ON public.audio_job_results TO service_role;
ALTER TABLE public.audio_job_results ENABLE ROW LEVEL SECURITY;
CREATE INDEX audio_job_results_job ON public.audio_job_results(job_id);
CREATE OR REPLACE FUNCTION public.worker_token_manage(p_action text,p_hash text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid := auth.uid(); t public.worker_tokens;
BEGIN
IF u IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended('worker-token:'||u::text,0));
IF p_action='create' THEN
 IF p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid token hash'; END IF;
 UPDATE public.worker_tokens SET revoked_at=now() WHERE user_id=u AND revoked_at IS NULL;
 INSERT INTO public.worker_tokens(user_id,token_hash) VALUES(u,p_hash) RETURNING * INTO t;
 RETURN jsonb_build_object('id',t.id,'created_at',t.created_at);
ELSIF p_action='revoke' THEN
 UPDATE public.worker_tokens SET revoked_at=now() WHERE user_id=u AND revoked_at IS NULL;
 RETURN jsonb_build_object('ok',true);
ELSE RAISE EXCEPTION 'Invalid action'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.worker_token_manage(text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.worker_token_manage(text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.worker_enqueue_internal(u uuid,eid uuid,p_priority text,p_remake boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.episodes; j public.audio_jobs; result uuid;
BEGIN
IF p_priority NOT IN ('now','preload') THEN RAISE EXCEPTION 'Invalid priority'; END IF;
SELECT * INTO e FROM public.episodes WHERE id=eid AND user_id=u FOR UPDATE;
IF NOT FOUND OR NOT e.script_final OR length(trim(e.transcript))<20 OR length(e.transcript)>50000 OR e.is_sample OR e.publisher IS NOT NULL OR e.audio_url IS NOT NULL THEN RAISE EXCEPTION 'Episode has no final original script'; END IF;
SELECT * INTO j FROM public.audio_jobs WHERE episode_id=eid AND state IN ('queued','leased') FOR UPDATE;
IF FOUND THEN
 IF p_priority='now' AND j.priority='preload' THEN
  UPDATE public.audio_jobs SET priority='now',state='queued',queued_at=now(),worker_token_id=NULL,lease_hash=NULL,lease_expires_at=NULL,deadline_at=NULL WHERE id=j.id;
  UPDATE public.episodes SET audio_status='waiting',audio_error=NULL WHERE id=eid;
 END IF;
 RETURN j.id;
END IF;
IF NOT p_remake AND e.audio_path IS NOT NULL THEN RETURN NULL; END IF;
IF NOT p_remake AND EXISTS(SELECT 1 FROM public.audio_jobs WHERE episode_id=eid AND state='failed') THEN RETURN NULL; END IF;
INSERT INTO public.audio_jobs(user_id,episode_id,priority) VALUES(u,eid,p_priority) RETURNING id INTO result;
UPDATE public.episodes SET audio_status='waiting',audio_error=NULL WHERE id=eid;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.worker_enqueue_internal(uuid,uuid,text,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.worker_enqueue_internal(uuid,uuid,text,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.worker_enqueue(p_episode uuid,p_priority text,p_remake boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
RETURN public.worker_enqueue_internal(auth.uid(),p_episode,p_priority,p_remake);
END $$;
REVOKE ALL ON FUNCTION public.worker_enqueue(uuid,text,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.worker_enqueue(uuid,text,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.worker_finalize_script(p_title text,p_script text,p_station text,p_privacy text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE eid uuid; u uuid:=auth.uid();
BEGIN
IF u IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF length(trim(p_title)) NOT BETWEEN 1 AND 120 OR length(trim(p_script)) NOT BETWEEN 20 AND 50000 THEN RAISE EXCEPTION 'Invalid script'; END IF;
INSERT INTO public.episodes(user_id,station_id,title,description,transcript,privacy,script_final,audio_status) VALUES(u,p_station,trim(p_title),'Your original episode, narrated by your home PC.',p_script,p_privacy,true,'waiting') RETURNING id INTO eid;
PERFORM public.worker_enqueue_internal(u,eid,'preload',false);
RETURN eid;
END $$;
REVOKE ALL ON FUNCTION public.worker_finalize_script(text,text,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.worker_finalize_script(text,text,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.worker_sweep(u uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.audio_jobs; err text;
BEGIN
FOR j IN SELECT * FROM public.audio_jobs WHERE user_id=u AND state='leased' AND (lease_expires_at<=now() OR deadline_at<=now() OR NOT EXISTS(SELECT 1 FROM public.worker_tokens t WHERE t.id=worker_token_id AND t.revoked_at IS NULL)) FOR UPDATE SKIP LOCKED LOOP
 err:='Home worker lease expired or was revoked.';
 UPDATE public.audio_jobs SET state=CASE WHEN failures>=3 THEN 'failed' ELSE 'queued' END,failures=failures+1,queued_at=now(),lease_hash=NULL,worker_token_id=NULL,last_error=err WHERE id=j.id;
 UPDATE public.episodes SET audio_status=CASE WHEN j.failures>=3 THEN 'failed' ELSE 'waiting' END,audio_error=err WHERE id=j.episode_id;
END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.worker_sweep(uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.worker_sweep(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.worker_preload() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); eid text; cnt integer; current_id text; ids text[];
BEGIN
IF u IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
PERFORM public.worker_sweep(u);
SELECT worker_preload_count INTO cnt FROM public.profiles WHERE id=u;
SELECT queue_ids,episode_id INTO ids,current_id FROM public.listening_states WHERE user_id=u;
IF cnt>0 AND ids IS NOT NULL THEN
 FOR eid IN SELECT x FROM unnest(ids) WITH ORDINALITY AS q(x,n) WHERE n>coalesce(array_position(ids,current_id),0) ORDER BY n LIMIT cnt LOOP
  IF eid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND EXISTS(SELECT 1 FROM public.episodes WHERE id=eid::uuid AND user_id=u AND script_final AND NOT is_sample AND publisher IS NULL AND audio_path IS NULL AND audio_url IS NULL AND length(trim(transcript))>=20) THEN
   PERFORM public.worker_enqueue_internal(u,eid::uuid,'preload',false);
  END IF;
 END LOOP;
END IF;
END $$;
REVOKE ALL ON FUNCTION public.worker_preload() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.worker_preload() TO authenticated;
CREATE OR REPLACE FUNCTION public.worker_queue_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
IF auth.uid()=NEW.user_id THEN PERFORM public.worker_preload(); END IF;
RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.worker_queue_changed() FROM public,anon,authenticated;
CREATE TRIGGER worker_preload_queue AFTER INSERT OR UPDATE OF queue_ids,episode_id ON public.listening_states FOR EACH ROW EXECUTE FUNCTION public.worker_queue_changed();
CREATE OR REPLACE FUNCTION public.worker_operate(p_token uuid,p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.worker_tokens; u uuid; j public.audio_jobs; e public.episodes; item jsonb; results jsonb:='[]'; leases jsonb; raw_lease text; duration interval; now_count integer; preload_count integer; paused boolean; receipt public.audio_job_results; h text; status text;
BEGIN
SELECT * INTO t FROM public.worker_tokens WHERE id=p_token AND revoked_at IS NULL FOR SHARE;
IF NOT FOUND THEN RAISE EXCEPTION 'Unauthorized worker'; END IF;
u:=t.user_id;
PERFORM public.worker_sweep(u);
SELECT worker_paused INTO paused FROM public.profiles WHERE id=u;
IF p_action='heartbeat' THEN
 UPDATE public.worker_tokens SET last_seen_at=now(),model=p_data->>'model',app_version=p_data->>'app_version' WHERE id=t.id;
 SELECT count(*) FILTER(WHERE priority='now'),count(*) FILTER(WHERE priority='preload') INTO now_count,preload_count FROM public.audio_jobs WHERE user_id=u AND state='queued';
 RETURN jsonb_build_object('ok',true,'paused',paused,'now_waiting',now_count,'preload_waiting',preload_count,'next_poll_seconds',CASE WHEN paused THEN 30 ELSE 3 END);
ELSIF p_action='claim' THEN
 IF paused THEN RETURN jsonb_build_object('jobs','[]'::jsonb,'next_poll_seconds',30); END IF;
 FOR j IN SELECT * FROM public.audio_jobs WHERE user_id=u AND state='queued' AND priority IN (SELECT jsonb_array_elements_text(p_data->'priorities')) ORDER BY CASE priority WHEN 'now' THEN 0 ELSE 1 END,created_at,id LIMIT least(greatest((p_data->>'max')::integer,1),10) FOR UPDATE SKIP LOCKED LOOP
  SELECT * INTO e FROM public.episodes WHERE id=j.episode_id AND user_id=u;
  raw_lease:=encode(extensions.gen_random_bytes(32),'hex');
  duration:=CASE WHEN j.priority='now' THEN interval '2 minutes' ELSE interval '5 minutes' END;
  UPDATE public.audio_jobs SET state='leased',attempt_id=gen_random_uuid(),attempt_count=attempt_count+1,claimed_at=now(),worker_token_id=t.id,lease_hash=encode(extensions.digest(raw_lease,'sha256'),'hex'),lease_expires_at=now()+duration,deadline_at=now()+CASE WHEN priority='now' THEN interval '15 minutes' ELSE interval '3 hours' END WHERE id=j.id RETURNING * INTO j;
  UPDATE public.audio_jobs SET storage_path=u::text||'/worker/'||j.id::text||'/'||j.attempt_id::text||'.mp3' WHERE id=j.id RETURNING * INTO j;
  UPDATE public.episodes SET audio_status='making',audio_error=NULL WHERE id=j.episode_id;
  results:=results||jsonb_build_array(jsonb_build_object('job_id',j.id,'attempt_id',j.attempt_id,'kind',j.kind,'priority',j.priority,'episode_id',j.episode_id,'title',e.title,'created_at',j.created_at,'voice',j.voice,'speed',j.speed,'script',e.transcript,'storage_path',j.storage_path,'lease_token',raw_lease,'lease_expires_at',j.lease_expires_at,'deadline_at',j.deadline_at));
 END LOOP;
 RETURN jsonb_build_object('jobs',results,'next_poll_seconds',CASE WHEN jsonb_array_length(results)>0 THEN 3 ELSE 10 END);
ELSIF p_action IN ('renew','release','complete','fail') THEN
 leases:=CASE WHEN p_action IN ('renew','release') THEN p_data->'leases' ELSE p_data->'items' END;
 FOR item IN SELECT value FROM jsonb_array_elements(leases) LOOP
  h:=encode(extensions.digest(item->>'lease_token','sha256'),'hex');
  SELECT * INTO j FROM public.audio_jobs WHERE id=(item->>'job_id')::uuid AND user_id=u FOR UPDATE;
  IF NOT FOUND THEN status:='stale';
  ELSE
   SELECT * INTO receipt FROM public.audio_job_results WHERE user_id=u AND idempotency_key=item->>'idempotency_key';
   IF p_action IN ('complete','fail') AND FOUND THEN
    status:=CASE WHEN receipt.job_id=j.id AND receipt.lease_hash=h AND receipt.action=p_action THEN 'duplicate' ELSE 'invalid' END;
   ELSIF j.state<>'leased' OR j.worker_token_id<>t.id OR j.lease_hash IS DISTINCT FROM h OR j.lease_expires_at<=now() OR j.deadline_at<=now() THEN status:='stale';
   ELSIF p_action='renew' THEN
    UPDATE public.audio_jobs SET lease_expires_at=least(deadline_at,now()+CASE WHEN priority='now' THEN interval '2 minutes' ELSE interval '5 minutes' END) WHERE id=j.id RETURNING * INTO j;
    status:='ok';
   ELSIF p_action='release' THEN
    UPDATE public.audio_jobs SET state='queued',queued_at=now(),lease_hash=NULL,worker_token_id=NULL WHERE id=j.id;
    UPDATE public.episodes SET audio_status='waiting' WHERE id=j.episode_id;
    status:='ok';
   ELSIF p_action='complete' THEN
    IF j.storage_path IS DISTINCT FROM item->>'storage_path' OR coalesce((item->>'verified_bytes')::bigint,0)<1024 THEN status:='invalid';
    ELSE
     UPDATE public.audio_jobs SET state='done',last_error=NULL WHERE id=j.id;
     UPDATE public.episodes SET audio_path=j.storage_path,duration_seconds=ceil((item->>'duration_seconds')::numeric)::integer,audio_status='ready',audio_error=NULL WHERE id=j.episode_id AND user_id=u;
     INSERT INTO public.audio_job_results(user_id,idempotency_key,job_id,attempt_id,lease_hash,action) VALUES(u,item->>'idempotency_key',j.id,j.attempt_id,h,p_action);
     status:='ok';
    END IF;
   ELSE
    UPDATE public.audio_jobs SET state=CASE WHEN (item->>'retryable')::boolean AND failures<3 THEN 'queued' ELSE 'failed' END,failures=failures+1,queued_at=now(),last_error=left(item->>'error',1000),lease_hash=NULL WHERE id=j.id RETURNING * INTO j;
    UPDATE public.episodes SET audio_status=CASE WHEN j.state='failed' THEN 'failed' ELSE 'waiting' END,audio_error=j.last_error WHERE id=j.episode_id;
    INSERT INTO public.audio_job_results(user_id,idempotency_key,job_id,attempt_id,lease_hash,action) VALUES(u,item->>'idempotency_key',j.id,j.attempt_id,h,p_action);
    status:='ok';
   END IF;
  END IF;
  IF p_action='renew' THEN
   results:=results||jsonb_build_array(jsonb_build_object('job_id',item->>'job_id','renewed',status='ok','reason',CASE WHEN status='ok' THEN 'renewed' ELSE status END,'lease_expires_at',CASE WHEN status='ok' THEN j.lease_expires_at ELSE NULL END));
  ELSE results:=results||jsonb_build_array(jsonb_build_object('job_id',item->>'job_id','status',status)); END IF;
 END LOOP;
 RETURN jsonb_build_object('results',results);
ELSE RAISE EXCEPTION 'Unknown worker action'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.worker_operate(uuid,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.worker_operate(uuid,text,jsonb) TO service_role;