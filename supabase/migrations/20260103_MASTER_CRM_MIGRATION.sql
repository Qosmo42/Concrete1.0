-- WARUWENJO ADMIN CRM - MASTER SCHEMA MIGRATION
-- Combines ALL CRM tables into one script to avoid dependency errors.
-- Run this ENTIRE script in the Supabase SQL Editor.

-- ==============================================================================
-- PART 1: CORE CRM TABLES (Enquiries, Tasks, Logs)
-- ==============================================================================

-- 1. Admin Activity Logs
CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details JSONB DEFAULT '{}',
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view logs" ON public.admin_activity_logs USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins insert logs" ON public.admin_activity_logs FOR INSERT WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- 2. Patient Enquiries (Leads)
CREATE TABLE IF NOT EXISTS public.patient_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  country TEXT,
  treatment_interest TEXT,
  message TEXT,
  source TEXT DEFAULT 'website',
  status TEXT DEFAULT 'new',
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT,
  budget_range TEXT,
  preferred_date DATE,
  urgency TEXT DEFAULT 'standard',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.patient_enquiries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public insert enquiries" ON public.patient_enquiries FOR INSERT WITH CHECK (true);
CREATE POLICY "Admins manage enquiries" ON public.patient_enquiries USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 3. CRM Tasks
CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  related_entity_type TEXT,
  related_entity_id UUID,
  priority TEXT DEFAULT 'medium',
  status TEXT DEFAULT 'pending',
  due_date DATE,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage tasks" ON public.crm_tasks USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 4. CRM Communication Logs
CREATE TABLE IF NOT EXISTS public.crm_communications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  channel TEXT NOT NULL,
  direction TEXT NOT NULL,
  subject TEXT,
  content TEXT NOT NULL,
  status TEXT DEFAULT 'sent',
  sent_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.crm_communications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage communications" ON public.crm_communications USING (public.has_role(auth.uid(), 'admin'::app_role));

-- ==============================================================================
-- PART 2: MODULE TABLES (Travel, Finance, Inventory, etc.)
-- ==============================================================================

-- 5. Travel Bookings
CREATE TABLE IF NOT EXISTS public.travel_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_name TEXT NOT NULL,
  type TEXT NOT NULL,
  provider TEXT NOT NULL,
  reference TEXT,
  date DATE,
  status TEXT DEFAULT 'Pending',
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.travel_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage travel" ON public.travel_bookings USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 6. Consent Forms
CREATE TABLE IF NOT EXISTS public.consent_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_name TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT DEFAULT 'Pending',
  signed_at TIMESTAMPTZ,
  version TEXT DEFAULT '1.0',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.consent_forms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage consents" ON public.consent_forms USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 7. Disputes
CREATE TABLE IF NOT EXISTS public.disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_name TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT DEFAULT 'Medium',
  status TEXT DEFAULT 'Open',
  subject TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage disputes" ON public.disputes USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 8. Agreements
CREATE TABLE IF NOT EXISTS public.agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_name TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT DEFAULT 'Draft',
  valid_until DATE,
  version TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.agreements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage agreements" ON public.agreements USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 9. Finance Records
CREATE TABLE IF NOT EXISTS public.finance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  entity_name TEXT NOT NULL,
  type TEXT NOT NULL,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Unpaid',
  date DATE NOT NULL,
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.finance_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage finance" ON public.finance_records USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 10. Transport Teams
CREATE TABLE IF NOT EXISTS public.transport_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  vehicle TEXT,
  status TEXT DEFAULT 'Available',
  contact TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.transport_teams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage transport" ON public.transport_teams USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 11. Patient Arrivals
CREATE TABLE IF NOT EXISTS public.patient_arrivals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_name TEXT,
  flight_number TEXT,
  carrier TEXT,
  arrival_date DATE,
  arrival_time TIME,
  country_code TEXT,
  status TEXT DEFAULT 'Expected',
  assigned_transport_id UUID REFERENCES public.transport_teams(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.patient_arrivals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage arrivals" ON public.patient_arrivals USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 12. Inventory Items
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  stock INTEGER DEFAULT 0,
  unit TEXT DEFAULT 'pcs',
  sku TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage inventory" ON public.inventory_items USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 13. Expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  date DATE NOT NULL,
  status TEXT DEFAULT 'Pending',
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage expenses" ON public.expenses USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 14. Medical Files
CREATE TABLE IF NOT EXISTS public.medical_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER,
  uploaded_at TIMESTAMPTZ DEFAULT NOW(),
  category TEXT,
  patient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  lead_id UUID REFERENCES public.patient_enquiries(id) ON DELETE SET NULL,
  secure_url TEXT NOT NULL,
  status TEXT DEFAULT 'Secure'
);
ALTER TABLE public.medical_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage files" ON public.medical_files USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 15. Visa Invitations
CREATE TABLE IF NOT EXISTS public.visa_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  traveler_name TEXT NOT NULL,
  passport_number TEXT NOT NULL,
  nationality TEXT,
  purpose TEXT,
  start_date DATE,
  end_date DATE,
  status TEXT DEFAULT 'Draft',
  verification_code TEXT,
  content TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.visa_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage visas" ON public.visa_invitations USING (public.has_role(auth.uid(), 'admin'::app_role));

-- ==============================================================================
-- PART 3: UTILITIES & TRIGGERS
-- ==============================================================================

-- Triggers for updated_at
CREATE TRIGGER update_patient_enquiries_timestamp BEFORE UPDATE ON public.patient_enquiries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_crm_tasks_timestamp BEFORE UPDATE ON public.crm_tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_travel_bookings_timestamp BEFORE UPDATE ON public.travel_bookings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_disputes_timestamp BEFORE UPDATE ON public.disputes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Admin Helper Function
CREATE OR REPLACE FUNCTION public.make_user_admin(user_email TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  target_user_id UUID;
BEGIN
  SELECT id INTO target_user_id FROM auth.users WHERE email = user_email;
  
  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'User with email % not found', user_email;
  END IF;
  
  INSERT INTO public.user_roles (user_id, role)
  VALUES (target_user_id, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;
