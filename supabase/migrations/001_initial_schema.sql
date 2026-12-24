-- ALI School Management System - Database Schema
-- PostgreSQL / Supabase Migration
-- Version: 1.0.0

-- ============================================
-- ENUMS
-- ============================================
CREATE TYPE user_role AS ENUM (
  'super_admin', 'school_admin', 'academic_coordinator', 
  'department_head', 'teacher', 'registrar', 'accountant',
  'librarian', 'student', 'guardian', 'staff'
);

CREATE TYPE student_status AS ENUM (
  'applicant', 'admitted', 'enrolled', 'active', 
  'promoted', 'graduated', 'transferred', 'withdrawn', 'suspended'
);

CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'late', 'excused');

CREATE TYPE mark_status AS ENUM ('draft', 'submitted', 'under_review', 'approved', 'published');

CREATE TYPE payment_status AS ENUM ('pending', 'partial', 'paid', 'overdue', 'refunded');

CREATE TYPE announcement_status AS ENUM ('draft', 'scheduled', 'published', 'archived');

CREATE TYPE leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

CREATE TYPE document_verification_status AS ENUM ('pending', 'verified', 'rejected');

CREATE TYPE gender AS ENUM ('male', 'female');

-- ============================================
-- CORE TABLES
-- ============================================

-- School Settings
CREATE TABLE school_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  email TEXT,
  logo_url TEXT,
  motto TEXT,
  established_year INTEGER,
  currency TEXT DEFAULT 'ETB',
  academic_calendar JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Profiles (linked to auth.users)
CREATE TABLE profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  role user_role NOT NULL DEFAULT 'staff',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Roles (custom roles beyond system roles)
CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  is_system BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Permissions
CREATE TABLE permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Role-Permission assignments
CREATE TABLE role_permissions (
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- User-Role assignments (supports multiple roles)
CREATE TABLE user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  scope_type TEXT, -- e.g., 'grade', 'section', 'subject', 'department'
  scope_id UUID,   -- ID of the scoped entity
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(profile_id, role_id, scope_type, scope_id)
);

-- ============================================
-- ACADEMIC STRUCTURE
-- ============================================

CREATE TABLE academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE terms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID REFERENCES academic_years(id),
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grade_id UUID REFERENCES grades(id),
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 40,
  current_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(grade_id, name)
);

CREATE TABLE departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  head_profile_id UUID REFERENCES profiles(id),
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  department_id UUID REFERENCES departments(id),
  credit_hours INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  capacity INTEGER,
  building TEXT,
  floor INTEGER,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- STUDENT MANAGEMENT
-- ============================================

CREATE TABLE persons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  full_name TEXT GENERATED ALWAYS AS (
    TRIM(first_name || ' ' || COALESCE(middle_name || ' ', '') || last_name)
  ) STORED,
  date_of_birth DATE,
  gender gender,
  nationality TEXT DEFAULT 'Ethiopian',
  phone TEXT,
  email TEXT,
  address TEXT,
  photo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id UUID REFERENCES persons(id),
  admission_number TEXT NOT NULL UNIQUE,
  blood_group TEXT,
  emergency_contact TEXT,
  emergency_phone TEXT,
  admission_date DATE NOT NULL,
  current_status student_status DEFAULT 'applicant',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id UUID REFERENCES persons(id),
  occupation TEXT,
  monthly_income NUMERIC,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE guardian_student_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_id UUID REFERENCES guardians(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL CHECK (relationship IN ('father', 'mother', 'legal_guardian', 'other')),
  is_primary BOOLEAN DEFAULT false,
  can_receive_notifications BOOLEAN DEFAULT true,
  can_view_results BOOLEAN DEFAULT true,
  can_view_attendance BOOLEAN DEFAULT true,
  can_view_fees BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(guardian_id, student_id)
);

-- ============================================
-- ENROLLMENT
-- ============================================

CREATE TABLE enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  academic_year_id UUID REFERENCES academic_years(id),
  grade_id UUID REFERENCES grades(id),
  section_id UUID REFERENCES sections(id),
  status student_status DEFAULT 'active',
  start_date DATE NOT NULL,
  end_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, academic_year_id)
);

