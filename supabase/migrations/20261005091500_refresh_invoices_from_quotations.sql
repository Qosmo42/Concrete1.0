-- An invoice remains linked to its quotation in this CRM. Re-generating it
-- refreshes its billable lines while retaining the original invoice number.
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
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Only administrators can create invoices'; END IF;
  SELECT * INTO v_quotation FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quotation not found'; END IF;
  SELECT full_name, email, phone, country INTO v_patient FROM public.patient_enquiries WHERE id = v_quotation.lead_id;
  SELECT COALESCE(SUM(total_price), 0)::NUMERIC(14, 2) INTO v_total FROM public.quotation_items WHERE quotation_id = p_quotation_id;

  SELECT * INTO v_invoice FROM public.invoices WHERE quotation_id = p_quotation_id FOR UPDATE;
  IF FOUND THEN
    UPDATE public.invoices SET
      due_date = COALESCE(p_due_date, due_date), currency = COALESCE(v_quotation.currency, currency),
      subtotal = v_total, total_amount = v_total, balance_due = GREATEST(v_total - amount_paid, 0),
      billing_name = COALESCE(v_patient.full_name, billing_name), billing_email = v_patient.email,
      billing_phone = v_patient.phone, billing_address = v_patient.country, updated_at = NOW()
    WHERE id = v_invoice.id RETURNING * INTO v_invoice;
    DELETE FROM public.invoice_items WHERE invoice_id = v_invoice.id;
  ELSE
    INSERT INTO public.invoice_sequences (invoice_year, last_number) VALUES (v_year, 1)
    ON CONFLICT (invoice_year) DO UPDATE SET last_number = public.invoice_sequences.last_number + 1, updated_at = NOW()
    RETURNING last_number INTO v_sequence;
    INSERT INTO public.invoices (quotation_id, invoice_number, issue_date, due_date, currency, subtotal, total_amount, balance_due, billing_name, billing_email, billing_phone, billing_address, created_by)
    VALUES (p_quotation_id, format('WWJ-INV-%s-%s', v_year, lpad(v_sequence::TEXT, 6, '0')), CURRENT_DATE, p_due_date, COALESCE(v_quotation.currency, 'INR'), v_total, v_total, v_total, COALESCE(v_patient.full_name, 'Valued Patient'), v_patient.email, v_patient.phone, v_patient.country, auth.uid())
    RETURNING * INTO v_invoice;
  END IF;

  INSERT INTO public.invoice_items (invoice_id, description, quantity, unit_price, line_total)
  SELECT v_invoice.id, name, quantity, unit_price, total_price FROM public.quotation_items WHERE quotation_id = p_quotation_id;
  RETURN v_invoice;
END;
$$;
