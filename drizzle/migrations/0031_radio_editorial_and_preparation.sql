CREATE TABLE public.radio_preparation_preferences (user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE, minutes integer[] NOT NULL DEFAULT ARRAY[20], updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT preparation_lengths CHECK (cardinality(minutes) BETWEEN 1 AND 4 AND minutes <@ ARRAY[10,20,30,45,60,90]));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.radio_preparation_preferences TO authenticated;
GRANT ALL ON public.radio_preparation_preferences TO service_role;
ALTER TABLE public.radio_preparation_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY preparation_owner ON public.radio_preparation_preferences TO authenticated USING (user_id=auth.uid() AND public.is_radio_owner()) WITH CHECK (user_id=auth.uid() AND public.is_radio_owner());
CREATE TABLE public.radio_content_feedback (user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE, station_id text NOT NULL, dimension text NOT NULL CHECK (dimension IN ('preference','difficulty')), value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,episode_id,dimension), CHECK ((dimension='preference' AND value IN ('more','less')) OR (dimension='difficulty' AND value IN ('too_easy','too_hard'))));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.radio_content_feedback TO authenticated;
GRANT ALL ON public.radio_content_feedback TO service_role;
ALTER TABLE public.radio_content_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY feedback_owner ON public.radio_content_feedback TO authenticated USING(user_id=auth.uid() AND public.is_radio_owner()) WITH CHECK(user_id=auth.uid() AND public.is_radio_owner() AND EXISTS(SELECT 1 FROM public.episodes e WHERE e.id=episode_id AND e.user_id=auth.uid() AND NOT e.is_sample AND e.station_id=radio_content_feedback.station_id));
CREATE INDEX radio_feedback_episode_idx ON public.radio_content_feedback(episode_id);
CREATE INDEX radio_feedback_station_idx ON public.radio_content_feedback(user_id,station_id,updated_at DESC);
CREATE TABLE public.radio_generation_runs (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, station_id text NOT NULL, day date NOT NULL, state text NOT NULL CHECK(state IN ('generating','ready','failed','uncertain','blocked')), claim uuid NOT NULL, attempts integer NOT NULL DEFAULT 1, error_code text, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.radio_generation_runs TO authenticated;
GRANT ALL ON public.radio_generation_runs TO service_role;
ALTER TABLE public.radio_generation_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY generation_owner_read ON public.radio_generation_runs FOR SELECT TO authenticated USING(user_id=auth.uid() AND public.is_radio_owner());
CREATE INDEX radio_generation_owner_idx ON public.radio_generation_runs(user_id,day,updated_at DESC);
CREATE OR REPLACE FUNCTION public.radio_generation_claim(p_id uuid,p_owner uuid,p_station text,p_day date,p_claim uuid,p_manual boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.radio_generation_runs; BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (auth.uid() IS DISTINCT FROM p_owner OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role='source_owner') THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF NOT p_manual AND EXISTS(SELECT 1 FROM public.radio_generation_runs WHERE user_id=p_owner AND state='blocked') THEN RETURN false; END IF;
INSERT INTO public.radio_generation_runs(id,user_id,station_id,day,state,claim) VALUES(p_id,p_owner,p_station,p_day,'generating',p_claim) ON CONFLICT DO NOTHING;
SELECT * INTO r FROM public.radio_generation_runs WHERE id=p_id FOR UPDATE;
IF r.user_id<>p_owner THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF r.claim=p_claim AND r.state='generating' THEN RETURN true; END IF;
IF r.state='generating' AND r.updated_at<now()-interval '30 minutes' THEN UPDATE public.radio_generation_runs SET state='uncertain',error_code='interrupted',updated_at=now() WHERE id=p_id; RETURN false; END IF;
IF (r.state='failed' AND r.attempts<3) OR (p_manual AND r.state='blocked') THEN UPDATE public.radio_generation_runs SET state='generating',claim=p_claim,attempts=attempts+1,error_code=NULL,updated_at=now() WHERE id=p_id; RETURN true; END IF;
RETURN false; END $$;
CREATE OR REPLACE FUNCTION public.radio_generation_finish(p_id uuid,p_owner uuid,p_claim uuid,p_state text,p_code text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND (auth.uid() IS DISTINCT FROM p_owner OR NOT public.is_radio_owner()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
IF p_state NOT IN ('ready','failed','uncertain','blocked') THEN RAISE EXCEPTION 'Invalid state'; END IF;
UPDATE public.radio_generation_runs SET state=p_state,error_code=left(p_code,80),updated_at=now() WHERE id=p_id AND user_id=p_owner AND claim=p_claim AND state IN ('generating','uncertain'); RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION public.radio_generation_claim(uuid,uuid,text,date,uuid,boolean), public.radio_generation_finish(uuid,uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.radio_generation_claim(uuid,uuid,text,date,uuid,boolean), public.radio_generation_finish(uuid,uuid,uuid,text,text) TO authenticated,service_role;