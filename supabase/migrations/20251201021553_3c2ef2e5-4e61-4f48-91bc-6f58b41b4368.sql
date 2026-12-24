-- Add country and language preferences to profiles table
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS preferred_country TEXT DEFAULT 'USA',
ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'en',
ADD COLUMN IF NOT EXISTS preferred_currency TEXT DEFAULT 'USD';