-- ============================================
-- TEACHER ASSIGNMENTS
-- ============================================

CREATE TABLE teacher_subject_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id),
  subject_id UUID REFERENCES subjects(id),
  grade_id UUID REFERENCES grades(id),
  section_id UUID REFERENCES sections(id),
  academic_year_id UUID REFERENCES academic_years(id),
  term_id UUID REFERENCES terms(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(profile_id, subject_id, grade_id, section_id, academic_year_id)
);

CREATE TABLE class_teacher_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id),
  grade_id UUID REFERENCES grades(id),
  section_id UUID REFERENCES sections(id),
  academic_year_id UUID REFERENCES academic_years(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(grade_id, section_id, academic_year_id)
);

CREATE TABLE department_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id),
  department_id UUID REFERENCES departments(id),
  is_head BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(profile_id, department_id)
);

-- ============================================
-- ATTENDANCE
-- ============================================

CREATE TABLE attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID REFERENCES academic_years(id),
  grade_id UUID REFERENCES grades(id),
  section_id UUID REFERENCES sections(id),
  date DATE NOT NULL,
  taken_by UUID REFERENCES profiles(id),
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(grade_id, section_id, date)
);

CREATE TABLE attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id),
  status attendance_status NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(session_id, student_id)
);

-- ============================================
-- ASSESSMENTS & MARKS
-- ============================================

CREATE TABLE assessment_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID REFERENCES subjects(id),
  grade_id UUID REFERENCES grades(id),
  term_id UUID REFERENCES terms(id),
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('assignment', 'quiz', 'midterm', 'final', 'project')),
  max_score NUMERIC NOT NULL,
  weight_percentage NUMERIC NOT NULL,
  date DATE,
  status mark_status DEFAULT 'draft',
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID REFERENCES assessments(id),
  student_id UUID REFERENCES students(id),
  score NUMERIC NOT NULL,
  grade_letter TEXT,
  note TEXT,
  entered_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(assessment_id, student_id),
  CHECK (score >= 0)
);

CREATE TABLE mark_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID REFERENCES assessments(id),
  submitted_by UUID REFERENCES profiles(id),
  status TEXT DEFAULT 'submitted',
  submitted_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE mark_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID REFERENCES assessments(id),
  reviewed_by UUID REFERENCES profiles(id),
  status TEXT NOT NULL,
  comments TEXT,
  reviewed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE mark_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mark_id UUID REFERENCES marks(id),
  requested_by UUID REFERENCES profiles(id),
  approved_by UUID REFERENCES profiles(id),
  reason TEXT NOT NULL,
  old_score NUMERIC,
  new_score NUMERIC,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Grading Schemes
CREATE TABLE grading_schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  academic_year_id UUID REFERENCES academic_years(id),
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE grading_scheme_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID REFERENCES grading_schemes(id) ON DELETE CASCADE,
  grade_letter TEXT NOT NULL,
  min_score NUMERIC NOT NULL,
  max_score NUMERIC NOT NULL,
  description TEXT,
  sort_order INTEGER
);

-- ============================================
-- FINANCE
-- ============================================

CREATE TABLE fee_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID REFERENCES academic_years(id),
  grade_id UUID REFERENCES grades(id),
  name TEXT NOT NULL,
  total_amount NUMERIC NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE fee_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_structure_id UUID REFERENCES fee_structures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  is_required BOOLEAN DEFAULT true
);

CREATE TABLE student_fee_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  academic_year_id UUID REFERENCES academic_years(id),
  total_charged NUMERIC DEFAULT 0,
  total_paid NUMERIC DEFAULT 0,
  balance NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, academic_year_id)
);

CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  student_id UUID REFERENCES students(id),
  fee_structure_id UUID REFERENCES fee_structures(id),
  amount NUMERIC NOT NULL,
  paid_amount NUMERIC DEFAULT 0,
  status payment_status DEFAULT 'pending',
  due_date DATE NOT NULL,
  issued_date DATE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_number TEXT NOT NULL UNIQUE,
  invoice_id UUID REFERENCES invoices(id),
  amount NUMERIC NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank', 'telebirr', 'other')),
  reference_number TEXT,
  paid_by UUID REFERENCES profiles(id),
  paid_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- DOCUMENTS
