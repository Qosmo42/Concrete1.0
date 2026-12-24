CREATE TABLE public.voice_note_drafts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  transcript text NOT NULL CHECK (char_length(btrim(transcript)) BETWEEN 1 AND 8000),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.voice_note_drafts TO authenticated;
GRANT ALL ON public.voice_note_drafts TO service_role;
ALTER TABLE public.voice_note_drafts ENABLE ROW LEVEL SECURITY;
CREATE INDEX voice_note_drafts_owner_created_idx ON public.voice_note_drafts(user_id, created_at DESC);
CREATE POLICY "Radio owner voice notes" ON public.voice_note_drafts FOR ALL TO authenticated
USING ((SELECT auth.uid()) = user_id AND (SELECT public.is_radio_owner()))
WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT public.is_radio_owner()));