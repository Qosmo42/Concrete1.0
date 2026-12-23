-- 20261220000005_analytics_views.sql
-- Hierarchical PostgreSQL Views & Materialized Views for Analytics

-- 1. Course-wise Statistics (Materialized View)
CREATE MATERIALIZED VIEW public.mv_course_statistics AS
SELECT
  c.id AS course_id,
  c.code,
  c.name,
  COUNT(DISTINCT ce.student_id) FILTER (WHERE ce.status = 'ACTIVE') AS enrolled_students,
  COUNT(DISTINCT a.id) FILTER (WHERE a.deleted_at IS NULL) AS total_assessments,
  COUNT(DISTINCT aa.id) FILTER (WHERE aa.status IN ('SUBMITTED','AUTO_SUBMITTED','EVALUATED')) AS total_attempts,
  COUNT(DISTINCT q.id) FILTER (WHERE q.deleted_at IS NULL) AS total_questions,
  COUNT(DISTINCT q.id) FILTER (WHERE q.deleted_at IS NULL AND q.question_type = 'MCQ') AS mcq_questions,
  COUNT(DISTINCT q.id) FILTER (WHERE q.deleted_at IS NULL AND q.question_type = 'THEORY') AS theory_questions,
  COALESCE(ROUND(AVG(ar.percentage), 2), 0) AS avg_score,
  COALESCE(MAX(ar.percentage), 0) AS highest_score,
  COALESCE(MIN(ar.percentage), 0) AS lowest_score,
  COALESCE(ROUND(100.0 * COUNT(ar.id) FILTER (WHERE ar.is_passed) / NULLIF(COUNT(ar.id), 0), 2), 0) AS pass_percentage,
  COALESCE(ROUND(100.0 * COUNT(ar.id) FILTER (WHERE NOT ar.is_passed) / NULLIF(COUNT(ar.id), 0), 2), 0) AS failure_percentage
FROM public.courses c
LEFT JOIN public.course_enrollments ce ON ce.course_id = c.id
LEFT JOIN public.questions q ON q.course_id = c.id
LEFT JOIN public.assessments a ON a.course_id = c.id
LEFT JOIN public.assessment_attempts aa ON aa.assessment_id = a.id
LEFT JOIN public.assessment_results ar ON ar.attempt_id = aa.id
WHERE c.deleted_at IS NULL
GROUP BY c.id, c.code, c.name;

CREATE UNIQUE INDEX idx_mv_course_stats_id ON public.mv_course_statistics(course_id);

-- 2. Chapter-wise Statistics (Materialized View - strictly attempted responses)
CREATE MATERIALIZED VIEW public.mv_chapter_statistics AS
SELECT
  ch.id AS chapter_id,
  ch.course_id,
  ch.chapter_number,
  ch.title,
  COUNT(DISTINCT q.id) FILTER (WHERE q.deleted_at IS NULL) AS total_questions,
  COUNT(DISTINCT sr.attempt_id) FILTER (WHERE sr.is_attempted) AS total_attempts,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted) AS attempted_responses,
  COALESCE(ROUND(AVG(sr.marks_obtained) FILTER (WHERE sr.is_attempted), 2), 0) AS avg_marks,
  COALESCE(ROUND(100.0 * SUM(sr.marks_obtained) FILTER (WHERE sr.is_attempted) / NULLIF(SUM(q.marks) FILTER (WHERE sr.is_attempted), 0), 2), 0) AS avg_percentage,
  COALESCE(ROUND(100.0 * COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = TRUE) / NULLIF(COUNT(sr.id) FILTER (WHERE sr.is_attempted), 0), 2), 0) AS correct_percentage,
  COALESCE(ROUND(100.0 * COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = FALSE) / NULLIF(COUNT(sr.id) FILTER (WHERE sr.is_attempted), 0), 2), 0) AS incorrect_percentage,
  COALESCE(ROUND(100.0 * COUNT(sr.id) FILTER (WHERE NOT sr.is_attempted) / NULLIF(COUNT(sr.id), 0), 2), 0) AS unanswered_percentage
FROM public.chapters ch
LEFT JOIN public.questions q ON q.chapter_id = ch.id
LEFT JOIN public.student_responses sr ON sr.question_id = q.id
LEFT JOIN public.assessment_attempts aa ON aa.id = sr.attempt_id AND aa.status IN ('SUBMITTED','AUTO_SUBMITTED','EVALUATED')
WHERE ch.deleted_at IS NULL
GROUP BY ch.id, ch.course_id, ch.chapter_number, ch.title;

CREATE UNIQUE INDEX idx_mv_chapter_stats_id ON public.mv_chapter_statistics(chapter_id);

