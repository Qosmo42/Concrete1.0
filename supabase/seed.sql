-- supabase/seed.sql
-- Seed RBAC roles for Supabase deployment

INSERT INTO public.roles (name, description) VALUES
  ('SUPER_ADMIN', 'Full platform control including system settings and user roles'),
  ('ADMIN', 'Manage courses, users, assessments, and analytics'),
  ('CONTENT_MANAGER', 'Manage courses, chapters, topics, learning materials, and questions'),
  ('ASSESSMENT_MANAGER', 'Create, configure, and publish assessments'),
  ('EVALUATOR', 'Evaluate theory responses and publish results'),
  ('STUDENT', 'Access enrolled courses, learning materials, assessments, and results')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;
