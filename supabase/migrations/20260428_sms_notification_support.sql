-- ================================================================
-- Migration: SMS Notification Support for patient_enquiries
-- Run this in Supabase SQL Editor → https://supabase.com/dashboard/project/aedzbijwbwklbbuwpzni/editor
-- ================================================================

-- 1. Add workflow tracking columns (if missing)
ALTER TABLE public.patient_enquiries
  ADD COLUMN IF NOT EXISTS workflow_stage  INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS workflow_state  JSONB   DEFAULT '{}';

-- 2. Index for faster workflow queries
CREATE INDEX IF NOT EXISTS idx_patient_enquiries_workflow_stage
  ON public.patient_enquiries(workflow_stage);

-- 3. SMS / Notification log table
CREATE TABLE IF NOT EXISTS public.patient_sms_logs (
  id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id    UUID         REFERENCES public.patient_enquiries(id) ON DELETE CASCADE,
  phone         TEXT         NOT NULL,
  channel       TEXT         NOT NULL DEFAULT 'sms',   -- 'sms' | 'whatsapp'
  status        TEXT         NOT NULL DEFAULT 'sent',  -- 'sent' | 'failed'
  message_sid   TEXT,                                  -- Twilio SID
  error_message TEXT,
  sent_at       TIMESTAMPTZ  DEFAULT NOW()
);

ALTER TABLE public.patient_sms_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins view sms logs"
  ON public.patient_sms_logs
  FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Edge functions use the service role which bypasses RLS, but add this for safety
CREATE POLICY "Service insert sms logs"
  ON public.patient_sms_logs
  FOR INSERT
  WITH CHECK (true);

-- ================================================================
-- 4. Database Webhook setup (run MANUALLY in Supabase Dashboard)
-- ================================================================
-- Go to: https://supabase.com/dashboard/project/aedzbijwbwklbbuwpzni/database/webhooks
-- Click "Create a new hook"
-- Fill in:
--   Name        : on_new_patient_enquiry_sms
--   Table       : public.patient_enquiries
--   Events      : INSERT
--   Type        : Supabase Edge Functions
--   Edge Function: send-enquiry-sms
--   HTTP Method : POST
-- ================================================================

-- 5. Supabase Secrets to set (via Supabase Dashboard → Settings → Edge Functions → Secrets)
-- ================================================================
-- TWILIO_ACCOUNT_SID   = ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
-- TWILIO_AUTH_TOKEN    = your_twilio_auth_token
-- TWILIO_PHONE_NUMBER  = +14155552671        (your Twilio SMS number)
-- TWILIO_WHATSAPP_NUMBER = +14155238886      (Twilio WhatsApp sandbox or approved number)
-- ================================================================
