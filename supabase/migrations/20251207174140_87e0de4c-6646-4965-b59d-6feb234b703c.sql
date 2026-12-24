-- Create video_rooms table to track active video consultations
CREATE TABLE public.video_rooms (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  consultation_id UUID REFERENCES public.consultations(id) ON DELETE CASCADE,
  room_code VARCHAR(20) NOT NULL UNIQUE,
  host_user_id UUID NOT NULL,
  guest_user_id UUID,
  status VARCHAR(20) NOT NULL DEFAULT 'waiting',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ended_at TIMESTAMP WITH TIME ZONE,
  CONSTRAINT valid_status CHECK (status IN ('waiting', 'active', 'ended'))
);

-- Enable Row Level Security
ALTER TABLE public.video_rooms ENABLE ROW LEVEL SECURITY;

-- Policies for video rooms
CREATE POLICY "Users can view their own rooms as host or guest"
ON public.video_rooms
FOR SELECT
USING (auth.uid() = host_user_id OR auth.uid() = guest_user_id);

CREATE POLICY "Users can create rooms"
ON public.video_rooms
FOR INSERT
WITH CHECK (auth.uid() = host_user_id);

CREATE POLICY "Hosts can update their rooms"
ON public.video_rooms
FOR UPDATE
USING (auth.uid() = host_user_id);

CREATE POLICY "Admins can view all rooms"
ON public.video_rooms
FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

-- Create function to generate room codes
CREATE OR REPLACE FUNCTION generate_room_code()
RETURNS VARCHAR(20) AS $$
BEGIN
  RETURN 'WRJ-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8));
END;
$$ LANGUAGE plpgsql;

-- Enable realtime for video_rooms
ALTER PUBLICATION supabase_realtime ADD TABLE public.video_rooms;