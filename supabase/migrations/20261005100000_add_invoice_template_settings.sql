-- Company and payment details used by invoice-template placeholders.
CREATE TABLE IF NOT EXISTS public.billing_settings (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  company_cin TEXT,
  company_gstin TEXT,
  bank_name TEXT,
  bank_account TEXT,
  bank_ifsc TEXT,
  upi_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.billing_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage billing settings" ON public.billing_settings
  USING (public.has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.billing_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;
