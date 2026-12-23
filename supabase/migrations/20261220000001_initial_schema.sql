-- 20261220000001_initial_schema.sql
-- Normalized PostgreSQL Schema for Centralized LMS, Question Bank & Assessment Platform

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. USER MANAGEMENT (Integrated with Supabase auth.users)
-- ============================================================================

CREATE TABLE public.roles (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name IN (
    'SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'STUDENT'
  )),
  description TEXT,
  permissions JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  department TEXT,
  roll_number TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.user_roles (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id INT NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (user_id, role_id)
);

CREATE INDEX idx_profiles_email ON public.profiles(email);
CREATE INDEX idx_profiles_active ON public.profiles(is_active) WHERE deleted_at IS NULL;
CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);

-- ============================================================================
-- 2. COURSE & CONTENT MANAGEMENT
-- ============================================================================

CREATE TABLE public.courses (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'General',
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.course_enrollments (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'DROPPED')),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (course_id, student_id)
);

CREATE TABLE public.chapters (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  chapter_number INT NOT NULL CHECK (chapter_number >= 1),
  title TEXT NOT NULL,
  description TEXT,
  sequence_order INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.topics (
  id BIGSERIAL PRIMARY KEY,
  chapter_id BIGINT NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  sequence_order INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.topic_progress (
  id BIGSERIAL PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_id BIGINT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, topic_id)
);

CREATE TABLE public.learning_materials (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  chapter_id BIGINT NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  topic_id BIGINT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  storage_bucket TEXT NOT NULL DEFAULT 'learning-materials',
  storage_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('PDF', 'DOC', 'DOCX')),
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  current_version INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.material_versions (
  id BIGSERIAL PRIMARY KEY,
  material_id BIGINT NOT NULL REFERENCES public.learning_materials(id) ON DELETE CASCADE,
  version INT NOT NULL CHECK (version >= 1),
  storage_bucket TEXT NOT NULL DEFAULT 'learning-materials',
  storage_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  change_note TEXT,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (material_id, version)
);

CREATE TABLE public.material_topic_mapping (
  id BIGSERIAL PRIMARY KEY,
  material_id BIGINT NOT NULL REFERENCES public.learning_materials(id) ON DELETE CASCADE,
  topic_id BIGINT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  mapped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mapped_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (material_id, topic_id)
);

CREATE INDEX idx_courses_active ON public.courses(is_active, is_available) WHERE deleted_at IS NULL;
CREATE INDEX idx_enrollments_student ON public.course_enrollments(student_id);
CREATE INDEX idx_chapters_course_seq ON public.chapters(course_id, sequence_order) WHERE deleted_at IS NULL;
CREATE INDEX idx_topics_chapter_seq ON public.topics(chapter_id, sequence_order) WHERE deleted_at IS NULL;
CREATE INDEX idx_materials_hierarchy ON public.learning_materials(course_id, chapter_id, topic_id) WHERE deleted_at IS NULL;

-- ============================================================================
-- 3. QUESTION BANK
-- ============================================================================

CREATE TABLE public.questions (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  chapter_id BIGINT NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  topic_id BIGINT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN ('MCQ', 'THEORY')),
  statement TEXT NOT NULL,
  statement_hash TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  marks NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  explanation TEXT,
  expected_answer TEXT,
  eval_guidelines TEXT,
  attachment_path TEXT,
  current_version INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.question_options (
  id BIGSERIAL PRIMARY KEY,
  question_id BIGINT NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE public.question_versions (
  id BIGSERIAL PRIMARY KEY,
  question_id BIGINT NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  version INT NOT NULL,
  snapshot JSONB NOT NULL,
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (question_id, version)
);

CREATE TABLE public.question_import_batches (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN ('MCQ', 'THEORY')),
  file_name TEXT NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  valid_rows INT NOT NULL DEFAULT 0,
  invalid_rows INT NOT NULL DEFAULT 0,
  duplicate_rows INT NOT NULL DEFAULT 0,
  imported_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PREVIEW' CHECK (status IN ('PREVIEW', 'COMPLETED', 'FAILED')),
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.question_import_errors (
  id BIGSERIAL PRIMARY KEY,
  batch_id BIGINT NOT NULL REFERENCES public.question_import_batches(id) ON DELETE CASCADE,
  row_number INT NOT NULL,
  error_type TEXT NOT NULL CHECK (error_type IN ('VALIDATION', 'DUPLICATE')),
  error_message TEXT NOT NULL,
  raw_data JSONB NOT NULL
);

CREATE INDEX idx_questions_hierarchy ON public.questions(course_id, chapter_id, topic_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_questions_filters ON public.questions(question_type, difficulty, is_active) WHERE deleted_at IS NULL;
CREATE INDEX idx_questions_hash ON public.questions(statement_hash);
CREATE INDEX idx_question_options_qid ON public.question_options(question_id);

-- ============================================================================
-- 4. ASSESSMENT MANAGEMENT
-- ============================================================================

CREATE TABLE public.assessments (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  assessment_type TEXT NOT NULL CHECK (assessment_type IN ('MCQ', 'WRITTEN', 'MIXED')),
  start_date_time TIMESTAMPTZ NOT NULL,
  end_date_time TIMESTAMPTZ NOT NULL,
  duration_mins INT NOT NULL CHECK (duration_mins > 0),
  total_marks NUMERIC(8,2) NOT NULL CHECK (total_marks > 0),
  passing_marks NUMERIC(8,2) NOT NULL CHECK (passing_marks >= 0),
  max_attempts INT NOT NULL DEFAULT 1 CHECK (max_attempts >= 1),
  instructions TEXT,
  attachment_path TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED')),
  selection_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (selection_mode IN ('MANUAL', 'AUTOMATIC')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  CHECK (end_date_time > start_date_time)
);

CREATE TABLE public.assessment_settings (
  id BIGSERIAL PRIMARY KEY,
  assessment_id BIGINT NOT NULL UNIQUE REFERENCES public.assessments(id) ON DELETE CASCADE,
  display_mode TEXT NOT NULL DEFAULT 'ONE_BY_ONE' CHECK (display_mode IN ('ONE_BY_ONE', 'ALL_AT_ONCE')),
  allow_navigation BOOLEAN NOT NULL DEFAULT TRUE,
  allow_revisit BOOLEAN NOT NULL DEFAULT TRUE,
  randomize_questions BOOLEAN NOT NULL DEFAULT FALSE,
  randomize_options BOOLEAN NOT NULL DEFAULT FALSE,
  negative_marking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  negative_marking_ratio NUMERIC(5,2) NOT NULL DEFAULT 0.25 CHECK (negative_marking_ratio >= 0 AND negative_marking_ratio <= 1),
  result_release_mode TEXT NOT NULL DEFAULT 'IMMEDIATE' CHECK (result_release_mode IN ('IMMEDIATE', 'MANUAL')),
  show_correct_answers BOOLEAN NOT NULL DEFAULT TRUE,
  allow_multiple_attempts BOOLEAN NOT NULL DEFAULT FALSE,
  allow_attempt_review BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE public.assessment_questions (
  id BIGSERIAL PRIMARY KEY,
  assessment_id BIGINT NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  question_id BIGINT NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  marks NUMERIC(8,2) NOT NULL CHECK (marks > 0),
  order_index INT NOT NULL,
  UNIQUE (assessment_id, question_id)
);

CREATE TABLE public.assessment_topic_distribution (
  id BIGSERIAL PRIMARY KEY,
  assessment_id BIGINT NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  chapter_id BIGINT REFERENCES public.chapters(id) ON DELETE SET NULL,
  topic_id BIGINT NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  difficulty TEXT NOT NULL DEFAULT 'ANY' CHECK (difficulty IN ('ANY', 'EASY', 'MEDIUM', 'HARD')),
  question_type TEXT NOT NULL DEFAULT 'ANY' CHECK (question_type IN ('ANY', 'MCQ', 'THEORY')),
  question_count INT NOT NULL CHECK (question_count >= 1)
);

CREATE TABLE public.assessment_attempts (
  id BIGSERIAL PRIMARY KEY,
  assessment_id BIGINT NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  last_saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  question_order JSONB,
  UNIQUE (assessment_id, student_id, attempt_number)
);

CREATE TABLE public.student_responses (
  id BIGSERIAL PRIMARY KEY,
  attempt_id BIGINT NOT NULL REFERENCES public.assessment_attempts(id) ON DELETE CASCADE,
  question_id BIGINT NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_id BIGINT REFERENCES public.question_options(id) ON DELETE SET NULL,
  selected_label TEXT,
  written_answer TEXT,
  submission_attachment_path TEXT,
  is_attempted BOOLEAN NOT NULL DEFAULT FALSE,
  is_correct BOOLEAN,
  marks_obtained NUMERIC(8,2),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);

CREATE TABLE public.theory_evaluations (
  id BIGSERIAL PRIMARY KEY,
  response_id BIGINT NOT NULL UNIQUE REFERENCES public.student_responses(id) ON DELETE CASCADE,
  evaluator_id UUID NOT NULL REFERENCES public.profiles(id),
  marks_awarded NUMERIC(8,2) NOT NULL CHECK (marks_awarded >= 0),
  max_marks NUMERIC(8,2) NOT NULL CHECK (max_marks > 0),
  feedback TEXT,
  status TEXT NOT NULL DEFAULT 'EVALUATED' CHECK (status IN ('PENDING', 'EVALUATED', 'PUBLISHED')),
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.assessment_results (
  id BIGSERIAL PRIMARY KEY,
  attempt_id BIGINT NOT NULL UNIQUE REFERENCES public.assessment_attempts(id) ON DELETE CASCADE,
  assessment_id BIGINT NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_marks NUMERIC(8,2) NOT NULL,
  marks_obtained NUMERIC(8,2) NOT NULL,
  percentage NUMERIC(6,2) NOT NULL,
  is_passed BOOLEAN NOT NULL,
  correct_count INT NOT NULL DEFAULT 0,
  incorrect_count INT NOT NULL DEFAULT 0,
  unanswered_count INT NOT NULL DEFAULT 0,
  negative_marks NUMERIC(8,2) NOT NULL DEFAULT 0,
  evaluation_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (evaluation_status IN ('PENDING', 'EVALUATED', 'PUBLISHED')),
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id BIGINT,
  details JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assessments_course_status ON public.assessments(course_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_attempts_assessment_student ON public.assessment_attempts(assessment_id, student_id, status);
CREATE INDEX idx_responses_attempt ON public.student_responses(attempt_id);
CREATE INDEX idx_responses_question ON public.student_responses(question_id);
CREATE INDEX idx_results_student_published ON public.assessment_results(student_id, is_published);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
