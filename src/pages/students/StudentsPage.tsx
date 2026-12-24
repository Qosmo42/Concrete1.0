import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { Card, Button, Badge, Avatar, Input, Select, Modal, EmptyState, DataTable } from '../../components/ui';
import { DEMO_STUDENTS, DEMO_GRADES, DEMO_SECTIONS, getGradeById, getSectionById } from '../../lib/demo-data';
import { cn, formatDate } from '../../lib/utils';
import {
  Search, Plus, Filter, Download, Upload, MoreVertical,
  Users, Eye, Edit, Archive, ChevronLeft, ChevronRight,
  GraduationCap, Calendar, MapPin, Phone, Mail, AlertCircle
} from 'lucide-react';
import type { Student } from '../../types';

export function StudentsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Filter students
  const filteredStudents = useMemo(() => {
    return DEMO_STUDENTS.filter((student) => {
      const matchSearch = !search || 
        student.full_name?.toLowerCase().includes(search.toLowerCase()) ||
        student.admission_number.toLowerCase().includes(search.toLowerCase());
      const matchGrade = !gradeFilter || student.id.startsWith('st-');
      const matchStatus = !statusFilter || student.current_status === statusFilter;
      return matchSearch && matchGrade && matchStatus;
    });
  }, [search, gradeFilter, statusFilter]);

  const paginatedStudents = filteredStudents.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const totalPages = Math.ceil(filteredStudents.length / pageSize);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Students</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {filteredStudents.length} students found
          </p>
        </div>
        {hasPermission('students.create') && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm">
              <Upload size={14} /> Import
            </Button>
            <Button variant="outline" size="sm">
              <Download size={14} /> Export
            </Button>
            <Button size="sm" onClick={() => setShowAddModal(true)}>
              <Plus size={14} /> Add Student
            </Button>
          </div>
        )}
      </div>

      {/* Filters */}
      <Card padding={false}>
        <div className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name or student ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-navy-500"
            />
          </div>
          <Select
            options={[
              { value: '', label: 'All Grades' },
              ...DEMO_GRADES.map((g) => ({ value: g.id, label: g.name })),
            ]}
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="sm:w-40"
          />
          <Select
            options={[
              { value: '', label: 'All Status' },
              { value: 'active', label: 'Active' },
              { value: 'admitted', label: 'Admitted' },
              { value: 'graduated', label: 'Graduated' },
              { value: 'transferred', label: 'Transferred' },
              { value: 'withdrawn', label: 'Withdrawn' },
            ]}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="sm:w-40"
          />
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-t border-gray-100 dark:border-gray-800">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Student</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase hidden sm:table-cell">Student ID</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase hidden md:table-cell">Grade</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase hidden lg:table-cell">Gender</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Status</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
              {paginatedStudents.map((student) => (
                <tr key={student.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={student.full_name || 'Unknown'} size="sm" />
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{student.full_name}</p>
                        <p className="text-xs text-gray-500 sm:hidden">{student.admission_number}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 font-mono hidden sm:table-cell">
                    {student.admission_number}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <Badge variant="outline">Grade 10</Badge>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 capitalize hidden lg:table-cell">
                    {student.gender}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={student.current_status === 'active' ? 'success' : 'default'}>
                      {student.current_status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setSelectedStudent(student)}
                        className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"
                        title="View"
                      >
                        <Eye size={16} />
                      </button>
                      {hasPermission('students.update') && (
                        <button
                          onClick={() => navigate(`/students/${student.id}/edit`)}
                          className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"
                          title="Edit"
                        >
                          <Edit size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <p className="text-sm text-gray-500">
            Showing {(currentPage - 1) * pageSize + 1}-{Math.min(currentPage * pageSize, filteredStudents.length)} of {filteredStudents.length}
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={16} />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                className={cn(
                  'w-8 h-8 rounded-lg text-sm font-medium transition-colors',
                  page === currentPage
                    ? 'bg-navy-600 text-white'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                )}
              >
                {page}
              </button>
            ))}
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </Card>

      {/* Student Detail Modal */}
      {selectedStudent && (
        <StudentDetailModal student={selectedStudent} onClose={() => setSelectedStudent(null)} />
      )}

      {/* Add Student Modal */}
      {showAddModal && (
        <AddStudentModal onClose={() => setShowAddModal(false)} />
      )}
    </div>
  );
}

function StudentDetailModal({ student, onClose }: { student: Student; onClose: () => void }) {
  const navigate = useNavigate();

  return (
    <Modal isOpen={true} onClose={onClose} title="Student Profile" size="lg">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start gap-4">
          <Avatar name={student.full_name || 'Unknown'} size="xl" />
          <div className="flex-1">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">{student.full_name}</h2>
            <p className="text-sm text-gray-500 font-mono">{student.admission_number}</p>
            <div className="flex items-center gap-2 mt-2">
              <Badge variant="success">Active</Badge>
              <Badge variant="outline">Grade 10B</Badge>
              <Badge variant="outline">2025/26</Badge>
            </div>
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className="text-xs text-gray-500">Date of Birth</p>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{formatDate(student.date_of_birth)}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-gray-500">Gender</p>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100 capitalize">{student.gender}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-gray-500">Nationality</p>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{student.nationality}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-gray-500">Admission Date</p>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{formatDate(student.admission_date)}</p>
          </div>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Average', value: '82.4%', color: 'text-emerald-600' },
            { label: 'Attendance', value: '94%', color: 'text-navy-600' },
            { label: 'Rank', value: '#8', color: 'text-purple-600' },
            { label: 'Fees', value: 'Paid', color: 'text-emerald-600' },
          ].map((stat) => (
            <div key={stat.label} className="text-center p-3 rounded-lg bg-gray-50 dark:bg-gray-800/50">
              <p className={cn('text-lg font-bold', stat.color)}>{stat.value}</p>
              <p className="text-[10px] text-gray-500 mt-0.5">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Profile Completeness */}
        <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Profile Completeness</p>
            <p className="text-sm font-bold text-navy-600">92%</p>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
            <div className="bg-navy-600 h-2 rounded-full" style={{ width: '92%' }} />
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            <span className="text-xs text-emerald-600">✓ Name</span>
            <span className="text-xs text-emerald-600">✓ DOB</span>
            <span className="text-xs text-emerald-600">✓ Guardian</span>
            <span className="text-xs text-emerald-600">✓ Photo</span>
            <span className="text-xs text-emerald-600">✓ Enrollment</span>
            <span className="text-xs text-red-500">✗ Birth Certificate</span>
            <span className="text-xs text-red-500">✗ Emergency Contact</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-4 border-t border-gray-100 dark:border-gray-800">
          <Button onClick={() => navigate(`/students/${student.id}`)} className="flex-1">
            <Eye size={14} /> Full Profile
          </Button>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function AddStudentModal({ onClose }: { onClose: () => void }) {
  const [formData, setFormData] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: 'male',
    nationality: 'Ethiopian',
    phone: '',
    address: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // In production, this would call Supabase
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="Add New Student" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Full Name"
            placeholder="Enter student's full name"
            value={formData.fullName}
            onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
            required
          />
          <Input
            label="Date of Birth"
            type="date"
            value={formData.dateOfBirth}
            onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
            required
          />
          <Select
            label="Gender"
            options={[
              { value: 'male', label: 'Male' },
              { value: 'female', label: 'Female' },
            ]}
            value={formData.gender}
            onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
            required
          />
          <Input
            label="Nationality"
            placeholder="Enter nationality"
            value={formData.nationality}
            onChange={(e) => setFormData({ ...formData, nationality: e.target.value })}
            required
          />
          <Input
            label="Phone"
            type="tel"
            placeholder="+251..."
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
          />
          <Input
            label="Address"
            placeholder="Enter address"
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
          />
        </div>

        <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800">
          <p className="text-xs text-blue-700 dark:text-blue-300">
            <strong>Note:</strong> A permanent Student ID will be generated upon saving. Guardian information can be added after creating the student record.
          </p>
        </div>

        <div className="flex gap-2 pt-4 border-t border-gray-100 dark:border-gray-800">
          <Button type="submit" className="flex-1">
            <Plus size={14} /> Create Student
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  );
}
