import type { UserRole } from '../types';

export interface PermissionDef {
  code: string;
  name: string;
  module: string;
  description: string;
}

export const PERMISSIONS: PermissionDef[] = [
  // Dashboard
  { code: 'dashboard.view', name: 'View Dashboard', module: 'Dashboard', description: 'Access the main dashboard' },
  // Students
  { code: 'students.view', name: 'View Students', module: 'Students', description: 'View student records' },
  { code: 'students.create', name: 'Create Student', module: 'Students', description: 'Add new students' },
  { code: 'students.update', name: 'Update Student', module: 'Students', description: 'Edit student information' },
  { code: 'students.archive', name: 'Archive Student', module: 'Students', description: 'Archive student records' },
  { code: 'students.export', name: 'Export Students', module: 'Students', description: 'Export student data' },
  // Admissions
  { code: 'admissions.view', name: 'View Admissions', module: 'Admissions', description: 'View admission applications' },
  { code: 'admissions.create', name: 'Create Application', module: 'Admissions', description: 'Create admission applications' },
  { code: 'admissions.review', name: 'Review Applications', module: 'Admissions', description: 'Review admission applications' },
  { code: 'admissions.approve', name: 'Approve Admissions', module: 'Admissions', description: 'Approve admission applications' },
  { code: 'admissions.reject', name: 'Reject Admissions', module: 'Admissions', description: 'Reject admission applications' },
  // Attendance
  { code: 'attendance.view', name: 'View Attendance', module: 'Attendance', description: 'View attendance records' },
  { code: 'attendance.record', name: 'Record Attendance', module: 'Attendance', description: 'Take attendance' },
  { code: 'attendance.update', name: 'Update Attendance', module: 'Attendance', description: 'Modify attendance records' },
  { code: 'attendance.submit', name: 'Submit Attendance', module: 'Attendance', description: 'Submit attendance for approval' },
  { code: 'attendance.approve', name: 'Approve Attendance', module: 'Attendance', description: 'Approve attendance records' },
  // Academics
  { code: 'subjects.view', name: 'View Subjects', module: 'Academics', description: 'View subjects' },
  { code: 'subjects.create', name: 'Create Subject', module: 'Academics', description: 'Add new subjects' },
  { code: 'subjects.update', name: 'Update Subject', module: 'Academics', description: 'Edit subjects' },
  { code: 'classes.view', name: 'View Classes', module: 'Academics', description: 'View class information' },
  { code: 'classes.create', name: 'Create Class', module: 'Academics', description: 'Create new classes' },
  { code: 'classes.update', name: 'Update Class', module: 'Academics', description: 'Edit class information' },
  { code: 'teacher_assignments.view', name: 'View Assignments', module: 'Academics', description: 'View teacher assignments' },
  { code: 'teacher_assignments.create', name: 'Create Assignment', module: 'Academics', description: 'Assign teachers to classes' },
  { code: 'teacher_assignments.update', name: 'Update Assignment', module: 'Academics', description: 'Modify teacher assignments' },
  // Assessments & Marks
  { code: 'assessments.view', name: 'View Assessments', module: 'Assessments', description: 'View assessments' },
  { code: 'assessments.create', name: 'Create Assessment', module: 'Assessments', description: 'Create new assessments' },
  { code: 'assessments.update', name: 'Update Assessment', module: 'Assessments', description: 'Edit assessments' },
  { code: 'marks.view', name: 'View Marks', module: 'Marks', description: 'View student marks' },
  { code: 'marks.enter', name: 'Enter Marks', module: 'Marks', description: 'Enter student marks' },
  { code: 'marks.update', name: 'Update Marks', module: 'Marks', description: 'Modify marks' },
  { code: 'marks.submit', name: 'Submit Marks', module: 'Marks', description: 'Submit marks for review' },
  { code: 'marks.review', name: 'Review Marks', module: 'Marks', description: 'Review submitted marks' },
  { code: 'marks.approve', name: 'Approve Marks', module: 'Marks', description: 'Approve marks' },
  { code: 'marks.publish', name: 'Publish Marks', module: 'Marks', description: 'Publish marks to students' },
  { code: 'marks.correct', name: 'Correct Marks', module: 'Marks', description: 'Request mark corrections' },
  // Results
  { code: 'results.view', name: 'View Results', module: 'Results', description: 'View results' },
  { code: 'results.publish', name: 'Publish Results', module: 'Results', description: 'Publish results' },
  { code: 'results.export', name: 'Export Results', module: 'Results', description: 'Export results' },
  // Finance
  { code: 'fees.view', name: 'View Fees', module: 'Finance', description: 'View fee information' },
  { code: 'fees.create', name: 'Create Fee Structure', module: 'Finance', description: 'Create fee structures' },
  { code: 'fees.update', name: 'Update Fees', module: 'Finance', description: 'Modify fee information' },
  { code: 'fees.record_payment', name: 'Record Payment', module: 'Finance', description: 'Record fee payments' },
  { code: 'fees.refund', name: 'Process Refund', module: 'Finance', description: 'Process fee refunds' },
  { code: 'fees.reports', name: 'Financial Reports', module: 'Finance', description: 'View financial reports' },
  // Documents
  { code: 'documents.view', name: 'View Documents', module: 'Documents', description: 'View documents' },
  { code: 'documents.upload', name: 'Upload Documents', module: 'Documents', description: 'Upload documents' },
  { code: 'documents.verify', name: 'Verify Documents', module: 'Documents', description: 'Verify documents' },
  { code: 'documents.delete', name: 'Delete Documents', module: 'Documents', description: 'Delete documents' },
  // Discipline
  { code: 'discipline.view', name: 'View Discipline', module: 'Discipline', description: 'View discipline records' },
  { code: 'discipline.create', name: 'Create Record', module: 'Discipline', description: 'Create discipline records' },
  { code: 'discipline.update', name: 'Update Record', module: 'Discipline', description: 'Update discipline records' },
  // Library
  { code: 'library.view', name: 'View Library', module: 'Library', description: 'View library' },
  { code: 'library.manage', name: 'Manage Library', module: 'Library', description: 'Manage library resources' },
  { code: 'library.borrow', name: 'Issue Books', module: 'Library', description: 'Issue books to students' },
  { code: 'library.return', name: 'Return Books', module: 'Library', description: 'Process book returns' },
  // Communication
  { code: 'announcements.view', name: 'View Announcements', module: 'Communication', description: 'View announcements' },
  { code: 'announcements.create', name: 'Create Announcement', module: 'Communication', description: 'Create announcements' },
  { code: 'announcements.publish', name: 'Publish Announcement', module: 'Communication', description: 'Publish announcements' },
  // Reports
  { code: 'reports.view', name: 'View Reports', module: 'Reports', description: 'View reports' },
  { code: 'reports.export', name: 'Export Reports', module: 'Reports', description: 'Export reports' },
  // Users
  { code: 'users.view', name: 'View Users', module: 'Users', description: 'View user accounts' },
  { code: 'users.create', name: 'Create User', module: 'Users', description: 'Create user accounts' },
  { code: 'users.update', name: 'Update User', module: 'Users', description: 'Modify user accounts' },
  { code: 'users.disable', name: 'Disable User', module: 'Users', description: 'Disable user accounts' },
  // Roles
  { code: 'roles.view', name: 'View Roles', module: 'Roles', description: 'View roles' },
  { code: 'roles.create', name: 'Create Role', module: 'Roles', description: 'Create new roles' },
  { code: 'roles.update', name: 'Update Role', module: 'Roles', description: 'Modify roles' },
  { code: 'roles.delete', name: 'Delete Role', module: 'Roles', description: 'Delete roles' },
  // Permissions
  { code: 'permissions.view', name: 'View Permissions', module: 'Permissions', description: 'View permissions' },
  { code: 'permissions.assign', name: 'Assign Permissions', module: 'Permissions', description: 'Assign permissions to roles' },
  // Audit
  { code: 'audit.view', name: 'View Audit Log', module: 'Audit', description: 'View audit logs' },
  // Settings
  { code: 'settings.view', name: 'View Settings', module: 'Settings', description: 'View system settings' },
  { code: 'settings.update', name: 'Update Settings', module: 'Settings', description: 'Modify system settings' },
];

