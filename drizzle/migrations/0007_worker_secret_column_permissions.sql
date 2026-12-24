REVOKE ALL ON public.worker_tokens,public.audio_jobs,public.audio_job_results FROM anon,authenticated;
REVOKE ALL (id,user_id,token_hash,created_at,revoked_at,last_seen_at,model,app_version) ON public.worker_tokens FROM anon,authenticated;
REVOKE ALL (id,user_id,episode_id,kind,priority,state,voice,speed,created_at,queued_at,claimed_at,attempt_id,attempt_count,failures,worker_token_id,lease_hash,lease_expires_at,deadline_at,storage_path,last_error) ON public.audio_jobs FROM anon,authenticated;
REVOKE ALL (user_id,idempotency_key,job_id,attempt_id,lease_hash,action,created_at) ON public.audio_job_results FROM anon,authenticated;
GRANT SELECT (id,user_id,created_at,revoked_at,last_seen_at,model,app_version) ON public.worker_tokens TO authenticated;
GRANT SELECT (id,user_id,episode_id,kind,priority,state,voice,speed,created_at,queued_at,claimed_at,attempt_id,attempt_count,failures,lease_expires_at,deadline_at,last_error) ON public.audio_jobs TO authenticated;
GRANT ALL ON public.worker_tokens,public.audio_jobs,public.audio_job_results TO service_role;