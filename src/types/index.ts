// Core types for ALI School Management System

export type UserRole = 
  | 'super_admin'
  | 'school_admin'
  | 'academic_coordinator'
  | 'department_head'
  | 'teacher'
  | 'registrar'
  | 'accountant'
  | 'librarian'
  | 'student'
  | 'guardian'
  | 'staff';

export type StudentStatus = 
  | 'applicant'
  | 'admitted'
  | 'enrolled'
  | 'active'
  | 'promoted'
  | 'graduated'
  | 'transferred'
  | 'withdrawn'
  | 'suspended';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export type MarkStatus = 'draft' | 'submitted' | 'under_review' | 'approved' | 'published';

export type PaymentStatus = 'pending' | 'partial' | 'paid' | 'overdue' | 'refunded';

export type AnnouncementStatus = 'draft' | 'scheduled' | 'published' | 'archived';

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type DocumentVerificationStatus = 'pending' | 'verified' | 'rejected';

// Database Models
export interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone?: string;
  avatar_url?: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  admission_number: string;
  person_id: string;
  date_of_birth: string;
  gender: 'male' | 'female';
  nationality: string;
  photo_url?: string;
  admission_date: string;
  current_status: StudentStatus;
  blood_group?: string;
  address?: string;
  emergency_contact?: string;
  created_at: string;
  updated_at: string;
  // Joined fields
  full_name?: string;
  current_enrollment?: Enrollment;
}

export interface Enrollment {
  id: string;
  student_id: string;
  academic_year_id: string;
  grade_id: string;
  section_id: string;
  status: StudentStatus;
  start_date: string;
  end_date?: string;
  created_at: string;
  // Joined
  student?: Student;
  grade?: Grade;
  section?: Section;
  academic_year?: AcademicYear;
}

export interface Guardian {
  id: string;
  person_id: string;
  full_name: string;
  phone: string;
  email?: string;
  occupation?: string;
  address?: string;
  created_at: string;
}

export interface GuardianStudentRelation {
  id: string;
  guardian_id: string;
  student_id: string;
  relationship: 'father' | 'mother' | 'legal_guardian' | 'other';
  is_primary: boolean;
  can_receive_notifications: boolean;
  can_view_results: boolean;
  can_view_attendance: boolean;
  can_view_fees: boolean;
}

export interface AcademicYear {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  created_at: string;
}

export interface Term {
  id: string;
  academic_year_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
}

export interface Grade {
  id: string;
  name: string;
  level: number;
  description?: string;
  created_at: string;
}

export interface Section {
  id: string;
  grade_id: string;
  name: string;
  capacity: number;
  current_count: number;
  created_at: string;
  // Joined
  grade?: Grade;
}

export interface Department {
  id: string;
  name: string;
  head_profile_id?: string;
  description?: string;
  created_at: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  department_id?: string;
  credit_hours: number;
  is_active: boolean;
  created_at: string;
  // Joined
  department?: Department;
}

export interface TeacherAssignment {
  id: string;
  profile_id: string;
  subject_id: string;
  grade_id: string;
  section_id: string;
  academic_year_id: string;
  term_id?: string;
  created_at: string;
  // Joined
  teacher?: Profile;
  subject?: Subject;
  grade?: Grade;
  section?: Section;
}

export interface AttendanceSession {
  id: string;
  academic_year_id: string;
  grade_id: string;
  section_id: string;
  date: string;
  taken_by: string;
  status: 'draft' | 'submitted' | 'approved';
  created_at: string;
  // Joined
  records?: AttendanceRecord[];
}

export interface AttendanceRecord {
  id: string;
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
  note?: string;
  created_at: string;
  // Joined
  student?: Student;
}

export interface Assessment {
  id: string;
  subject_id: string;
  grade_id: string;
  term_id: string;
  title: string;
  type: 'assignment' | 'quiz' | 'midterm' | 'final' | 'project';
  max_score: number;
  weight_percentage: number;
  date?: string;
  status: MarkStatus;
  created_by: string;
  created_at: string;
  // Joined
  subject?: Subject;
  grade?: Grade;
}

