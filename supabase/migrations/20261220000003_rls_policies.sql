-- 20261220000003_rls_policies.sql
-- Enable Row Level Security (RLS) on all protected application tables

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_topic_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_topic_distribution ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.theory_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ROLES
CREATE POLICY "Authenticated users can view roles" ON public.roles
  FOR SELECT TO authenticated USING (TRUE);

-- PROFILES
CREATE POLICY "Users can view own profile or staff can view all" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR']));

CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN']))
  WITH CHECK (id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN']));

-- USER ROLES
CREATE POLICY "Users can view own roles or admins view all" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN']));

CREATE POLICY "Admins manage user roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN']));

-- COURSES
CREATE POLICY "Students see available active courses; staff see all" ON public.courses
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND is_active = TRUE AND is_available = TRUE)
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR'])
  );

CREATE POLICY "Admins & Content Managers manage courses" ON public.courses
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

-- COURSE ENROLLMENTS
CREATE POLICY "Students view own enrollments; staff view all" ON public.course_enrollments
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR']));

CREATE POLICY "Students can self-enroll or admins manage" ON public.course_enrollments
  FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN']));

-- CHAPTERS & TOPICS
CREATE POLICY "Enrolled students view active chapters; staff view all" ON public.chapters
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND is_active = TRUE AND public.is_enrolled(auth.uid(), course_id))
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR'])
  );

CREATE POLICY "Admins & Content Managers manage chapters" ON public.chapters
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Enrolled students view active topics; staff view all" ON public.topics
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND is_active = TRUE AND EXISTS (
      SELECT 1 FROM public.chapters c WHERE c.id = chapter_id AND public.is_enrolled(auth.uid(), c.course_id)
    ))
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR'])
  );

CREATE POLICY "Admins & Content Managers manage topics" ON public.topics
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

-- TOPIC PROGRESS
CREATE POLICY "Students manage own topic progress" ON public.topic_progress
  FOR ALL TO authenticated
  USING (student_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN']))
  WITH CHECK (student_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN']));

-- LEARNING MATERIALS & VERSIONS
CREATE POLICY "Enrolled students view published active materials; staff view all" ON public.learning_materials
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND is_active = TRUE AND is_published = TRUE AND public.is_enrolled(auth.uid(), course_id))
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER'])
  );

CREATE POLICY "Admins & Content Managers manage materials" ON public.learning_materials
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Content Managers & Admins manage material versions & mappings" ON public.material_versions
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Content Managers & Admins manage material topic mappings" ON public.material_topic_mapping
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

-- QUESTIONS & QUESTION BANK (Students must NOT query question bank directly with answers)
CREATE POLICY "Staff manage and view question bank" ON public.questions
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Staff manage question options" ON public.question_options
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER','ASSESSMENT_MANAGER','EVALUATOR']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Staff manage question versions & imports" ON public.question_versions
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Staff manage import batches" ON public.question_import_batches
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

CREATE POLICY "Staff view import errors" ON public.question_import_errors
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','CONTENT_MANAGER']));

-- ASSESSMENTS
CREATE POLICY "Enrolled students view published assessments; staff view all" ON public.assessments
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND status IN ('PUBLISHED','ACTIVE','COMPLETED') AND public.is_enrolled(auth.uid(), course_id))
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR','CONTENT_MANAGER'])
  );

CREATE POLICY "Admins & Assessment Managers manage assessments" ON public.assessments
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']));

CREATE POLICY "Assessment settings readable by enrolled students & staff" ON public.assessment_settings
  FOR SELECT TO authenticated
  USING (
    public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR'])
    OR EXISTS (
      SELECT 1 FROM public.assessments a WHERE a.id = assessment_id AND public.is_enrolled(auth.uid(), a.course_id)
    )
  );

CREATE POLICY "Admins & Assessment Managers manage assessment settings" ON public.assessment_settings
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']));

CREATE POLICY "Staff manage assessment questions & distributions" ON public.assessment_questions
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']));

CREATE POLICY "Staff manage assessment topic distributions" ON public.assessment_topic_distribution
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER']));

-- ATTEMPTS, RESPONSES, EVALUATIONS, RESULTS
CREATE POLICY "Students view own attempts; staff view all" ON public.assessment_attempts
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR']));

CREATE POLICY "Students view own responses; evaluators & admins view all" ON public.student_responses
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.assessment_attempts a WHERE a.id = attempt_id AND a.student_id = auth.uid())
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','EVALUATOR'])
  );

CREATE POLICY "Evaluators & admins manage theory evaluations" ON public.theory_evaluations
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN','EVALUATOR']))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['ADMIN','EVALUATOR']));

CREATE POLICY "Students view own published results; staff view all" ON public.assessment_results
  FOR SELECT TO authenticated
  USING (
    (student_id = auth.uid() AND is_published = TRUE)
    OR public.has_any_role(auth.uid(), ARRAY['ADMIN','ASSESSMENT_MANAGER','EVALUATOR'])
  );

-- AUDIT LOGS
CREATE POLICY "Admins view audit logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['ADMIN']));
