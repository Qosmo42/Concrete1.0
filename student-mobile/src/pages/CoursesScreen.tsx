import { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, FileText, Download, Eye, CheckCircle2, Circle } from 'lucide-react';
import { api } from '../lib/api';

export function CoursesScreen() {
  const [courses, setCourses] = useState<any[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [expandedCh, setExpandedCh] = useState<Record<number, boolean>>({});
  const [previewMat, setPreviewMat] = useState<any>(null);
  const token = localStorage.getItem('lms_student_token') || '';

  async function loadMyCourses() {
    const res = await api.get('/courses/student/my-courses');
    setCourses(res.data);
    if (selectedCourse) {
      const updated = res.data.find((c: any) => c.id === selectedCourse.id);
      if (updated) setSelectedCourse(updated);
    }
  }

  useEffect(() => {
    loadMyCourses();
  }, []);

  async function toggleTopicProgress(topicId: number, currentStatus?: string) {
    const next = currentStatus === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
    await api.post(`/courses/topics/${topicId}/progress`, { status: next });
    loadMyCourses();
  }

  if (!selectedCourse) {
    return (
      <div className="p-4 space-y-3">
        <h2 className="text-base font-bold text-slate-900">My Enrolled Courses</h2>
        {courses.length === 0 ? (
          <div className="bg-white p-8 rounded-3xl border text-center text-sm text-slate-400">
            <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
            You are not enrolled in any courses yet. Enroll from Home.
          </div>
        ) : (
          courses.map((c) => (
            <div
              key={c.id}
              onClick={() => {
                setSelectedCourse(c);
                if (c.chapters?.[0]) setExpandedCh({ [c.chapters[0].id]: true });
              }}
              className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between cursor-pointer active:scale-[0.99] transition"
            >
              <div>
                <div className="text-xs font-bold text-indigo-600">{c.code}</div>
                <div className="font-bold text-slate-900 text-sm mt-0.5">{c.name}</div>
                <div className="text-xs text-slate-500 mt-1">{c.chapters?.length || 0} Chapters</div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400" />
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      <button onClick={() => setSelectedCourse(null)} className="text-xs font-semibold text-indigo-600">
        ← Back to My Courses
      </button>

      <div className="bg-white p-4 rounded-2xl border border-slate-200">
        <div className="text-xs font-bold text-indigo-600">{selectedCourse.code}</div>
        <h2 className="text-base font-bold text-slate-900">{selectedCourse.name}</h2>
        {selectedCourse.description && <p className="text-xs text-slate-500 mt-1">{selectedCourse.description}</p>}
      </div>

      <div className="space-y-3">
        {(selectedCourse.chapters || []).map((ch: any) => {
          const isOpen = !!expandedCh[ch.id];
          return (
            <div key={ch.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <button
                onClick={() => setExpandedCh((p) => ({ ...p, [ch.id]: !p[ch.id] }))}
                className="w-full p-4 flex items-center justify-between text-left"
              >
                <div>
                  <div className="text-xs font-semibold text-indigo-600">Chapter {ch.chapterNumber}</div>
                  <div className="font-bold text-sm text-slate-900">{ch.title}</div>
                </div>
                {isOpen ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
              </button>

              {isOpen && (
                <div className="border-t border-slate-100 divide-y divide-slate-100">
                  {(ch.topics || []).map((t: any) => {
                    const prog = t.topicProgress?.[0]?.status;
                    return (
                      <div key={t.id} className="p-3.5 bg-slate-50/50 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-xs text-slate-900">{t.name}</div>
                            {t.description && <div className="text-[11px] text-slate-500">{t.description}</div>}
                          </div>
                          <button
                            onClick={() => toggleTopicProgress(t.id, prog)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 ${
                              prog === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : 'bg-white border text-slate-600'
                            }`}
                          >
                            {prog === 'COMPLETED' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                            {prog === 'COMPLETED' ? 'Completed' : 'Mark Done'}
                          </button>
                        </div>

                        {(t.learningMaterials || []).length > 0 && (
                          <div className="space-y-1.5">
                            {t.learningMaterials.map((m: any) => (
                              <div key={m.id} className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between">
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-slate-800 truncate">{m.title}</div>
                                    <div className="text-[10px] text-slate-400">{m.fileType} • {(m.fileSize / 1024).toFixed(0)} KB</div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {m.fileType === 'PDF' && (
                                    <button onClick={() => setPreviewMat(m)} className="p-1.5 rounded-lg bg-sky-50 text-sky-600">
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <a href={`/api/materials/${m.id}/file?mode=download&token=${token}`} className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {previewMat && (
        <div className="fixed inset-0 bg-slate-900/80 z-50 flex flex-col">
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-medium truncate">{previewMat.title}</span>
            <button onClick={() => setPreviewMat(null)} className="px-3 py-1 rounded-lg bg-white/15 text-xs">Close</button>
          </div>
          <iframe src={`/api/materials/${previewMat.id}/file?mode=inline&token=${token}`} className="flex-1 w-full bg-white" title={previewMat.title} />
        </div>
      )}
    </div>
  );
}