-- ============================================

CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_size BIGINT,
  mime_type TEXT,
  uploaded_by UUID REFERENCES profiles(id),
  uploaded_at TIMESTAMPTZ DEFAULT NOW(),
  verification_status document_verification_status DEFAULT 'pending',
  verified_by UUID REFERENCES profiles(id),
  verified_at TIMESTAMPTZ
);

-- ============================================
-- COMMUNICATION
-- ============================================

CREATE TABLE announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  status announcement_status DEFAULT 'draft',
  published_at TIMESTAMPTZ,
  scheduled_at TIMESTAMPTZ,
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL,
  is_read BOOLEAN DEFAULT false,
  link TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- LIBRARY
-- ============================================

CREATE TABLE book_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  isbn TEXT,
  category_id UUID REFERENCES book_categories(id),
  total_copies INTEGER NOT NULL DEFAULT 1,
  available_copies INTEGER NOT NULL DEFAULT 1,
  cover_url TEXT,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE book_copies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id UUID REFERENCES books(id),
  barcode TEXT UNIQUE,
  condition TEXT DEFAULT 'good',
  location TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE library_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_copy_id UUID REFERENCES book_copies(id),
  student_id UUID REFERENCES students(id),
  borrowed_at TIMESTAMPTZ DEFAULT NOW(),
  due_date DATE NOT NULL,
  returned_at TIMESTAMPTZ,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'returned', 'overdue')),
  fine_amount NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- DISCIPLINE
-- ============================================

CREATE TABLE discipline_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES students(id),
  incident_date DATE NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  action_taken TEXT,
  follow_up TEXT,
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'escalated')),
  reported_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- STAFF MANAGEMENT
-- ============================================

CREATE TABLE staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES profiles(id),
  employee_id TEXT UNIQUE,
  department_id UUID REFERENCES departments(id),
  position TEXT,
  qualification TEXT,
  hire_date DATE,
  employment_type TEXT DEFAULT 'full_time',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID REFERENCES staff(id),
  leave_type TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status leave_status DEFAULT 'pending',
  approved_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- TIMETABLE
-- ============================================

CREATE TABLE timetables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_assignment_id UUID REFERENCES teacher_subject_assignments(id),
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  period_number INTEGER NOT NULL,
  room_id UUID REFERENCES rooms(id),
  academic_year_id UUID REFERENCES academic_years(id),
  term_id UUID REFERENCES terms(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- AUDIT LOG (Immutable)
-- ============================================

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id),
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  target_type TEXT,
  target_id UUID,
  before_data JSONB,
  after_data JSONB,
  reason TEXT,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- INDEXES
-- ============================================

CREATE INDEX idx_profiles_user_id ON profiles(user_id);
CREATE INDEX idx_profiles_role ON profiles(role);
CREATE INDEX idx_students_admission_number ON students(admission_number);
CREATE INDEX idx_students_status ON students(current_status);
CREATE INDEX idx_enrollments_student ON enrollments(student_id);
CREATE INDEX idx_enrollments_year ON enrollments(academic_year_id);
CREATE INDEX idx_enrollments_grade_section ON enrollments(grade_id, section_id);
CREATE INDEX idx_attendance_sessions_date ON attendance_sessions(date);
CREATE INDEX idx_attendance_sessions_class ON attendance_sessions(grade_id, section_id, date);
CREATE INDEX idx_marks_assessment ON marks(assessment_id);
CREATE INDEX idx_marks_student ON marks(student_id);
CREATE INDEX idx_invoices_student ON invoices(student_id);
CREATE INDEX idx_invoices_status ON invoices(status);
CREATE INDEX idx_payments_invoice ON payments(invoice_id);
CREATE INDEX idx_documents_student ON documents(student_id);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_module ON audit_logs(module);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);
CREATE INDEX idx_library_loans_student ON library_loans(student_id);
CREATE INDEX idx_library_loans_status ON library_loans(status);

