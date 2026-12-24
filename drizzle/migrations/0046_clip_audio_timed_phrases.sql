CREATE TABLE public.listening_clip_segments (
 clip_id uuid NOT NULL REFERENCES public.listening_clips(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 audio_version text NOT NULL CHECK (audio_version ~ '^[a-f0-9]{64}$'),
 segment_index integer NOT NULL CHECK (segment_index BETWEEN 0 AND 11),
 start_seconds double precision NOT NULL,
 end_seconds double precision NOT NULL,
 text text NOT NULL DEFAULT '' CHECK (length(text)<=2000),
 state text NOT NULL DEFAULT 'generating' CHECK (state IN ('generating','ready','uncertain','blocked')),
 claim uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (clip_id,audio_version,segment_index),
 CHECK (start_seconds>=0 AND end_seconds>start_seconds AND end_seconds-start_seconds<=5.1)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.listening_clip_segments TO authenticated;
GRANT ALL ON public.listening_clip_segments TO service_role;
ALTER TABLE public.listening_clip_segments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner clip phrases" ON public.listening_clip_segments FOR ALL TO authenticated
 USING (user_id=auth.uid() AND public.is_radio_owner() AND EXISTS (SELECT 1 FROM public.listening_clips c WHERE c.id=clip_id AND c.user_id=auth.uid()))
 WITH CHECK (user_id=auth.uid() AND public.is_radio_owner() AND EXISTS (SELECT 1 FROM public.listening_clips c WHERE c.id=clip_id AND c.user_id=auth.uid()));
CREATE INDEX listening_clip_segments_owner ON public.listening_clip_segments(user_id,clip_id);