// Default role-permission mappings
export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  super_admin: PERMISSIONS.map((p) => p.code),
  school_admin: [
    'dashboard.view',
    'students.view', 'students.create', 'students.update', 'students.archive', 'students.export',
    'admissions.view', 'admissions.create', 'admissions.review', 'admissions.approve', 'admissions.reject',
    'attendance.view', 'attendance.approve',
    'subjects.view', 'subjects.create', 'subjects.update',
    'classes.view', 'classes.create', 'classes.update',
    'teacher_assignments.view', 'teacher_assignments.create', 'teacher_assignments.update',
    'assessments.view', 'assessments.create', 'assessments.update',
    'marks.view', 'marks.approve', 'marks.publish',
    'results.view', 'results.publish', 'results.export',
    'fees.view', 'fees.create', 'fees.update', 'fees.record_payment', 'fees.refund', 'fees.reports',
    'documents.view', 'documents.upload', 'documents.verify',
    'discipline.view', 'discipline.create', 'discipline.update',
    'library.view', 'library.manage',
    'announcements.view', 'announcements.create', 'announcements.publish',
    'reports.view', 'reports.export',
    'users.view', 'users.create', 'users.update', 'users.disable',
    'roles.view',
    'permissions.view',
    'audit.view',
    'settings.view', 'settings.update',
  ],
  academic_coordinator: [
    'dashboard.view',
    'students.view',
    'attendance.view', 'attendance.approve',
    'subjects.view', 'subjects.create', 'subjects.update',
    'classes.view', 'classes.create', 'classes.update',
    'teacher_assignments.view', 'teacher_assignments.create', 'teacher_assignments.update',
    'assessments.view', 'assessments.create', 'assessments.update',
    'marks.view', 'marks.review', 'marks.approve', 'marks.publish',
    'results.view', 'results.publish', 'results.export',
    'reports.view', 'reports.export',
    'announcements.view', 'announcements.create', 'announcements.publish',
  ],
  department_head: [
    'dashboard.view',
    'students.view',
    'subjects.view',
    'assessments.view', 'assessments.create', 'assessments.update',
    'marks.view', 'marks.review', 'marks.approve',
    'results.view',
    'reports.view',
  ],
  teacher: [
    'dashboard.view',
    'students.view',
    'attendance.view', 'attendance.record', 'attendance.submit',
    'subjects.view',
    'assessments.view', 'assessments.create',
    'marks.view', 'marks.enter', 'marks.submit',
    'results.view',
    'announcements.view',
  ],
  registrar: [
    'dashboard.view',
    'students.view', 'students.create', 'students.update', 'students.archive', 'students.export',
    'admissions.view', 'admissions.create', 'admissions.review', 'admissions.approve',
    'documents.view', 'documents.upload', 'documents.verify',
    'reports.view', 'reports.export',
    'announcements.view',
  ],
  accountant: [
    'dashboard.view',
    'students.view',
    'fees.view', 'fees.create', 'fees.update', 'fees.record_payment', 'fees.refund', 'fees.reports',
    'reports.view', 'reports.export',
  ],
  librarian: [
    'dashboard.view',
    'students.view',
    'library.view', 'library.manage', 'library.borrow', 'library.return',
  ],
  student: [
    'dashboard.view',
    'results.view',
    'announcements.view',
    'library.view', 'library.borrow', 'library.return',
  ],
  guardian: [
    'dashboard.view',
    'results.view',
    'attendance.view',
    'fees.view',
    'announcements.view',
  ],
  staff: [
    'dashboard.view',
    'announcements.view',
  ],
};

// Permission modules for UI grouping
export const PERMISSION_MODULES = [
  'Dashboard', 'Students', 'Admissions', 'Attendance', 'Academics',
  'Assessments', 'Marks', 'Results', 'Finance', 'Documents',
  'Discipline', 'Library', 'Communication', 'Reports', 'Users',
  'Roles', 'Permissions', 'Audit', 'Settings',
];

// Helper to get permissions by module
export function getPermissionsByModule(module: string): PermissionDef[] {
  return PERMISSIONS.filter((p) => p.module === module);
}

// Check if a role has a permission
export function roleHasPermission(role: UserRole, permissionCode: string): boolean {
  const rolePerms = DEFAULT_ROLE_PERMISSIONS[role];
  return rolePerms?.includes(permissionCode) ?? false;
}

// Get all permissions for a role
export function getRolePermissions(role: UserRole): string[] {
  return DEFAULT_ROLE_PERMISSIONS[role] || [];
}
