import { useEffect, useState } from 'react';
import {
  Download,
  BookOpen,
  Users,
  ClipboardCheck,
  TrendingUp,
  HelpCircle,
  Award,
  CheckCircle2,
  Activity,
  ChevronRight,
  AlertCircle,
  Filter,
  RotateCcw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import { api } from '../lib/api';

type TabKey =
  | 'OVERVIEW'
  | 'COURSES'
  | 'CHAPTERS'
  | 'TOPICS'
  | 'QUESTIONS'
  | 'STUDENTS'
  | 'ASSESSMENTS'
  | 'COMPARATIVE';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'OVERVIEW', label: 'Overview' },
  { key: 'COURSES', label: 'Course Analytics' },
  { key: 'CHAPTERS', label: 'Chapter Analytics' },
  { key: 'TOPICS', label: 'Topic Analytics' },
  { key: 'QUESTIONS', label: 'Question Analytics' },
  { key: 'STUDENTS', label: 'Student Analytics' },
  { key: 'ASSESSMENTS', label: 'Assessment Analytics' },
  { key: 'COMPARATIVE', label: 'Comparative Analytics' },
];

const PIE_COLORS = ['#10b981', '#ef4444'];

function EmptyState({ message }: { message: string }) {
  return (
    <div className="h-52 flex flex-col items-center justify-center text-center text-slate-400 text-xs px-4">
      <Activity className="w-7 h-7 mb-2 opacity-40" />
      <span>{message}</span>
    </div>
  );
}

