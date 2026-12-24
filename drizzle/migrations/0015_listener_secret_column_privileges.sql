REVOKE ALL ON public.listener_devices FROM anon,authenticated;
GRANT SELECT(id,user_id,name,created_at,last_used_at,revoked_at), UPDATE(revoked_at) ON public.listener_devices TO authenticated;
REVOKE ALL ON public.listener_link_codes,public.listener_link_limits,public.listener_capture_claims FROM anon,authenticated;
REVOKE ALL ON public.voice_note_drafts FROM anon,authenticated;
GRANT SELECT ON public.voice_note_drafts TO authenticated;
GRANT ALL ON public.listener_devices,public.listener_link_codes,public.listener_link_limits,public.listener_capture_claims,public.voice_note_drafts TO service_role;
CREATE INDEX listener_link_limits_expiry_idx ON public.listener_link_limits(window_started_at);
CREATE INDEX listener_capture_claims_expiry_idx ON public.listener_capture_claims(lease_until);