-- =============================================================
-- Communication Hub - Email Template System Migration
-- Adds structured email fields to communication_templates
-- =============================================================

-- Add new structured email fields
ALTER TABLE public.communication_templates
  ADD COLUMN IF NOT EXISTS template_name TEXT,
  ADD COLUMN IF NOT EXISTS target_audience TEXT DEFAULT 'Patient',
  ADD COLUMN IF NOT EXISTS email_title TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS email_subtitle TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS email_content TEXT;

-- Populate email_content from body for existing records
UPDATE public.communication_templates
SET
  email_content = body,
  template_name = title,
  target_audience = target
WHERE email_content IS NULL AND body IS NOT NULL;

-- Expand category constraint to include all required audiences
ALTER TABLE public.communication_templates
  DROP CONSTRAINT IF EXISTS communication_templates_category_check;

-- Expand target constraint
ALTER TABLE public.communication_templates
  DROP CONSTRAINT IF EXISTS communication_templates_target_check;

-- Create master_email_template table for admin-editable branding
CREATE TABLE IF NOT EXISTS public.master_email_template (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'WaruWenJo Master Template',
  description TEXT,
  html_template TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Enable RLS
ALTER TABLE public.master_email_template ENABLE ROW LEVEL SECURITY;

-- Admins can do everything
CREATE POLICY "Admins manage master template"
ON public.master_email_template
FOR ALL
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- All authenticated users can read
CREATE POLICY "Authenticated read master template"
ON public.master_email_template FOR SELECT
USING (auth.uid() IS NOT NULL);

-- Trigger for updated_at
CREATE TRIGGER update_master_email_template_timestamp
BEFORE UPDATE ON public.master_email_template
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
