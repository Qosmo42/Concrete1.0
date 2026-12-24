ALTER TABLE public.music_playlist_mappings ADD COLUMN radio_enabled boolean NOT NULL DEFAULT false, ADD COLUMN radio_revision integer NOT NULL DEFAULT 0, ADD COLUMN radio_applied_revision integer NOT NULL DEFAULT 0, ADD COLUMN radio_claim_revision integer, ADD COLUMN radio_claim_id uuid, ADD COLUMN radio_error text, ADD COLUMN radio_tail_track text;
CREATE UNIQUE INDEX music_one_live_playlist ON public.music_playlist_mappings(user_id) WHERE radio_enabled;
CREATE FUNCTION public.music_radio_dirty(p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (p_user IS DISTINCT FROM auth.uid() OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
UPDATE public.music_playlist_mappings SET radio_revision=radio_revision+1 WHERE user_id=p_user AND radio_enabled;
END $$;
CREATE FUNCTION public.music_radio_activate(p_user uuid,p_mix uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (p_user IS DISTINCT FROM auth.uid() OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,71));
IF NOT EXISTS(SELECT 1 FROM public.music_playlist_mappings WHERE user_id=p_user AND mix_id=p_mix AND sync_status='ready' AND station_id IS NOT NULL AND spotify_playlist_id IS NOT NULL) THEN RAISE EXCEPTION 'No ready playlist'; END IF;
UPDATE public.music_playlist_mappings SET radio_enabled=false WHERE user_id=p_user AND radio_enabled;
UPDATE public.music_playlist_mappings SET radio_enabled=true,radio_applied_revision=radio_revision,radio_tail_track=NULL,radio_error=NULL WHERE id=(SELECT id FROM public.music_playlist_mappings WHERE user_id=p_user AND mix_id=p_mix AND sync_status='ready' ORDER BY synced_at DESC LIMIT 1);
END $$;
CREATE FUNCTION public.music_radio_claim(p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE m public.music_playlist_mappings; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (p_user IS DISTINCT FROM auth.uid() OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
SELECT * INTO m FROM public.music_playlist_mappings WHERE user_id=p_user AND radio_enabled AND sync_status='ready' FOR UPDATE;
IF NOT FOUND THEN RETURN NULL; END IF;
UPDATE public.music_playlist_mappings SET sync_status='syncing',radio_claim_id=gen_random_uuid(),radio_claim_revision=radio_revision,radio_error=NULL WHERE id=m.id RETURNING * INTO m;
RETURN to_jsonb(m);
END $$;
REVOKE ALL ON FUNCTION public.music_radio_dirty(uuid),public.music_radio_activate(uuid,uuid),public.music_radio_claim(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.music_radio_dirty(uuid),public.music_radio_activate(uuid,uuid),public.music_radio_claim(uuid) TO authenticated,service_role;