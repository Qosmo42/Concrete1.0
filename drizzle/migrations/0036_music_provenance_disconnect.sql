ALTER TABLE public.music_candidates ADD COLUMN spotify_duration_ms integer, ADD COLUMN spotify_explicit boolean;
COMMENT ON COLUMN public.music_candidates.duration_ms IS 'Independent metadata or explicitly supplied duration; Spotify duration is separate.';
COMMENT ON COLUMN public.music_candidates.spotify_duration_ms IS 'Spotify catalog resolution metadata; clear on disconnect, never send to AI.';
CREATE FUNCTION public.music_disconnect(p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Unauthorized'; END IF;
DELETE FROM public.music_connections WHERE user_id=p_user;
DELETE FROM public.music_oauth_flows WHERE user_id=p_user;
DELETE FROM public.music_playlist_mappings WHERE user_id=p_user;
UPDATE public.music_candidates SET spotify_id=NULL, resolved_at=NULL,resolution_status='unresolved',spotify_duration_ms=NULL,spotify_explicit=NULL WHERE user_id=p_user;
END $$;
REVOKE ALL ON FUNCTION public.music_disconnect(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.music_disconnect(uuid) TO service_role;