-- ============================================
-- ROW LEVEL SECURITY
-- ============================================

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE books ENABLE ROW LEVEL SECURITY;
ALTER TABLE library_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE discipline_records ENABLE ROW LEVEL SECURITY;

-- Helper function to get current user's role
CREATE OR REPLACE FUNCTION get_current_user_role()
RETURNS user_role AS $$
  SELECT role FROM profiles WHERE user_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER;

-- Helper function to check if user is super admin
CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS(
    SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'super_admin'
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- Helper function to check if user is teacher of a student
CREATE OR REPLACE FUNCTION is_teacher_of_student(p_student_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS(
    SELECT 1 FROM teacher_subject_assignments tsa
    JOIN enrollments e ON e.grade_id = tsa.grade_id AND e.section_id = tsa.section_id
    WHERE tsa.profile_id = (SELECT id FROM profiles WHERE user_id = auth.uid())
    AND e.student_id = p_student_id
    AND e.status = 'active'
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- Helper function to check if user is guardian of a student
CREATE OR REPLACE FUNCTION is_guardian_of_student(p_student_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS(
    SELECT 1 FROM guardian_student_relationships gsr
    JOIN guardians g ON g.id = gsr.guardian_id
    JOIN profiles p ON p.id = g.person_id
    WHERE p.user_id = auth.uid()
    AND gsr.student_id = p_student_id
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- Profiles policies
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "Super admins can manage all profiles" ON profiles
  FOR ALL USING (is_super_admin());

CREATE POLICY "Staff can view active profiles" ON profiles
  FOR SELECT USING (
    EXISTS(SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role IN ('super_admin', 'school_admin', 'academic_coordinator'))
  );

-- Students policies
CREATE POLICY "Students can view own record" ON students
  FOR SELECT USING (
    person_id = (SELECT person_id FROM profiles WHERE user_id = auth.uid())
    OR is_super_admin()
    OR is_teacher_of_student(id)
    OR is_guardian_of_student(id)
  );

CREATE POLICY "Authorized staff can manage students" ON students
  FOR ALL USING (
    is_super_admin()
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role IN ('school_admin', 'registrar'))
  );

-- Enrollments policies
CREATE POLICY "View own enrollments" ON enrollments
  FOR SELECT USING (
    student_id IN (SELECT id FROM students WHERE person_id = (SELECT person_id FROM profiles WHERE user_id = auth.uid()))
    OR is_super_admin()
    OR is_teacher_of_student(student_id)
    OR is_guardian_of_student(student_id)
  );

-- Attendance policies
CREATE POLICY "View relevant attendance" ON attendance_sessions
  FOR SELECT USING (
    is_super_admin()
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role IN ('school_admin', 'academic_coordinator'))
    OR taken_by = (SELECT id FROM profiles WHERE user_id = auth.uid())
    OR is_guardian_of_student((SELECT student_id FROM attendance_records WHERE session_id = attendance_sessions.id LIMIT 1))
  );

-- Marks policies
CREATE POLICY "View own marks" ON marks
  FOR SELECT USING (
    student_id IN (SELECT id FROM students WHERE person_id = (SELECT person_id FROM profiles WHERE user_id = auth.uid()))
    OR is_super_admin()
    OR is_teacher_of_student(student_id)
    OR is_guardian_of_student(student_id)
  );

CREATE POLICY "Teachers can enter marks for assigned classes" ON marks
  FOR INSERT USING (
    is_super_admin()
    OR EXISTS(
      SELECT 1 FROM assessments a
      JOIN teacher_subject_assignments tsa ON tsa.subject_id = a.subject_id AND tsa.grade_id = a.grade_id
      WHERE a.id = marks.assessment_id
      AND tsa.profile_id = (SELECT id FROM profiles WHERE user_id = auth.uid())
    )
  );

-- Finance policies
CREATE POLICY "View own invoices" ON invoices
  FOR SELECT USING (
    student_id IN (SELECT id FROM students WHERE person_id = (SELECT person_id FROM profiles WHERE user_id = auth.uid()))
    OR is_super_admin()
    OR is_guardian_of_student(student_id)
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'accountant')
  );

-- Documents policies
CREATE POLICY "View own documents" ON documents
  FOR SELECT USING (
    student_id IN (SELECT id FROM students WHERE person_id = (SELECT person_id FROM profiles WHERE user_id = auth.uid()))
    OR is_super_admin()
    OR is_guardian_of_student(student_id)
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role IN ('school_admin', 'registrar'))
  );

-- Announcements policies
CREATE POLICY "Everyone can view published announcements" ON announcements
  FOR SELECT USING (status = 'published' OR is_super_admin());

-- Notifications policies
CREATE POLICY "Users can view own notifications" ON notifications
  FOR SELECT USING (user_id = (SELECT id FROM profiles WHERE user_id = auth.uid()));

-- Audit logs - read only for authorized users, no modifications
CREATE POLICY "Authorized users can view audit logs" ON audit_logs
  FOR SELECT USING (
    is_super_admin()
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role IN ('school_admin'))
  );

