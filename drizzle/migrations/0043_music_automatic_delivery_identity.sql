ALTER TABLE public.music_playlist_mappings ADD COLUMN auto_delivery boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX music_one_auto_stationless_mix ON public.music_playlist_mappings(user_id,mix_id) WHERE auto_delivery AND station_id IS NULL AND mix_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.music_radio_activate(p_user uuid,p_mix uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (p_user IS DISTINCT FROM auth.uid() OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,71));
IF NOT EXISTS(SELECT 1 FROM public.music_playlist_mappings WHERE user_id=p_user AND mix_id=p_mix AND sync_status='ready' AND station_id IS NOT NULL AND spotify_playlist_id IS NOT NULL) THEN RAISE EXCEPTION 'No ready playlist'; END IF;
UPDATE public.music_playlist_mappings SET radio_enabled=false WHERE user_id=p_user AND radio_enabled;
UPDATE public.music_playlist_mappings SET radio_enabled=true,radio_applied_revision=radio_revision,radio_tail_track=NULL,radio_error=NULL WHERE id=(SELECT id FROM public.music_playlist_mappings WHERE user_id=p_user AND mix_id=p_mix AND sync_status='ready' AND station_id IS NOT NULL AND spotify_playlist_id IS NOT NULL ORDER BY synced_at DESC LIMIT 1);
END $$;
REVOKE ALL ON FUNCTION public.music_radio_activate(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.music_radio_activate(uuid,uuid) TO authenticated,service_role;