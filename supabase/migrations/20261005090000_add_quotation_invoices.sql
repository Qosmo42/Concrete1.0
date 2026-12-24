-- Invoice generation belongs to the quotation workflow.  This migration keeps
-- the issued document and its line items immutable snapshots of the quotation.

CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  invoice_year INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id UUID NOT NULL REFERENCES public.quotations(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'cancelled', 'paid', 'partially_paid', 'overdue')),
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  balance_due NUMERIC(14, 2) NOT NULL DEFAULT 0,
  billing_name TEXT NOT NULL,
  billing_email TEXT,
  billing_phone TEXT,
  billing_address TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (quotation_id)
);

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(14, 2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS invoices_created_at_idx ON public.invoices (created_at DESC);
CREATE INDEX IF NOT EXISTS invoice_items_invoice_id_idx ON public.invoice_items (invoice_id);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_sequences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage invoices" ON public.invoices
  USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins manage invoice items" ON public.invoice_items
  USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins manage invoice sequences" ON public.invoice_sequences
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Allocating the sequence and inserting the invoice occur in one transaction,
-- so concurrent staff cannot receive the same invoice number.
CREATE OR REPLACE FUNCTION public.create_invoice_from_quotation(
  p_quotation_id UUID,
  p_due_date DATE DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quotation public.quotations%ROWTYPE;
  v_patient RECORD;
  v_invoice public.invoices%ROWTYPE;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE);
  v_sequence INTEGER;
  v_total NUMERIC(14, 2);
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only administrators can create invoices';
  END IF;

  SELECT * INTO v_quotation FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  SELECT full_name, email, phone, country INTO v_patient
  FROM public.patient_enquiries WHERE id = v_quotation.lead_id;

  SELECT COALESCE(SUM(total_price), 0)::NUMERIC(14, 2) INTO v_total
  FROM public.quotation_items WHERE quotation_id = p_quotation_id;

  INSERT INTO public.invoice_sequences (invoice_year, last_number)
  VALUES (v_year, 1)
  ON CONFLICT (invoice_year) DO UPDATE
    SET last_number = public.invoice_sequences.last_number + 1,
        updated_at = NOW()
  RETURNING last_number INTO v_sequence;

  INSERT INTO public.invoices (
    quotation_id, invoice_number, issue_date, due_date, currency,
    subtotal, total_amount, balance_due, billing_name, billing_email,
    billing_phone, billing_address, created_by
  ) VALUES (
    p_quotation_id,
    format('WWJ-INV-%s-%s', v_year, lpad(v_sequence::TEXT, 6, '0')),
    CURRENT_DATE, p_due_date, COALESCE(v_quotation.currency, 'INR'),
    v_total, v_total, v_total, COALESCE(v_patient.full_name, 'Valued Patient'),
    v_patient.email, v_patient.phone, v_patient.country, auth.uid()
  ) RETURNING * INTO v_invoice;

  INSERT INTO public.invoice_items (invoice_id, description, quantity, unit_price, line_total)
  SELECT v_invoice.id, name, quantity, unit_price, total_price
  FROM public.quotation_items
  WHERE quotation_id = p_quotation_id;

  RETURN v_invoice;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_invoice_from_quotation(UUID, DATE) TO authenticated;
