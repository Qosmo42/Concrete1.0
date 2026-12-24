export type UserRole =
  | 'Admin'
  | 'Admission Officer'
  | 'Reviewer / Faculty'
  | 'Student / Applicant'
  | 'Financial Aid Officer';

export interface User {
  id: number;
  role_id: number;
  role: UserRole;
  full_name: string;
  email: string;
  phone?: string;
  department?: string;
  avatar_initials?: string;
  status?: string;
  created_at?: string;
}

export interface Program {
  id: number;
  code: string;
  name: string;
  department: string;
  degree_level: string;
  duration_years: number;
  tuition_per_year: number;
  application_fee: number;
  seat_capacity: number;
  application_deadline: string;
  requirements: string;
  description: string;
  image_url: string;
  is_active: number;
  application_count?: number;
  enrolled_count?: number;
}

export interface ApplicationSummary {
  id: number;
  application_number: string;
  applicant_id: number;
  applicant_name: string;
  applicant_email: string;
  applicant_user_id: number;
  program_id: number;
  program_name: string;
  program_code: string;
  program_department: string;
  degree_level: string;
  application_fee: number;
  intake_term: string;
  status: string;
  fee_status: string;
  fee_waiver_requested: number;
  fee_waiver_reason: string;
  statement_of_purpose: string;
  extracurriculars: string;
  academic_highlights: string;
  gpa?: number;
  test_score_type?: string;
  test_score?: string;
  high_school?: string;
  nationality?: string;
  document_count: number;
  missing_doc_count: number;
  checklist_done: number;
  checklist_total: number;
  avg_review_score?: number;
  decision?: string;
  offer_letter_code?: string;
  appeal_status?: string;
  submitted_at: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  category: 'info' | 'success' | 'warning' | 'alert';
  link: string;
  is_read: number;
  created_at: string;
}

export function getRoleDashboardPath(role: string): string {
  switch (role) {
    case 'Admin':
      return '/dashboard/admin';
    case 'Admission Officer':
      return '/dashboard/officer';
    case 'Reviewer / Faculty':
      return '/dashboard/reviewer';
    case 'Financial Aid Officer':
      return '/dashboard/financial-aid';
    default:
      return '/dashboard/student';
  }
}
