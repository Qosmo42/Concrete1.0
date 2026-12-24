-- CRM Communication Templates Table
-- Enables persistence for custom outreach templates

CREATE TABLE IF NOT EXISTS public.communication_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT DEFAULT 'General',
  target TEXT DEFAULT 'Patient',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Enable RLS
ALTER TABLE public.communication_templates ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Admins manage templates" 
ON public.communication_templates 
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_communication_templates_timestamp 
BEFORE UPDATE ON public.communication_templates 
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
