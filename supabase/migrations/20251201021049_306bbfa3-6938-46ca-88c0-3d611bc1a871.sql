-- Add admin RLS policies for appointments table
CREATE POLICY "Admins can view all appointments" 
ON public.appointments 
FOR SELECT 
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update any appointment" 
ON public.appointments 
FOR UPDATE 
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Add admin RLS policies for consultations table
CREATE POLICY "Admins can view all consultations" 
ON public.consultations 
FOR SELECT 
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update any consultation" 
ON public.consultations 
FOR UPDATE 
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Add admin RLS policy for profiles table
CREATE POLICY "Admins can view all profiles" 
ON public.profiles 
FOR SELECT 
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Add admin SELECT policy for patient_journey table (UPDATE already exists)
CREATE POLICY "Admins can view all patient journeys" 
ON public.patient_journey 
FOR SELECT 
USING (public.has_role(auth.uid(), 'admin'::app_role));