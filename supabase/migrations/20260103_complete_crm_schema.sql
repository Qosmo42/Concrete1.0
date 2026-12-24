-- WARUWENJO ADMIN CRM - COMPLETE SCHEMA MIGRATION
-- This migration fills in all missing tables to match the frontend types
-- Tables added: Travel, Finance, Logistics, Inventory, Legal, Agreements

-- 1. TRAVEL BOOKINGS
CREATE TABLE IF NOT EXISTS public.travel_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'Flight', 'Hotel', 'Transfer'
  provider TEXT NOT NULL,
  reference TEXT,
  date DATE,
  status TEXT DEFAULT 'Pending', -- 'Confirmed', 'Pending', 'Cancelled'
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.travel_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage travel" ON public.travel_bookings USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 2. CONSENT FORMS (Legal)
CREATE TABLE IF NOT EXISTS public.consent_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'Surgical', 'Data Privacy', 'HIPAA'
  status TEXT DEFAULT 'Pending',
  signed_at TIMESTAMPTZ,
  version TEXT DEFAULT '1.0',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.consent_forms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage consents" ON public.consent_forms USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 3. DISPUTES
CREATE TABLE IF NOT EXISTS public.disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_name TEXT NOT NULL,
  category TEXT NOT NULL, -- 'Service Quality', 'Billing', etc.
  priority TEXT DEFAULT 'Medium',
  status TEXT DEFAULT 'Open',
  subject TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage disputes" ON public.disputes USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 4. AGREEMENTS (Partners)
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

-- 5. FINANCE RECORDS
CREATE TABLE IF NOT EXISTS public.finance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  entity_name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'Invoice', 'Payment', 'Refund'
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Unpaid',
  date DATE NOT NULL,
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.finance_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage finance" ON public.finance_records USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 6. TRANSPORT / LOGISTICS TEAMS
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

-- 7. PATIENT ARRIVALS (Logistics)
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

-- 8. INVENTORY ITEMS
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'Sample', 'Collateral'
  stock INTEGER DEFAULT 0,
  unit TEXT DEFAULT 'pcs',
  sku TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage inventory" ON public.inventory_items USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 9. EXPENSES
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

-- 10. MEDICAL FILES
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

-- 11. VISA INVITATIONS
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

-- Triggers for updated_at
CREATE TRIGGER update_travel_bookings_timestamp BEFORE UPDATE ON public.travel_bookings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_disputes_timestamp BEFORE UPDATE ON public.disputes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
