import { useEffect, useState } from 'react';
import {
  BookOpen,
  Layers,
  ListTree,
  FileText,
  HelpCircle,
  ClipboardCheck,
  Users,
  TrendingUp,
  Award,
  CheckCircle2,
  Loader2,
  Calendar as CalendarIcon,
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
  AreaChart,
  Area,
} from 'recharts';
import { api } from '../lib/api';

interface DashboardData {
  kpis: {
    totalCourses: number;
    totalChapters: number;
    totalTopics: number;
    totalMaterials: number;
    totalQuestions: number;
    mcqQuestionsCount: number;
    theoryQuestionsCount: number;
    totalAssessments: number;
    publishedAssessments: number;
    totalUsers: number;
    assessmentParticipation: number;
    avgStudentPerformance: number;
  };
  charts: {
    courseQuestionDistribution: {
      courseCode: string;
      courseName: string;
      questionsCount: number;
      avgScore: number;
    }[];
    mcqVsTheory: { name: string; value: number }[];
    participationTrends: { date: string; attempts: number }[];
    chapterPerformance: { chapterTitle: string; avgPercentage: number; attemptedCount: number }[];
    topicPerformance: { topicName: string; avgPercentage: number; attemptedCount: number }[];
  };
}

const DONUT_COLORS = ['#1e437a', '#0ea5e9'];

