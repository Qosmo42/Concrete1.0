import { useEffect, useState } from 'react';
import { BookOpen, ClipboardCheck, Award, FileText, ChevronRight, PlusCircle } from 'lucide-react';
import { api, StudentUser } from '../lib/api';

export function HomeScreen({
  user,
  onNavigate,
}: {
  user: StudentUser;
  onNavigate: (tab: 'courses' | 'assessments' | 'results') => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  async function loadDashboard() {
    setLoading(true);
    try {
      const res = await api.get('/analytics/student/dashboard');
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function enroll(courseId: number) {
    await api.post(`/courses/${courseId}/enroll`);
    loadDashboard();
  }

  if (loading) return <div className="p-6 text-center text-sm text-slate-400">Loading your dashboard...</div>;
  if (!data) return null;

  const enrolledIds = new Set((data.enrolledCourses || []).map((c: any) => c.id));

  return (
    <div className="p-4 space-y-5">
      {/* Welcome & Overall Performance */}
      <div className="bg-gradient-to-br from-indigo-600 to-violet-700 rounded-3xl p-5 text-white shadow-lg">
        <div className="text-xs text-indigo-200">Welcome back,</div>
        <div className="text-xl font-bold mt-0.5">{user.name}</div>
        <div className="text-xs text-indigo-100 mt-0.5">{user.rollNumber || user.email}</div>

        <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-white/15 text-center">
          <div>
            <div className="text-lg font-bold">{data.enrolledCourses.length}</div>
            <div className="text-[11px] text-indigo-200">Courses</div>
          </div>
          <div>
            <div className="text-lg font-bold">{data.activeAssessments.length}</div>
            <div className="text-[11px] text-indigo-200">Active Exams</div>
          </div>
          <div>
            <div className="text-lg font-bold">{data.overallPerformance}%</div>
            <div className="text-[11px] text-indigo-200">Avg Score</div>
          </div>
        </div>
      </div>

      {/* Active & Upcoming Assessments */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-indigo-600" /> Active & Upcoming Assessments
          </h3>
          <button onClick={() => onNavigate('assessments')} className="text-xs font-medium text-indigo-600">View All</button>
        </div>
        <div className="space-y-2">
          {[...data.activeAssessments, ...data.upcomingAssessments].slice(0, 3).map((a: any) => (
            <div key={a.id} onClick={() => onNavigate('assessments')} className="bg-white p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-semibold text-sm text-slate-900">{a.title}</div>
                <div className="text-xs text-slate-500">{a.course?.code} • {a.assessmentType} • {a.durationMins} mins</div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          ))}
          {data.activeAssessments.length + data.upcomingAssessments.length === 0 && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 text-xs text-slate-400 text-center">No active or upcoming assessments.</div>
          )}
        </div>
      </div>

      {/* Recent Learning Materials */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-indigo-600" /> Recent Learning Materials
          </h3>
          <button onClick={() => onNavigate('courses')} className="text-xs font-medium text-indigo-600">Browse</button>
        </div>
        <div className="space-y-2">
          {data.recentMaterials.slice(0, 3).map((m: any) => (
            <div key={m.id} onClick={() => onNavigate('courses')} className="bg-white p-3 rounded-2xl border border-slate-200 flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-medium text-xs text-slate-900">{m.title}</div>
                <div className="text-[11px] text-slate-500">{m.course?.code} • {m.topic?.name} ({m.fileType})</div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          ))}
          {data.recentMaterials.length === 0 && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 text-xs text-slate-400 text-center">No materials published yet.</div>
          )}
        </div>
      </div>

      {/* Available Courses */}
      <div>
        <h3 className="font-bold text-sm text-slate-800 mb-2.5 flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-indigo-600" /> Available Courses
        </h3>
        <div className="space-y-2">
          {data.availableCourses.map((c: any) => {
            const isEnrolled = enrolledIds.has(c.id);
            return (
              <div key={c.id} className="bg-white p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm text-slate-900">{c.code} — {c.name}</div>
                  <div className="text-xs text-slate-500">{c._count?.chapters ?? 0} Chapters • {c.category}</div>
                </div>
                {isEnrolled ? (
                  <button onClick={() => onNavigate('courses')} className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-medium">Enrolled</button>
                ) : (
                  <button onClick={() => enroll(c.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-medium">
                    <PlusCircle className="w-3.5 h-3.5" /> Enroll
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Results */}
      {data.recentResults.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-indigo-600" /> Recent Results
            </h3>
            <button onClick={() => onNavigate('results')} className="text-xs font-medium text-indigo-600">All Results</button>
          </div>
          <div className="space-y-2">
            {data.recentResults.slice(0, 3).map((r: any) => (
              <div key={r.id} onClick={() => onNavigate('results')} className="bg-white p-3 rounded-2xl border border-slate-200 flex items-center justify-between cursor-pointer">
                <div>
                  <div className="font-medium text-xs text-slate-900">{r.assessment?.title}</div>
                  <div className="text-[11px] text-slate-500">{r.assessment?.course?.code}</div>
                </div>
                <span className={`px-2.5 py-1 rounded-xl text-xs font-bold ${r.isPassed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                  {r.percentage}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
