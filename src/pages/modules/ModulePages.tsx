import React, { useState } from 'react';
import { Card, Button, Badge, Tabs, Avatar, Select, Modal, Input, Textarea } from '../../components/ui';
import { DEMO_STUDENTS, DEMO_SUBJECTS, DEMO_ANNOUNCEMENTS } from '../../lib/demo-data';
import { cn, getGradeFromScore } from '../../lib/utils';
import {
  GraduationCap, Download, Printer, FileText, Search,
  Plus, MessageSquare, Bell, Eye, Edit, Trash2, Send,
  BookOpen, BookOpenCheck, AlertTriangle, Users, Shield,
  Settings as SettingsIcon, Building2, Calendar, Palette,
  Sun, Moon, Monitor, ChevronRight, Check, Award
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';

// Results Page
export function ResultsPage() {
  const [selectedSubject, setSelectedSubject] = useState('sub-1');
  
  const results = DEMO_STUDENTS.slice(0, 8).map((student, i) => ({
    student,
    scores: {
      assignment: Math.floor(Math.random() * 10) + 12,
      quiz: Math.floor(Math.random() * 8) + 17,
      midterm: Math.floor(Math.random() * 30) + 60,
    },
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Results</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">View and manage student academic results</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm"><Printer size={14} /> Print Report Cards</Button>
          <Button variant="outline" size="sm"><Download size={14} /> Export</Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <Select
            label="Subject"
            options={DEMO_SUBJECTS.map((s) => ({ value: s.id, label: s.name }))}
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
          />
          <Select label="Grade" options={[
            { value: 'g-10', label: 'Grade 10' },
            { value: 'g-9', label: 'Grade 9' },
          ]} />
          <Select label="Term" options={[
            { value: 'term-1', label: 'Term 1' },
            { value: 'term-2', label: 'Term 2 (Current)' },
          ]} />
        </div>
      </Card>

      <Card padding={false}>
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            Mathematics - Grade 10A - Term 2
          </h3>
          <Badge variant="warning">Draft</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Student</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Assignment (10%)</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Quiz (10%)</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Midterm (30%)</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Total</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
              {results.map((r) => {
                const total = r.scores.assignment + r.scores.quiz + r.scores.midterm;
                const percentage = Math.round((total / 60) * 100);
                const grade = getGradeFromScore(percentage);
                return (
                  <tr key={r.student.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar name={r.student.full_name || ''} size="sm" />
                        <div>
                          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{r.student.full_name}</p>
                          <p className="text-xs text-gray-500 font-mono">{r.student.admission_number}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center text-sm text-gray-700 dark:text-gray-300">{r.scores.assignment}/20</td>
                    <td className="px-4 py-3 text-center text-sm text-gray-700 dark:text-gray-300">{r.scores.quiz}/25</td>
                    <td className="px-4 py-3 text-center text-sm text-gray-700 dark:text-gray-300">{r.scores.midterm}/100</td>
                    <td className="px-4 py-3 text-center">
                      <span className="text-sm font-semibold text-gray-900 dark:text-white">{percentage}%</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={percentage >= 80 ? 'success' : percentage >= 50 ? 'warning' : 'danger'}>
                        {grade}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-2">
          <Button variant="outline">Save Draft</Button>
          <Button>Submit for Review</Button>
        </div>
      </Card>
    </div>
  );
}

// Announcements Page
export function AnnouncementsPage() {
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Announcements</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">School-wide communication and notices</p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus size={14} /> New Announcement
        </Button>
      </div>

      <div className="space-y-4">
        {DEMO_ANNOUNCEMENTS.map((ann) => (
          <Card key={ann.id}>
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <Badge variant={ann.status === 'published' ? 'success' : 'default'}>
                    {ann.status}
                  </Badge>
                  <Badge variant="outline">{ann.target_audience}</Badge>
                </div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-white">{ann.title}</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-2">{ann.content}</p>
                <div className="flex items-center gap-4 mt-3">
                  <span className="text-xs text-gray-500">
                    Published {new Date(ann.published_at || ann.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                  </span>
                </div>
              </div>
              <div className="flex gap-1 ml-4">
                <button className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                  <Edit size={14} />
                </button>
                <button className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                  <Eye size={14} />
                </button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {showCreate && (
        <Modal isOpen={true} onClose={() => setShowCreate(false)} title="Create Announcement" size="lg">
          <div className="space-y-4">
            <Input label="Title" placeholder="Announcement title" required />
            <Textarea label="Content" placeholder="Write your announcement..." rows={5} required />
            <Select label="Target Audience" options={[
              { value: 'all', label: 'Everyone' },
              { value: 'students', label: 'Students' },
              { value: 'teachers', label: 'Teachers' },
              { value: 'parents', label: 'Parents' },
              { value: 'grade_10', label: 'Grade 10' },
            ]} required />
            <div className="flex gap-2 pt-4 border-t border-gray-100 dark:border-gray-800">
              <Button className="flex-1"><Send size={14} /> Publish</Button>
              <Button variant="outline">Save Draft</Button>
              <Button variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Library Page
export function LibraryPage() {
  const books = [
    { id: '1', title: 'Physics for Ethiopian Schools - Grade 10', author: 'Ministry of Education', total: 50, available: 42, category: 'Science' },
    { id: '2', title: 'Mathematics Grade 10 Student Textbook', author: 'Prof. Abel Tekle', total: 45, available: 38, category: 'Mathematics' },
    { id: '3', title: 'English for Ethiopian Schools', author: 'Dr. Sara Mengistu', total: 60, available: 55, category: 'Language' },
    { id: '4', title: 'Biology Grade 10', author: 'Dr. Henok Assefa', total: 40, available: 35, category: 'Science' },
    { id: '5', title: 'Chemistry Fundamentals', author: 'Prof. Tigist Haile', total: 35, available: 30, category: 'Science' },
    { id: '6', title: 'World History: A Modern Perspective', author: 'Ato Bereket Tadesse', total: 30, available: 28, category: 'Social Studies' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Library</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage books, borrowing, and returns</p>
        </div>
        <Button><Plus size={14} /> Add Book</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {books.map((book) => (
          <Card key={book.id}>
            <div className="flex items-start gap-3">
              <div className="w-12 h-16 rounded-lg bg-navy-50 dark:bg-navy-900/30 flex items-center justify-center shrink-0">
                <BookOpen size={20} className="text-navy-600" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2">{book.title}</h3>
                <p className="text-xs text-gray-500 mt-1">{book.author}</p>
                <Badge variant="outline" className="mt-2">{book.category}</Badge>
              </div>
            </div>
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
              <div className="text-xs text-gray-500">
                <span className="font-medium text-gray-700 dark:text-gray-300">{book.available}</span>/{book.total} available
              </div>
              <Button size="sm" variant="outline">Issue</Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// Reports Page
export function ReportsPage() {
  const reports = [
    { name: 'Student Enrollment Report', description: 'Complete list of enrolled students by grade and section', icon: <Users size={20} /> },
    { name: 'Attendance Report', description: 'Daily, weekly, and monthly attendance summaries', icon: <Calendar size={20} /> },
    { name: 'Academic Performance', description: 'Subject-wise and class-wise performance analysis', icon: <Award size={20} /> },
    { name: 'Fee Collection Report', description: 'Payment summaries and outstanding balances', icon: <FileText size={20} /> },
    { name: 'Teacher Workload', description: 'Subject and class assignments per teacher', icon: <BookOpenCheck size={20} /> },
    { name: 'Library Report', description: 'Book inventory and borrowing statistics', icon: <BookOpen size={20} /> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Reports</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Generate and export school reports</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {reports.map((report) => (
          <Card key={report.name} className="hover:border-navy-200 dark:hover:border-navy-800 transition-colors cursor-pointer">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-navy-50 dark:bg-navy-900/30 flex items-center justify-center text-navy-600 dark:text-navy-400">
                {report.icon}
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{report.name}</h3>
                <p className="text-xs text-gray-500 mt-1">{report.description}</p>
              </div>
            </div>
            <div className="flex gap-2 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
              <Button size="sm" variant="outline" className="flex-1"><Eye size={12} /> Preview</Button>
              <Button size="sm" variant="outline"><Download size={12} /></Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// Users & Roles Page
export function UsersPage() {
  const [activeTab, setActiveTab] = useState('users');
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Users & Roles</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage user accounts, roles, and permissions</p>
      </div>

      <Tabs
        tabs={[
          { id: 'users', label: 'Users' },
          { id: 'roles', label: 'Roles' },
          { id: 'permissions', label: 'Permissions' },
          { id: 'audit', label: 'Audit Log' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'users' && <UsersTab />}
      {activeTab === 'roles' && <RolesTab />}
      {activeTab === 'permissions' && <PermissionsTab />}
      {activeTab === 'audit' && <AuditTab />}
    </div>
  );
}

function UsersTab() {
  const users = [
    { name: 'Abebe Kebede', email: 'admin@alischool.et', role: 'Super Admin', status: 'active' },
    { name: 'Tigist Haile', email: 'admin2@alischool.et', role: 'School Admin', status: 'active' },
    { name: 'Dawit Mekonnen', email: 'teacher@alischool.et', role: 'Teacher', status: 'active' },
    { name: 'Sara Girma', email: 'coordinator@alischool.et', role: 'Academic Coordinator', status: 'active' },
    { name: 'Yonas Bekele', email: 'accountant@alischool.et', role: 'Accountant', status: 'active' },
    { name: 'Meron Tesfaye', email: 'registrar@alischool.et', role: 'Registrar', status: 'active' },
    { name: 'Hanna Worku', email: 'librarian@alischool.et', role: 'Librarian', status: 'active' },
  ];

  return (
    <Card padding={false}>
      <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center">
        <div className="flex-1 relative max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="text" placeholder="Search users..." className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm focus:outline-none focus:ring-2 focus:ring-navy-500 text-gray-900 dark:text-gray-100" />
        </div>
        <Button size="sm"><Plus size={14} /> Add User</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">User</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden sm:table-cell">Email</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Role</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
            {users.map((u, i) => (
              <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={u.name} size="sm" />
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{u.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-500 hidden sm:table-cell">{u.email}</td>
                <td className="px-4 py-3"><Badge variant="outline">{u.role}</Badge></td>
                <td className="px-4 py-3"><Badge variant="success">{u.status}</Badge></td>
                <td className="px-4 py-3 text-right">
                  <button className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                    <Edit size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function RolesTab() {
  const roles = [
    { name: 'Super Admin', code: 'super_admin', users: 1, permissions: 72, system: true },
    { name: 'School Administrator', code: 'school_admin', users: 2, permissions: 58, system: true },
    { name: 'Academic Coordinator', code: 'academic_coordinator', users: 1, permissions: 22, system: true },
    { name: 'Department Head', code: 'department_head', users: 4, permissions: 12, system: true },
    { name: 'Teacher', code: 'teacher', users: 124, permissions: 14, system: true },
    { name: 'Registrar', code: 'registrar', users: 2, permissions: 12, system: true },
    { name: 'Accountant', code: 'accountant', users: 2, permissions: 8, system: true },
    { name: 'Librarian', code: 'librarian', users: 1, permissions: 6, system: true },
    { name: 'Student', code: 'student', users: 2847, permissions: 6, system: true },
    { name: 'Parent/Guardian', code: 'guardian', users: 1800, permissions: 5, system: true },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {roles.map((role) => (
        <Card key={role.code} className="hover:border-navy-200 dark:hover:border-navy-800 transition-colors cursor-pointer">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{role.name}</h3>
              <p className="text-xs text-gray-500 mt-0.5 font-mono">{role.code}</p>
            </div>
            {role.system && <Badge variant="info">System</Badge>}
          </div>
          <div className="flex items-center gap-4 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
            <div>
              <p className="text-lg font-bold text-gray-900 dark:text-white">{role.users.toLocaleString()}</p>
              <p className="text-[10px] text-gray-500">Users</p>
            </div>
            <div>
              <p className="text-lg font-bold text-gray-900 dark:text-white">{role.permissions}</p>
              <p className="text-[10px] text-gray-500">Permissions</p>
            </div>
            <button className="ml-auto text-xs text-navy-600 dark:text-navy-400 font-medium hover:underline flex items-center gap-1">
              Configure <ChevronRight size={12} />
            </button>
          </div>
        </Card>
      ))}
    </div>
  );
}

function PermissionsTab() {
  const modules = ['Dashboard', 'Students', 'Admissions', 'Attendance', 'Academics', 'Assessments', 'Marks', 'Finance', 'Library', 'Communication', 'Reports', 'Users', 'Settings'];
  
  return (
    <Card>
      <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Permission Matrix</h3>
      <div className="space-y-3">
        {modules.map((module) => (
          <div key={module} className="flex items-center justify-between p-3 rounded-lg border border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <Shield size={16} className="text-navy-600" />
              <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{module}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">
                {Math.floor(Math.random() * 8) + 2} permissions
              </span>
              <button className="text-xs text-navy-600 dark:text-navy-400 font-medium hover:underline">
                Manage
              </button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function AuditTab() {
  const logs = [
    { user: 'Abebe Kebede', action: 'Created user', target: 'Hanna Worku (Librarian)', time: '2 min ago', module: 'Users' },
    { user: 'Dawit Mekonnen', action: 'Submitted attendance', target: 'Grade 10A - Mar 14', time: '15 min ago', module: 'Attendance' },
    { user: 'Tigist Haile', action: 'Approved marks', target: 'Mathematics Quiz 1', time: '1 hour ago', module: 'Marks' },
    { user: 'Yonas Bekele', action: 'Recorded payment', target: 'ETB 3,500 - Ahmed Mohammed', time: '2 hours ago', module: 'Finance' },
    { user: 'Sara Girma', action: 'Published announcement', target: 'Science Fair 2026', time: '3 hours ago', module: 'Communication' },
    { user: 'Abebe Kebede', action: 'Updated role permissions', target: 'Teacher role', time: '5 hours ago', module: 'Roles' },
  ];

  return (
    <Card padding={false}>
      <div className="divide-y divide-gray-50 dark:divide-gray-800/50">
        {logs.map((log, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/30">
            <Avatar name={log.user} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-gray-900 dark:text-gray-100">
                <span className="font-medium">{log.user}</span> {log.action.toLowerCase()} <span className="font-medium">{log.target}</span>
              </p>
              <p className="text-xs text-gray-500">{log.time} • {log.module}</p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// Settings Page
export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState('school');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Configure school settings and preferences</p>
      </div>

      <Tabs
        tabs={[
          { id: 'school', label: 'School Profile' },
          { id: 'academic', label: 'Academic' },
          { id: 'appearance', label: 'Appearance' },
          { id: 'grading', label: 'Grading' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'school' && (
        <Card>
          <div className="space-y-4">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-16 h-16 rounded-xl bg-navy-700 flex items-center justify-center">
                <Building2 size={28} className="text-white" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">ALI School</h3>
                <p className="text-sm text-gray-500">School profile and contact information</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="School Name" defaultValue="ALI School" />
              <Input label="Email" defaultValue="info@alischool.et" />
              <Input label="Phone" defaultValue="+251 11 234 5678" />
              <Input label="Address" defaultValue="Addis Ababa, Ethiopia" />
              <Input label="Established" defaultValue="2010" />
              <Input label="Motto" defaultValue="Excellence in Education" />
            </div>
            <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-gray-800">
              <Button>Save Changes</Button>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'academic' && (
        <Card>
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">Academic Configuration</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Current Academic Year" options={[
                { value: 'ay-1', label: '2024/25' },
                { value: 'ay-2', label: '2025/26 (Current)' },
              ]} />
              <Select label="Current Term" options={[
                { value: 'term-1', label: 'Term 1' },
                { value: 'term-2', label: 'Term 2 (Current)' },
                { value: 'term-3', label: 'Term 3' },
              ]} />
              <Input label="School Day Start" type="time" defaultValue="08:00" />
              <Input label="School Day End" type="time" defaultValue="15:30" />
              <Input label="Periods Per Day" type="number" defaultValue="7" />
              <Input label="Period Duration (min)" type="number" defaultValue="45" />
            </div>
            <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-gray-800">
              <Button>Save Changes</Button>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'appearance' && (
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Theme Preferences</h3>
          <div className="grid grid-cols-3 gap-4">
            {[
              { value: 'light' as const, label: 'Light', icon: <Sun size={24} /> },
              { value: 'dark' as const, label: 'Dark', icon: <Moon size={24} /> },
              { value: 'system' as const, label: 'System', icon: <Monitor size={24} /> },
            ].map((t) => (
              <button
                key={t.value}
                onClick={() => setTheme(t.value)}
                className={cn(
                  'p-6 rounded-xl border-2 transition-all text-center',
                  theme === t.value
                    ? 'border-navy-500 bg-navy-50 dark:bg-navy-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                )}
              >
                <div className={cn(
                  'mx-auto mb-2',
                  theme === t.value ? 'text-navy-600 dark:text-navy-400' : 'text-gray-400'
                )}>
                  {t.icon}
                </div>
                <p className={cn(
                  'text-sm font-medium',
                  theme === t.value ? 'text-navy-700 dark:text-navy-300' : 'text-gray-600 dark:text-gray-400'
                )}>{t.label}</p>
                {theme === t.value && (
                  <div className="mt-2">
                    <Check size={14} className="mx-auto text-navy-600 dark:text-navy-400" />
                  </div>
                )}
              </button>
            ))}
          </div>
        </Card>
      )}

      {activeTab === 'grading' && (
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Grading Scheme</h3>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 dark:border-gray-800">
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase">Grade</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase">Min Score</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase">Max Score</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500 uppercase">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
                {[
                  { grade: 'A+', min: 95, max: 100, desc: 'Outstanding' },
                  { grade: 'A', min: 90, max: 94, desc: 'Excellent' },
                  { grade: 'B+', min: 85, max: 89, desc: 'Very Good' },
                  { grade: 'B', min: 80, max: 84, desc: 'Good' },
                  { grade: 'C+', min: 75, max: 79, desc: 'Above Average' },
                  { grade: 'C', min: 70, max: 74, desc: 'Average' },
                  { grade: 'D', min: 50, max: 69, desc: 'Pass' },
                  { grade: 'F', min: 0, max: 49, desc: 'Fail' },
                ].map((row) => (
                  <tr key={row.grade} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                    <td className="px-4 py-2"><Badge variant="success">{row.grade}</Badge></td>
                    <td className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">{row.min}</td>
                    <td className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">{row.max}</td>
                    <td className="px-4 py-2 text-sm text-gray-500">{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end pt-4 mt-4 border-t border-gray-100 dark:border-gray-800">
            <Button variant="outline">Edit Scheme</Button>
          </div>
        </Card>
      )}
    </div>
  );
}

// Admissions Page
export function AdmissionsPage() {
  const applications = [
    { id: 'ADM-001', name: 'Leul Tadesse', grade: 'Grade 9', status: 'pending', date: '2026-03-10', documents: 4 },
    { id: 'ADM-002', name: 'Bethlehem Girma', grade: 'Grade 9', status: 'under_review', date: '2026-03-08', documents: 5 },
    { id: 'ADM-003', name: 'Samuel Abebe', grade: 'Grade 10', status: 'approved', date: '2026-03-05', documents: 5 },
    { id: 'ADM-004', name: 'Rahel Mekonnen', grade: 'Grade 9', status: 'pending', date: '2026-03-12', documents: 3 },
    { id: 'ADM-005', name: 'Daniel Worku', grade: 'Grade 11', status: 'rejected', date: '2026-03-01', documents: 2 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Admissions</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage student admission applications</p>
        </div>
        <Button><Plus size={14} /> New Application</Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="text-center">
          <p className="text-2xl font-bold text-gray-900 dark:text-white">24</p>
          <p className="text-xs text-gray-500">Total Applications</p>
        </Card>
        <Card className="text-center">
          <p className="text-2xl font-bold text-amber-600">8</p>
          <p className="text-xs text-gray-500">Pending Review</p>
        </Card>
        <Card className="text-center">
          <p className="text-2xl font-bold text-emerald-600">14</p>
          <p className="text-xs text-gray-500">Approved</p>
        </Card>
        <Card className="text-center">
          <p className="text-2xl font-bold text-red-600">2</p>
          <p className="text-xs text-gray-500">Rejected</p>
        </Card>
      </div>

      <Card padding={false}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Application</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Applicant</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden sm:table-cell">Grade</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden md:table-cell">Documents</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden lg:table-cell">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
              {applications.map((app) => (
                <tr key={app.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                  <td className="px-4 py-3 text-sm font-mono text-gray-600 dark:text-gray-400">{app.id}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Avatar name={app.name} size="sm" />
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{app.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 hidden sm:table-cell">{app.grade}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 hidden md:table-cell">{app.documents}/5</td>
                  <td className="px-4 py-3 text-sm text-gray-500 hidden lg:table-cell">{new Date(app.date).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <Badge variant={
                      app.status === 'approved' ? 'success' :
                      app.status === 'rejected' ? 'danger' :
                      app.status === 'under_review' ? 'info' : 'warning'
                    }>
                      {app.status.replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                      <Eye size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
