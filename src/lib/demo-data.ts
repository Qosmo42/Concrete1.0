import type { Student, AcademicYear, Grade, Section, Subject, Department, Announcement, AttendanceSession, Assessment, Book } from '../types';

export const DEMO_ACADEMIC_YEARS: AcademicYear[] = [
  { id: 'ay-1', name: '2024/25', start_date: '2024-09-15', end_date: '2025-07-10', is_current: false, created_at: '2024-01-01T00:00:00Z' },
  { id: 'ay-2', name: '2025/26', start_date: '2025-09-15', end_date: '2026-07-10', is_current: true, created_at: '2025-01-01T00:00:00Z' },
];

export const DEMO_GRADES: Grade[] = [
  { id: 'g-9', name: 'Grade 9', level: 9, created_at: '2024-01-01T00:00:00Z' },
  { id: 'g-10', name: 'Grade 10', level: 10, created_at: '2024-01-01T00:00:00Z' },
  { id: 'g-11', name: 'Grade 11', level: 11, created_at: '2024-01-01T00:00:00Z' },
  { id: 'g-12', name: 'Grade 12', level: 12, created_at: '2024-01-01T00:00:00Z' },
];

export const DEMO_SECTIONS: Section[] = [
  { id: 's-10a', grade_id: 'g-10', name: 'A', capacity: 45, current_count: 42, created_at: '2025-01-01T00:00:00Z' },
  { id: 's-10b', grade_id: 'g-10', name: 'B', capacity: 45, current_count: 40, created_at: '2025-01-01T00:00:00Z' },
  { id: 's-10c', grade_id: 'g-10', name: 'C', capacity: 45, current_count: 38, created_at: '2025-01-01T00:00:00Z' },
  { id: 's-9a', grade_id: 'g-9', name: 'A', capacity: 45, current_count: 44, created_at: '2025-01-01T00:00:00Z' },
  { id: 's-9b', grade_id: 'g-9', name: 'B', capacity: 45, current_count: 41, created_at: '2025-01-01T00:00:00Z' },
  { id: 's-11a', grade_id: 'g-11', name: 'A', capacity: 40, current_count: 35, created_at: '2025-01-01T00:00:00Z' },
  { id: 's-12a', grade_id: 'g-12', name: 'A', capacity: 40, current_count: 38, created_at: '2025-01-01T00:00:00Z' },
];

export const DEMO_DEPARTMENTS: Department[] = [
  { id: 'd-1', name: 'Natural Sciences', description: 'Physics, Chemistry, Biology', created_at: '2024-01-01T00:00:00Z' },
  { id: 'd-2', name: 'Mathematics', description: 'Mathematics department', created_at: '2024-01-01T00:00:00Z' },
  { id: 'd-3', name: 'Social Sciences', description: 'History, Geography, Civics', created_at: '2024-01-01T00:00:00Z' },
  { id: 'd-4', name: 'Languages', description: 'English, Amharic, Afaan Oromo', created_at: '2024-01-01T00:00:00Z' },
  { id: 'd-5', name: 'Technology', description: 'ICT, Computer Science', created_at: '2024-01-01T00:00:00Z' },
];

export const DEMO_SUBJECTS: Subject[] = [
  { id: 'sub-1', name: 'Mathematics', code: 'MATH', department_id: 'd-2', credit_hours: 5, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-2', name: 'Physics', code: 'PHY', department_id: 'd-1', credit_hours: 4, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-3', name: 'Chemistry', code: 'CHEM', department_id: 'd-1', credit_hours: 4, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-4', name: 'Biology', code: 'BIO', department_id: 'd-1', credit_hours: 4, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-5', name: 'English', code: 'ENG', department_id: 'd-4', credit_hours: 5, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-6', name: 'Amharic', code: 'AMH', department_id: 'd-4', credit_hours: 4, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-7', name: 'History', code: 'HIST', department_id: 'd-3', credit_hours: 3, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-8', name: 'Geography', code: 'GEO', department_id: 'd-3', credit_hours: 3, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-9', name: 'Civics', code: 'CIV', department_id: 'd-3', credit_hours: 2, is_active: true, created_at: '2024-01-01T00:00:00Z' },
  { id: 'sub-10', name: 'ICT', code: 'ICT', department_id: 'd-5', credit_hours: 3, is_active: true, created_at: '2024-01-01T00:00:00Z' },
];

