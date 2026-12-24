REVOKE ALL ON public.music_connections,public.music_oauth_flows,public.music_preferences,public.music_candidates,public.music_stations,public.music_mixes,public.music_feedback,public.music_playlist_mappings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.music_preferences,public.music_candidates,public.music_stations TO authenticated;
GRANT SELECT,DELETE ON public.music_mixes TO authenticated;
GRANT SELECT ON public.music_feedback,public.music_playlist_mappings TO authenticated;
GRANT ALL ON public.music_connections,public.music_oauth_flows,public.music_preferences,public.music_candidates,public.music_stations,public.music_mixes,public.music_feedback,public.music_playlist_mappings TO service_role;