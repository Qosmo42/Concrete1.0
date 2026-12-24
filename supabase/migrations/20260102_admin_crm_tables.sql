-- CRM Admin Tables Migration
-- This migration adds tables specific to the WaruWenJo Admin CRM

-- Admin Activity Logs Table (for tracking admin actions)
CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL, -- 'doctor', 'hospital', 'appointment', 'user', etc.
  entity_id UUID,
  details JSONB DEFAULT '{}',
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Only admins can view activity logs"
ON public.admin_activity_logs FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Only admins can insert activity logs"
ON public.admin_activity_logs FOR INSERT
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Patient Enquiries Table (for CRM lead management)
CREATE TABLE IF NOT EXISTS public.patient_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  country TEXT,
  treatment_interest TEXT,
  message TEXT,
  source TEXT DEFAULT 'website', -- 'website', 'referral', 'social', 'phone'
  status TEXT DEFAULT 'new', -- 'new', 'contacted', 'qualified', 'converted', 'lost'
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT,
  budget_range TEXT,
  preferred_date DATE,
  urgency TEXT DEFAULT 'standard', -- 'emergency', 'urgent', 'standard', 'flexible'
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.patient_enquiries ENABLE ROW LEVEL SECURITY;

-- Anyone can submit an enquiry (for public forms)
CREATE POLICY "Anyone can insert enquiries"
ON public.patient_enquiries FOR INSERT
WITH CHECK (true);

-- Only admins can view and manage enquiries
CREATE POLICY "Admins can view all enquiries"
ON public.patient_enquiries FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update enquiries"
ON public.patient_enquiries FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete enquiries"
ON public.patient_enquiries FOR DELETE
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- CRM Tasks Table (for admin task management)
CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  related_entity_type TEXT, -- 'enquiry', 'appointment', 'patient', etc.
  related_entity_id UUID,
  priority TEXT DEFAULT 'medium', -- 'low', 'medium', 'high', 'urgent'
  status TEXT DEFAULT 'pending', -- 'pending', 'in_progress', 'completed', 'cancelled'
  due_date DATE,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all tasks"
ON public.crm_tasks FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can insert tasks"
ON public.crm_tasks FOR INSERT
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update tasks"
ON public.crm_tasks FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete tasks"
ON public.crm_tasks FOR DELETE
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- CRM Communication Logs (for tracking all communications)
CREATE TABLE IF NOT EXISTS public.crm_communications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL, -- 'enquiry', 'patient', 'doctor', 'hospital'
  entity_id UUID NOT NULL,
  channel TEXT NOT NULL, -- 'email', 'phone', 'whatsapp', 'in_person'
  direction TEXT NOT NULL, -- 'inbound', 'outbound'
  subject TEXT,
  content TEXT NOT NULL,
  status TEXT DEFAULT 'sent', -- 'draft', 'sent', 'delivered', 'read', 'failed'
  sent_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.crm_communications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all communications"
ON public.crm_communications FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can insert communications"
ON public.crm_communications FOR INSERT
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Admin policies for profiles (allowing admins to view all profiles)
CREATE POLICY "Admins can view all profiles"
ON public.profiles FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update all profiles"
ON public.profiles FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Admin policies for appointments (allowing admins to view all appointments)
CREATE POLICY "Admins can view all appointments"
ON public.appointments FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update all appointments"
ON public.appointments FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete appointments"
ON public.appointments FOR DELETE
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Admin policies for consultations
CREATE POLICY "Admins can view all consultations"
ON public.consultations FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update all consultations"
ON public.consultations FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Triggers for updated_at
CREATE TRIGGER update_patient_enquiries_updated_at
BEFORE UPDATE ON public.patient_enquiries
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_crm_tasks_updated_at
BEFORE UPDATE ON public.crm_tasks
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create an initial admin user role function
-- Call this after creating the first admin user in Supabase Auth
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

-- Index for faster lookups
CREATE INDEX IF NOT EXISTS idx_patient_enquiries_status ON public.patient_enquiries(status);
CREATE INDEX IF NOT EXISTS idx_patient_enquiries_created_at ON public.patient_enquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_status ON public.crm_tasks(status);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_due_date ON public.crm_tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_admin_id ON public.admin_activity_logs(admin_id);
CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_created_at ON public.admin_activity_logs(created_at DESC);
