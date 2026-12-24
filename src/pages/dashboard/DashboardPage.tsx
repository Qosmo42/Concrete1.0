import React from 'react';
import { useAuth } from '../../hooks/useAuth';
import { Card, StatCard, Badge, Avatar, Progress } from '../../components/ui';
import { DEMO_STUDENTS, DEMO_ANNOUNCEMENTS, DEMO_SECTIONS, DEMO_GRADES } from '../../lib/demo-data';
import {
  Users, UserCheck, BookOpen, CalendarCheck, DollarSign, AlertTriangle,
  TrendingUp, Clock, FileText, GraduationCap, Bell, ArrowRight,
  CheckCircle2, XCircle, AlertCircle
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function DashboardPage() {
  const { user, hasPermission } = useAuth();

  // Role-aware dashboard content
  const isTeacher = user?.role === 'teacher';
  const isStudent = user?.role === 'student';
  const isGuardian = user?.role === 'guardian';
  const isAccountant = user?.role === 'accountant';
  const isAdmin = user?.role === 'super_admin' || user?.role === 'school_admin';

  if (isStudent) return <StudentDashboard />;
  if (isGuardian) return <GuardianDashboard />;
  if (isTeacher) return <TeacherDashboard />;
  if (isAccountant) return <AccountantDashboard />;
  return <AdminDashboard />;
}

function AdminDashboard() {
  const { hasPermission } = useAuth();

  const stats = [
    { label: 'Total Students', value: '2,847', icon: <Users size={20} />, color: 'navy' as const, trend: { value: 3.2, positive: true } },
    { label: 'Active Teachers', value: '124', icon: <UserCheck size={20} />, color: 'emerald' as const },
    { label: 'Today\'s Attendance', value: '94.2%', icon: <CalendarCheck size={20} />, color: 'navy' as const },
    { label: 'Pending Marks', value: '12', icon: <FileText size={20} />, color: 'amber' as const },
    { label: 'Outstanding Fees', value: 'ETB 245,000', icon: <DollarSign size={20} />, color: 'red' as const },
    { label: 'New Admissions', value: '8', icon: <GraduationCap size={20} />, color: 'purple' as const },
  ];

  const recentActivity = [
    { action: 'Attendance submitted', detail: 'Grade 10A - Sept 14', time: '2 min ago', icon: <CheckCircle2 size={14} className="text-emerald-500" /> },
    { action: 'New admission', detail: 'Application #ADM-2026-089', time: '15 min ago', icon: <UserCheck size={14} className="text-navy-500" /> },
    { action: 'Payment received', detail: 'ETB 3,500 - Ahmed Mohammed', time: '1 hour ago', icon: <DollarSign size={14} className="text-emerald-500" /> },
    { action: 'Mark correction', detail: 'Physics Quiz 1 - Sara Hassan', time: '2 hours ago', icon: <AlertCircle size={14} className="text-amber-500" /> },
    { action: 'Document uploaded', detail: 'Birth certificate - Dawit T.', time: '3 hours ago', icon: <FileText size={14} className="text-navy-500" /> },
    { action: 'Announcement published', detail: 'Midterm Examination Schedule', time: '5 hours ago', icon: <Bell size={14} className="text-purple-500" /> },
  ];

  const alerts = [
    { type: 'warning', message: '3 students with attendance below 75%', action: 'View' },
    { type: 'danger', message: '5 fee invoices overdue by 30+ days', action: 'Review' },
    { type: 'info', message: '2 mark submissions awaiting approval', action: 'Approve' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Welcome back! Here's what's happening at ALI School today.</p>
        </div>
        <div className="text-sm text-gray-500 dark:text-gray-400">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {stats.map((stat) => (
          <StatCard key={stat.label} {...stat} />
        ))}
      </div>

      {/* Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {alerts.map((alert, i) => (
          <div
            key={i}
            className={`flex items-center gap-3 p-4 rounded-xl border ${
              alert.type === 'danger' ? 'bg-red-50 dark:bg-red-900/10 border-red-100 dark:border-red-900' :
              alert.type === 'warning' ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-900' :
              'bg-blue-50 dark:bg-blue-900/10 border-blue-100 dark:border-blue-900'
            }`}
          >
            <AlertTriangle size={18} className={
              alert.type === 'danger' ? 'text-red-500' :
              alert.type === 'warning' ? 'text-amber-500' :
              'text-blue-500'
            } />
            <p className="flex-1 text-sm text-gray-700 dark:text-gray-300">{alert.message}</p>
            <button className="text-xs font-medium text-navy-600 dark:text-navy-400 hover:underline">
              {alert.action}
            </button>
          </div>
        ))}
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">Recent Activity</h3>
            <Link to="/reports" className="text-xs text-navy-600 dark:text-navy-400 hover:underline flex items-center gap-1">
              View all <ArrowRight size={12} />
            </Link>
          </div>
          <div className="space-y-3">
            {recentActivity.map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                  {item.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.action}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{item.detail}</p>
                </div>
                <span className="text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap">{item.time}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Announcements */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">Announcements</h3>
            <Link to="/announcements" className="text-xs text-navy-600 dark:text-navy-400 hover:underline">
              View all
            </Link>
          </div>
          <div className="space-y-3">
            {DEMO_ANNOUNCEMENTS.slice(0, 4).map((ann) => (
              <div key={ann.id} className="p-3 rounded-lg border border-gray-100 dark:border-gray-800 hover:border-navy-200 dark:hover:border-navy-800 transition-colors">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 line-clamp-1">{ann.title}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">{ann.content}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Badge variant="info">{ann.target_audience}</Badge>
                  <span className="text-[10px] text-gray-400">
                    {new Date(ann.published_at || ann.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Enrollment Overview */}
      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">Enrollment by Grade</h3>
          <Link to="/students" className="text-xs text-navy-600 dark:text-navy-400 hover:underline flex items-center gap-1">
            Manage students <ArrowRight size={12} />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {DEMO_GRADES.map((grade) => {
            const sections = DEMO_SECTIONS.filter((s) => s.grade_id === grade.id);
            const total = sections.reduce((sum, s) => sum + s.current_count, 0);
            const capacity = sections.reduce((sum, s) => sum + s.capacity, 0);
            const percentage = capacity > 0 ? Math.round((total / capacity) * 100) : 0;
            return (
              <div key={grade.id} className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{grade.name}</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{total}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Progress value={percentage} color={percentage > 90 ? 'red' : percentage > 70 ? 'amber' : 'navy'} className="flex-1" />
                  <span className="text-xs text-gray-500">{percentage}%</span>
                </div>
                <p className="text-[10px] text-gray-400 mt-1">{total}/{capacity} capacity</p>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function TeacherDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Teacher Dashboard</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Your teaching overview for today</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="My Classes" value="4" icon={<BookOpen size={20} />} color="navy" />
        <StatCard label="Today's Attendance" value="Pending" icon={<CalendarCheck size={20} />} color="amber" />
        <StatCard label="Pending Marks" value="3" icon={<FileText size={20} />} color="amber" />
        <StatCard label="Total Students" value="168" icon={<Users size={20} />} color="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Today's Schedule</h3>
          <div className="space-y-3">
            {[
              { time: '8:00 - 8:45', subject: 'Mathematics', class: 'Grade 10A', room: 'Room 201', done: true },
              { time: '9:00 - 9:45', subject: 'Mathematics', class: 'Grade 10B', room: 'Room 203', done: true },
              { time: '10:00 - 10:45', subject: 'Mathematics', class: 'Grade 9A', room: 'Room 105', done: false },
              { time: '11:00 - 11:45', subject: 'Mathematics', class: 'Grade 9B', room: 'Room 107', done: false },
            ].map((item, i) => (
              <div key={i} className={`flex items-center gap-4 p-3 rounded-lg border ${item.done ? 'border-gray-100 dark:border-gray-800 opacity-60' : 'border-navy-100 dark:border-navy-900 bg-navy-50/50 dark:bg-navy-900/20'}`}>
                <div className="text-xs font-mono text-gray-500 w-24">{item.time}</div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.subject} - {item.class}</p>
                  <p className="text-xs text-gray-500">{item.room}</p>
                </div>
                {item.done ? (
                  <Badge variant="success">Completed</Badge>
                ) : (
                  <Badge variant="info">Upcoming</Badge>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Pending Tasks</h3>
          <div className="space-y-3">
            {[
              { task: 'Submit Grade 10A attendance', type: 'Attendance', urgent: true },
              { task: 'Enter marks for Quiz 1 - Grade 10B', type: 'Marks', urgent: true },
              { task: 'Review Assignment 2 submissions', type: 'Assessment', urgent: false },
              { task: 'Submit midterm marks for approval', type: 'Marks', urgent: false },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-gray-100 dark:border-gray-800">
                <div className={`w-2 h-2 rounded-full ${item.urgent ? 'bg-red-500' : 'bg-amber-500'}`} />
                <div className="flex-1">
                  <p className="text-sm text-gray-900 dark:text-gray-100">{item.task}</p>
                  <p className="text-xs text-gray-500">{item.type}</p>
                </div>
                <button className="text-xs text-navy-600 dark:text-navy-400 font-medium hover:underline">
                  Action
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function StudentDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">My Dashboard</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Welcome, Ahmed! Here's your academic overview.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="My Average" value="82.4%" icon={<TrendingUp size={20} />} color="emerald" />
        <StatCard label="Attendance" value="94%" icon={<CalendarCheck size={20} />} color="navy" />
        <StatCard label="Class Rank" value="#8" icon={<GraduationCap size={20} />} color="purple" />
        <StatCard label="Fee Status" value="Paid" icon={<DollarSign size={20} />} color="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Today's Classes</h3>
          <div className="space-y-2">
            {[
              { time: '8:00', subject: 'Mathematics', teacher: 'Mr. Dawit', room: '201' },
              { time: '9:00', subject: 'Physics', teacher: 'Mrs. Tigist', room: '301' },
              { time: '10:00', subject: 'English', teacher: 'Mr. Yonas', room: '105' },
              { time: '11:00', subject: 'Chemistry', teacher: 'Mrs. Meron', room: '302' },
              { time: '13:00', subject: 'Biology', teacher: 'Mr. Kidus', room: '303' },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-4 p-3 rounded-lg bg-gray-50 dark:bg-gray-800/50">
                <span className="text-xs font-mono text-gray-500 w-12">{item.time}</span>
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.subject}</p>
                  <p className="text-xs text-gray-500">{item.teacher} • Room {item.room}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Recent Results</h3>
          <div className="space-y-3">
            {[
              { subject: 'Mathematics', assessment: 'Quiz 1', score: '22/25', grade: 'A', date: 'Mar 10' },
              { subject: 'Physics', assessment: 'Assignment 1', score: '18/20', grade: 'A', date: 'Mar 8' },
              { subject: 'English', assessment: 'Midterm', score: '78/100', grade: 'B+', date: 'Mar 5' },
              { subject: 'Chemistry', assessment: 'Quiz 1', score: '20/25', grade: 'A', date: 'Mar 3' },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-gray-100 dark:border-gray-800">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.subject}</p>
                  <p className="text-xs text-gray-500">{item.assessment} • {item.date}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{item.score}</p>
                  <Badge variant="success">{item.grade}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function GuardianDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Parent Dashboard</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Monitor your children's academic progress</p>
      </div>

      <Card>
        <div className="flex items-center gap-4 mb-6">
          <Avatar name="Ahmed Mohammed" size="lg" />
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Ahmed Mohammed</h3>
            <p className="text-sm text-gray-500">Grade 10B • ALI-000124</p>
          </div>
          <div className="ml-auto flex gap-2">
            <Badge variant="success">Active</Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-center">
            <p className="text-2xl font-bold text-gray-900 dark:text-white">82.4%</p>
            <p className="text-xs text-gray-500 mt-1">Average</p>
          </div>
          <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-center">
            <p className="text-2xl font-bold text-gray-900 dark:text-white">94%</p>
            <p className="text-xs text-gray-500 mt-1">Attendance</p>
          </div>
          <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-center">
            <p className="text-2xl font-bold text-gray-900 dark:text-white">#8</p>
            <p className="text-xs text-gray-500 mt-1">Class Rank</p>
          </div>
          <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-center">
            <p className="text-2xl font-bold text-emerald-600">Paid</p>
            <p className="text-xs text-gray-500 mt-1">Fee Status</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Latest Results</h3>
          <div className="space-y-3">
            {[
              { subject: 'Mathematics', score: '88/100', grade: 'A' },
              { subject: 'Physics', score: '82/100', grade: 'B+' },
              { subject: 'English', score: '78/100', grade: 'B+' },
              { subject: 'Chemistry', score: '85/100', grade: 'B+' },
            ].map((item, i) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-gray-50 dark:bg-gray-800/50">
                <span className="text-sm text-gray-900 dark:text-gray-100">{item.subject}</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{item.score}</span>
                  <Badge variant="success">{item.grade}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Upcoming Events</h3>
          <div className="space-y-3">
            {[
              { event: 'Midterm Examinations', date: 'Mar 15-22', type: 'Exam' },
              { event: 'Parent-Teacher Meeting', date: 'Mar 20', type: 'Meeting' },
              { event: 'Science Fair', date: 'Apr 5', type: 'Event' },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-gray-100 dark:border-gray-800">
                <div className="w-10 h-10 rounded-lg bg-navy-50 dark:bg-navy-900/30 flex items-center justify-center">
                  <CalendarCheck size={16} className="text-navy-600" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.event}</p>
                  <p className="text-xs text-gray-500">{item.date}</p>
                </div>
                <Badge variant="outline" className="ml-auto">{item.type}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function AccountantDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Finance Dashboard</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Financial overview for the current term</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Collected" value="ETB 1.2M" icon={<DollarSign size={20} />} color="emerald" />
        <StatCard label="Outstanding" value="ETB 245K" icon={<AlertTriangle size={20} />} color="red" />
        <StatCard label="Payments Today" value="12" icon={<TrendingUp size={20} />} color="navy" />
        <StatCard label="Overdue Invoices" value="34" icon={<Clock size={20} />} color="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Recent Payments</h3>
          <div className="space-y-3">
            {[
              { student: 'Ahmed Mohammed', amount: 'ETB 3,500', method: 'Telebirr', date: 'Today' },
              { student: 'Sara Hassan', amount: 'ETB 3,500', method: 'Bank', date: 'Today' },
              { student: 'Dawit Tadesse', amount: 'ETB 2,000', method: 'Cash', date: 'Yesterday' },
              { student: 'Hana Bekele', amount: 'ETB 3,500', method: 'Telebirr', date: 'Yesterday' },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-gray-100 dark:border-gray-800">
                <Avatar name={item.student} size="sm" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.student}</p>
                  <p className="text-xs text-gray-500">{item.method} • {item.date}</p>
                </div>
                <span className="text-sm font-semibold text-emerald-600">{item.amount}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Overdue Accounts</h3>
          <div className="space-y-3">
            {[
              { student: 'Yonas Girma', amount: 'ETB 7,000', days: 45 },
              { student: 'Meron Alemu', amount: 'ETB 3,500', days: 32 },
              { student: 'Kidus Worku', amount: 'ETB 10,500', days: 60 },
              { student: 'Tigist Solomon', amount: 'ETB 3,500', days: 15 },
            ].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-red-100 dark:border-red-900/50 bg-red-50/50 dark:bg-red-900/10">
                <Avatar name={item.student} size="sm" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{item.student}</p>
                  <p className="text-xs text-red-600">{item.days} days overdue</p>
                </div>
                <span className="text-sm font-semibold text-red-600">{item.amount}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
