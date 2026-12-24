CREATE FUNCTION public.listener_station_counts(p_device uuid)
RETURNS TABLE(station_id text, podcast boolean, episode_count bigint, playable_count bigint, latest_episode_at timestamptz)
LANGUAGE sql STABLE SET search_path = public AS $$
 SELECT e.station_id, e.publisher IS NOT NULL, count(*),
 count(*) FILTER (WHERE
   (e.audio_url ~* '^https://([^/@[:space:]?#:]+|\[[0-9a-f:]+\])(:[0-9]{1,5})?([/?#]|$)' AND
    coalesce(substring(e.audio_url from '^https://[^/?#]*:([0-9]+)'), '443')::numeric BETWEEN 0 AND 65535)
   OR (e.audio_path LIKE d.user_id::text || '/%' AND length(e.audio_path)>37)),
 max(e.created_at)
 FROM public.listener_devices d JOIN public.episodes e ON e.user_id=d.user_id
 WHERE d.id=p_device AND d.revoked_at IS NULL AND NOT e.is_sample
 AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=d.user_id AND r.role='source_owner')
 GROUP BY e.station_id, e.publisher IS NOT NULL ORDER BY e.station_id, e.publisher IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.listener_station_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listener_station_counts(uuid) TO service_role;