CREATE TABLE public.music_discovery_decisions (user_id uuid NOT NULL,source_id uuid NOT NULL,decision text NOT NULL CHECK(decision IN('dismissed')),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,source_id));
REVOKE ALL ON public.music_discovery_decisions FROM PUBLIC,anon,authenticated; GRANT SELECT,INSERT,DELETE ON public.music_discovery_decisions TO authenticated; GRANT ALL ON public.music_discovery_decisions TO service_role;
ALTER TABLE public.music_discovery_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY music_discovery_decisions_owner ON public.music_discovery_decisions FOR ALL TO authenticated USING(user_id=auth.uid() AND public.is_radio_owner()) WITH CHECK(user_id=auth.uid() AND public.is_radio_owner());
ALTER TABLE public.music_stations ADD COLUMN next_refresh_at timestamptz,ADD COLUMN refresh_lock_until timestamptz,ADD COLUMN refresh_status text NOT NULL DEFAULT 'manual',ADD COLUMN refresh_error text;
CREATE INDEX music_stations_refresh_idx ON public.music_stations(next_refresh_at) WHERE refresh_days IS NOT NULL;
CREATE FUNCTION public.music_claim_refresh(p_user uuid) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$ DECLARE sid uuid; BEGIN
SELECT s.id INTO sid FROM public.music_stations s JOIN public.music_playlist_mappings m ON m.station_id=s.id AND m.user_id=p_user AND m.sync_status='ready' JOIN public.music_connections c ON c.user_id=p_user AND coalesce(c.last_error,'')<>'reconnect_required' WHERE s.user_id=p_user AND s.refresh_days IS NOT NULL AND s.next_refresh_at<=now() AND (s.refresh_lock_until IS NULL OR s.refresh_lock_until<now()) ORDER BY s.next_refresh_at LIMIT 1 FOR UPDATE OF s SKIP LOCKED;
IF sid IS NULL THEN RETURN NULL; END IF;
UPDATE public.music_stations SET refresh_lock_until=now()+interval '15 minutes',refresh_status='preparing',refresh_error=NULL WHERE id=sid AND user_id=p_user;
RETURN sid; END $$;
REVOKE ALL ON FUNCTION public.music_claim_refresh(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.music_claim_refresh(uuid) TO service_role;