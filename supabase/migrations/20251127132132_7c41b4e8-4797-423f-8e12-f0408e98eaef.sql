-- Add patient_id to profiles table
ALTER TABLE public.profiles ADD COLUMN patient_id text UNIQUE;

-- Create function to generate patient ID
CREATE OR REPLACE FUNCTION public.generate_patient_id()
RETURNS text
LANGUAGE plpgsql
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

-- Create trigger to auto-generate patient_id
CREATE OR REPLACE FUNCTION public.set_patient_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.patient_id IS NULL THEN
    NEW.patient_id := public.generate_patient_id();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_patient_id_trigger
BEFORE INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.set_patient_id();

-- Create hospitals table
CREATE TABLE public.hospitals (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  address text NOT NULL,
  description text,
  accreditation text,
  image_url text,
  contact_email text,
  contact_phone text,
  facilities jsonb DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.hospitals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view hospitals"
ON public.hospitals FOR SELECT USING (true);

CREATE POLICY "Admins can insert hospitals"
ON public.hospitals FOR INSERT
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update hospitals"
ON public.hospitals FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete hospitals"
ON public.hospitals FOR DELETE
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Create doctors table
CREATE TABLE public.doctors (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  specialty text NOT NULL,
  bio text,
  image_url text,
  hospital_id uuid REFERENCES public.hospitals(id) ON DELETE SET NULL,
  languages text[] DEFAULT ARRAY[]::text[],
  experience_years integer,
  consultation_fee numeric,
  available_for_online boolean DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view doctors"
ON public.doctors FOR SELECT USING (true);

CREATE POLICY "Admins can insert doctors"
ON public.doctors FOR INSERT
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update doctors"
ON public.doctors FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete doctors"
ON public.doctors FOR DELETE
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Create journey stage enum
CREATE TYPE public.journey_stage AS ENUM (
  'visa_process',
  'travel',
  'treatment',
  'payment',
  'post_op',
  'return',
  'follow_up'
);

-- Create consultations table
CREATE TABLE public.consultations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  consultation_type text NOT NULL CHECK (consultation_type IN ('online', 'in_person')),
  scheduled_at timestamp with time zone NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
  notes text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own consultations"
ON public.consultations FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own consultations"
ON public.consultations FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own consultations"
ON public.consultations FOR UPDATE
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own consultations"
ON public.consultations FOR DELETE
USING (auth.uid() = user_id);

-- Create patient_journey table
CREATE TABLE public.patient_journey (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  current_stage journey_stage NOT NULL DEFAULT 'visa_process',
  visa_complete boolean DEFAULT false,
  travel_complete boolean DEFAULT false,
  treatment_complete boolean DEFAULT false,
  payment_complete boolean DEFAULT false,
  postop_complete boolean DEFAULT false,
  return_complete boolean DEFAULT false,
  followup_complete boolean DEFAULT false,
  stage_details jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.patient_journey ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own journey"
ON public.patient_journey FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own journey"
ON public.patient_journey FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can update patient journey"
ON public.patient_journey FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Add triggers for updated_at
CREATE TRIGGER update_hospitals_updated_at
BEFORE UPDATE ON public.hospitals
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_doctors_updated_at
BEFORE UPDATE ON public.doctors
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_consultations_updated_at
BEFORE UPDATE ON public.consultations
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_patient_journey_updated_at
BEFORE UPDATE ON public.patient_journey
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Insert sample hospitals
INSERT INTO public.hospitals (name, city, address, description, accreditation, contact_email, contact_phone, facilities) VALUES
('Apollo Hospitals', 'Chennai', 'Greams Road, Chennai - 600006', 'Leading multi-specialty hospital in India with state-of-the-art facilities', 'JCI Accredited, NABH', 'contact@apollohospitals.com', '+91-44-28290200', '["ICU", "Emergency", "Pharmacy", "Laboratory", "Radiology", "Cardiology", "Neurology"]'::jsonb),
('Fortis Memorial', 'Delhi', 'Sector 62, Noida - 201301', 'Premier healthcare destination for international patients', 'JCI Accredited', 'info@fortis.in', '+91-120-4242444', '["24x7 Emergency", "ICU", "Blood Bank", "Pharmacy", "CT Scan", "MRI"]'::jsonb),
('Max Healthcare', 'Mumbai', 'Saket, New Delhi - 110017', 'Advanced medical care with international standards', 'NABH Accredited', 'contact@maxhealthcare.com', '+91-11-26515050', '["Cancer Center", "Heart Institute", "Neurosciences", "Orthopedics", "Transplant"]'::jsonb);

-- Insert sample doctors
INSERT INTO public.doctors (name, specialty, bio, hospital_id, languages, experience_years, consultation_fee, available_for_online) VALUES
('Dr. Rajesh Kumar', 'Cardiology', 'Senior cardiologist with over 20 years of experience in interventional cardiology and heart surgeries.', (SELECT id FROM public.hospitals WHERE name = 'Apollo Hospitals' LIMIT 1), ARRAY['English', 'Hindi', 'Tamil'], 20, 2000, true),
('Dr. Priya Sharma', 'Orthopedics', 'Specialist in joint replacement and sports medicine with international training.', (SELECT id FROM public.hospitals WHERE name = 'Fortis Memorial' LIMIT 1), ARRAY['English', 'Hindi'], 15, 1800, true),
('Dr. Amit Patel', 'Neurology', 'Expert neurologist focusing on brain and spine surgeries with minimally invasive techniques.', (SELECT id FROM public.hospitals WHERE name = 'Max Healthcare' LIMIT 1), ARRAY['English', 'Hindi', 'Gujarati'], 18, 2200, false),
('Dr. Sarah Khan', 'Oncology', 'Cancer specialist with expertise in chemotherapy and radiation therapy protocols.', (SELECT id FROM public.hospitals WHERE name = 'Apollo Hospitals' LIMIT 1), ARRAY['English', 'Hindi', 'Urdu'], 12, 2500, true),
('Dr. Vikram Singh', 'General Surgery', 'Experienced general surgeon specializing in laparoscopic and robotic surgeries.', (SELECT id FROM public.hospitals WHERE name = 'Fortis Memorial' LIMIT 1), ARRAY['English', 'Hindi', 'Punjabi'], 16, 1500, false);