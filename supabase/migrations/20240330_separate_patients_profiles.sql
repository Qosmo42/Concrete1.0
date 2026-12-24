-- 1. Create Patients Table
CREATE TABLE IF NOT EXISTS public.patients (
  id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_id VARCHAR(50) UNIQUE DEFAULT generate_patient_id(),
  medical_history TEXT,
  preferred_country TEXT,
  preferred_currency TEXT,
  preferred_language TEXT,
  date_of_birth DATE,
  gender TEXT CHECK (gender IN ('Male', 'Female', 'Other', 'Prefer Not to Say')),
  blood_group VARCHAR(10),
  allergies TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Migrate existing data from profiles to patients
INSERT INTO public.patients (
  id,
  patient_id,
  medical_history,
  preferred_country,
  preferred_currency,
  preferred_language
)
SELECT 
  id,
  patient_id,
  medical_history,
  preferred_country,
  preferred_currency,
  preferred_language
FROM public.profiles
WHERE patient_id IS NOT NULL 
   OR medical_history IS NOT NULL 
   OR preferred_country IS NOT NULL;

-- 3. Drop migrated columns from profiles
ALTER TABLE public.profiles 
  DROP COLUMN IF EXISTS patient_id,
  DROP COLUMN IF EXISTS medical_history,
  DROP COLUMN IF EXISTS preferred_country,
  DROP COLUMN IF EXISTS preferred_currency,
  DROP COLUMN IF EXISTS preferred_language;

-- 4. Enable RLS and setup policies for Patients Table
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own patient record" 
ON public.patients FOR SELECT 
USING (auth.uid() = id);

CREATE POLICY "Users can update own patient record" 
ON public.patients FOR UPDATE 
USING (auth.uid() = id);

CREATE POLICY "Users can insert own patient record" 
ON public.patients FOR INSERT 
WITH CHECK (auth.uid() = id);

-- Allow admins/service roles (we fallback to 'true' for service_role or admin check if exists).
-- If there's an app_role enum, we can use it. Since CRM uses service_role key, it ignores RLS.

-- 5. Trigger for updated_at
CREATE OR REPLACE FUNCTION update_patients_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER patients_updated_at
BEFORE UPDATE ON public.patients
FOR EACH ROW
EXECUTE FUNCTION update_patients_updated_at();
