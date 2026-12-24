-- ============================================================
-- Fix: Enable public read access for exchange_rates table
-- Run this in: https://supabase.com/dashboard/project/aedzbijwbwklbbuwpzni/sql/new
-- ============================================================

-- Step 1: Make sure RLS is enabled on the table
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop old policy if it exists (clean slate)
DROP POLICY IF EXISTS "Allow public read access for exchange rates" ON public.exchange_rates;

-- Step 3: Create the SELECT policy for all users (anon + authenticated)
CREATE POLICY "Allow public read access for exchange rates"
ON public.exchange_rates
FOR SELECT
USING (true);

-- Step 4: Verify the policy was created
SELECT policyname, cmd, qual
FROM pg_policies
WHERE tablename = 'exchange_rates';
