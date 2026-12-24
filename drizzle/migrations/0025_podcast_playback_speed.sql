ALTER TABLE public.profiles ADD COLUMN podcast_playback_speed numeric NOT NULL DEFAULT 1;
UPDATE public.profiles SET podcast_playback_speed = playback_speed;
ALTER TABLE public.profiles ADD CONSTRAINT podcast_playback_speed_range CHECK (podcast_playback_speed >= 0.5 AND podcast_playback_speed <= 3);