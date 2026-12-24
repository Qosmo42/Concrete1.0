-- 20260530_whatsapp_crm_schema.sql
-- Migration to support wacrm WhatsApp Integration
 
-- 1. EXTEND EXISTING TABLES WITH WHATSAPP COLUMNS
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS whatsapp_phone TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS wa_contact_id TEXT;
 
ALTER TABLE public.patient_enquiries
  ADD COLUMN IF NOT EXISTS whatsapp_phone TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT true;
 
-- 2. CREATE WA_CONVERSATIONS TABLE
CREATE TABLE IF NOT EXISTS public.wa_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  enquiry_id UUID REFERENCES public.patient_enquiries(id) ON DELETE SET NULL,
  phone TEXT NOT NULL,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'open', -- 'open', 'snoozed', 'resolved'
  unread_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on conversations
ALTER TABLE public.wa_conversations ENABLE ROW LEVEL SECURITY;
 
-- 3. CREATE WA_MESSAGES TABLE
CREATE TABLE IF NOT EXISTS public.wa_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.wa_conversations(id) ON DELETE CASCADE NOT NULL,
  direction TEXT NOT NULL, -- 'inbound', 'outbound'
  content TEXT,
  message_type TEXT DEFAULT 'text', -- 'text', 'image', 'document', 'template'
  media_url TEXT,
  status TEXT DEFAULT 'sent', -- 'sent', 'delivered', 'read', 'failed'
  meta_message_id TEXT UNIQUE, -- for deduplication
  sent_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on messages
ALTER TABLE public.wa_messages ENABLE ROW LEVEL SECURITY;
 
-- 4. CREATE WA_NOTES TABLE (Internal team notes)
CREATE TABLE IF NOT EXISTS public.wa_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.wa_conversations(id) ON DELETE CASCADE NOT NULL,
  content TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on internal notes
ALTER TABLE public.wa_notes ENABLE ROW LEVEL SECURITY;
 
-- 5. CREATE WA_BROADCASTS TABLE
CREATE TABLE IF NOT EXISTS public.wa_broadcasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  template_name TEXT NOT NULL,
  template_language TEXT DEFAULT 'en',
  status TEXT DEFAULT 'draft', -- 'draft', 'sending', 'completed', 'failed'
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on broadcasts
ALTER TABLE public.wa_broadcasts ENABLE ROW LEVEL SECURITY;
 
-- 6. CREATE WA_BROADCAST_RECIPIENTS TABLE
CREATE TABLE IF NOT EXISTS public.wa_broadcast_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id UUID REFERENCES public.wa_broadcasts(id) ON DELETE CASCADE NOT NULL,
  patient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  enquiry_id UUID REFERENCES public.patient_enquiries(id) ON DELETE SET NULL,
  phone TEXT NOT NULL,
  status TEXT DEFAULT 'pending', -- 'pending', 'sent', 'delivered', 'read', 'failed'
  meta_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on recipients
ALTER TABLE public.wa_broadcast_recipients ENABLE ROW LEVEL SECURITY;
 
-- 7. CREATE WA_AUTOMATIONS TABLE
CREATE TABLE IF NOT EXISTS public.wa_automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL, -- 'lead_created', 'status_changed', 'keyword_detected'
  trigger_conditions JSONB DEFAULT '{}'::jsonb,
  action_type TEXT NOT NULL, -- 'send_message', 'assign_agent'
  action_payload JSONB DEFAULT '{}'::jsonb,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on automations
ALTER TABLE public.wa_automations ENABLE ROW LEVEL SECURITY;
 
-- 8. CREATE WA_AUTOMATION_LOGS TABLE
CREATE TABLE IF NOT EXISTS public.wa_automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  automation_id UUID REFERENCES public.wa_automations(id) ON DELETE CASCADE NOT NULL,
  entity_type TEXT NOT NULL, -- 'enquiry', 'patient'
  entity_id UUID NOT NULL,
  status TEXT NOT NULL, -- 'success', 'failed'
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
 
-- Enable RLS on automation logs
ALTER TABLE public.wa_automation_logs ENABLE ROW LEVEL SECURITY;
 
-- RLS POLICIES FOR ADMINS & ASSIGNED AGENTS
-- RLS - wa_conversations
CREATE POLICY "Admins can manage all conversations"
  ON public.wa_conversations FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
CREATE POLICY "Agents can view and update assigned conversations"
  ON public.wa_conversations FOR SELECT
  USING (assigned_to = auth.uid());
 
CREATE POLICY "Agents can update their assigned conversations"
  ON public.wa_conversations FOR UPDATE
  USING (assigned_to = auth.uid())
  WITH CHECK (assigned_to = auth.uid());
 
-- RLS - wa_messages
CREATE POLICY "Admins can manage all messages"
  ON public.wa_messages FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
CREATE POLICY "Agents can view messages of assigned conversations"
  ON public.wa_messages FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.wa_conversations
    WHERE wa_conversations.id = wa_messages.conversation_id AND wa_conversations.assigned_to = auth.uid()
  ));
 
CREATE POLICY "Agents can insert messages in assigned conversations"
  ON public.wa_messages FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.wa_conversations
    WHERE wa_conversations.id = wa_messages.conversation_id AND wa_conversations.assigned_to = auth.uid()
  ));
 
-- RLS - wa_notes
CREATE POLICY "Admins can manage all notes"
  ON public.wa_notes FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
CREATE POLICY "Agents can view and insert notes for assigned conversations"
  ON public.wa_notes FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.wa_conversations
    WHERE wa_conversations.id = wa_notes.conversation_id AND wa_conversations.assigned_to = auth.uid()
  ));
 
-- RLS - broadcasts (Admins only)
CREATE POLICY "Only admins can manage broadcasts"
  ON public.wa_broadcasts FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
CREATE POLICY "Only admins can manage broadcast recipients"
  ON public.wa_broadcast_recipients FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
-- RLS - automations (Admins only)
CREATE POLICY "Only admins can manage automations"
  ON public.wa_automations FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
-- RLS - automation logs (Admins & support read-only)
CREATE POLICY "Admins manage automation logs"
  ON public.wa_automation_logs FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role));
 
CREATE POLICY "Support/Agents can view automation logs"
  ON public.wa_automation_logs FOR SELECT
  USING (true);
 
-- UPDATED_AT TRIGGERS
CREATE TRIGGER update_wa_conversations_timestamp
  BEFORE UPDATE ON public.wa_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
