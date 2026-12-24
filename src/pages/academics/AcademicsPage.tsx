import React, { useState } from 'react';
import { Card, Button, Badge, Input, Select, Modal, Tabs } from '../../components/ui';
import { DEMO_SUBJECTS, DEMO_DEPARTMENTS, DEMO_ASSESSMENTS, getDepartmentById } from '../../lib/demo-data';
import { cn } from '../../lib/utils';
import { BookOpen, Plus, Edit, Archive, Filter, Search, GraduationCap, ClipboardList, FileText, CheckCircle2, Clock, AlertCircle } from 'lucide-react';

export function AcademicsPage() {
  const [activeTab, setActiveTab] = useState('subjects');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Academics</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage subjects, departments, and class assignments</p>
        </div>
      </div>

      <Tabs
        tabs={[
          { id: 'subjects', label: 'Subjects', count: DEMO_SUBJECTS.length },
          { id: 'departments', label: 'Departments', count: DEMO_DEPARTMENTS.length },
          { id: 'grades', label: 'Grades & Sections' },
          { id: 'assignments', label: 'Teacher Assignments' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'subjects' && <SubjectsTab />}
      {activeTab === 'departments' && <DepartmentsTab />}
      {activeTab === 'grades' && <GradesTab />}
      {activeTab === 'assignments' && <AssignmentsTab />}
    </div>
  );
}

function SubjectsTab() {
  const [search, setSearch] = useState('');
  const filtered = DEMO_SUBJECTS.filter((s) =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Card padding={false}>
      <div className="p-4 flex flex-col sm:flex-row gap-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search subjects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm focus:outline-none focus:ring-2 focus:ring-navy-500 text-gray-900 dark:text-gray-100"
          />
        </div>
        <Button size="sm"><Plus size={14} /> Add Subject</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Subject</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Code</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden sm:table-cell">Department</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden md:table-cell">Credit Hours</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
            {filtered.map((subject) => {
              const dept = subject.department_id ? getDepartmentById(subject.department_id) : null;
              return (
                <tr key={subject.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-navy-50 dark:bg-navy-900/30 flex items-center justify-center">
                        <BookOpen size={14} className="text-navy-600" />
                      </div>
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{subject.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 font-mono">{subject.code}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 hidden sm:table-cell">{dept?.name || '-'}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 hidden md:table-cell">{subject.credit_hours}</td>
                  <td className="px-4 py-3">
                    <Badge variant={subject.is_active ? 'success' : 'default'}>{subject.is_active ? 'Active' : 'Inactive'}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                      <Edit size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DepartmentsTab() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {DEMO_DEPARTMENTS.map((dept) => (
        <Card key={dept.id}>
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">{dept.name}</h3>
              <p className="text-sm text-gray-500 mt-1">{dept.description}</p>
            </div>
            <button className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
              <Edit size={14} />
            </button>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Badge variant="outline">{DEMO_SUBJECTS.filter((s) => s.department_id === dept.id).length} subjects</Badge>
          </div>
        </Card>
      ))}
    </div>
  );
}

function GradesTab() {
  return (
    <div className="space-y-4">
      {DEMO_SUBJECTS.length > 0 && (
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Grade Structure</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { grade: 'Grade 9', sections: 2, students: 85, capacity: 90 },
              { grade: 'Grade 10', sections: 3, students: 120, capacity: 135 },
              { grade: 'Grade 11', sections: 1, students: 35, capacity: 40 },
              { grade: 'Grade 12', sections: 1, students: 38, capacity: 40 },
            ].map((item) => (
              <div key={item.grade} className="p-4 rounded-lg border border-gray-100 dark:border-gray-800">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{item.grade}</h4>
                <div className="mt-2 space-y-1">
                  <p className="text-xs text-gray-500">{item.sections} sections</p>
                  <p className="text-xs text-gray-500">{item.students}/{item.capacity} students</p>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 mt-2">
                    <div className="bg-navy-600 h-1.5 rounded-full" style={{ width: `${(item.students / item.capacity) * 100}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function AssignmentsTab() {
  return (
    <Card>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-semibold text-gray-900 dark:text-white">Teacher-Subject-Class Assignments</h3>
        <Button size="sm"><Plus size={14} /> New Assignment</Button>
      </div>
      <div className="space-y-3">
        {[
          { teacher: 'Mr. Dawit Mekonnen', subject: 'Mathematics', classes: ['Grade 10A', 'Grade 10B', 'Grade 9A', 'Grade 9B'] },
          { teacher: 'Mrs. Tigist Haile', subject: 'Physics', classes: ['Grade 10A', 'Grade 10B'] },
          { teacher: 'Mr. Yonas Bekele', subject: 'English', classes: ['Grade 10A', 'Grade 10C'] },
          { teacher: 'Mrs. Meron Tesfaye', subject: 'Chemistry', classes: ['Grade 10B', 'Grade 10C'] },
          { teacher: 'Mr. Kidus Worku', subject: 'Biology', classes: ['Grade 10A', 'Grade 10B', 'Grade 10C'] },
        ].map((item, i) => (
          <div key={i} className="flex items-center gap-4 p-3 rounded-lg border border-gray-100 dark:border-gray-800">
            <div className="w-10 h-10 rounded-full bg-navy-50 dark:bg-navy-900/30 flex items-center justify-center text-sm font-semibold text-navy-600 dark:text-navy-400">
              {item.teacher.split(' ').map(n => n[0]).join('').slice(0, 2)}
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.teacher}</p>
              <p className="text-xs text-gray-500">{item.subject}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {item.classes.map((cls) => (
                <Badge key={cls} variant="outline">{cls}</Badge>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// Assessments Page
export function AssessmentsPage() {
  const [showCreateModal, setShowCreateModal] = useState(false);

  const statusIcons = {
    draft: <FileText size={14} className="text-gray-400" />,
    submitted: <Clock size={14} className="text-amber-500" />,
    under_review: <AlertCircle size={14} className="text-blue-500" />,
    approved: <CheckCircle2 size={14} className="text-emerald-500" />,
    published: <GraduationCap size={14} className="text-navy-500" />,
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Assessments</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage exams, quizzes, and assignments</p>
        </div>
        <Button onClick={() => setShowCreateModal(true)}>
          <Plus size={14} /> Create Assessment
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {DEMO_ASSESSMENTS.map((assessment) => (
          <Card key={assessment.id}>
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-2">
                {statusIcons[assessment.status]}
                <Badge variant={
                  assessment.status === 'published' ? 'success' :
                  assessment.status === 'approved' ? 'info' :
                  assessment.status === 'submitted' ? 'warning' :
                  'default'
                }>
                  {assessment.status.replace('_', ' ')}
                </Badge>
              </div>
              <Badge variant="outline" className="capitalize">{assessment.type}</Badge>
            </div>
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">{assessment.title}</h3>
            <p className="text-sm text-gray-500 mt-1">
              {DEMO_SUBJECTS.find(s => s.id === assessment.subject_id)?.name} • Grade 10
            </p>
            <div className="flex items-center gap-4 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
              <div>
                <p className="text-xs text-gray-500">Max Score</p>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{assessment.max_score}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Weight</p>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{assessment.weight_percentage}%</p>
              </div>
              {assessment.date && (
                <div>
                  <p className="text-xs text-gray-500">Date</p>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{new Date(assessment.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      {showCreateModal && (
        <Modal isOpen={true} onClose={() => setShowCreateModal(false)} title="Create Assessment">
          <div className="space-y-4">
            <Input label="Title" placeholder="Assessment title" required />
            <div className="grid grid-cols-2 gap-4">
              <Select label="Subject" options={DEMO_SUBJECTS.map((s) => ({ value: s.id, label: s.name }))} required />
              <Select label="Type" options={[
                { value: 'assignment', label: 'Assignment' },
                { value: 'quiz', label: 'Quiz' },
                { value: 'midterm', label: 'Midterm' },
                { value: 'final', label: 'Final Exam' },
                { value: 'project', label: 'Project' },
              ]} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Max Score" type="number" placeholder="100" required />
              <Input label="Weight (%)" type="number" placeholder="30" required />
            </div>
            <Input label="Date" type="date" />
            <div className="flex gap-2 pt-4 border-t border-gray-100 dark:border-gray-800">
              <Button className="flex-1">Create Assessment</Button>
              <Button variant="outline" onClick={() => setShowCreateModal(false)}>Cancel</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