function MiniCalendar() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const monthName = now.toLocaleString('default', { month: 'long' });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="bg-[#dceafb]/65 rounded-2xl p-4 border border-[#d0e2f8]">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-bold text-[#0f172a]">{monthName} {year}</div>
        <CalendarIcon className="w-4 h-4 text-[#1e437a]" />
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-500 mb-1.5">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <div key={i}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {cells.map((day, i) => (
          <div
            key={i}
            className={`h-7 w-7 mx-auto flex items-center justify-center rounded-full font-medium ${
              day === today
                ? 'bg-[#0ea5e9] text-white font-bold shadow-sm'
                : day
                ? 'text-slate-700 hover:bg-white/70'
                : ''
            }`}
          >
            {day ?? ''}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/analytics/dashboard')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-[#0ea5e9]" />
      </div>
    );
  }

  if (!data) return <div className="text-slate-500">Failed to load dashboard data.</div>;

  const { kpis, charts } = data;
  const totalQ = Math.max(1, kpis.mcqQuestionsCount + kpis.theoryQuestionsCount);
  const mcqPct = Math.round((kpis.mcqQuestionsCount / totalQ) * 100);
  const theoryPct = Math.round((kpis.theoryQuestionsCount / totalQ) * 100);

  const heroCards = [
    { label: 'Total Courses', value: kpis.totalCourses, icon: BookOpen },
    { label: 'Total Questions', value: kpis.totalQuestions, icon: HelpCircle },
    { label: 'Total Registered Users', value: kpis.totalUsers, icon: Users },
  ];

  const secondaryCards = [
    { label: 'Chapters', value: kpis.totalChapters, icon: Layers },
    { label: 'Topics', value: kpis.totalTopics, icon: ListTree },
    { label: 'Materials', value: kpis.totalMaterials, icon: FileText },
    { label: 'MCQ Count', value: kpis.mcqQuestionsCount, icon: CheckCircle2 },
    { label: 'Theory Count', value: kpis.theoryQuestionsCount, icon: FileText },
    { label: 'Assessments', value: kpis.totalAssessments, icon: ClipboardCheck },
    { label: 'Published', value: kpis.publishedAssessments, icon: CheckCircle2 },
    { label: 'Participation', value: kpis.assessmentParticipation, icon: TrendingUp },
    { label: 'Avg Score', value: `${kpis.avgStudentPerformance}%`, icon: Award },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Main Column */}
      <div className="xl:col-span-9 space-y-5">
        {/* Top 3 Hero KPI Cards (Eduva Style) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {heroCards.map((c) => {
            const Icon = c.icon;
            return (
              <div
                key={c.label}
                className="bg-white rounded-2xl border border-slate-200/70 p-5 flex items-center gap-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#ebf3fd] text-[#1e437a] flex items-center justify-center shrink-0">
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-400">{c.label}</div>
                  <div className="text-2xl font-bold text-[#0f172a] mt-0.5">{c.value}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 2-Column Main Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Course-wise Question Distribution */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-[#0f172a]">Question Distribution</h3>
                <p className="text-xs text-slate-400">Course-wise bank coverage</p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#ebf3fd] text-[#1e437a] text-[11px] font-semibold">
                {kpis.totalQuestions} Total
              </span>
            </div>
            <div className="h-56">
              {charts.courseQuestionDistribution.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  Create a course and add questions to see distribution.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.courseQuestionDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
                    <XAxis dataKey="courseCode" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="questionsCount" name="Questions" fill="#0ea5e9" radius={[8, 8, 4, 4]} barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Assessment Participation Trends */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-[#0f172a]">Participation Trends</h3>
                <p className="text-xs text-slate-400">Submitted assessment attempts</p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                {kpis.assessmentParticipation} Attempts
              </span>
            </div>
            <div className="h-56">
              {charts.participationTrends.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No assessment submissions recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.participationTrends}>
                    <defs>
                      <linearGradient id="eduvaBlue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="attempts" stroke="#0ea5e9" strokeWidth={2.5} fill="url(#eduvaBlue)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* MCQ vs Theory Semi-Circle Donut (Eduva Top Courses Style) */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h3 className="text-sm font-bold text-[#0f172a] mb-2">MCQ vs Theory Split</h3>
            <div className="h-44 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.mcqVsTheory}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="80%"
                    startAngle={180}
                    endAngle={0}
                    innerRadius={62}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {charts.mcqVsTheory.map((_, i) => (
                      <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-x-0 bottom-3 text-center pointer-events-none">
                <div className="text-2xl font-bold text-[#0f172a]">{kpis.totalQuestions}</div>
                <div className="text-[11px] text-slate-400">Total Questions</div>
              </div>
            </div>
            <div className="space-y-2 mt-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 font-medium text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1e437a]" /> MCQ Questions
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">{kpis.mcqQuestionsCount}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#1e437a] text-white text-[10px] font-bold">{mcqPct}%</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 font-medium text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0ea5e9]" /> Theory Questions
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">{kpis.theoryQuestionsCount}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#0ea5e9] text-white text-[10px] font-bold">{theoryPct}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Course-wise Average Scores */}
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <h3 className="text-sm font-bold text-[#0f172a] mb-1">Course-wise Average Scores</h3>
            <p className="text-xs text-slate-400 mb-3">Percentage across evaluated attempts</p>
            <div className="h-52">
              {charts.courseQuestionDistribution.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No course score data yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.courseQuestionDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
                    <XAxis dataKey="courseCode" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="avgScore" name="Avg Score %" fill="#1e437a" radius={[8, 8, 4, 4]} barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Compact Remaining Metrics Grid */}
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-3">
          {secondaryCards.map((c) => (
            <div key={c.label} className="bg-white rounded-2xl border border-slate-200/70 p-3 text-center">
              <div className="text-[10px] font-medium text-slate-400 truncate">{c.label}</div>
              <div className="text-base font-bold text-[#1e437a] mt-0.5">{c.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Rail (Eduva Calendar + Summary Cards) */}
      <div className="xl:col-span-3 space-y-5">
        <MiniCalendar />

        <div className="bg-white rounded-2xl border border-slate-200/70 p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
          <h3 className="text-sm font-bold text-[#0f172a]">Platform Overview</h3>
          {[
            { badge: String(kpis.totalCourses), color: 'bg-[#1e437a]', tag: 'Courses', title: 'Active Course Hierarchy' },
            { badge: String(kpis.totalChapters), color: 'bg-[#0ea5e9]', tag: 'Chapters', title: 'Structured Chapters' },
            { badge: String(kpis.totalTopics), color: 'bg-[#1e437a]', tag: 'Topics', title: 'Mapped Syllabus Topics' },
            { badge: String(kpis.publishedAssessments), color: 'bg-[#0ea5e9]', tag: 'Live', title: 'Published Assessments' },
          ].map((item) => (
            <div key={item.tag} className="flex items-center gap-3 p-2.5 rounded-xl bg-[#f5f8fc]">
              <div className={`w-10 h-10 rounded-xl ${item.color} text-white font-bold text-sm flex items-center justify-center shrink-0`}>
                {item.badge}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#0ea5e9]">{item.tag}</div>
                <div className="text-xs font-semibold text-slate-800 truncate">{item.title}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
