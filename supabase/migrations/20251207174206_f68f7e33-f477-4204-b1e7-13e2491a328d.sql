-- Fix the generate_room_code function to have proper search_path
CREATE OR REPLACE FUNCTION generate_room_code()
RETURNS VARCHAR(20) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN 'WRJ-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8));
END;
$$;