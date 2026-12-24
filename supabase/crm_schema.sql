
-- Create Enum Types
CREATE TYPE case_status AS ENUM (
  'lead', 
  'contacted', 
  'documents_collected', 
  'medical_review', 
  'plan_proposed', 
  'visa', 
  'travel', 
  'treatment', 
  'post_op', 
  'closed'
);

CREATE TYPE case_priority AS ENUM ('low', 'medium', 'high');

CREATE TYPE payment_status AS ENUM ('pending', 'completed', 'failed', 'refunded');

CREATE TYPE payment_type AS ENUM ('consultation', 'treatment_advance', 'treatment_final');

-- MEDICAL CASES TABLE (The Core CRM Entity)
CREATE TABLE IF NOT EXISTS medical_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES profiles(id) NOT NULL,
  title TEXT NOT NULL, -- e.g., "Knee Replacement Inquiry"
  status case_status DEFAULT 'lead',
  priority case_priority DEFAULT 'medium',
  assigned_to UUID REFERENCES auth.users(id), -- Admin assigned
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- CASE NOTES (Timeline)
CREATE TABLE IF NOT EXISTS case_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID REFERENCES medical_cases(id) ON DELETE CASCADE,
  author_id UUID REFERENCES auth.users(id),
  content TEXT NOT NULL,
  is_internal BOOLEAN DEFAULT FALSE, -- If true, hidden from patient
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- CASE DOCUMENTS
CREATE TABLE IF NOT EXISTS case_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID REFERENCES medical_cases(id) ON DELETE CASCADE,
  uploader_id UUID REFERENCES auth.users(id),
  name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  document_type TEXT, -- report, visa, invoice, etc.
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- PAYMENTS TABLE
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id),
  amount DECIMAL(10, 2) NOT NULL,
  currency TEXT DEFAULT 'USD',
  status payment_status DEFAULT 'pending',
  type payment_type NOT NULL,
  reference_id UUID, -- Can point to consultation_id or medical_case_id
  transaction_id TEXT, -- Mock Gateway ID
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add Policies (RLS)
ALTER TABLE medical_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- Medical Cases Policies
CREATE POLICY "Admins can view all cases" ON medical_cases
  FOR SELECT USING (auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'admin'));

CREATE POLICY "Admins can update all cases" ON medical_cases
  FOR UPDATE USING (auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'admin'));

CREATE POLICY "Users can view own cases" ON medical_cases
  FOR SELECT USING (auth.uid() = patient_id);

-- Case Notes Policies
CREATE POLICY "Admins can view all notes" ON case_notes
  FOR SELECT USING (auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'admin'));

CREATE POLICY "Users can view non-internal notes" ON case_notes
  FOR SELECT USING (
    auth.uid() IN (SELECT patient_id FROM medical_cases WHERE id = case_id) 
    AND is_internal = FALSE
  );

CREATE POLICY "Admins can insert notes" ON case_notes
  FOR INSERT WITH CHECK (auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'admin'));

-- Payments Policies
CREATE POLICY "Admins view all payments" ON payments
  FOR SELECT USING (auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'admin'));

CREATE POLICY "Users view own payments" ON payments
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert payments" ON payments
  FOR INSERT WITH CHECK (auth.uid() = user_id);
