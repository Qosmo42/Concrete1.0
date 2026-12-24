CREATE TABLE public.listener_link_codes (code_hash text PRIMARY KEY, user_id uuid NOT NULL, expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes', used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.listener_link_codes TO service_role;
ALTER TABLE public.listener_link_codes ENABLE ROW LEVEL SECURITY;
CREATE INDEX listener_link_codes_user_idx ON public.listener_link_codes(user_id,created_at DESC);
CREATE TABLE public.listener_devices (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, name text NOT NULL, token_hash text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz, revoked_at timestamptz);
GRANT SELECT(id,user_id,name,created_at,last_used_at,revoked_at), UPDATE(revoked_at) ON public.listener_devices TO authenticated;
GRANT ALL ON public.listener_devices TO service_role;
ALTER TABLE public.listener_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY listener_devices_read ON public.listener_devices FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.is_radio_owner()));
CREATE POLICY listener_devices_unlink ON public.listener_devices FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.is_radio_owner())) WITH CHECK (user_id=(select auth.uid()) AND (select public.is_radio_owner()));
CREATE INDEX listener_devices_user_idx ON public.listener_devices(user_id,created_at DESC);
CREATE TABLE public.listener_link_limits (ip_hash text PRIMARY KEY, window_started_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 1);
GRANT ALL ON public.listener_link_limits TO service_role;
ALTER TABLE public.listener_link_limits ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.listener_issue_code(p_hash text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NOT public.is_radio_owner() OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Unauthorized'; END IF;
DELETE FROM public.listener_link_codes WHERE user_id=auth.uid() AND (used_at IS NOT NULL OR expires_at<now());
INSERT INTO public.listener_link_codes(code_hash,user_id) VALUES(p_hash,auth.uid()); END $$;
REVOKE ALL ON FUNCTION public.listener_issue_code(text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.listener_issue_code(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.listener_link_limit(p_ip_hash text) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ DECLARE n integer; BEGIN
DELETE FROM public.listener_link_limits WHERE window_started_at < now()-interval '1 day';
INSERT INTO public.listener_link_limits(ip_hash) VALUES(p_ip_hash) ON CONFLICT(ip_hash) DO UPDATE SET attempts=CASE WHEN listener_link_limits.window_started_at < now()-interval '10 minutes' THEN 1 ELSE listener_link_limits.attempts+1 END,window_started_at=CASE WHEN listener_link_limits.window_started_at < now()-interval '10 minutes' THEN now() ELSE listener_link_limits.window_started_at END RETURNING attempts INTO n; RETURN n<=10; END $$;
CREATE OR REPLACE FUNCTION public.listener_exchange_code(p_hash text,p_token_hash text,p_name text) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$ DECLARE u uuid; d uuid; BEGIN
IF length(p_name)<1 OR length(p_name)>80 OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
UPDATE public.listener_link_codes SET used_at=now() WHERE code_hash=p_hash AND used_at IS NULL AND expires_at>now() AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=listener_link_codes.user_id AND role='source_owner') RETURNING user_id INTO u;
IF u IS NULL THEN RETURN NULL; END IF;
INSERT INTO public.listener_devices(user_id,name,token_hash) VALUES(u,p_name,p_token_hash) RETURNING id INTO d; RETURN d; END $$;
CREATE OR REPLACE FUNCTION public.listener_authenticate(p_hash text) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$ DECLARE d public.listener_devices; BEGIN
UPDATE public.listener_devices SET last_used_at=now() WHERE token_hash=p_hash AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=listener_devices.user_id AND role='source_owner') RETURNING * INTO d;
IF d.id IS NULL THEN RETURN NULL; END IF; RETURN jsonb_build_object('id',d.id,'user_id',d.user_id,'name',d.name); END $$;
CREATE OR REPLACE FUNCTION public.listener_progress(p_device uuid,p_episode uuid,p_position numeric,p_completed boolean) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ DECLARE u uuid; BEGIN
SELECT user_id INTO u FROM public.listener_devices WHERE id=p_device AND revoked_at IS NULL FOR UPDATE;
IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role='source_owner') OR NOT EXISTS(SELECT 1 FROM public.episodes WHERE id=p_episode AND user_id=u AND NOT is_sample) OR p_position<0 OR p_position>10000000 THEN RETURN false; END IF;
INSERT INTO public.playback_progress(user_id,episode_id,position_seconds,completed,updated_at) VALUES(u,p_episode::text,p_position,p_completed,now()) ON CONFLICT(user_id,episode_id) DO UPDATE SET position_seconds=excluded.position_seconds,completed=excluded.completed,updated_at=now();
INSERT INTO public.listening_states(user_id,episode_id,updated_at) VALUES(u,p_episode::text,now()) ON CONFLICT(user_id) DO UPDATE SET episode_id=excluded.episode_id,updated_at=now(); RETURN true; END $$;
CREATE OR REPLACE FUNCTION public.listener_enqueue(p_device uuid,p_episode uuid) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$ DECLARE u uuid; e public.episodes; BEGIN
SELECT user_id INTO u FROM public.listener_devices WHERE id=p_device AND revoked_at IS NULL FOR UPDATE;
IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role='source_owner') THEN RAISE EXCEPTION 'Unauthorized'; END IF;
SELECT * INTO e FROM public.episodes WHERE id=p_episode AND user_id=u AND NOT is_sample;
IF e.id IS NULL OR NOT e.script_final OR coalesce(e.publisher,'')<>'' THEN RAISE EXCEPTION 'Not eligible'; END IF;
RETURN public.worker_enqueue_internal(u,p_episode,'now',e.audio_status='failed' AND e.audio_path IS NULL); END $$;
REVOKE ALL ON FUNCTION public.listener_link_limit(text),public.listener_exchange_code(text,text,text),public.listener_authenticate(text),public.listener_progress(uuid,uuid,numeric,boolean),public.listener_enqueue(uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.listener_link_limit(text),public.listener_exchange_code(text,text,text),public.listener_authenticate(text),public.listener_progress(uuid,uuid,numeric,boolean),public.listener_enqueue(uuid,uuid) TO service_role;
ALTER TABLE public.voice_note_drafts ADD COLUMN captured_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN capture_source text NOT NULL DEFAULT 'web_mic', ADD COLUMN delivery_status text NOT NULL DEFAULT 'pending', ADD COLUMN delivery_attempts integer NOT NULL DEFAULT 0, ADD COLUMN last_delivery_error text, ADD COLUMN delivered_at timestamptz, ADD COLUMN mickeynotes_note_id uuid, ADD COLUMN next_delivery_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN delivery_started_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN delivery_lease_id uuid, ADD COLUMN delivery_lease_until timestamptz;
UPDATE public.voice_note_drafts SET captured_at=created_at;
CREATE INDEX voice_note_delivery_pending_idx ON public.voice_note_drafts(next_delivery_at) WHERE delivery_status='pending';
CREATE TABLE public.listener_capture_claims (capture_id uuid PRIMARY KEY,user_id uuid NOT NULL,lease_id uuid NOT NULL,lease_until timestamptz NOT NULL);
GRANT ALL ON public.listener_capture_claims TO service_role;
ALTER TABLE public.listener_capture_claims ENABLE ROW LEVEL SECURITY;
CREATE INDEX listener_capture_claims_user_idx ON public.listener_capture_claims(user_id);
CREATE OR REPLACE FUNCTION public.listener_claim_capture(p_id uuid,p_user uuid,p_lease uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ DECLARE found_id uuid; BEGIN
DELETE FROM public.listener_capture_claims WHERE lease_until<now()-interval '1 day';
INSERT INTO public.listener_capture_claims VALUES(p_id,p_user,p_lease,now()+interval '3 minutes') ON CONFLICT(capture_id) DO UPDATE SET lease_id=excluded.lease_id,lease_until=excluded.lease_until WHERE listener_capture_claims.user_id=excluded.user_id AND listener_capture_claims.lease_until<now() RETURNING capture_id INTO found_id; RETURN found_id IS NOT NULL; END $$;
CREATE OR REPLACE FUNCTION public.voice_note_delivery_claim(p_id uuid,p_user uuid,p_manual boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$ DECLARE n public.voice_note_drafts; BEGIN
SELECT * INTO n FROM public.voice_note_drafts WHERE id=p_id AND user_id=p_user FOR UPDATE;
IF n.id IS NULL OR n.delivery_status='sent' OR n.delivery_lease_until>now() THEN RETURN NULL; END IF;
IF NOT p_manual AND (n.delivery_status<>'pending' OR n.next_delivery_at>now()) THEN RETURN NULL; END IF;
IF NOT p_manual AND n.delivery_started_at<now()-interval '24 hours' THEN UPDATE public.voice_note_drafts SET delivery_status='failed',last_delivery_error='retry_window_expired' WHERE id=p_id; RETURN NULL; END IF;
UPDATE public.voice_note_drafts SET delivery_status='pending',delivery_attempts=delivery_attempts+1,delivery_started_at=CASE WHEN p_manual AND delivery_status='failed' THEN now() ELSE delivery_started_at END,delivery_lease_id=gen_random_uuid(),delivery_lease_until=now()+interval '2 minutes',next_delivery_at=now()+interval '15 minutes' WHERE id=p_id RETURNING * INTO n; RETURN to_jsonb(n); END $$;
CREATE OR REPLACE FUNCTION public.voice_note_freeze_transcript() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
IF OLD.delivery_attempts>0 AND (NEW.transcript IS DISTINCT FROM OLD.transcript OR NEW.captured_at IS DISTINCT FROM OLD.captured_at OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN RAISE EXCEPTION 'Capture immutable after delivery begins'; END IF; RETURN NEW; END $$;
CREATE TRIGGER voice_note_freeze_transcript BEFORE UPDATE ON public.voice_note_drafts FOR EACH ROW EXECUTE FUNCTION public.voice_note_freeze_transcript();
REVOKE ALL ON FUNCTION public.listener_claim_capture(uuid,uuid,uuid),public.voice_note_delivery_claim(uuid,uuid,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.listener_claim_capture(uuid,uuid,uuid),public.voice_note_delivery_claim(uuid,uuid,boolean) TO service_role;
REVOKE INSERT,UPDATE,DELETE ON public.voice_note_drafts FROM authenticated;
GRANT SELECT ON public.voice_note_drafts TO authenticated;
GRANT ALL ON public.voice_note_drafts TO service_role;