-- 3. Topic-wise Statistics (Materialized View)
CREATE MATERIALIZED VIEW public.mv_topic_statistics AS
SELECT
  t.id AS topic_id,
  t.chapter_id,
  t.name,
  COUNT(DISTINCT q.id) FILTER (WHERE q.deleted_at IS NULL) AS total_questions,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted) AS questions_attempted,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = TRUE) AS correct_responses,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = FALSE) AS incorrect_responses,
  COUNT(sr.id) FILTER (WHERE NOT sr.is_attempted) AS unanswered_questions,
  COALESCE(ROUND(100.0 * SUM(sr.marks_obtained) FILTER (WHERE sr.is_attempted) / NULLIF(SUM(q.marks) FILTER (WHERE sr.is_attempted), 0), 2), 0) AS avg_percentage,
  COUNT(DISTINCT aa.student_id) FILTER (WHERE sr.is_attempted) AS student_participation
FROM public.topics t
LEFT JOIN public.questions q ON q.topic_id = t.id
LEFT JOIN public.student_responses sr ON sr.question_id = q.id
LEFT JOIN public.assessment_attempts aa ON aa.id = sr.attempt_id AND aa.status IN ('SUBMITTED','AUTO_SUBMITTED','EVALUATED')
WHERE t.deleted_at IS NULL
GROUP BY t.id, t.chapter_id, t.name;

CREATE UNIQUE INDEX idx_mv_topic_stats_id ON public.mv_topic_statistics(topic_id);

-- 4. Question-wise Statistics (Materialized View)
CREATE MATERIALIZED VIEW public.mv_question_statistics AS
SELECT
  q.id AS question_id,
  q.course_id,
  q.chapter_id,
  q.topic_id,
  q.question_type,
  q.difficulty,
  q.marks,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted) AS total_attempted,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = TRUE) AS correct_count,
  COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = FALSE) AS incorrect_count,
  COUNT(sr.id) FILTER (WHERE NOT sr.is_attempted) AS unanswered_count,
  COALESCE(ROUND(100.0 * COUNT(sr.id) FILTER (WHERE sr.is_attempted AND sr.is_correct = TRUE) / NULLIF(COUNT(sr.id) FILTER (WHERE sr.is_attempted), 0), 2), 0) AS correct_percentage,
  COALESCE(ROUND(AVG(sr.marks_obtained) FILTER (WHERE sr.is_attempted), 2), 0) AS avg_marks
FROM public.questions q
LEFT JOIN public.student_responses sr ON sr.question_id = q.id
LEFT JOIN public.assessment_attempts aa ON aa.id = sr.attempt_id AND aa.status IN ('SUBMITTED','AUTO_SUBMITTED','EVALUATED')
WHERE q.deleted_at IS NULL
GROUP BY q.id, q.course_id, q.chapter_id, q.topic_id, q.question_type, q.difficulty, q.marks;

CREATE UNIQUE INDEX idx_mv_question_stats_id ON public.mv_question_statistics(question_id);

-- 5. Student-wise Performance View
CREATE OR REPLACE VIEW public.v_student_performance AS
SELECT
  p.id AS student_id,
  p.name,
  p.email,
  p.roll_number,
  COUNT(DISTINCT aa.id) AS total_attempts,
  COALESCE(ROUND(AVG(ar.percentage), 2), 0) AS avg_percentage,
  COUNT(ar.id) FILTER (WHERE ar.is_passed) AS passed_count,
  COUNT(ar.id) FILTER (WHERE NOT ar.is_passed) AS failed_count
FROM public.profiles p
JOIN public.user_roles ur ON ur.user_id = p.id
JOIN public.roles r ON r.id = ur.role_id AND r.name = 'STUDENT'
LEFT JOIN public.assessment_attempts aa ON aa.student_id = p.id AND aa.status IN ('SUBMITTED','AUTO_SUBMITTED','EVALUATED')
LEFT JOIN public.assessment_results ar ON ar.attempt_id = aa.id
WHERE p.deleted_at IS NULL
GROUP BY p.id, p.name, p.email, p.roll_number;

-- 6. Assessment Participation View
CREATE OR REPLACE VIEW public.v_assessment_participation AS
SELECT
  a.id AS assessment_id,
  a.title,
  a.course_id,
  a.status,
  DATE(aa.submitted_at) AS submission_date,
  COUNT(DISTINCT aa.id) AS attempt_count,
  COUNT(DISTINCT aa.student_id) AS unique_students
FROM public.assessments a
LEFT JOIN public.assessment_attempts aa ON aa.assessment_id = a.id AND aa.status IN ('SUBMITTED','AUTO_SUBMITTED','EVALUATED')
WHERE a.deleted_at IS NULL
GROUP BY a.id, a.title, a.course_id, a.status, DATE(aa.submitted_at);

-- 7. Function to refresh all analytics materialized views
CREATE OR REPLACE FUNCTION public.refresh_analytics_views()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_course_statistics;
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_chapter_statistics;
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_topic_statistics;
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_question_statistics;
END;
$$;
