import React, { useState } from 'react';
import { Card, Button, Badge, Avatar, Select } from '../../components/ui';
import { DEMO_STUDENTS, DEMO_GRADES, DEMO_SECTIONS } from '../../lib/demo-data';
import { cn } from '../../lib/utils';
import { Check, X, Clock, AlertTriangle, Users, CalendarCheck, CheckCircle2 } from 'lucide-react';
import type { AttendanceStatus } from '../../types';

export function AttendancePage() {
  const [selectedGrade, setSelectedGrade] = useState('g-10');
  const [selectedSection, setSelectedSection] = useState('s-10a');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);

  const students = DEMO_STUDENTS.slice(0, 8);

  const markAllPresent = () => {
    const all: Record<string, AttendanceStatus> = {};
    students.forEach((s) => { all[s.id] = 'present'; });
    setAttendance(all);
  };

  const setStudentAttendance = (studentId: string, status: AttendanceStatus) => {
    setAttendance((prev) => ({ ...prev, [studentId]: status }));
  };

  const statusCounts = {
    present: Object.values(attendance).filter((s) => s === 'present').length,
    absent: Object.values(attendance).filter((s) => s === 'absent').length,
    late: Object.values(attendance).filter((s) => s === 'late').length,
    excused: Object.values(attendance).filter((s) => s === 'excused').length,
  };

  const totalMarked = Object.keys(attendance).length;

  const statusConfig = {
    present: { icon: <Check size={14} />, color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400', label: 'Present' },
    absent: { icon: <X size={14} />, color: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400', label: 'Absent' },
    late: { icon: <Clock size={14} />, color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400', label: 'Late' },
    excused: { icon: <AlertTriangle size={14} />, color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400', label: 'Excused' },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Attendance</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Record and manage student attendance</p>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <div className="flex flex-col sm:flex-row gap-3">
          <Select
            label="Grade"
            options={DEMO_GRADES.map((g) => ({ value: g.id, label: g.name }))}
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
          />
          <Select
            label="Section"
            options={DEMO_SECTIONS.filter((s) => s.grade_id === selectedGrade).map((s) => ({ value: s.id, label: s.name }))}
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
          />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-navy-500"
            />
          </div>
          <div className="flex items-end">
            <Button variant="secondary" onClick={markAllPresent} className="whitespace-nowrap">
              <CheckCircle2 size={14} /> Mark All Present
            </Button>
          </div>
        </div>
      </Card>

      {/* Summary */}
      {totalMarked > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(['present', 'absent', 'late', 'excused'] as AttendanceStatus[]).map((status) => (
            <div key={status} className={cn('p-3 rounded-lg border', status === 'present' ? 'border-emerald-100 bg-emerald-50 dark:bg-emerald-900/10 dark:border-emerald-900' : status === 'absent' ? 'border-red-100 bg-red-50 dark:bg-red-900/10 dark:border-red-900' : status === 'late' ? 'border-amber-100 bg-amber-50 dark:bg-amber-900/10 dark:border-amber-900' : 'border-blue-100 bg-blue-50 dark:bg-blue-900/10 dark:border-blue-900')}>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{statusCounts[status]}</p>
              <p className="text-xs text-gray-500 capitalize">{status}</p>
            </div>
          ))}
        </div>
      )}

      {/* Student List */}
      <Card padding={false}>
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-gray-400" />
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {students.length} students • {totalMarked}/{students.length} marked
            </span>
          </div>
          {isSubmitted && (
            <Badge variant="success">Submitted</Badge>
          )}
        </div>

        <div className="divide-y divide-gray-50 dark:divide-gray-800/50">
          {students.map((student) => (
            <div key={student.id} className="flex items-center gap-4 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
              <Avatar name={student.full_name || 'Unknown'} size="sm" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{student.full_name}</p>
                <p className="text-xs text-gray-500 font-mono">{student.admission_number}</p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['present', 'absent', 'late', 'excused'] as AttendanceStatus[]).map((status) => (
                  <button
                    key={status}
                    onClick={() => setStudentAttendance(student.id, status)}
                    className={cn(
                      'p-2 rounded-lg transition-all text-xs font-medium',
                      attendance[student.id] === status
                        ? statusConfig[status].color + ' ring-2 ring-offset-1 ring-current'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                    )}
                    title={statusConfig[status].label}
                  >
                    {statusConfig[status].icon}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-2">
          <Button variant="outline">Save Draft</Button>
          <Button
            onClick={() => setIsSubmitted(true)}
            disabled={totalMarked < students.length}
          >
            <CalendarCheck size={14} /> Submit Attendance
          </Button>
        </div>
      </Card>
    </div>
  );
}