-- Library policies
CREATE POLICY "Everyone can view books" ON books
  FOR SELECT USING (true);

CREATE POLICY "View own loans" ON library_loans
  FOR SELECT USING (
    student_id IN (SELECT id FROM students WHERE person_id = (SELECT person_id FROM profiles WHERE user_id = auth.uid()))
    OR is_super_admin()
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'librarian')
  );

-- Discipline policies
CREATE POLICY "View relevant discipline records" ON discipline_records
  FOR SELECT USING (
    is_super_admin()
    OR is_guardian_of_student(student_id)
    OR EXISTS(SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role IN ('school_admin', 'academic_coordinator'))
  );

-- ============================================
-- DATABASE FUNCTIONS
-- ============================================

-- Promote students to next grade
CREATE OR REPLACE FUNCTION promote_students(
  p_academic_year_id UUID,
  p_from_grade_id UUID,
  p_to_grade_id UUID,
  p_student_ids UUID[] DEFAULT NULL
) RETURNS INTEGER AS $$
DECLARE
  v_count INTEGER := 0;
  v_new_year_id UUID;
BEGIN
  -- Get next academic year
  SELECT id INTO v_new_year_id FROM academic_years WHERE is_current = true;
  
  -- Create new enrollments for promoted students
  INSERT INTO enrollments (student_id, academic_year_id, grade_id, status, start_date)
  SELECT e.student_id, v_new_year_id, p_to_grade_id, 'active', NOW()
  FROM enrollments e
  WHERE e.academic_year_id = p_academic_year_id
  AND e.grade_id = p_from_grade_id
  AND e.status = 'active'
  AND (p_student_ids IS NULL OR e.student_id = ANY(p_student_ids))
  ON CONFLICT (student_id, academic_year_id) DO NOTHING;
  
  GET DIAGNOSTICS v_count = ROW_COUNT;
  
  -- Update previous enrollment status
  UPDATE enrollments SET status = 'promoted', end_date = NOW()
  WHERE academic_year_id = p_academic_year_id
  AND grade_id = p_from_grade_id
  AND status = 'active'
  AND (p_student_ids IS NULL OR student_id = ANY(p_student_ids));
  
  -- Log audit
  INSERT INTO audit_logs (user_id, action, module, target_type, after_data)
  VALUES (
    (SELECT id FROM profiles WHERE user_id = auth.uid()),
    'promote_students',
    'Students',
    'enrollment',
    jsonb_build_object('from_grade', p_from_grade_id, 'to_grade', p_to_grade_id, 'count', v_count)
  );
  
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Record payment with transaction safety
CREATE OR REPLACE FUNCTION record_payment(
  p_invoice_id UUID,
  p_amount NUMERIC,
  p_method TEXT,
  p_reference TEXT DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  v_payment_id UUID;
  v_invoice invoices%ROWTYPE;
BEGIN
  -- Get invoice
  SELECT * INTO v_invoice FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  
  IF v_invoice.id IS NULL THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;
  
  IF p_amount > (v_invoice.amount - v_invoice.paid_amount) THEN
    RAISE EXCEPTION 'Payment amount exceeds outstanding balance';
  END IF;
  
  -- Create payment
  INSERT INTO payments (payment_number, invoice_id, amount, payment_method, reference_number, paid_by)
  VALUES (
    'PAY-' || LPAD(nextval('payments_id_seq')::TEXT, 6, '0'),
    p_invoice_id,
    p_amount,
    p_method,
    p_reference,
    (SELECT id FROM profiles WHERE user_id = auth.uid())
  ) RETURNING id INTO v_payment_id;
  
  -- Update invoice
  UPDATE invoices SET paid_amount = paid_amount + p_amount
  WHERE id = p_invoice_id;
  
  -- Update status
  UPDATE invoices SET status = CASE
    WHEN paid_amount + p_amount >= amount THEN 'paid'
    ELSE 'partial'
  END
  WHERE id = p_invoice_id;
  
  -- Update fee account
  UPDATE student_fee_accounts SET total_paid = total_paid + p_amount, balance = balance - p_amount
  WHERE student_id = v_invoice.student_id AND academic_year_id = (SELECT academic_year_id FROM fee_structures WHERE id = v_invoice.fee_structure_id);
  
  -- Audit log
  INSERT INTO audit_logs (user_id, action, module, target_type, target_id, after_data)
  VALUES (
    (SELECT id FROM profiles WHERE user_id = auth.uid()),
    'record_payment',
    'Finance',
    'payment',
    v_payment_id,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'invoice', p_invoice_id)
  );
  
  RETURN v_payment_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Submit marks for review
