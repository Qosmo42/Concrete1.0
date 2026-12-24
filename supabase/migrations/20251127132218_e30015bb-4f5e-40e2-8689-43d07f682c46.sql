-- Fix search_path for generate_patient_id function
CREATE OR REPLACE FUNCTION public.generate_patient_id()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id text;
  id_exists boolean;
BEGIN
  LOOP
    new_id := 'WRJ-' || LPAD(floor(random() * 999999)::text, 6, '0');
    SELECT EXISTS(SELECT 1 FROM public.profiles WHERE patient_id = new_id) INTO id_exists;
    EXIT WHEN NOT id_exists;
  END LOOP;
  RETURN new_id;
END;
$$;