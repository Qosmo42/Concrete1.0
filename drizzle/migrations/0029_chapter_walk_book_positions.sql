CREATE TABLE public.chapter_walk_book_positions (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 book_slug text NOT NULL CHECK (book_slug ~ '^[a-z0-9-]{1,40}$'),
 chapter_number integer NOT NULL CHECK (chapter_number BETWEEN 1 AND 150),
 mode text NOT NULL CHECK (mode IN ('normal','deep')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, book_slug)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chapter_walk_book_positions TO authenticated;
GRANT ALL ON public.chapter_walk_book_positions TO service_role;
ALTER TABLE public.chapter_walk_book_positions ENABLE ROW LEVEL SECURITY;
CREATE POLICY chapter_walk_positions_owner ON public.chapter_walk_book_positions FOR ALL TO authenticated USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_radio_owner())) WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_radio_owner()));