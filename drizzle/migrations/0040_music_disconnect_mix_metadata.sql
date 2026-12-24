CREATE OR REPLACE FUNCTION public.music_disconnect(p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Unauthorized'; END IF;
DELETE FROM public.music_connections WHERE user_id=p_user;
DELETE FROM public.music_oauth_flows WHERE user_id=p_user;
DELETE FROM public.music_playlist_mappings WHERE user_id=p_user;
UPDATE public.music_candidates SET spotify_id=NULL,resolved_at=NULL,resolution_status='unresolved',spotify_duration_ms=NULL,spotify_explicit=NULL WHERE user_id=p_user;
UPDATE public.music_mixes m SET tracks=(SELECT coalesce(jsonb_agg(CASE WHEN t->>'duration_source'='spotify' THEN jsonb_set(jsonb_set(t,'{duration_ms}','null'::jsonb),'{duration_source}','"unknown"'::jsonb) ELSE t END),'[]'::jsonb) FROM jsonb_array_elements(m.tracks) t),duration_ms=(SELECT coalesce(sum(CASE WHEN t->>'duration_source'='independent' THEN coalesce((t->>'duration_ms')::integer,0) ELSE 0 END),0)::integer FROM jsonb_array_elements(m.tracks) t) WHERE m.user_id=p_user;
END $$;