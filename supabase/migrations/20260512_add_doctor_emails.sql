
-- Migration to add email column to doctors table and populate it
ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS email TEXT;

-- Update existing doctors with emails
UPDATE public.doctors SET email = 'rajesh.kumar@waruwenjo.com' WHERE name = 'Dr. Rajesh Kumar';
UPDATE public.doctors SET email = 'priya.sharma@waruwenjo.com' WHERE name = 'Dr. Priya Sharma';
UPDATE public.doctors SET email = 'amit.patel@waruwenjo.com' WHERE name = 'Dr. Amit Patel';
UPDATE public.doctors SET email = 'sarah.khan@waruwenjo.com' WHERE name = 'Dr. Sarah Khan';
UPDATE public.doctors SET email = 'vikram.singh@waruwenjo.com' WHERE name = 'Dr. Vikram Singh';
UPDATE public.doctors SET email = 'support@waruwenjo.com' WHERE email IS NULL;
