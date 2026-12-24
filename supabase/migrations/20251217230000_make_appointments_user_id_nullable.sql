-- Make user_id nullable in appointments table to allow guest bookings
ALTER TABLE public.appointments ALTER COLUMN user_id DROP NOT NULL;

-- Update RLS policies to allow guest appointments
DROP POLICY IF EXISTS "Users can insert their own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can view their own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can update their own appointments" ON public.appointments;

-- Allow anyone to insert appointments (for guest bookings)
CREATE POLICY "Anyone can insert appointments"
  ON public.appointments FOR INSERT
  TO public
  WITH CHECK (true);

-- Users can view their own appointments, admins can view all
CREATE POLICY "Users can view appointments"
  ON public.appointments FOR SELECT
  TO public
  USING (
    auth.uid() = user_id OR
    auth.uid() IS NULL OR
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'admin'
    )
  );

-- Users can update their own appointments, admins can update all
CREATE POLICY "Users can update appointments"
  ON public.appointments FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id OR
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'admin'
    )
  );