CREATE OR REPLACE FUNCTION submit_marks(
  p_assessment_id UUID
) RETURNS VOID AS $$
BEGIN
  -- Verify all students have marks
  IF NOT EXISTS(
    SELECT 1 FROM assessments a
    JOIN enrollments e ON e.grade_id = a.grade_id
    LEFT JOIN marks m ON m.assessment_id = a.id AND m.student_id = e.student_id
    WHERE a.id = p_assessment_id
    AND e.status = 'active'
    AND m.id IS NULL
  ) THEN
    UPDATE assessments SET status = 'submitted' WHERE id = p_assessment_id;
    
    INSERT INTO mark_submissions (assessment_id, submitted_by)
    VALUES (p_assessment_id, (SELECT id FROM profiles WHERE user_id = auth.uid()));
  ELSE
    RAISE EXCEPTION 'Not all students have marks entered';
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- TRIGGERS
-- ============================================

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER update_students_updated_at BEFORE UPDATE ON students
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER update_persons_updated_at BEFORE UPDATE ON persons
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Auto-generate admission number
CREATE OR REPLACE FUNCTION generate_admission_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.admission_number IS NULL THEN
    NEW.admission_number := 'ALI-' || LPAD(
      (SELECT COALESCE(MAX(
        CAST(SUBSTRING(admission_number FROM 5) AS INTEGER)
      ), 0) + 1 FROM students)::TEXT, 6, '0'
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER auto_generate_admission_number BEFORE INSERT ON students
  FOR EACH ROW EXECUTE FUNCTION generate_admission_number();

-- ============================================
-- SEED DATA
-- ============================================

-- Insert default permissions
INSERT INTO permissions (code, name, module, description) VALUES
  ('dashboard.view', 'View Dashboard', 'Dashboard', 'Access the main dashboard'),
  ('students.view', 'View Students', 'Students', 'View student records'),
  ('students.create', 'Create Student', 'Students', 'Add new students'),
  ('students.update', 'Update Student', 'Students', 'Edit student information'),
  ('students.archive', 'Archive Student', 'Students', 'Archive student records'),
  ('students.export', 'Export Students', 'Students', 'Export student data'),
  ('admissions.view', 'View Admissions', 'Admissions', 'View admission applications'),
  ('admissions.create', 'Create Application', 'Admissions', 'Create admission applications'),
  ('admissions.review', 'Review Applications', 'Admissions', 'Review admission applications'),
  ('admissions.approve', 'Approve Admissions', 'Admissions', 'Approve admission applications'),
  ('attendance.view', 'View Attendance', 'Attendance', 'View attendance records'),
  ('attendance.record', 'Record Attendance', 'Attendance', 'Take attendance'),
  ('attendance.submit', 'Submit Attendance', 'Attendance', 'Submit attendance'),
  ('attendance.approve', 'Approve Attendance', 'Attendance', 'Approve attendance'),
  ('subjects.view', 'View Subjects', 'Academics', 'View subjects'),
  ('subjects.create', 'Create Subject', 'Academics', 'Add subjects'),
  ('marks.view', 'View Marks', 'Marks', 'View marks'),
  ('marks.enter', 'Enter Marks', 'Marks', 'Enter marks'),
  ('marks.submit', 'Submit Marks', 'Marks', 'Submit marks'),
  ('marks.review', 'Review Marks', 'Marks', 'Review marks'),
  ('marks.approve', 'Approve Marks', 'Marks', 'Approve marks'),
  ('marks.publish', 'Publish Marks', 'Marks', 'Publish marks'),
  ('fees.view', 'View Fees', 'Finance', 'View fees'),
  ('fees.record_payment', 'Record Payment', 'Finance', 'Record payments'),
  ('announcements.view', 'View Announcements', 'Communication', 'View announcements'),
  ('announcements.create', 'Create Announcement', 'Communication', 'Create announcements'),
  ('reports.view', 'View Reports', 'Reports', 'View reports'),
  ('users.view', 'View Users', 'Users', 'View users'),
  ('users.create', 'Create User', 'Users', 'Create users'),
  ('roles.view', 'View Roles', 'Roles', 'View roles'),
  ('permissions.assign', 'Assign Permissions', 'Permissions', 'Assign permissions'),
  ('audit.view', 'View Audit Log', 'Audit', 'View audit logs'),
  ('settings.view', 'View Settings', 'Settings', 'View settings'),
  ('settings.update', 'Update Settings', 'Settings', 'Update settings'),
  ('library.view', 'View Library', 'Library', 'View library'),
  ('library.manage', 'Manage Library', 'Library', 'Manage library'),
  ('results.view', 'View Results', 'Results', 'View results'),
  ('results.publish', 'Publish Results', 'Results', 'Publish results');

-- Insert default roles
INSERT INTO roles (name, code, is_system) VALUES
  ('Super Admin', 'super_admin', true),
  ('School Administrator', 'school_admin', true),
  ('Academic Coordinator', 'academic_coordinator', true),
  ('Department Head', 'department_head', true),
  ('Teacher', 'teacher', true),
  ('Registrar', 'registrar', true),
  ('Accountant', 'accountant', true),
  ('Librarian', 'librarian', true),
  ('Student', 'student', true),
  ('Parent/Guardian', 'guardian', true),
  ('Staff', 'staff', true);

-- Assign all permissions to super admin
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'super_admin';

-- Insert default school settings
INSERT INTO school_settings (name, address, phone, email, motto, currency)
VALUES ('ALI School', 'Addis Ababa, Ethiopia', '+251 11 234 5678', 'info@alischool.et', 'Excellence in Education', 'ETB');

-- Insert default academic year
INSERT INTO academic_years (name, start_date, end_date, is_current)
VALUES ('2025/26', '2025-09-15', '2026-07-10', true);

-- Insert default grades
INSERT INTO grades (name, level) VALUES
  ('Grade 9', 9), ('Grade 10', 10), ('Grade 11', 11), ('Grade 12', 12);

-- Insert default grading scheme
INSERT INTO grading_schemes (name, is_default) VALUES ('Standard Ethiopian Grading', true);

INSERT INTO grading_scheme_items (scheme_id, grade_letter, min_score, max_score, description, sort_order)
SELECT id, grade_letter, min_score, max_score, description, sort_order
FROM grading_schemes, (VALUES
  ('A+', 95, 100, 'Outstanding', 1),
  ('A', 90, 94, 'Excellent', 2),
  ('B+', 85, 89, 'Very Good', 3),
  ('B', 80, 84, 'Good', 4),
  ('C+', 75, 79, 'Above Average', 5),
  ('C', 70, 74, 'Average', 6),
  ('D', 50, 69, 'Pass', 7),
  ('F', 0, 49, 'Fail', 8)
) AS t(grade_letter, min_score, max_score, description, sort_order)
WHERE grading_schemes.is_default = true;