export function AnalyticsPage() {
  const token = localStorage.getItem('lms_admin_token') || '';
  const [tab, setTab] = useState<TabKey>('OVERVIEW');

  // Global Filters
  const [courses, setCourses] = useState<any[]>([]);
  const [assessmentsList, setAssessmentsList] = useState<any[]>([]);
  const [studentsList, setStudentsList] = useState<any[]>([]);

  const [courseFilter, setCourseFilter] = useState('');
  const [assessmentFilter, setAssessmentFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [studentFilter, setStudentFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Data States
  const [overview, setOverview] = useState<any>(null);
  const [courseStats, setCourseStats] = useState<any[]>([]);
  const [chapterStats, setChapterStats] = useState<any[]>([]);
  const [topicStats, setTopicStats] = useState<any[]>([]);
  const [questionStats, setQuestionStats] = useState<any[]>([]);
  const [assessmentStats, setAssessmentStats] = useState<any[]>([]);
  const [studentRows, setStudentRows] = useState<any[]>([]);
  const [studentDetail, setStudentDetail] = useState<any>(null);

  // Drill-down Selection
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [selectedChapter, setSelectedChapter] = useState<any>(null);
  const [courseSort, setCourseSort] = useState<'avg_desc' | 'avg_asc' | 'att_desc' | 'pass_desc'>('avg_desc');

  // Load filter options once
  useEffect(() => {
    Promise.all([
      api.get('/courses', { params: { includeInactive: true } }),
      api.get('/assessments'),
      api.get('/analytics/students'),
    ]).then(([cRes, aRes, sRes]) => {
      setCourses(cRes.data);
      setAssessmentsList(aRes.data);
      setStudentRows(sRes.data);
      setStudentsList(sRes.data);
    });
  }, []);

  async function loadAllAnalytics() {
    const params = {
      ...(courseFilter ? { courseId: courseFilter } : {}),
      ...(assessmentFilter ? { assessmentId: assessmentFilter } : {}),
      ...(typeFilter ? { assessmentType: typeFilter } : {}),
      ...(studentFilter ? { studentId: studentFilter } : {}),
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    };

    const [ovRes, cRes, qRes, aRes, sRes] = await Promise.all([
      api.get('/analytics/overview', { params }),
      api.get('/analytics/courses', { params: courseFilter ? { courseId: courseFilter } : {} }),
      api.get('/analytics/questions', { params: courseFilter ? { courseId: courseFilter } : {} }),
      api.get('/analytics/assessments', { params: { ...(courseFilter ? { courseId: courseFilter } : {}), ...(typeFilter ? { assessmentType: typeFilter } : {}) } }),
      api.get('/analytics/students'),
    ]);
    setOverview(ovRes.data);
    setCourseStats(cRes.data);
    setQuestionStats(qRes.data);
    setAssessmentStats(aRes.data);
    setStudentRows(sRes.data);
  }

  useEffect(() => {
    loadAllAnalytics();
  }, [courseFilter, assessmentFilter, typeFilter, studentFilter, dateFrom, dateTo]);

  async function drillCourse(c: any, goTab: TabKey = 'CHAPTERS') {
    setSelectedCourse(c);
    setSelectedChapter(null);
    setTopicStats([]);
    const res = await api.get(`/analytics/courses/${c.courseId}/chapters`);
    setChapterStats(res.data);
    setTab(goTab);
  }

  async function drillChapter(ch: any, goTab: TabKey = 'TOPICS') {
    setSelectedChapter(ch);
    const res = await api.get(`/analytics/chapters/${ch.chapterId}/topics`);
    setTopicStats(res.data);
    setTab(goTab);
  }

  async function openStudentDetail(studentId: number) {
    const res = await api.get(`/analytics/students/${studentId}`);
    setStudentDetail(res.data);
  }

  function clearFilters() {
    setCourseFilter('');
    setAssessmentFilter('');
    setTypeFilter('');
    setStudentFilter('');
    setDateFrom('');
    setDateTo('');
  }

  const kpis = overview?.kpis;
  const kpiCards = [
    { label: 'Total Courses', value: kpis?.totalCourses ?? 0, icon: BookOpen, tab: 'COURSES' as TabKey, tip: 'Active courses in platform' },
    { label: 'Enrolled Students', value: kpis?.totalEnrolledStudents ?? 0, icon: Users, tab: 'STUDENTS' as TabKey, tip: 'Unique active student enrollments' },
    { label: 'Total Assessments', value: kpis?.totalAssessments ?? 0, icon: ClipboardCheck, tab: 'ASSESSMENTS' as TabKey, tip: 'Assessments matching filters' },
    { label: 'Total Attempts', value: kpis?.totalAttempts ?? 0, icon: TrendingUp, tab: 'ASSESSMENTS' as TabKey, tip: 'Submitted & evaluated attempts' },
    { label: 'Total Questions', value: kpis?.totalQuestions ?? 0, icon: HelpCircle, tab: 'QUESTIONS' as TabKey, tip: 'Questions in question bank' },
    { label: 'Avg Performance', value: `${kpis?.averagePerformance ?? 0}%`, icon: Award, tab: 'OVERVIEW' as TabKey, tip: 'Average percentage of evaluated attempts' },
    { label: 'Overall Pass Rate', value: `${kpis?.overallPassPercentage ?? 0}%`, icon: CheckCircle2, tab: 'OVERVIEW' as TabKey, tip: 'Passed ÷ Evaluated attempts × 100' },
    { label: 'Completion Rate', value: `${kpis?.completionRate ?? 0}%`, icon: Activity, tab: 'ASSESSMENTS' as TabKey, tip: 'Attempted students ÷ Eligible students × 100' },
  ];

  const sortedCourses = [...courseStats].sort((a, b) => {
    if (courseSort === 'avg_desc') return b.avgScore - a.avgScore;
    if (courseSort === 'avg_asc') return a.avgScore - b.avgScore;
    if (courseSort === 'att_desc') return b.totalAttempts - a.totalAttempts;
    return b.passPercentage - a.passPercentage;
  });

  const exportQuery = `token=${token}${courseFilter ? `&courseId=${courseFilter}` : ''}`;

  return (
    <div className="space-y-5">
      {/* Global Filter Bar + Export */}
      <div className="bg-white rounded-2xl border border-slate-200/70 p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#183b6d]">
            <Filter className="w-4 h-4 text-[#0ea5e9]" /> Global Analytics Filters
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={clearFilters} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold text-slate-600 hover:bg-slate-50">
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
            <a href={`/api/analytics/export?format=xlsx&${exportQuery}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
              <Download className="w-3.5 h-3.5" /> Export Excel
            </a>
            <a href={`/api/analytics/export?format=pdf&${exportQuery}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold">
              <Download className="w-3.5 h-3.5" /> Export PDF
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <select value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} className="px-3 py-2 rounded-xl border bg-[#f5f8fc] text-xs font-medium">
            <option value="">All Courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
          </select>
          <select value={assessmentFilter} onChange={(e) => setAssessmentFilter(e.target.value)} className="px-3 py-2 rounded-xl border bg-[#f5f8fc] text-xs font-medium">
            <option value="">All Assessments</option>
            {assessmentsList.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2 rounded-xl border bg-[#f5f8fc] text-xs font-medium">
            <option value="">All Types</option>
            <option value="MCQ">MCQ</option>
            <option value="WRITTEN">Written / Theory</option>
            <option value="MIXED">Mixed</option>
          </select>
          <select value={studentFilter} onChange={(e) => setStudentFilter(e.target.value)} className="px-3 py-2 rounded-xl border bg-[#f5f8fc] text-xs font-medium">
            <option value="">All Students</option>
            {studentsList.map((s) => <option key={s.studentId} value={s.studentId}>{s.name}</option>)}
          </select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-3 py-2 rounded-xl border bg-[#f5f8fc] text-xs" />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-3 py-2 rounded-xl border bg-[#f5f8fc] text-xs" />
        </div>
      </div>

      {/* 8 Interactive KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              title={c.tip}
              onClick={() => setTab(c.tab)}
              className="text-left bg-white rounded-2xl border border-slate-200/70 p-4 flex items-center gap-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] hover:border-[#0ea5e9] transition"
            >
              <div className="w-11 h-11 rounded-2xl bg-[#ebf3fd] text-[#183b6d] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400 truncate">{c.label}</div>
                <div className="text-xl font-bold text-[#0f172a] mt-0.5">{c.value}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 8 Analytics Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-2xl border border-slate-200/70">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === t.key ? 'bg-[#183b6d] text-white shadow-sm' : 'text-slate-600 hover:bg-[#ebf3fd]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Breadcrumbs for Hierarchical Drill-down */}
      {(selectedCourse || selectedChapter) && (tab === 'CHAPTERS' || tab === 'TOPICS') && (
        <div className="flex items-center gap-2 text-xs font-semibold text-[#183b6d] px-1">
          <span className="cursor-pointer hover:underline" onClick={() => { setSelectedCourse(null); setSelectedChapter(null); setTab('COURSES'); }}>
            Analytics
          </span>
          {selectedCourse && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="cursor-pointer hover:underline" onClick={() => { setSelectedChapter(null); setTab('CHAPTERS'); }}>
                {selectedCourse.code} — {selectedCourse.name}
              </span>
            </>
          )}
          {selectedChapter && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span>Ch {selectedChapter.chapterNumber}: {selectedChapter.title}</span>
            </>
          )}
        </div>
      )}

      {/* 1. OVERVIEW */}
      {tab === 'OVERVIEW' && overview && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Score Distribution */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5">
            <h3 className="text-sm font-bold text-[#0f172a] mb-3">Score Distribution (%)</h3>
            {overview.summary.evaluatedCount === 0 ? (
              <EmptyState message="No evaluated attempts yet for the selected filters." />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.scoreDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Students" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Pass vs Fail Donut */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5">
            <h3 className="text-sm font-bold text-[#0f172a] mb-3">Pass vs Fail Distribution</h3>
            {overview.summary.evaluatedCount === 0 ? (
              <EmptyState message="No evaluated results to display pass/fail split." />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: 'Pass %', value: overview.summary.passPercentage },
                        { name: 'Fail %', value: overview.summary.failPercentage },
                      ]}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={82}
                      label={({ name, value }) => `${name}: ${value}%`}
                    >
                      {PIE_COLORS.map((col, idx) => <Cell key={idx} fill={col} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Performance Trend */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5">
            <h3 className="text-sm font-bold text-[#0f172a] mb-3">Performance Trend Over Time</h3>
            {overview.performanceTrend.length === 0 ? (
              <EmptyState message="No historical submissions recorded yet." />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overview.performanceTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="avgScore" name="Avg Score %" stroke="#183b6d" strokeWidth={2.5} />
                    <Line type="monotone" dataKey="passRate" name="Pass %" stroke="#10b981" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Marks Summary & Activity */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0f172a]">Performance Summary & Activity</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              {[
                ['Avg Marks', overview.summary.avgMarks],
                ['Highest', overview.summary.highestMarks],
                ['Lowest', overview.summary.lowestMarks],
                ['Median', overview.summary.medianMarks],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="p-3 rounded-xl bg-[#f5f8fc] border">
                  <div className="text-[11px] text-slate-400">{lbl}</div>
                  <div className="text-lg font-bold text-[#183b6d]">{val}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              {[
                ['Published', overview.activity.published],
                ['Active Now', overview.activity.activeNow],
                ['Completed', overview.activity.completed],
                ['Upcoming', overview.activity.upcoming],
                ['Total Attempts', overview.activity.totalAttempts],
                ['Not Attempted', overview.activity.notAttemptedStudents],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="flex justify-between px-3 py-2 rounded-xl bg-slate-50 border">
                  <span className="text-slate-500">{lbl}</span>
                  <strong className="text-slate-900">{val}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. COURSE ANALYTICS */}
      {tab === 'COURSES' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0f172a]">Course-wise Average vs Pass %</h3>
              <select value={courseSort} onChange={(e) => setCourseSort(e.target.value as any)} className="px-3 py-1.5 rounded-xl border text-xs bg-[#f5f8fc]">
                <option value="avg_desc">Sort: Highest Avg Score</option>
                <option value="avg_asc">Sort: Lowest Avg Score</option>
                <option value="att_desc">Sort: Highest Participation</option>
                <option value="pass_desc">Sort: Highest Pass %</option>
              </select>
            </div>
            {courseStats.length === 0 ? (
              <EmptyState message="No courses available." />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sortedCourses}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="avgScore" name="Avg Score %" fill="#183b6d" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="passPercentage" name="Pass %" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f5f8fc] border-b text-slate-600 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Enrolled</th>
                  <th className="px-4 py-3">Assessments / Attempts</th>
                  <th className="px-4 py-3">Avg / High / Low</th>
                  <th className="px-4 py-3">Pass / Fail %</th>
                  <th className="px-4 py-3">Completion %</th>
                  <th className="px-4 py-3 text-right">Drill Down</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sortedCourses.map((c) => (
                  <tr key={c.courseId} onClick={() => drillCourse(c)} className="hover:bg-[#ebf3fd]/40 cursor-pointer">
                    <td className="px-4 py-3 font-semibold text-[#183b6d]">{c.code} — {c.name}</td>
                    <td className="px-4 py-3">{c.enrolledStudents}</td>
                    <td className="px-4 py-3">{c.totalAssessments} / {c.totalAttempts}</td>
                    <td className="px-4 py-3">{c.avgScore}% / {c.highestScore}% / {c.lowestScore}%</td>
                    <td className="px-4 py-3 text-emerald-700">{c.passPercentage}% / <span className="text-red-600">{c.failurePercentage}%</span></td>
                    <td className="px-4 py-3">{c.completionPercentage}%</td>
                    <td className="px-4 py-3 text-right text-[#0ea5e9] font-semibold">Chapters →</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. CHAPTER ANALYTICS */}
      {tab === 'CHAPTERS' && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
          <div className="px-5 py-3 border-b bg-[#f5f8fc] font-semibold text-sm text-[#0f172a]">
            {selectedCourse ? `Chapters — ${selectedCourse.code} (${selectedCourse.name})` : 'Select a course in Course Analytics to drill into chapters.'}
          </div>
          {chapterStats.length === 0 ? (
            <EmptyState message="Click any course row in Course Analytics to view chapter-wise statistics." />
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="border-b text-slate-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3">Chapter</th>
                  <th className="px-4 py-3">Questions</th>
                  <th className="px-4 py-3">Attempted</th>
                  <th className="px-4 py-3">Avg Marks / %</th>
                  <th className="px-4 py-3">Correct / Incorrect %</th>
                  <th className="px-4 py-3">Unanswered %</th>
                  <th className="px-4 py-3 text-right">Topics</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {chapterStats.map((ch) => (
                  <tr key={ch.chapterId} onClick={() => drillChapter(ch)} className="hover:bg-[#ebf3fd]/40 cursor-pointer">
                    <td className="px-4 py-3 font-semibold text-slate-900">Ch {ch.chapterNumber}: {ch.title}</td>
                    <td className="px-4 py-3">{ch.totalQuestions}</td>
                    <td className="px-4 py-3">{ch.attemptedResponses}</td>
                    <td className="px-4 py-3">{ch.avgMarks} ({ch.avgPercentage}%)</td>
                    <td className="px-4 py-3 text-emerald-700">{ch.correctPercentage}% / <span className="text-red-600">{ch.incorrectPercentage}%</span></td>
                    <td className="px-4 py-3">{ch.unansweredPercentage}%</td>
                    <td className="px-4 py-3 text-right text-[#0ea5e9] font-semibold">Topics →</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* 4. TOPIC ANALYTICS */}
      {tab === 'TOPICS' && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
          <div className="px-5 py-3 border-b bg-[#f5f8fc] font-semibold text-sm text-[#0f172a]">
            {selectedChapter ? `Topics — Ch ${selectedChapter.chapterNumber}: ${selectedChapter.title}` : 'Select a chapter in Chapter Analytics to view topic-wise breakdown.'}
          </div>
          {topicStats.length === 0 ? (
            <EmptyState message="Click any chapter row in Chapter Analytics to view topic-wise performance & weak topics." />
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="border-b text-slate-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3">Topic</th>
                  <th className="px-4 py-3">Attempted / Correct / Wrong</th>
                  <th className="px-4 py-3">Avg %</th>
                  <th className="px-4 py-3">Participation</th>
                  <th className="px-4 py-3">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {topicStats.map((t) => {
                  const status =
                    t.questionsAttempted === 0
                      ? 'Insufficient Data'
                      : t.avgPercentage >= 75
                      ? 'Strong'
                      : t.avgPercentage >= 50
                      ? 'Moderate'
                      : 'Needs Improvement';
                  return (
                    <tr key={t.topicId}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{t.name}</td>
                      <td className="px-4 py-3">{t.questionsAttempted} / {t.correctResponses} / {t.incorrectResponses}</td>
                      <td className="px-4 py-3 font-bold">{t.avgPercentage}%</td>
                      <td className="px-4 py-3">{t.studentParticipation} student(s)</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold ${
                          status === 'Strong'
                            ? 'bg-emerald-50 text-emerald-700'
                            : status === 'Moderate'
                            ? 'bg-amber-50 text-amber-700'
                            : status === 'Needs Improvement'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}>
                          {status === 'Needs Improvement' && <AlertCircle className="w-3 h-3" />}
                          {status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* 5. QUESTION ANALYTICS */}
      {tab === 'QUESTIONS' && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f5f8fc] border-b text-slate-600 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3">Question</th>
                <th className="px-4 py-3">Topic / Diff</th>
                <th className="px-4 py-3">Attempted</th>
                <th className="px-4 py-3">Accuracy %</th>
                <th className="px-4 py-3">Avg Marks</th>
                <th className="px-4 py-3">Option Distribution</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {questionStats.map((q) => (
                <tr key={q.questionId}>
                  <td className="px-4 py-3 max-w-xs font-medium text-slate-900">{q.statement}</td>
                  <td className="px-4 py-3 text-slate-500">{q.topicName} • {q.difficulty}</td>
                  <td className="px-4 py-3">{q.totalAttempted}</td>
                  <td className="px-4 py-3 font-bold">{q.correctPercentage}%</td>
                  <td className="px-4 py-3">{q.avgMarks} / {q.marks}</td>
                  <td className="px-4 py-3">
                    {q.optionDistribution?.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {q.optionDistribution.map((o: any) => (
                          <span key={o.label} className={`px-1.5 py-0.5 rounded text-[11px] ${o.isCorrect ? 'bg-emerald-50 text-emerald-700 font-bold' : 'bg-slate-100 text-slate-600'}`}>
                            {o.label}: {o.selectedCount}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-400">Theory</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 6. STUDENT ANALYTICS */}
      {tab === 'STUDENTS' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f5f8fc] border-b text-slate-600 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Enrolled Courses</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Avg %</th>
                  <th className="px-4 py-3">Pass / Fail</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {studentRows.map((s) => (
                  <tr key={s.studentId} className="hover:bg-[#ebf3fd]/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{s.name}</div>
                      <div className="text-[11px] text-slate-400">{s.rollNumber || s.email}</div>
                    </td>
                    <td className="px-4 py-3">{s.enrolledCourses.join(', ') || 'None'}</td>
                    <td className="px-4 py-3">{s.totalAttempts}</td>
                    <td className="px-4 py-3 font-bold text-[#183b6d]">{s.avgPercentage}%</td>
                    <td className="px-4 py-3 text-emerald-700">{s.passCount} / <span className="text-red-600">{s.failCount}</span></td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${
                        s.status === 'Strong' ? 'bg-emerald-50 text-emerald-700' :
                        s.status === 'Moderate' ? 'bg-amber-50 text-amber-700' :
                        s.status === 'Needs Improvement' ? 'bg-red-50 text-red-700' :
                        'bg-slate-100 text-slate-500'
                      }`}>{s.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => openStudentDetail(s.studentId)} className="text-[#0ea5e9] font-semibold hover:underline">
                        View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {studentDetail && (
            <div className="bg-white rounded-2xl border border-slate-200/70 p-5 space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-bold text-[#0f172a]">{studentDetail.student.name} — Performance Profile</h3>
                <button onClick={() => setStudentDetail(null)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-700 mb-2">Attempt History</h4>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {studentDetail.attemptHistory.length === 0 ? (
                      <div className="text-xs text-slate-400">No attempts yet.</div>
                    ) : (
                      studentDetail.attemptHistory.map((a: any) => (
                        <div key={a.attemptId} className="p-3 rounded-xl bg-[#f5f8fc] border text-xs flex justify-between">
                          <div>
                            <div className="font-semibold text-slate-900">{a.assessmentTitle}</div>
                            <div className="text-slate-500">{a.courseCode} • Attempt #{a.attemptNumber}</div>
                          </div>
                          <div className="font-bold text-[#183b6d]">{a.marksObtained}/{a.totalMarks} ({a.percentage}%)</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="space-y-3">
                  <div>
                    <h4 className="text-xs font-bold text-emerald-700 mb-1.5">Strong Topics (≥70%)</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {studentDetail.strongTopics.length === 0 ? <span className="text-xs text-slate-400">None yet</span> : studentDetail.strongTopics.map((t: any) => (
                        <span key={t.topicId} className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">{t.name} ({t.percentage}%)</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-red-700 mb-1.5">Weak Topics (&lt;50%)</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {studentDetail.weakTopics.length === 0 ? <span className="text-xs text-slate-400">None</span> : studentDetail.weakTopics.map((t: any) => (
                        <span key={t.topicId} className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-xs font-semibold">{t.name} ({t.percentage}%)</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. ASSESSMENT ANALYTICS */}
      {tab === 'ASSESSMENTS' && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f5f8fc] border-b text-slate-600 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3">Assessment</th>
                <th className="px-4 py-3">Course / Type</th>
                <th className="px-4 py-3">Eligible / Attempted / Pending</th>
                <th className="px-4 py-3">Avg / High / Low</th>
                <th className="px-4 py-3">Pass %</th>
                <th className="px-4 py-3">Completion %</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {assessmentStats.map((a) => (
                <tr key={a.assessmentId}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{a.title}</td>
                  <td className="px-4 py-3">{a.courseCode} • {a.assessmentType}</td>
                  <td className="px-4 py-3">{a.eligibleStudents} / {a.studentsAttempted} / {a.studentsNotAttempted}</td>
                  <td className="px-4 py-3">{a.avgScore}% / {a.highestScore}% / {a.lowestScore}%</td>
                  <td className="px-4 py-3 font-semibold text-emerald-700">{a.passPercentage}%</td>
                  <td className="px-4 py-3 font-semibold text-[#183b6d]">{a.completionRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 8. COMPARATIVE ANALYTICS */}
      {tab === 'COMPARATIVE' && (
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0f172a]">Side-by-Side Course Comparison</h3>
          {courseStats.length === 0 ? (
            <EmptyState message="Add courses and assessment attempts to compare performance side-by-side." />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="avgScore" name="Avg Score %" fill="#183b6d" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="passPercentage" name="Pass %" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="completionPercentage" name="Completion %" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