export interface Mark {
  id: string;
  assessment_id: string;
  student_id: string;
  score: number;
  grade_letter?: string;
  note?: string;
  entered_by: string;
  created_at: string;
  updated_at: string;
  // Joined
  student?: Student;
  assessment?: Assessment;
}

export interface FeeStructure {
  id: string;
  academic_year_id: string;
  grade_id: string;
  name: string;
  total_amount: number;
  description?: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  student_id: string;
  fee_structure_id: string;
  amount: number;
  paid_amount: number;
  status: PaymentStatus;
  due_date: string;
  issued_date: string;
  created_at: string;
  // Joined
  student?: Student;
}

export interface Payment {
  id: string;
  invoice_id: string;
  amount: number;
  payment_method: 'cash' | 'bank' | 'telebirr' | 'other';
  reference_number?: string;
  paid_by: string;
  paid_at: string;
  created_at: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  target_audience: string;
  status: AnnouncementStatus;
  published_at?: string;
  created_by: string;
  created_at: string;
  // Joined
  author?: Profile;
}

export interface Document {
  id: string;
  student_id: string;
  type: string;
  file_name: string;
  storage_path: string;
  uploaded_by: string;
  uploaded_at: string;
  verification_status: DocumentVerificationStatus;
  verified_by?: string;
  verified_at?: string;
}

export interface AuditLog {
  id: string;
  user_id: string;
  action: string;
  module: string;
  target_type: string;
  target_id?: string;
  before_data?: Record<string, unknown>;
  after_data?: Record<string, unknown>;
  reason?: string;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
  // Joined
  user?: Profile;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  link?: string;
  created_at: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  isbn?: string;
  category_id?: string;
  total_copies: number;
  available_copies: number;
  cover_url?: string;
  created_at: string;
}

export interface LibraryLoan {
  id: string;
  book_id: string;
  student_id: string;
  borrowed_at: string;
  due_date: string;
  returned_at?: string;
  status: 'active' | 'returned' | 'overdue';
  fine_amount?: number;
}

export interface DisciplineRecord {
  id: string;
  student_id: string;
  incident_date: string;
  category: string;
  description: string;
  action_taken: string;
  follow_up?: string;
  status: 'open' | 'resolved' | 'escalated';
  reported_by: string;
  created_at: string;
}

export interface LeaveRequest {
  id: string;
  staff_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  approved_by?: string;
  created_at: string;
}

export interface TimetableEntry {
  id: string;
  teacher_assignment_id: string;
  day_of_week: number;
  period_number: number;
  room_id?: string;
  academic_year_id: string;
  term_id?: string;
}

export interface SchoolSettings {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  logo_url?: string;
  motto?: string;
  established_year?: number;
  currency: string;
  academic_calendar?: Record<string, unknown>;
}

// Permission types
export interface Permission {
  id: string;
  code: string;
  name: string;
  module: string;
  description?: string;
}

export interface Role {
  id: string;
  name: string;
  code: UserRole;
  description?: string;
  is_system: boolean;
  is_active: boolean;
  permissions?: string[];
}

export interface RolePermission {
  role_id: string;
  permission_id: string;
}

// Dashboard types
export interface DashboardStats {
  totalStudents: number;
  activeTeachers: number;
  totalClasses: number;
  todayAttendance: number;
  pendingMarks: number;
  outstandingFees: number;
  newAdmissions: number;
}

export interface Student360 {
  student: Student;
  enrollment: Enrollment;
  guardians: Guardian[];
  attendance: { present: number; absent: number; late: number; excused: number; percentage: number };
  academic: { average: number; rank?: number; subjectsPassed: number; subjectsTotal: number };
  fees: { total: number; paid: number; outstanding: number };
  documents: { total: number; verified: number; pending: number };
  completeness: number;
}