export const DEMO_STUDENTS: Student[] = [
  { id: 'st-1', admission_number: 'ALI-000124', person_id: 'p-1', date_of_birth: '2009-03-15', gender: 'male', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Ahmed Mohammed', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-2', admission_number: 'ALI-000125', person_id: 'p-2', date_of_birth: '2009-07-22', gender: 'female', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Sara Hassan', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-3', admission_number: 'ALI-000126', person_id: 'p-3', date_of_birth: '2009-01-10', gender: 'male', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Dawit Tadesse', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-4', admission_number: 'ALI-000127', person_id: 'p-4', date_of_birth: '2009-11-05', gender: 'female', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Hana Bekele', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-5', admission_number: 'ALI-000128', person_id: 'p-5', date_of_birth: '2009-05-18', gender: 'male', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Yonas Girma', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-6', admission_number: 'ALI-000129', person_id: 'p-6', date_of_birth: '2009-09-30', gender: 'female', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Meron Alemu', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-7', admission_number: 'ALI-000130', person_id: 'p-7', date_of_birth: '2009-02-14', gender: 'male', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Kidus Worku', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-8', admission_number: 'ALI-000131', person_id: 'p-8', date_of_birth: '2009-08-25', gender: 'female', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Tigist Solomon', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-9', admission_number: 'ALI-000132', person_id: 'p-9', date_of_birth: '2009-04-08', gender: 'male', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Abel Mekonnen', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-10', admission_number: 'ALI-000133', person_id: 'p-10', date_of_birth: '2009-12-01', gender: 'female', nationality: 'Ethiopian', admission_date: '2024-09-15', current_status: 'active', full_name: 'Bethelhem Assefa', created_at: '2024-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-11', admission_number: 'ALI-000134', person_id: 'p-11', date_of_birth: '2008-06-20', gender: 'male', nationality: 'Ethiopian', admission_date: '2023-09-15', current_status: 'active', full_name: 'Nathaniel Dereje', created_at: '2023-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
  { id: 'st-12', admission_number: 'ALI-000135', person_id: 'p-12', date_of_birth: '2008-10-12', gender: 'female', nationality: 'Ethiopian', admission_date: '2023-09-15', current_status: 'active', full_name: 'Rahel Getachew', created_at: '2023-09-15T00:00:00Z', updated_at: '2025-09-01T00:00:00Z' },
];

export const DEMO_ANNOUNCEMENTS: Announcement[] = [
  { id: 'ann-1', title: 'Midterm Examination Schedule', content: 'The midterm examinations will begin on March 15, 2026. All students should prepare accordingly. The detailed schedule has been posted on the notice board.', target_audience: 'all', status: 'published', published_at: '2026-03-01T08:00:00Z', created_by: 'demo-admin-1', created_at: '2026-02-28T00:00:00Z' },
  { id: 'ann-2', title: 'Parent-Teacher Meeting', content: 'A parent-teacher meeting is scheduled for March 20, 2026 at 2:00 PM in the school auditorium. All parents are requested to attend.', target_audience: 'parents', status: 'published', published_at: '2026-03-05T08:00:00Z', created_by: 'demo-admin-1', created_at: '2026-03-04T00:00:00Z' },
  { id: 'ann-3', title: 'Science Fair 2026', content: 'The annual science fair will be held on April 5, 2026. Students interested in participating should register with their science teachers by March 25.', target_audience: 'students', status: 'published', published_at: '2026-03-10T08:00:00Z', created_by: 'demo-coord-1', created_at: '2026-03-09T00:00:00Z' },
  { id: 'ann-4', title: 'Staff Development Workshop', content: 'A professional development workshop on modern teaching methodologies will be held on March 22. All teaching staff must attend.', target_audience: 'teachers', status: 'published', published_at: '2026-03-08T08:00:00Z', created_by: 'demo-admin-1', created_at: '2026-03-07T00:00:00Z' },
];

export const DEMO_ATTENDANCE_SESSIONS: AttendanceSession[] = [
  { id: 'att-s1', academic_year_id: 'ay-2', grade_id: 'g-10', section_id: 's-10a', date: '2026-03-14', taken_by: 'demo-teacher-1', status: 'submitted', created_at: '2026-03-14T08:30:00Z' },
  { id: 'att-s2', academic_year_id: 'ay-2', grade_id: 'g-10', section_id: 's-10b', date: '2026-03-14', taken_by: 'demo-teacher-1', status: 'submitted', created_at: '2026-03-14T08:30:00Z' },
];

export const DEMO_ASSESSMENTS: Assessment[] = [
  { id: 'ass-1', subject_id: 'sub-1', grade_id: 'g-10', term_id: 'term-2', title: 'Midterm Exam', type: 'midterm', max_score: 100, weight_percentage: 30, date: '2026-03-15', status: 'draft', created_by: 'demo-teacher-1', created_at: '2026-02-01T00:00:00Z' },
  { id: 'ass-2', subject_id: 'sub-2', grade_id: 'g-10', term_id: 'term-2', title: 'Quiz 1', type: 'quiz', max_score: 25, weight_percentage: 10, date: '2026-03-10', status: 'submitted', created_by: 'demo-teacher-1', created_at: '2026-02-15T00:00:00Z' },
  { id: 'ass-3', subject_id: 'sub-4', grade_id: 'g-10', term_id: 'term-2', title: 'Assignment 1', type: 'assignment', max_score: 20, weight_percentage: 10, date: '2026-03-05', status: 'approved', created_by: 'demo-teacher-1', created_at: '2026-02-10T00:00:00Z' },
];

export const DEMO_BOOKS: Book[] = [
  { id: 'book-1', title: 'Physics for Ethiopian Schools - Grade 10', author: 'Ministry of Education', isbn: '978-99944-1-234-5', total_copies: 50, available_copies: 42, created_at: '2024-09-01T00:00:00Z' },
  { id: 'book-2', title: 'Mathematics Grade 10 Student Textbook', author: 'Prof. Abel Tekle', isbn: '978-99944-1-235-2', total_copies: 45, available_copies: 38, created_at: '2024-09-01T00:00:00Z' },
  { id: 'book-3', title: 'English for Ethiopian Schools', author: 'Dr. Sara Mengistu', isbn: '978-99944-1-236-9', total_copies: 60, available_copies: 55, created_at: '2024-09-01T00:00:00Z' },
  { id: 'book-4', title: 'Biology Grade 10', author: 'Dr. Henok Assefa', isbn: '978-99944-1-237-6', total_copies: 40, available_copies: 35, created_at: '2024-09-01T00:00:00Z' },
  { id: 'book-5', title: 'Chemistry Fundamentals', author: 'Prof. Tigist Haile', isbn: '978-99944-1-238-3', total_copies: 35, available_copies: 30, created_at: '2024-09-01T00:00:00Z' },
  { id: 'book-6', title: 'World History: A Modern Perspective', author: 'Ato Bereket Tadesse', isbn: '978-99944-1-239-0', total_copies: 30, available_copies: 28, created_at: '2024-09-01T00:00:00Z' },
];

// Helper to get section by grade
export function getSectionsByGrade(gradeId: string): Section[] {
  return DEMO_SECTIONS.filter((s) => s.grade_id === gradeId);
}

export function getGradeById(id: string): Grade | undefined {
  return DEMO_GRADES.find((g) => g.id === id);
}

export function getSectionById(id: string): Section | undefined {
  return DEMO_SECTIONS.find((s) => s.id === id);
}

export function getSubjectById(id: string): Subject | undefined {
  return DEMO_SUBJECTS.find((s) => s.id === id);
}

export function getDepartmentById(id: string): Department | undefined {
  return DEMO_DEPARTMENTS.find((d) => d.id === id);
}
