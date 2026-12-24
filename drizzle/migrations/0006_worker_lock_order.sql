DO $$ BEGIN
EXECUTE replace(pg_get_functiondef('public.worker_operate(uuid,text,jsonb)'::regprocedure),'FOR SHARE','FOR UPDATE');
EXECUTE replace(replace(pg_get_functiondef('public.worker_enqueue_internal(uuid,uuid,text,boolean)'::regprocedure),'SELECT * INTO e FROM public.episodes WHERE id=eid AND user_id=u FOR UPDATE;', 'PERFORM pg_advisory_xact_lock(hashtextextended(''audio-enqueue:''||eid::text,0)); SELECT * INTO e FROM public.episodes WHERE id=eid AND user_id=u;'),'RETURN result;', 'RETURN result;');
END $$;