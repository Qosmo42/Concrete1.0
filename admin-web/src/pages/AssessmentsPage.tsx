import React, { useEffect, useState } from 'react';
import { Plus, ListChecks, Shuffle, PlayCircle, Archive, Search, Trash2, Edit2, Power, RotateCcw, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

export function AssessmentsPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingAssessment, setEditingAssessment] = useState<any>(null);
  const [qModalAssessment, setQModalAssessment] = useState<any>(null);
  const [attemptsModal, setAttemptsModal] = useState<any>(null);
  const [manageAssessment, setManageAssessment] = useState<any>(null);
  const [mappingCourse, setMappingCourse] = useState<any>(null);
  const [builderCoverage, setBuilderCoverage] = useState<any[]>([]);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [coverageData, setCoverageData] = useState<any[]>([]);

  // Inline question editing inside Course Mapping page
  const [editingQuestion, setEditingQuestion] = useState<any>(null);
  const [qEditOpen, setQEditOpen] = useState(false);
  const [qForm, setQForm] = useState({
    questionType: 'MCQ',
    statement: '',
    difficulty: 'MEDIUM',
    marks: 1,
    explanation: '',
    expectedAnswer: '',
    evalGuidelines: '',
    isActive: true,
    topicId: 0,
    options: [
      { label: 'A', text: '', isCorrect: true },
      { label: 'B', text: '', isCorrect: false },
      { label: 'C', text: '', isCorrect: false },
      { label: 'D', text: '', isCorrect: false },
    ],
  });

  async function openExamBuilder(a: any) {
    setManageAssessment(a);
    try {
      const res = await api.get('/analytics/coverage');
      setBuilderCoverage(res.data);
    } catch {
      setBuilderCoverage([]);
    }
  }

  async function openCoverageTracker() {
    try {
      const res = await api.get('/analytics/coverage');
      setCoverageData(res.data);
      setCoverageOpen(true);
    } catch {
      showToast('Failed to load coverage statistics', 'error');
    }
  }
  const [selectionMode, setSelectionMode] = useState<'MANUAL' | 'AUTOMATIC'>('MANUAL');
  const [bankQuestions, setBankQuestions] = useState<any[]>([]);
  const [selectedQIds, setSelectedQIds] = useState<number[]>([]);
  const [courseTopics, setCourseTopics] = useState<any[]>([]);
  const [distributions, setDistributions] = useState<{ topicId: number; difficulty: string; questionType: string; questionCount: number }[]>([]);

  // Manual selector filters
  const [mCourseId, setMCourseId] = useState<number>(0);
  const [mSearch, setMSearch] = useState('');
  const [mTopicId, setMTopicId] = useState<number>(0);
  const [mDifficulty, setMDifficulty] = useState('');
  const [mType, setMType] = useState('');
  const [mMarks, setMMarks] = useState('');

  const toLocalDateTimeInput = (value: string | Date) => {
    const d = new Date(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const nowStr = toLocalDateTimeInput(new Date());
  const nextWeekStr = toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

  const [form, setForm] = useState({
    courseId: 0,
    title: '',
    description: '',
    assessmentType: 'MCQ',
    startDateTime: nowStr,
    endDateTime: nextWeekStr,
    durationMins: 30,
    totalMarks: 10,
    passingMarks: 4,
    maxAttempts: 1,
    instructions: 'Read all questions carefully before answering.',
    settings: {
      displayMode: 'ONE_BY_ONE',
      allowNavigation: true,
      allowRevisit: true,
      randomizeQuestions: false,
      randomizeOptions: false,
      negativeMarkingEnabled: false,
      negativeMarkingRatio: 0.25,
      resultReleaseMode: 'IMMEDIATE',
      showCorrectAnswers: true,
      allowMultipleAttempts: false,
      allowAttemptReview: true,
    },
  });

  async function loadAll() {
    const [cRes, aRes] = await Promise.all([
      api.get('/courses', { params: { includeInactive: true } }),
      api.get('/assessments'),
    ]);
    setCourses(cRes.data);
    setAssessments(aRes.data);
    if (cRes.data.length > 0 && form.courseId === 0) {
      setForm((f) => ({ ...f, courseId: cRes.data[0].id }));
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function openEditAssessment(a: any) {
    setEditingAssessment(a);
    setForm({
      courseId: a.courseId,
      title: a.title,
      description: a.description || '',
      assessmentType: a.assessmentType,
      startDateTime: toLocalDateTimeInput(a.startDateTime),
      endDateTime: toLocalDateTimeInput(a.endDateTime),
      durationMins: a.durationMins,
      totalMarks: a.totalMarks,
      passingMarks: a.passingMarks,
      maxAttempts: a.maxAttempts,
      instructions: a.instructions || '',
      settings: {
        displayMode: a.settings?.displayMode || 'ONE_BY_ONE',
        allowNavigation: a.settings?.allowNavigation ?? true,
        allowRevisit: a.settings?.allowRevisit ?? true,
        randomizeQuestions: a.settings?.randomizeQuestions ?? false,
        randomizeOptions: a.settings?.randomizeOptions ?? false,
        negativeMarkingEnabled: a.settings?.negativeMarkingEnabled ?? false,
        negativeMarkingRatio: a.settings?.negativeMarkingRatio ?? 0.25,
        resultReleaseMode: a.settings?.resultReleaseMode || 'IMMEDIATE',
        showCorrectAnswers: a.settings?.showCorrectAnswers ?? true,
        allowMultipleAttempts: a.settings?.allowMultipleAttempts ?? false,
        allowAttemptReview: a.settings?.allowAttemptReview ?? true,
      },
    });
    setCreateOpen(true);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingAssessment) {
        await api.put(`/assessments/${editingAssessment.id}`, form);
        showToast('Assessment updated');
      } else {
        await api.post('/assessments', form);
        showToast('Assessment created in DRAFT');
      }
      setCreateOpen(false);
      setEditingAssessment(null);
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save assessment', 'error');
    }
  }

  async function deleteAssessment(a: any) {
    if (!confirm(`Delete assessment "${a.title}"?`)) return;
    try {
      await api.delete(`/assessments/${a.id}`);
      showToast('Assessment deleted');
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to delete assessment', 'error');
    }
  }

  async function toggleActiveStatus(a: any) {
    const next = a.status === 'PUBLISHED' || a.status === 'ACTIVE' ? 'ARCHIVED' : 'PUBLISHED';
    await changeStatus(a.id, next);
  }

  async function allowReattempt(a: any) {
    try {
      const nextAttempts = Math.max(2, (a.maxAttempts || 1) + 1);
      await api.put(`/assessments/${a.id}`, {
        maxAttempts: nextAttempts,
        settings: {
          allowMultipleAttempts: true,
        },
      });
      showToast(`Reattempt enabled (max attempts: ${nextAttempts})`);
      loadAll();
    } catch {
      showToast('Failed to enable reattempt', 'error');
    }
  }

  async function openAttemptsSummary(a: any) {
    try {
      const res = await api.get(`/assessments/${a.id}/attempts-summary`);
      setAttemptsModal({ assessment: a, ...res.data });
    } catch {
      showToast('Failed to load student attempts', 'error');
    }
  }

  async function openQuestionSelector(a: any) {
    setQModalAssessment(a);
    setSelectionMode(a.selectionMode === 'AUTOMATIC' ? 'AUTOMATIC' : 'MANUAL');
    setMCourseId(0); // Default to All Courses so questions from any course/chapter/topic can be added
    const [qRes, detailRes, ...courseDetails] = await Promise.all([
      api.get('/questions', { params: { isActive: 'true', limit: 500 } }),
      api.get(`/assessments/${a.id}`),
      ...courses.map((c) => api.get(`/courses/${c.id}`)),
    ]);
    setBankQuestions(qRes.data.data);
    setSelectedQIds(detailRes.data.questions.map((aq: any) => aq.questionId));

    const topicsList: any[] = [];
    for (const cRes of courseDetails) {
      const c = cRes.data;
      for (const ch of c.chapters || []) {
        for (const t of ch.topics || []) {
          topicsList.push({ id: t.id, courseId: c.id, label: `${c.code} • Ch ${ch.chapterNumber}: ${t.name}` });
        }
      }
    }
    setCourseTopics(topicsList);
    if (topicsList.length > 0) {
      setDistributions([{ topicId: topicsList[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 2 }]);
    }
  }

  async function openCourseMapping(a: any, course: any) {
    setMappingCourse(course);
    setSelectionMode(a.selectionMode === 'AUTOMATIC' ? 'AUTOMATIC' : 'MANUAL');
    setMCourseId(course.courseId);
    setMTopicId(0);
    setMSearch('');
    setMDifficulty('');
    setMType('');
    setMMarks('');
    const [qRes, detailRes, ...courseDetails] = await Promise.all([
      api.get('/questions', { params: { isActive: 'true', limit: 500 } }),
      api.get(`/assessments/${a.id}`),
      ...courses.map((c) => api.get(`/courses/${c.id}`)),
    ]);
    setBankQuestions(qRes.data.data);
    setSelectedQIds(detailRes.data.questions.map((aq: any) => aq.questionId));

    const topicsList: any[] = [];
    for (const cRes of courseDetails) {
      const c = cRes.data;
      for (const ch of c.chapters || []) {
        for (const t of ch.topics || []) {
          topicsList.push({ id: t.id, courseId: c.id, label: `${c.code} • Ch ${ch.chapterNumber}: ${t.name}` });
        }
      }
    }
    setCourseTopics(topicsList);
    const courseSpecificTopics = topicsList.filter((t) => t.courseId === course.courseId);
    if (courseSpecificTopics.length > 0) {
      setDistributions([{ topicId: courseSpecificTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 2 }]);
    } else if (topicsList.length > 0) {
      setDistributions([{ topicId: topicsList[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 2 }]);
    }
  }

  function openEditQuestion(q: any) {
    setEditingQuestion(q);
    const opts = q.options && q.options.length > 0
      ? q.options.map((o: any, idx: number) => ({
          label: o.label || String.fromCharCode(65 + idx),
          text: o.text || '',
          isCorrect: !!o.isCorrect,
        }))
      : [
          { label: 'A', text: '', isCorrect: true },
          { label: 'B', text: '', isCorrect: false },
          { label: 'C', text: '', isCorrect: false },
          { label: 'D', text: '', isCorrect: false },
        ];
    setQForm({
      questionType: q.questionType || 'MCQ',
      statement: q.statement || '',
      difficulty: q.difficulty || 'MEDIUM',
      marks: Number(q.marks) || 1,
      explanation: q.explanation || '',
      expectedAnswer: q.expectedAnswer || '',
      evalGuidelines: q.evalGuidelines || '',
      isActive: q.isActive ?? true,
      topicId: q.topicId || 0,
      options: opts,
    });
    setQEditOpen(true);
  }

  async function handleSaveQuestion(e: React.FormEvent) {
    e.preventDefault();
    try {
      const targetCourseId = editingQuestion?.courseId ?? mappingCourse?.courseId;
      const targetTopic = courseTopics.find((t) => t.id === Number(qForm.topicId));
      if (editingQuestion) {
        const payload = {
          ...qForm,
          courseId: targetCourseId,
          chapterId: editingQuestion.chapterId,
          topicId: qForm.topicId || editingQuestion.topicId,
          options: qForm.questionType === 'MCQ' ? qForm.options.filter((o) => o.text.trim()) : undefined,
        };
        const res = await api.put(`/questions/${editingQuestion.id}`, payload);
        const updated = res.data;
        setBankQuestions((prev) =>
          prev.map((q) => (q.id === editingQuestion.id ? { ...q, ...updated, topic: q.topic } : q))
        );
        showToast('Question updated');
      } else {
        const cRes = await api.get(`/courses/${targetCourseId}`);
        const courseData = cRes.data;
        let chapterId = 0;
        for (const ch of courseData.chapters || []) {
          if ((ch.topics || []).some((t: any) => t.id === Number(qForm.topicId))) {
            chapterId = ch.id;
            break;
          }
        }
        if (!chapterId && courseData.chapters?.length > 0) {
          chapterId = courseData.chapters[0].id;
        }
        const payload = {
          ...qForm,
          courseId: targetCourseId,
          chapterId,
          topicId: Number(qForm.topicId) || targetTopic?.id,
          options: qForm.questionType === 'MCQ' ? qForm.options.filter((o) => o.text.trim()) : undefined,
        };
        const res = await api.post('/questions', payload);
        const created = res.data;
        setBankQuestions((prev) => [created, ...prev]);
        setSelectedQIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
        showToast('Question created & selected');
      }
      setQEditOpen(false);
      setEditingQuestion(null);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save question', 'error');
    }
  }

  async function saveManualSelection(assessmentId?: number) {
    const targetId = assessmentId ?? qModalAssessment?.id ?? manageAssessment?.id;
    if (!targetId) return;
    const selected = bankQuestions.filter((q) => selectedQIds.includes(q.id));
    await api.post(`/assessments/${targetId}/questions/manual`, {
      questions: selected.map((q, idx) => ({ questionId: q.id, marks: q.marks, orderIndex: idx + 1 })),
    });
    showToast(`Assigned ${selected.length} questions`);
    setQModalAssessment(null);
    await loadAll();
    if (manageAssessment) {
      try {
        const res = await api.get('/analytics/coverage');
        setBuilderCoverage(res.data);
      } catch {
        // ignore
      }
    }
  }

  async function saveAutomaticSelection(assessmentId?: number) {
    const targetId = assessmentId ?? qModalAssessment?.id ?? manageAssessment?.id;
    if (!targetId) return;
    try {
      const res = await api.post(`/assessments/${targetId}/questions/automatic`, { distributions });
      showToast(`Auto-selected ${res.data.count} questions (Total ${res.data.totalMarks} marks)`);
      setQModalAssessment(null);
      await loadAll();
      if (manageAssessment) {
        try {
          const covRes = await api.get('/analytics/coverage');
          setBuilderCoverage(covRes.data);
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      const shortages = err.response?.data?.shortages;
      showToast(shortages ? shortages.join(' | ') : err.response?.data?.error || 'Auto-selection failed', 'error');
    }
  }

  async function changeStatus(id: number, status: string) {
    try {
      await api.patch(`/assessments/${id}/status`, { status });
      showToast(`Assessment status updated to ${status}`);
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Status update failed', 'error');
    }
  }

  // ---- FULL-SCREEN COURSE QUESTION MAPPING & EDIT PAGE ----
  if (manageAssessment && mappingCourse && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    const uniqueMarks = Array.from(new Set(bankQuestions.map((q) => Number(q.marks)))).sort((x, y) => x - y);
    const visibleTopics = mCourseId ? courseTopics.filter((t) => t.courseId === mCourseId) : courseTopics;
    const filtered = bankQuestions.filter((q) => {
      if (mCourseId && q.courseId !== mCourseId) return false;
      if (mTopicId && q.topicId !== mTopicId) return false;
      if (mDifficulty && q.difficulty !== mDifficulty) return false;
      if (mType && q.questionType !== mType) return false;
      if (mMarks && Number(q.marks) !== Number(mMarks)) return false;
      if (mSearch && !q.statement.toLowerCase().includes(mSearch.toLowerCase())) return false;
      return true;
    });
    const selectedMarks = bankQuestions
      .filter((q) => selectedQIds.includes(q.id))
      .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
    const totalRulesQ = distributions.reduce((s, d) => s + (Number(d.questionCount) || 0), 0);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setMappingCourse(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to {a.title}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectionMode('MANUAL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'MANUAL' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Manual Selection & Edit
            </button>
            <button
              onClick={() => setSelectionMode('AUTOMATIC')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'AUTOMATIC' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              <Shuffle className="w-3.5 h-3.5" /> Automatic Distribution
            </button>
          </div>
        </div>

        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{mappingCourse.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.title}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{mappingCourse.name} — Map & Edit Questions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select questions to include in this exam, or click <strong>Edit</strong> on any question to update its statement, options, marks, or difficulty.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                const firstTopic = courseTopics.find((t) => t.courseId === mappingCourse.courseId) || courseTopics[0];
                setQForm({
                  questionType: 'MCQ',
                  statement: '',
                  difficulty: 'MEDIUM',
                  marks: 1,
                  explanation: '',
                  expectedAnswer: '',
                  evalGuidelines: '',
                  isActive: true,
                  topicId: firstTopic?.id || 0,
                  options: [
                    { label: 'A', text: '', isCorrect: true },
                    { label: 'B', text: '', isCorrect: false },
                    { label: 'C', text: '', isCorrect: false },
                    { label: 'D', text: '', isCorrect: false },
                  ],
                });
                setQEditOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Question
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-[#ebf3fd] text-[#183b6d] font-bold">
              Selected: {selectedQIds.length} Qs
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold">
              Total: {selectedMarks} Marks
            </span>
          </div>
        </div>

        {(selectionMode as string) === 'MANUAL' ? (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <div className="relative col-span-2 sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  value={mSearch}
                  onChange={(e) => setMSearch(e.target.value)}
                  placeholder="Search questions..."
                  className="w-full pl-8 pr-2 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                />
              </div>
              <select
                value={mCourseId}
                onChange={(e) => { setMCourseId(Number(e.target.value)); setMTopicId(0); }}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Courses</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <select
                value={mTopicId}
                onChange={(e) => setMTopicId(Number(e.target.value))}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Topics</option>
                {visibleTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select
                value={mDifficulty}
                onChange={(e) => setMDifficulty(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Difficulty</option>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Types</option>
                <option value="MCQ">MCQ</option>
                <option value="THEORY">Theory</option>
              </select>
              <select
                value={mMarks}
                onChange={(e) => setMMarks(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:col-span-1"
              >
                <option value="">All Marks</option>
                {uniqueMarks.map((m) => (
                  <option key={m} value={m}>{m} Mark(s)</option>
                ))}
              </select>
            </div>

            {/* Quick Select / Clear Toolbar */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Showing <strong>{filtered.length}</strong> of {bankQuestions.length} questions</span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const ids = new Set(selectedQIds);
                    filtered.forEach((q) => ids.add(q.id));
                    setSelectedQIds(Array.from(ids));
                  }}
                  className="text-[#183b6d] font-semibold hover:underline"
                >
                  Select All Filtered
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const filteredIds = new Set(filtered.map((q) => q.id));
                    setSelectedQIds((prev) => prev.filter((id) => !filteredIds.has(id)));
                  }}
                  className="text-red-500 font-semibold hover:underline"
                >
                  Clear Filtered
                </button>
              </div>
            </div>

            {/* Question List */}
            <div className="border rounded-2xl divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No questions match the selected filters.</div>
              ) : (
                filtered.map((q) => (
                  <div key={q.id} className="flex items-start gap-3 p-3.5 hover:bg-[#ebf3fd]/30 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedQIds.includes(q.id)}
                      onChange={(e) =>
                        setSelectedQIds((prev) => (e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
                      }
                      className="mt-1 accent-[#183b6d] cursor-pointer"
                    />
                    <div
                      className="flex-1 cursor-pointer"
                      onClick={() =>
                        setSelectedQIds((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                        )
                      }
                    >
                      <div className="font-medium text-slate-800">{q.statement}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">{q.questionType}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{q.difficulty}</span>
                        <span className="font-semibold text-[#183b6d]">{q.marks} mark(s)</span>
                        {q.topic?.name && <span>• {q.topic.name}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-[#ebf3fd] text-slate-700 hover:text-[#183b6d] text-xs font-semibold shrink-0"
                      title="Edit Question"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Selected: <strong className="text-[#183b6d]">{selectedQIds.length}</strong> questions • Total:{' '}
                <strong className="text-emerald-700">{selectedMarks} marks</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button
                  onClick={() => saveManualSelection(a.id)}
                  className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold"
                >
                  Save Mapped Questions
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            <div className="space-y-2">
              {distributions.map((d, idx) => {
                const available = bankQuestions.filter((q) => {
                  if (d.topicId && q.topicId !== Number(d.topicId)) return false;
                  if (d.difficulty !== 'ANY' && q.difficulty !== d.difficulty) return false;
                  if (d.questionType !== 'ANY' && q.questionType !== d.questionType) return false;
                  return true;
                }).length;
                const short = available < Number(d.questionCount);
                return (
                  <div key={idx} className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border ${short ? 'bg-red-50/50 border-red-200' : 'bg-[#f5f8fc] border-slate-200'}`}>
                    <select value={d.topicId} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, topicId: Number(e.target.value) } : x)))} className="col-span-4 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      {courseTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <select value={d.difficulty} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, difficulty: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </select>
                    <select value={d.questionType} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionType: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="MCQ">MCQ</option>
                      <option value="THEORY">Theory</option>
                    </select>
                    <input type="number" min={1} value={d.questionCount} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionCount: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white" />
                    <div className={`col-span-1 text-center text-xs font-bold ${short ? 'text-red-600' : 'text-emerald-700'}`}>{available}</div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => setDistributions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Remove Rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => courseTopics[0] && setDistributions((prev) => [...prev, { topicId: courseTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 1 }])}
                className="text-xs font-semibold text-[#183b6d] hover:underline"
              >
                + Add Topic Rule
              </button>
            </div>
            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Rules: <strong>{distributions.length}</strong> • Total Questions to Pick:{' '}
                <strong className="text-[#183b6d]">{totalRulesQ}</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button onClick={() => saveAutomaticSelection(a.id)} className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Auto-Select & Save</button>
              </div>
            </div>
          </div>
        )}

        {/* Create / Edit Question Modal */}
        {qEditOpen && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveQuestion} className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#0f172a]">{editingQuestion ? 'Edit Question' : 'Create New Question'}</h3>
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
              </div>
              {!editingQuestion && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <select
                    value={qForm.topicId}
                    onChange={(e) => setQForm({ ...qForm, topicId: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {courseTopics
                      .filter((t) => !mappingCourse || t.courseId === mappingCourse.courseId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Statement</label>
                <textarea
                  required
                  rows={3}
                  value={qForm.statement}
                  onChange={(e) => setQForm({ ...qForm, statement: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={qForm.questionType}
                    onChange={(e) => setQForm({ ...qForm, questionType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="THEORY">Theory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={qForm.difficulty}
                    onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marks</label>
                  <input
                    type="number"
                    min={1}
                    value={qForm.marks}
                    onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {qForm.questionType === 'MCQ' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">Options (select the correct answer)</label>
                  {qForm.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctOpt"
                        checked={opt.isCorrect}
                        onChange={() =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          })
                        }
                        className="accent-emerald-600"
                      />
                      <span className="w-6 text-xs font-bold text-slate-500">{opt.label}</span>
                      <input
                        value={opt.text}
                        onChange={(e) =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)),
                          })
                        }
                        className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                        placeholder={`Option ${opt.label}`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expected Answer</label>
                  <textarea
                    rows={2}
                    value={qForm.expectedAnswer}
                    onChange={(e) => setQForm({ ...qForm, expectedAnswer: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Explanation (Optional)</label>
                <textarea
                  rows={2}
                  value={qForm.explanation}
                  onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Save Question</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---- FULL-SCREEN EXAM BUILDER VIEW ----
  if (manageAssessment && !qModalAssessment && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setManageAssessment(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to All Assessments
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {a.status === 'DRAFT' ? (
              <button
                onClick={async () => {
                  await changeStatus(a.id, 'PUBLISHED');
                  setManageAssessment({ ...a, status: 'PUBLISHED' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <PlayCircle className="w-4 h-4" /> Publish Exam Globally
              </button>
            ) : (
              <button
                onClick={async () => {
                  const next = a.status === 'PUBLISHED' || a.status === 'ACTIVE' ? 'COMPLETED' : 'PUBLISHED';
                  await changeStatus(a.id, next);
                  setManageAssessment({ ...a, status: next });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#183b6d] text-white text-xs font-semibold"
              >
                <Archive className="w-4 h-4" /> {a.status === 'COMPLETED' ? 'Re-Publish Globally' : 'Mark Completed'}
              </button>
            )}
            <button
              onClick={async () => {
                await allowReattempt(a);
                setManageAssessment({ ...a, maxAttempts: Math.max(2, (a.maxAttempts || 1) + 1) });
              }}
              className="hidden"
            >
              Allow Reattempt
            </button>
          </div>
        </div>

        {/* Exam Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{a.course?.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.assessmentType}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                a.status === 'PUBLISHED' || a.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700'
                  : a.status === 'DRAFT'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}>{a.status}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{a.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {new Date(a.startDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} →{' '}
              {new Date(a.endDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} • {a.durationMins} mins • Max {a.maxAttempts} attempt(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openAttemptsSummary(a)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
            >
              <Users className="w-4 h-4" /> Attempts ({a._count?.attempts ?? 0})
            </button>
          </div>
        </div>

        {/* Course-wise Coverage Table (Click a course to map its questions) */}
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b bg-[#f5f8fc] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0f172a]">Course-Wise Mapping & Individual Statistics</h3>
            <span className="text-xs text-slate-500">{builderCoverage.length} course(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-500 font-semibold">
                <tr>
                  <th className="px-5 py-3">Course</th>
                  <th className="px-5 py-3">Individual Progress</th>
                  <th className="px-5 py-3 text-center">Completed</th>
                  <th className="px-5 py-3 text-center">Ongoing</th>
                  <th className="px-5 py-3 text-center">Not Covered</th>
                  <th className="px-5 py-3 text-center">Reattempt</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {builderCoverage.map((c) => (
                  <tr
                    key={c.courseId}
                    onClick={() => openCourseMapping(a, c)}
                    className="hover:bg-[#ebf3fd]/40 cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-xs font-bold text-[#183b6d]">{c.code}</div>
                      <div className="font-semibold text-slate-900">{c.name}</div>
                    </td>
                    <td className="px-5 py-3.5 min-w-[180px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden flex">
                          <div className="bg-emerald-500 h-full" style={{ width: `${c.totalTopics ? (c.completedTopics / c.totalTopics) * 100 : 0}%` }} />
                          <div className="bg-[#0ea5e9] h-full" style={{ width: `${c.totalTopics ? (c.ongoingTopics / c.totalTopics) * 100 : 0}%` }} />
                        </div>
                        <span className="text-xs font-bold text-[#183b6d] w-10 text-right">{c.coveragePercentage}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">{c.completedTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-bold">{c.ongoingTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-bold">{c.notCoveredTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">{c.reattemptTopics ?? 0}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openCourseMapping(a, c);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-xs font-semibold"
                      >
                        <ListChecks className="w-3.5 h-3.5" /> Map Questions
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <p className="text-sm text-slate-600">Create MCQ, Written, or Mixed assessments with manual or automatic question selection.</p>
        <div className="flex items-center gap-2">
          <button onClick={openCoverageTracker} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#ebf3fd] hover:bg-[#dceafb] text-[#183b6d] text-sm font-semibold">
            <ListChecks className="w-4 h-4" /> Coverage Stats
          </button>
          <button data-tour="assess-create" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">
            <Plus className="w-4 h-4" /> Create Assessment
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-3">Assessment</th>
                <th className="px-4 py-3">Course / Type</th>
                <th className="px-4 py-3">Questions / Marks</th>
                <th className="px-4 py-3">Schedule</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assessments.map((a) => (
                <tr
                  key={a.id}
                  onClick={() => openExamBuilder(a)}
                  className="hover:bg-[#ebf3fd]/40 cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-xs text-slate-500">
                      {a.durationMins} mins • Max {a.maxAttempts} attempt(s) • <strong>{a._count?.attempts ?? 0}</strong> submitted
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-indigo-600">{a.course?.code}</span>
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-xs">{a.assessmentType}</span>
                  </td>
                  <td className="px-4 py-3">{a._count?.questions ?? 0} Qs / {a.totalMarks} marks</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    <div>{new Date(a.startDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</div>
                    <div>to {new Date(a.endDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      a.status === 'PUBLISHED' || a.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : a.status === 'DRAFT'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => openExamBuilder(a)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#ebf3fd] hover:bg-[#dceafb] text-[#183b6d] text-xs font-semibold"
                    >
                      Open Builder
                    </button>
                    <button
                      onClick={() => openEditAssessment(a)}
                      title="Edit Assessment"
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button data-tour="assess-delete" onClick={() => deleteAssessment(a)} title="Delete Assessment" className="p-1.5 rounded-lg hover:bg-red-50 text-red-600">
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {a.status === 'DRAFT' && (
                      <button onClick={() => changeStatus(a.id, 'PUBLISHED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium">
                        <PlayCircle className="w-3.5 h-3.5" /> Publish
                      </button>
                    )}
                    {(a.status === 'PUBLISHED' || a.status === 'ACTIVE') && (
                      <button onClick={() => changeStatus(a.id, 'COMPLETED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                        <Archive className="w-3.5 h-3.5" /> Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {createOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{editingAssessment ? 'Edit Assessment' : 'Create New Assessment'}</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Exam / Assessment Title *</label>
                  <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Mid-Semester Exam 1" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Type *</label>
                  <select value={form.assessmentType} onChange={(e) => setForm({ ...form, assessmentType: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
                    <option value="MCQ">MCQ Assessment</option>
                    <option value="WRITTEN">Written Assessment</option>
                    <option value="MIXED">Mixed (MCQ + Written)</option>
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 -mt-2">
                Courses, chapters, and topics will be mapped inside the <strong>Exam Builder</strong> after creating this exam.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Date & Time</label>
                  <input type="datetime-local" value={form.startDateTime} onChange={(e) => setForm({ ...form, startDateTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">End Date & Time</label>
                  <input type="datetime-local" value={form.endDateTime} onChange={(e) => setForm({ ...form, endDateTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Duration (mins)</label>
                  <input type="number" min={1} value={form.durationMins} onChange={(e) => setForm({ ...form, durationMins: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Total Marks</label>
                  <input type="number" min={1} value={form.totalMarks} onChange={(e) => setForm({ ...form, totalMarks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Passing Marks</label>
                  <input type="number" min={0} value={form.passingMarks} onChange={(e) => setForm({ ...form, passingMarks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Attempts</label>
                  <input type="number" min={1} value={form.maxAttempts} onChange={(e) => setForm({ ...form, maxAttempts: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>

              {/* Assessment Configuration */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-700 mb-2">Assessment Configuration</div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select value={form.settings.displayMode} onChange={(e) => setForm({ ...form, settings: { ...form.settings, displayMode: e.target.value } })} className="px-2.5 py-1.5 rounded-lg border bg-white">
                    <option value="ONE_BY_ONE">Display One by One</option>
                    <option value="ALL_AT_ONCE">Display All Together</option>
                  </select>
                  <select value={form.settings.resultReleaseMode} onChange={(e) => setForm({ ...form, settings: { ...form.settings, resultReleaseMode: e.target.value } })} className="px-2.5 py-1.5 rounded-lg border bg-white">
                    <option value="IMMEDIATE">Auto Evaluate & Release Immediately</option>
                    <option value="MANUAL">Manual Evaluate & Release</option>
                  </select>
                  {[
                    ['allowNavigation', 'Enable Question Navigation'],
                    ['allowRevisit', 'Allow Revisiting Previous'],
                    ['randomizeQuestions', 'Randomize Question Order'],
                    ['randomizeOptions', 'Randomize Answer Options'],
                    ['negativeMarkingEnabled', 'Enable Negative Marking'],
                    ['showCorrectAnswers', 'Show Correct Answers After Submit'],
                    ['allowMultipleAttempts', 'Allow Multiple Attempts'],
                    ['allowAttemptReview', 'Allow Attempt Review'],
                  ].map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-700">
                      <input
                        type="checkbox"
                        checked={(form.settings as any)[key]}
                        onChange={(e) => setForm({ ...form, settings: { ...form.settings, [key]: e.target.checked } })}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">{editingAssessment ? 'Save Changes' : 'Create Assessment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Course -> Chapter -> Topic Coverage Tracker Modal */}
      {coverageOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-xl max-h-[88vh] flex flex-col space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">Assessment Coverage Tracker</h2>
                <p className="text-xs text-slate-500">Shows which Chapters & Topics are Completed, Ongoing, or Not Covered in assessments.</p>
              </div>
              <button onClick={() => setCoverageOpen(false)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-4">
              {coverageData.map((c) => (
                <div key={c.courseId} className="border rounded-2xl overflow-hidden">
                  <div className="bg-[#f5f8fc] px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm text-[#183b6d]">{c.code} — {c.name}</div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Completed: {c.completedTopics}</span>
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">Ongoing: {c.ongoingTopics}</span>
                      <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700">Not Covered: {c.notCoveredTopics}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">Reattempt: {c.reattemptTopics ?? 0}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d]">Coverage: {c.coveragePercentage}%</span>
                    </div>
                  </div>
                  <div className="divide-y">
                    {c.chapters.map((ch: any) => (
                      <div key={ch.chapterId} className="p-3.5 space-y-2">
                        <div className="text-xs font-bold text-slate-700">Ch {ch.chapterNumber}: {ch.title}</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {ch.topics.map((t: any) => (
                            <div key={t.topicId} className="flex items-center justify-between px-3 py-2 rounded-xl border bg-white text-xs">
                              <div>
                                <div className="font-semibold text-slate-800">{t.name}</div>
                                <div className="text-[11px] text-slate-400">
                                  {t.totalQuestions} Qs • {t.assessmentsCount} assessment(s)
                                  {t.reattemptAllowed && <span className="ml-1.5 text-amber-600 font-semibold">• Reattempt</span>}
                                </div>
                              </div>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                t.coverageStatus === 'COMPLETED'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : t.coverageStatus === 'ONGOING'
                                  ? 'bg-sky-50 text-sky-700'
                                  : 'bg-red-50 text-red-700'
                              }`}>
                                {t.coverageStatus === 'NOT_COVERED' ? 'NOT COVERED' : t.coverageStatus}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Assessment Manage Window (opened on row click) */}
      {manageAssessment && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">{manageAssessment.title}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {manageAssessment.course?.code} • {manageAssessment.assessmentType} • {manageAssessment.durationMins} mins • Max {manageAssessment.maxAttempts} attempt(s)
                </p>
              </div>
              <button onClick={() => setManageAssessment(null)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                onClick={() => {
                  const target = manageAssessment;
                  setManageAssessment(null);
                  openQuestionSelector(target);
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-[#ebf3fd] hover:bg-[#dceafb] text-[#183b6d] text-sm font-semibold"
              >
                <span className="inline-flex items-center gap-2.5"><ListChecks className="w-4 h-4" /> Questions (Manual / Auto)</span>
                <span className="text-xs">{manageAssessment._count?.questions ?? 0} Qs</span>
              </button>

              <button
                onClick={() => {
                  const target = manageAssessment;
                  setManageAssessment(null);
                  openAttemptsSummary(target);
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-sm font-semibold"
              >
                <span className="inline-flex items-center gap-2.5"><Users className="w-4 h-4" /> Student-Wise Attempts</span>
                <span className="text-xs">{manageAssessment._count?.attempts ?? 0} submitted</span>
              </button>

              <button
                onClick={async () => {
                  const target = manageAssessment;
                  setManageAssessment(null);
                  await allowReattempt(target);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-sm font-semibold"
              >
                <RotateCcw className="w-4 h-4" /> Allow Reattempt (+1 Attempt)
              </button>

              <button
                onClick={async () => {
                  const target = manageAssessment;
                  setManageAssessment(null);
                  await toggleActiveStatus(target);
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-sm font-semibold"
              >
                <span className="inline-flex items-center gap-2.5"><Power className="w-4 h-4" /> Toggle Active / Inactive</span>
                <span className="text-xs">{manageAssessment.status}</span>
              </button>

              <button
                onClick={() => {
                  const target = manageAssessment;
                  setManageAssessment(null);
                  openEditAssessment(target);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold"
              >
                <Edit2 className="w-4 h-4" /> Edit Assessment Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student-Wise Attempts Modal */}
      {attemptsModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">Student-Wise Attempts — {attemptsModal.assessment.title}</h2>
                <p className="text-xs text-slate-500">
                  Total Attempts: <strong>{attemptsModal.totalAttempts}</strong> • Unique Students: <strong>{attemptsModal.uniqueStudents}</strong>
                </p>
              </div>
              <button onClick={() => setAttemptsModal(null)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#f5f8fc] border-b text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5 text-center">Attempts Used</th>
                    <th className="px-3 py-2.5">Latest Status</th>
                    <th className="px-3 py-2.5">Latest Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {attemptsModal.students.length === 0 ? (
                    <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">No students have attempted this exam yet.</td></tr>
                  ) : (
                    attemptsModal.students.map((s: any) => (
                      <tr key={s.student.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">{s.student.name}</div>
                          <div className="text-[11px] text-slate-400">{s.student.rollNumber || s.student.email}</div>
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-[#183b6d]">
                          {s.attemptCount} / {attemptsModal.assessment.maxAttempts}
                        </td>
                        <td className="px-3 py-2.5">{s.latestStatus}</td>
                        <td className="px-3 py-2.5 font-semibold text-emerald-700">{s.latestScore}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Question Selection Modal */}
      {qModalAssessment && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Select Questions — {qModalAssessment.title}</h2>
              <div className="flex gap-2">
                <button onClick={() => setSelectionMode('MANUAL')} className={`px-3 py-1.5 rounded-xl text-xs font-medium ${(selectionMode as string) === 'MANUAL' ? 'bg-indigo-600 text-white' : 'bg-slate-100'}`}>
                  Manual Selection
                </button>
                <button onClick={() => setSelectionMode('AUTOMATIC')} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium ${(selectionMode as string) === 'AUTOMATIC' ? 'bg-indigo-600 text-white' : 'bg-slate-100'}`}>
                  <Shuffle className="w-3.5 h-3.5" /> Automatic Distribution
                </button>
              </div>
            </div>

            {(selectionMode as string) === 'MANUAL' ? (
              (() => {
                const uniqueMarks = Array.from(new Set(bankQuestions.map((q) => Number(q.marks)))).sort((a, b) => a - b);
                const visibleTopics = mCourseId ? courseTopics.filter((t) => t.courseId === mCourseId) : courseTopics;
                const filtered = bankQuestions.filter((q) => {
                  if (mCourseId && q.courseId !== mCourseId) return false;
                  if (mTopicId && q.topicId !== mTopicId) return false;
                  if (mDifficulty && q.difficulty !== mDifficulty) return false;
                  if (mType && q.questionType !== mType) return false;
                  if (mMarks && Number(q.marks) !== Number(mMarks)) return false;
                  if (mSearch && !q.statement.toLowerCase().includes(mSearch.toLowerCase())) return false;
                  return true;
                });
                const selectedMarks = bankQuestions
                  .filter((q) => selectedQIds.includes(q.id))
                  .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
                // ---- FULL-SCREEN COURSE QUESTION MAPPING & EDIT PAGE ----
  if (manageAssessment && mappingCourse && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    const uniqueMarks = Array.from(new Set(bankQuestions.map((q) => Number(q.marks)))).sort((x, y) => x - y);
    const visibleTopics = mCourseId ? courseTopics.filter((t) => t.courseId === mCourseId) : courseTopics;
    const filtered = bankQuestions.filter((q) => {
      if (mCourseId && q.courseId !== mCourseId) return false;
      if (mTopicId && q.topicId !== mTopicId) return false;
      if (mDifficulty && q.difficulty !== mDifficulty) return false;
      if (mType && q.questionType !== mType) return false;
      if (mMarks && Number(q.marks) !== Number(mMarks)) return false;
      if (mSearch && !q.statement.toLowerCase().includes(mSearch.toLowerCase())) return false;
      return true;
    });
    const selectedMarks = bankQuestions
      .filter((q) => selectedQIds.includes(q.id))
      .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
    const totalRulesQ = distributions.reduce((s, d) => s + (Number(d.questionCount) || 0), 0);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setMappingCourse(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to {a.title}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectionMode('MANUAL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'MANUAL' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Manual Selection & Edit
            </button>
            <button
              onClick={() => setSelectionMode('AUTOMATIC')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'AUTOMATIC' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              <Shuffle className="w-3.5 h-3.5" /> Automatic Distribution
            </button>
          </div>
        </div>

        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{mappingCourse.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.title}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{mappingCourse.name} — Map & Edit Questions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select questions to include in this exam, or click <strong>Edit</strong> on any question to update its statement, options, marks, or difficulty.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                const firstTopic = courseTopics.find((t) => t.courseId === mappingCourse.courseId) || courseTopics[0];
                setQForm({
                  questionType: 'MCQ',
                  statement: '',
                  difficulty: 'MEDIUM',
                  marks: 1,
                  explanation: '',
                  expectedAnswer: '',
                  evalGuidelines: '',
                  isActive: true,
                  topicId: firstTopic?.id || 0,
                  options: [
                    { label: 'A', text: '', isCorrect: true },
                    { label: 'B', text: '', isCorrect: false },
                    { label: 'C', text: '', isCorrect: false },
                    { label: 'D', text: '', isCorrect: false },
                  ],
                });
                setQEditOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Question
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-[#ebf3fd] text-[#183b6d] font-bold">
              Selected: {selectedQIds.length} Qs
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold">
              Total: {selectedMarks} Marks
            </span>
          </div>
        </div>

        {(selectionMode as string) === 'MANUAL' ? (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <div className="relative col-span-2 sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  value={mSearch}
                  onChange={(e) => setMSearch(e.target.value)}
                  placeholder="Search questions..."
                  className="w-full pl-8 pr-2 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                />
              </div>
              <select
                value={mCourseId}
                onChange={(e) => { setMCourseId(Number(e.target.value)); setMTopicId(0); }}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Courses</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <select
                value={mTopicId}
                onChange={(e) => setMTopicId(Number(e.target.value))}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Topics</option>
                {visibleTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select
                value={mDifficulty}
                onChange={(e) => setMDifficulty(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Difficulty</option>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Types</option>
                <option value="MCQ">MCQ</option>
                <option value="THEORY">Theory</option>
              </select>
              <select
                value={mMarks}
                onChange={(e) => setMMarks(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:col-span-1"
              >
                <option value="">All Marks</option>
                {uniqueMarks.map((m) => (
                  <option key={m} value={m}>{m} Mark(s)</option>
                ))}
              </select>
            </div>

            {/* Quick Select / Clear Toolbar */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Showing <strong>{filtered.length}</strong> of {bankQuestions.length} questions</span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const ids = new Set(selectedQIds);
                    filtered.forEach((q) => ids.add(q.id));
                    setSelectedQIds(Array.from(ids));
                  }}
                  className="text-[#183b6d] font-semibold hover:underline"
                >
                  Select All Filtered
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const filteredIds = new Set(filtered.map((q) => q.id));
                    setSelectedQIds((prev) => prev.filter((id) => !filteredIds.has(id)));
                  }}
                  className="text-red-500 font-semibold hover:underline"
                >
                  Clear Filtered
                </button>
              </div>
            </div>

            {/* Question List */}
            <div className="border rounded-2xl divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No questions match the selected filters.</div>
              ) : (
                filtered.map((q) => (
                  <div key={q.id} className="flex items-start gap-3 p-3.5 hover:bg-[#ebf3fd]/30 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedQIds.includes(q.id)}
                      onChange={(e) =>
                        setSelectedQIds((prev) => (e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
                      }
                      className="mt-1 accent-[#183b6d] cursor-pointer"
                    />
                    <div
                      className="flex-1 cursor-pointer"
                      onClick={() =>
                        setSelectedQIds((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                        )
                      }
                    >
                      <div className="font-medium text-slate-800">{q.statement}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">{q.questionType}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{q.difficulty}</span>
                        <span className="font-semibold text-[#183b6d]">{q.marks} mark(s)</span>
                        {q.topic?.name && <span>• {q.topic.name}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-[#ebf3fd] text-slate-700 hover:text-[#183b6d] text-xs font-semibold shrink-0"
                      title="Edit Question"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Selected: <strong className="text-[#183b6d]">{selectedQIds.length}</strong> questions • Total:{' '}
                <strong className="text-emerald-700">{selectedMarks} marks</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button
                  onClick={() => saveManualSelection(a.id)}
                  className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold"
                >
                  Save Mapped Questions
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            <div className="space-y-2">
              {distributions.map((d, idx) => {
                const available = bankQuestions.filter((q) => {
                  if (d.topicId && q.topicId !== Number(d.topicId)) return false;
                  if (d.difficulty !== 'ANY' && q.difficulty !== d.difficulty) return false;
                  if (d.questionType !== 'ANY' && q.questionType !== d.questionType) return false;
                  return true;
                }).length;
                const short = available < Number(d.questionCount);
                return (
                  <div key={idx} className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border ${short ? 'bg-red-50/50 border-red-200' : 'bg-[#f5f8fc] border-slate-200'}`}>
                    <select value={d.topicId} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, topicId: Number(e.target.value) } : x)))} className="col-span-4 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      {courseTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <select value={d.difficulty} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, difficulty: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </select>
                    <select value={d.questionType} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionType: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="MCQ">MCQ</option>
                      <option value="THEORY">Theory</option>
                    </select>
                    <input type="number" min={1} value={d.questionCount} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionCount: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white" />
                    <div className={`col-span-1 text-center text-xs font-bold ${short ? 'text-red-600' : 'text-emerald-700'}`}>{available}</div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => setDistributions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Remove Rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => courseTopics[0] && setDistributions((prev) => [...prev, { topicId: courseTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 1 }])}
                className="text-xs font-semibold text-[#183b6d] hover:underline"
              >
                + Add Topic Rule
              </button>
            </div>
            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Rules: <strong>{distributions.length}</strong> • Total Questions to Pick:{' '}
                <strong className="text-[#183b6d]">{totalRulesQ}</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button onClick={() => saveAutomaticSelection(a.id)} className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Auto-Select & Save</button>
              </div>
            </div>
          </div>
        )}

        {/* Create / Edit Question Modal */}
        {qEditOpen && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveQuestion} className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#0f172a]">{editingQuestion ? 'Edit Question' : 'Create New Question'}</h3>
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
              </div>
              {!editingQuestion && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <select
                    value={qForm.topicId}
                    onChange={(e) => setQForm({ ...qForm, topicId: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {courseTopics
                      .filter((t) => !mappingCourse || t.courseId === mappingCourse.courseId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Statement</label>
                <textarea
                  required
                  rows={3}
                  value={qForm.statement}
                  onChange={(e) => setQForm({ ...qForm, statement: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={qForm.questionType}
                    onChange={(e) => setQForm({ ...qForm, questionType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="THEORY">Theory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={qForm.difficulty}
                    onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marks</label>
                  <input
                    type="number"
                    min={1}
                    value={qForm.marks}
                    onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {qForm.questionType === 'MCQ' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">Options (select the correct answer)</label>
                  {qForm.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctOpt"
                        checked={opt.isCorrect}
                        onChange={() =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          })
                        }
                        className="accent-emerald-600"
                      />
                      <span className="w-6 text-xs font-bold text-slate-500">{opt.label}</span>
                      <input
                        value={opt.text}
                        onChange={(e) =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)),
                          })
                        }
                        className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                        placeholder={`Option ${opt.label}`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expected Answer</label>
                  <textarea
                    rows={2}
                    value={qForm.expectedAnswer}
                    onChange={(e) => setQForm({ ...qForm, expectedAnswer: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Explanation (Optional)</label>
                <textarea
                  rows={2}
                  value={qForm.explanation}
                  onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Save Question</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---- FULL-SCREEN EXAM BUILDER VIEW ----
  if (manageAssessment && !qModalAssessment && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setManageAssessment(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to All Assessments
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {a.status === 'DRAFT' ? (
              <button
                onClick={async () => {
                  await changeStatus(a.id, 'PUBLISHED');
                  setManageAssessment({ ...a, status: 'PUBLISHED' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <PlayCircle className="w-4 h-4" /> Publish Exam Globally
              </button>
            ) : (
              <button
                onClick={async () => {
                  const next = a.status === 'PUBLISHED' || a.status === 'ACTIVE' ? 'COMPLETED' : 'PUBLISHED';
                  await changeStatus(a.id, next);
                  setManageAssessment({ ...a, status: next });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#183b6d] text-white text-xs font-semibold"
              >
                <Archive className="w-4 h-4" /> {a.status === 'COMPLETED' ? 'Re-Publish Globally' : 'Mark Completed'}
              </button>
            )}
            <button
              onClick={async () => {
                await allowReattempt(a);
                setManageAssessment({ ...a, maxAttempts: Math.max(2, (a.maxAttempts || 1) + 1) });
              }}
              className="hidden"
            >
              Allow Reattempt
            </button>
          </div>
        </div>

        {/* Exam Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{a.course?.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.assessmentType}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                a.status === 'PUBLISHED' || a.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700'
                  : a.status === 'DRAFT'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}>{a.status}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{a.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {new Date(a.startDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} →{' '}
              {new Date(a.endDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} • {a.durationMins} mins • Max {a.maxAttempts} attempt(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openAttemptsSummary(a)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
            >
              <Users className="w-4 h-4" /> Attempts ({a._count?.attempts ?? 0})
            </button>
          </div>
        </div>

        {/* Course-wise Coverage Table (Click a course to map its questions) */}
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b bg-[#f5f8fc] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0f172a]">Course-Wise Mapping & Individual Statistics</h3>
            <span className="text-xs text-slate-500">{builderCoverage.length} course(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-500 font-semibold">
                <tr>
                  <th className="px-5 py-3">Course</th>
                  <th className="px-5 py-3">Individual Progress</th>
                  <th className="px-5 py-3 text-center">Completed</th>
                  <th className="px-5 py-3 text-center">Ongoing</th>
                  <th className="px-5 py-3 text-center">Not Covered</th>
                  <th className="px-5 py-3 text-center">Reattempt</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {builderCoverage.map((c) => (
                  <tr
                    key={c.courseId}
                    onClick={() => openCourseMapping(a, c)}
                    className="hover:bg-[#ebf3fd]/40 cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-xs font-bold text-[#183b6d]">{c.code}</div>
                      <div className="font-semibold text-slate-900">{c.name}</div>
                    </td>
                    <td className="px-5 py-3.5 min-w-[180px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden flex">
                          <div className="bg-emerald-500 h-full" style={{ width: `${c.totalTopics ? (c.completedTopics / c.totalTopics) * 100 : 0}%` }} />
                          <div className="bg-[#0ea5e9] h-full" style={{ width: `${c.totalTopics ? (c.ongoingTopics / c.totalTopics) * 100 : 0}%` }} />
                        </div>
                        <span className="text-xs font-bold text-[#183b6d] w-10 text-right">{c.coveragePercentage}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">{c.completedTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-bold">{c.ongoingTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-bold">{c.notCoveredTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">{c.reattemptTopics ?? 0}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openCourseMapping(a, c);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-xs font-semibold"
                      >
                        <ListChecks className="w-3.5 h-3.5" /> Map Questions
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
                  <>
                    {/* Manual Filter Bar (All Courses / Chapters / Topics / Difficulty / Type / Marks) */}
                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 mb-3 bg-[#f5f8fc] p-3 rounded-xl border border-slate-200">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          value={mSearch}
                          onChange={(e) => setMSearch(e.target.value)}
                          placeholder="Search..."
                          className="w-full pl-8 pr-2 py-1.5 rounded-lg border bg-white text-xs"
                        />
                      </div>
                      <select value={mCourseId} onChange={(e) => { setMCourseId(Number(e.target.value)); setMTopicId(0); }} className="px-2.5 py-1.5 rounded-lg border bg-white text-xs">
                        <option value={0}>All Courses</option>
                        {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                      </select>
                      <select value={mTopicId} onChange={(e) => setMTopicId(Number(e.target.value))} className="px-2.5 py-1.5 rounded-lg border bg-white text-xs">
                        <option value={0}>All Topics</option>
                        {visibleTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </select>
                      <select value={mDifficulty} onChange={(e) => setMDifficulty(e.target.value)} className="px-2.5 py-1.5 rounded-lg border bg-white text-xs">
                        <option value="">All Difficulty</option>
                        <option value="EASY">Easy</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HARD">Hard</option>
                      </select>
                      <select value={mType} onChange={(e) => setMType(e.target.value)} className="px-2.5 py-1.5 rounded-lg border bg-white text-xs">
                        <option value="">All Types</option>
                        <option value="MCQ">MCQ</option>
                        <option value="THEORY">Theory</option>
                      </select>
                      <select value={mMarks} onChange={(e) => setMMarks(e.target.value)} className="px-2.5 py-1.5 rounded-lg border bg-white text-xs">
                        <option value="">All Marks</option>
                        {uniqueMarks.map((m) => (
                          <option key={m} value={m}>{m} Mark(s)</option>
                        ))}
                      </select>
                    </div>

                    {/* Quick Select / Clear Toolbar */}
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="text-slate-500">Showing <strong>{filtered.length}</strong> of {bankQuestions.length} questions</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const ids = new Set(selectedQIds);
                            filtered.forEach((q) => ids.add(q.id));
                            setSelectedQIds(Array.from(ids));
                          }}
                          className="text-[#183b6d] font-semibold hover:underline"
                        >
                          Select All Filtered
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const filteredIds = new Set(filtered.map((q) => q.id));
                            setSelectedQIds((prev) => prev.filter((id) => !filteredIds.has(id)));
                          }}
                          className="text-red-500 font-semibold hover:underline"
                        >
                          Clear Filtered
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto border rounded-xl divide-y">
                      {filtered.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400">No questions match the selected filters.</div>
                      ) : (
                        filtered.map((q) => (
                          <label key={q.id} className="flex items-start gap-3 p-3 hover:bg-[#ebf3fd]/30 cursor-pointer text-sm">
                            <input
                              type="checkbox"
                              checked={selectedQIds.includes(q.id)}
                              onChange={(e) =>
                                setSelectedQIds((prev) => (e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
                              }
                              className="mt-1 accent-[#183b6d]"
                            />
                            <div className="flex-1">
                              <div className="font-medium text-slate-800">{q.statement}</div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">{q.questionType}</span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{q.difficulty}</span>
                                <span className="font-semibold text-[#183b6d]">{q.marks} mark(s)</span>
                                <span>• {q.topic?.name}</span>
                              </div>
                            </div>
                          </label>
                        ))
                      )}
                    </div>
                    <div className="flex flex-wrap justify-between items-center gap-2 pt-4">
                      <span className="text-sm font-medium text-slate-700">
                        Selected: <strong className="text-[#183b6d]">{selectedQIds.length}</strong> questions • Total:{' '}
                        <strong className="text-emerald-700">{selectedMarks} marks</strong>
                      </span>
                      <div className="flex gap-2">
                        <button onClick={() => setQModalAssessment(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                        <button onClick={() => saveManualSelection()} className="px-4 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">Save Questions</button>
                      </div>
                    </div>
                  </>
                );
              })()
            ) : (
              (() => {
                const totalRulesQ = distributions.reduce((s, d) => s + (Number(d.questionCount) || 0), 0);
                // ---- FULL-SCREEN COURSE QUESTION MAPPING & EDIT PAGE ----
  if (manageAssessment && mappingCourse && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    const uniqueMarks = Array.from(new Set(bankQuestions.map((q) => Number(q.marks)))).sort((x, y) => x - y);
    const visibleTopics = mCourseId ? courseTopics.filter((t) => t.courseId === mCourseId) : courseTopics;
    const filtered = bankQuestions.filter((q) => {
      if (mCourseId && q.courseId !== mCourseId) return false;
      if (mTopicId && q.topicId !== mTopicId) return false;
      if (mDifficulty && q.difficulty !== mDifficulty) return false;
      if (mType && q.questionType !== mType) return false;
      if (mMarks && Number(q.marks) !== Number(mMarks)) return false;
      if (mSearch && !q.statement.toLowerCase().includes(mSearch.toLowerCase())) return false;
      return true;
    });
    const selectedMarks = bankQuestions
      .filter((q) => selectedQIds.includes(q.id))
      .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
    const totalRulesQ = distributions.reduce((s, d) => s + (Number(d.questionCount) || 0), 0);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setMappingCourse(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to {a.title}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectionMode('MANUAL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'MANUAL' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Manual Selection & Edit
            </button>
            <button
              onClick={() => setSelectionMode('AUTOMATIC')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'AUTOMATIC' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              <Shuffle className="w-3.5 h-3.5" /> Automatic Distribution
            </button>
          </div>
        </div>

        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{mappingCourse.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.title}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{mappingCourse.name} — Map & Edit Questions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select questions to include in this exam, or click <strong>Edit</strong> on any question to update its statement, options, marks, or difficulty.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                const firstTopic = courseTopics.find((t) => t.courseId === mappingCourse.courseId) || courseTopics[0];
                setQForm({
                  questionType: 'MCQ',
                  statement: '',
                  difficulty: 'MEDIUM',
                  marks: 1,
                  explanation: '',
                  expectedAnswer: '',
                  evalGuidelines: '',
                  isActive: true,
                  topicId: firstTopic?.id || 0,
                  options: [
                    { label: 'A', text: '', isCorrect: true },
                    { label: 'B', text: '', isCorrect: false },
                    { label: 'C', text: '', isCorrect: false },
                    { label: 'D', text: '', isCorrect: false },
                  ],
                });
                setQEditOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Question
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-[#ebf3fd] text-[#183b6d] font-bold">
              Selected: {selectedQIds.length} Qs
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold">
              Total: {selectedMarks} Marks
            </span>
          </div>
        </div>

        {(selectionMode as string) === 'MANUAL' ? (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <div className="relative col-span-2 sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  value={mSearch}
                  onChange={(e) => setMSearch(e.target.value)}
                  placeholder="Search questions..."
                  className="w-full pl-8 pr-2 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                />
              </div>
              <select
                value={mCourseId}
                onChange={(e) => { setMCourseId(Number(e.target.value)); setMTopicId(0); }}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Courses</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <select
                value={mTopicId}
                onChange={(e) => setMTopicId(Number(e.target.value))}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Topics</option>
                {visibleTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select
                value={mDifficulty}
                onChange={(e) => setMDifficulty(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Difficulty</option>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Types</option>
                <option value="MCQ">MCQ</option>
                <option value="THEORY">Theory</option>
              </select>
              <select
                value={mMarks}
                onChange={(e) => setMMarks(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:col-span-1"
              >
                <option value="">All Marks</option>
                {uniqueMarks.map((m) => (
                  <option key={m} value={m}>{m} Mark(s)</option>
                ))}
              </select>
            </div>

            {/* Quick Select / Clear Toolbar */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Showing <strong>{filtered.length}</strong> of {bankQuestions.length} questions</span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const ids = new Set(selectedQIds);
                    filtered.forEach((q) => ids.add(q.id));
                    setSelectedQIds(Array.from(ids));
                  }}
                  className="text-[#183b6d] font-semibold hover:underline"
                >
                  Select All Filtered
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const filteredIds = new Set(filtered.map((q) => q.id));
                    setSelectedQIds((prev) => prev.filter((id) => !filteredIds.has(id)));
                  }}
                  className="text-red-500 font-semibold hover:underline"
                >
                  Clear Filtered
                </button>
              </div>
            </div>

            {/* Question List */}
            <div className="border rounded-2xl divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No questions match the selected filters.</div>
              ) : (
                filtered.map((q) => (
                  <div key={q.id} className="flex items-start gap-3 p-3.5 hover:bg-[#ebf3fd]/30 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedQIds.includes(q.id)}
                      onChange={(e) =>
                        setSelectedQIds((prev) => (e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
                      }
                      className="mt-1 accent-[#183b6d] cursor-pointer"
                    />
                    <div
                      className="flex-1 cursor-pointer"
                      onClick={() =>
                        setSelectedQIds((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                        )
                      }
                    >
                      <div className="font-medium text-slate-800">{q.statement}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">{q.questionType}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{q.difficulty}</span>
                        <span className="font-semibold text-[#183b6d]">{q.marks} mark(s)</span>
                        {q.topic?.name && <span>• {q.topic.name}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-[#ebf3fd] text-slate-700 hover:text-[#183b6d] text-xs font-semibold shrink-0"
                      title="Edit Question"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Selected: <strong className="text-[#183b6d]">{selectedQIds.length}</strong> questions • Total:{' '}
                <strong className="text-emerald-700">{selectedMarks} marks</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button
                  onClick={() => saveManualSelection(a.id)}
                  className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold"
                >
                  Save Mapped Questions
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            <div className="space-y-2">
              {distributions.map((d, idx) => {
                const available = bankQuestions.filter((q) => {
                  if (d.topicId && q.topicId !== Number(d.topicId)) return false;
                  if (d.difficulty !== 'ANY' && q.difficulty !== d.difficulty) return false;
                  if (d.questionType !== 'ANY' && q.questionType !== d.questionType) return false;
                  return true;
                }).length;
                const short = available < Number(d.questionCount);
                return (
                  <div key={idx} className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border ${short ? 'bg-red-50/50 border-red-200' : 'bg-[#f5f8fc] border-slate-200'}`}>
                    <select value={d.topicId} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, topicId: Number(e.target.value) } : x)))} className="col-span-4 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      {courseTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <select value={d.difficulty} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, difficulty: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </select>
                    <select value={d.questionType} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionType: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="MCQ">MCQ</option>
                      <option value="THEORY">Theory</option>
                    </select>
                    <input type="number" min={1} value={d.questionCount} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionCount: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white" />
                    <div className={`col-span-1 text-center text-xs font-bold ${short ? 'text-red-600' : 'text-emerald-700'}`}>{available}</div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => setDistributions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Remove Rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => courseTopics[0] && setDistributions((prev) => [...prev, { topicId: courseTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 1 }])}
                className="text-xs font-semibold text-[#183b6d] hover:underline"
              >
                + Add Topic Rule
              </button>
            </div>
            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Rules: <strong>{distributions.length}</strong> • Total Questions to Pick:{' '}
                <strong className="text-[#183b6d]">{totalRulesQ}</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button onClick={() => saveAutomaticSelection(a.id)} className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Auto-Select & Save</button>
              </div>
            </div>
          </div>
        )}

        {/* Create / Edit Question Modal */}
        {qEditOpen && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveQuestion} className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#0f172a]">{editingQuestion ? 'Edit Question' : 'Create New Question'}</h3>
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
              </div>
              {!editingQuestion && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <select
                    value={qForm.topicId}
                    onChange={(e) => setQForm({ ...qForm, topicId: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {courseTopics
                      .filter((t) => !mappingCourse || t.courseId === mappingCourse.courseId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Statement</label>
                <textarea
                  required
                  rows={3}
                  value={qForm.statement}
                  onChange={(e) => setQForm({ ...qForm, statement: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={qForm.questionType}
                    onChange={(e) => setQForm({ ...qForm, questionType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="THEORY">Theory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={qForm.difficulty}
                    onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marks</label>
                  <input
                    type="number"
                    min={1}
                    value={qForm.marks}
                    onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {qForm.questionType === 'MCQ' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">Options (select the correct answer)</label>
                  {qForm.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctOpt"
                        checked={opt.isCorrect}
                        onChange={() =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          })
                        }
                        className="accent-emerald-600"
                      />
                      <span className="w-6 text-xs font-bold text-slate-500">{opt.label}</span>
                      <input
                        value={opt.text}
                        onChange={(e) =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)),
                          })
                        }
                        className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                        placeholder={`Option ${opt.label}`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expected Answer</label>
                  <textarea
                    rows={2}
                    value={qForm.expectedAnswer}
                    onChange={(e) => setQForm({ ...qForm, expectedAnswer: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Explanation (Optional)</label>
                <textarea
                  rows={2}
                  value={qForm.explanation}
                  onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Save Question</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---- FULL-SCREEN EXAM BUILDER VIEW ----
  if (manageAssessment && !qModalAssessment && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setManageAssessment(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to All Assessments
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {a.status === 'DRAFT' ? (
              <button
                onClick={async () => {
                  await changeStatus(a.id, 'PUBLISHED');
                  setManageAssessment({ ...a, status: 'PUBLISHED' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <PlayCircle className="w-4 h-4" /> Publish Exam Globally
              </button>
            ) : (
              <button
                onClick={async () => {
                  const next = a.status === 'PUBLISHED' || a.status === 'ACTIVE' ? 'COMPLETED' : 'PUBLISHED';
                  await changeStatus(a.id, next);
                  setManageAssessment({ ...a, status: next });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#183b6d] text-white text-xs font-semibold"
              >
                <Archive className="w-4 h-4" /> {a.status === 'COMPLETED' ? 'Re-Publish Globally' : 'Mark Completed'}
              </button>
            )}
            <button
              onClick={async () => {
                await allowReattempt(a);
                setManageAssessment({ ...a, maxAttempts: Math.max(2, (a.maxAttempts || 1) + 1) });
              }}
              className="hidden"
            >
              Allow Reattempt
            </button>
          </div>
        </div>

        {/* Exam Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{a.course?.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.assessmentType}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                a.status === 'PUBLISHED' || a.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700'
                  : a.status === 'DRAFT'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}>{a.status}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{a.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {new Date(a.startDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} →{' '}
              {new Date(a.endDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} • {a.durationMins} mins • Max {a.maxAttempts} attempt(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openAttemptsSummary(a)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
            >
              <Users className="w-4 h-4" /> Attempts ({a._count?.attempts ?? 0})
            </button>
          </div>
        </div>

        {/* Course-wise Coverage Table (Click a course to map its questions) */}
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b bg-[#f5f8fc] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0f172a]">Course-Wise Mapping & Individual Statistics</h3>
            <span className="text-xs text-slate-500">{builderCoverage.length} course(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-500 font-semibold">
                <tr>
                  <th className="px-5 py-3">Course</th>
                  <th className="px-5 py-3">Individual Progress</th>
                  <th className="px-5 py-3 text-center">Completed</th>
                  <th className="px-5 py-3 text-center">Ongoing</th>
                  <th className="px-5 py-3 text-center">Not Covered</th>
                  <th className="px-5 py-3 text-center">Reattempt</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {builderCoverage.map((c) => (
                  <tr
                    key={c.courseId}
                    onClick={() => openCourseMapping(a, c)}
                    className="hover:bg-[#ebf3fd]/40 cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-xs font-bold text-[#183b6d]">{c.code}</div>
                      <div className="font-semibold text-slate-900">{c.name}</div>
                    </td>
                    <td className="px-5 py-3.5 min-w-[180px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden flex">
                          <div className="bg-emerald-500 h-full" style={{ width: `${c.totalTopics ? (c.completedTopics / c.totalTopics) * 100 : 0}%` }} />
                          <div className="bg-[#0ea5e9] h-full" style={{ width: `${c.totalTopics ? (c.ongoingTopics / c.totalTopics) * 100 : 0}%` }} />
                        </div>
                        <span className="text-xs font-bold text-[#183b6d] w-10 text-right">{c.coveragePercentage}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">{c.completedTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-bold">{c.ongoingTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-bold">{c.notCoveredTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">{c.reattemptTopics ?? 0}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openCourseMapping(a, c);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-xs font-semibold"
                      >
                        <ListChecks className="w-3.5 h-3.5" /> Map Questions
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
                  <>
                    <div className="grid grid-cols-12 gap-2 px-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      <div className="col-span-4">Chapter / Topic</div>
                      <div className="col-span-2">Difficulty</div>
                      <div className="col-span-2">Type</div>
                      <div className="col-span-2">Qty Needed</div>
                      <div className="col-span-1 text-center">Avail</div>
                      <div className="col-span-1 text-right">Del</div>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-2">
                      {distributions.map((d, idx) => {
                        const available = bankQuestions.filter((q) => {
                          if (q.topicId !== d.topicId) return false;
                          if (d.difficulty !== 'ANY' && q.difficulty !== d.difficulty) return false;
                          if (d.questionType !== 'ANY' && q.questionType !== d.questionType) return false;
                          return true;
                        }).length;
                        const short = d.questionCount > available;
                        // ---- FULL-SCREEN COURSE QUESTION MAPPING & EDIT PAGE ----
  if (manageAssessment && mappingCourse && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    const uniqueMarks = Array.from(new Set(bankQuestions.map((q) => Number(q.marks)))).sort((x, y) => x - y);
    const visibleTopics = mCourseId ? courseTopics.filter((t) => t.courseId === mCourseId) : courseTopics;
    const filtered = bankQuestions.filter((q) => {
      if (mCourseId && q.courseId !== mCourseId) return false;
      if (mTopicId && q.topicId !== mTopicId) return false;
      if (mDifficulty && q.difficulty !== mDifficulty) return false;
      if (mType && q.questionType !== mType) return false;
      if (mMarks && Number(q.marks) !== Number(mMarks)) return false;
      if (mSearch && !q.statement.toLowerCase().includes(mSearch.toLowerCase())) return false;
      return true;
    });
    const selectedMarks = bankQuestions
      .filter((q) => selectedQIds.includes(q.id))
      .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
    const totalRulesQ = distributions.reduce((s, d) => s + (Number(d.questionCount) || 0), 0);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setMappingCourse(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to {a.title}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectionMode('MANUAL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'MANUAL' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Manual Selection & Edit
            </button>
            <button
              onClick={() => setSelectionMode('AUTOMATIC')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${(selectionMode as string) === 'AUTOMATIC' ? 'bg-[#183b6d] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              <Shuffle className="w-3.5 h-3.5" /> Automatic Distribution
            </button>
          </div>
        </div>

        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{mappingCourse.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.title}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{mappingCourse.name} — Map & Edit Questions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select questions to include in this exam, or click <strong>Edit</strong> on any question to update its statement, options, marks, or difficulty.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                const firstTopic = courseTopics.find((t) => t.courseId === mappingCourse.courseId) || courseTopics[0];
                setQForm({
                  questionType: 'MCQ',
                  statement: '',
                  difficulty: 'MEDIUM',
                  marks: 1,
                  explanation: '',
                  expectedAnswer: '',
                  evalGuidelines: '',
                  isActive: true,
                  topicId: firstTopic?.id || 0,
                  options: [
                    { label: 'A', text: '', isCorrect: true },
                    { label: 'B', text: '', isCorrect: false },
                    { label: 'C', text: '', isCorrect: false },
                    { label: 'D', text: '', isCorrect: false },
                  ],
                });
                setQEditOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Question
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-[#ebf3fd] text-[#183b6d] font-bold">
              Selected: {selectedQIds.length} Qs
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold">
              Total: {selectedMarks} Marks
            </span>
          </div>
        </div>

        {(selectionMode as string) === 'MANUAL' ? (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <div className="relative col-span-2 sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  value={mSearch}
                  onChange={(e) => setMSearch(e.target.value)}
                  placeholder="Search questions..."
                  className="w-full pl-8 pr-2 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                />
              </div>
              <select
                value={mCourseId}
                onChange={(e) => { setMCourseId(Number(e.target.value)); setMTopicId(0); }}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Courses</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <select
                value={mTopicId}
                onChange={(e) => setMTopicId(Number(e.target.value))}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value={0}>All Topics</option>
                {visibleTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <select
                value={mDifficulty}
                onChange={(e) => setMDifficulty(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Difficulty</option>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">All Types</option>
                <option value="MCQ">MCQ</option>
                <option value="THEORY">Theory</option>
              </select>
              <select
                value={mMarks}
                onChange={(e) => setMMarks(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:col-span-1"
              >
                <option value="">All Marks</option>
                {uniqueMarks.map((m) => (
                  <option key={m} value={m}>{m} Mark(s)</option>
                ))}
              </select>
            </div>

            {/* Quick Select / Clear Toolbar */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Showing <strong>{filtered.length}</strong> of {bankQuestions.length} questions</span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const ids = new Set(selectedQIds);
                    filtered.forEach((q) => ids.add(q.id));
                    setSelectedQIds(Array.from(ids));
                  }}
                  className="text-[#183b6d] font-semibold hover:underline"
                >
                  Select All Filtered
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const filteredIds = new Set(filtered.map((q) => q.id));
                    setSelectedQIds((prev) => prev.filter((id) => !filteredIds.has(id)));
                  }}
                  className="text-red-500 font-semibold hover:underline"
                >
                  Clear Filtered
                </button>
              </div>
            </div>

            {/* Question List */}
            <div className="border rounded-2xl divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No questions match the selected filters.</div>
              ) : (
                filtered.map((q) => (
                  <div key={q.id} className="flex items-start gap-3 p-3.5 hover:bg-[#ebf3fd]/30 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedQIds.includes(q.id)}
                      onChange={(e) =>
                        setSelectedQIds((prev) => (e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
                      }
                      className="mt-1 accent-[#183b6d] cursor-pointer"
                    />
                    <div
                      className="flex-1 cursor-pointer"
                      onClick={() =>
                        setSelectedQIds((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                        )
                      }
                    >
                      <div className="font-medium text-slate-800">{q.statement}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">{q.questionType}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{q.difficulty}</span>
                        <span className="font-semibold text-[#183b6d]">{q.marks} mark(s)</span>
                        {q.topic?.name && <span>• {q.topic.name}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-[#ebf3fd] text-slate-700 hover:text-[#183b6d] text-xs font-semibold shrink-0"
                      title="Edit Question"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Selected: <strong className="text-[#183b6d]">{selectedQIds.length}</strong> questions • Total:{' '}
                <strong className="text-emerald-700">{selectedMarks} marks</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button
                  onClick={() => saveManualSelection(a.id)}
                  className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold"
                >
                  Save Mapped Questions
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            <div className="space-y-2">
              {distributions.map((d, idx) => {
                const available = bankQuestions.filter((q) => {
                  if (d.topicId && q.topicId !== Number(d.topicId)) return false;
                  if (d.difficulty !== 'ANY' && q.difficulty !== d.difficulty) return false;
                  if (d.questionType !== 'ANY' && q.questionType !== d.questionType) return false;
                  return true;
                }).length;
                const short = available < Number(d.questionCount);
                return (
                  <div key={idx} className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border ${short ? 'bg-red-50/50 border-red-200' : 'bg-[#f5f8fc] border-slate-200'}`}>
                    <select value={d.topicId} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, topicId: Number(e.target.value) } : x)))} className="col-span-4 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      {courseTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <select value={d.difficulty} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, difficulty: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </select>
                    <select value={d.questionType} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionType: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                      <option value="ANY">Any</option>
                      <option value="MCQ">MCQ</option>
                      <option value="THEORY">Theory</option>
                    </select>
                    <input type="number" min={1} value={d.questionCount} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionCount: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white" />
                    <div className={`col-span-1 text-center text-xs font-bold ${short ? 'text-red-600' : 'text-emerald-700'}`}>{available}</div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => setDistributions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Remove Rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => courseTopics[0] && setDistributions((prev) => [...prev, { topicId: courseTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 1 }])}
                className="text-xs font-semibold text-[#183b6d] hover:underline"
              >
                + Add Topic Rule
              </button>
            </div>
            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <span className="text-sm font-medium text-slate-700">
                Rules: <strong>{distributions.length}</strong> • Total Questions to Pick:{' '}
                <strong className="text-[#183b6d]">{totalRulesQ}</strong>
              </span>
              <div className="flex gap-2">
                <button onClick={() => setMappingCourse(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button onClick={() => saveAutomaticSelection(a.id)} className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Auto-Select & Save</button>
              </div>
            </div>
          </div>
        )}

        {/* Create / Edit Question Modal */}
        {qEditOpen && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveQuestion} className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#0f172a]">{editingQuestion ? 'Edit Question' : 'Create New Question'}</h3>
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
              </div>
              {!editingQuestion && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <select
                    value={qForm.topicId}
                    onChange={(e) => setQForm({ ...qForm, topicId: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {courseTopics
                      .filter((t) => !mappingCourse || t.courseId === mappingCourse.courseId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Statement</label>
                <textarea
                  required
                  rows={3}
                  value={qForm.statement}
                  onChange={(e) => setQForm({ ...qForm, statement: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={qForm.questionType}
                    onChange={(e) => setQForm({ ...qForm, questionType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="THEORY">Theory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={qForm.difficulty}
                    onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marks</label>
                  <input
                    type="number"
                    min={1}
                    value={qForm.marks}
                    onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {qForm.questionType === 'MCQ' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">Options (select the correct answer)</label>
                  {qForm.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctOpt"
                        checked={opt.isCorrect}
                        onChange={() =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          })
                        }
                        className="accent-emerald-600"
                      />
                      <span className="w-6 text-xs font-bold text-slate-500">{opt.label}</span>
                      <input
                        value={opt.text}
                        onChange={(e) =>
                          setQForm({
                            ...qForm,
                            options: qForm.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)),
                          })
                        }
                        className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                        placeholder={`Option ${opt.label}`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expected Answer</label>
                  <textarea
                    rows={2}
                    value={qForm.expectedAnswer}
                    onChange={(e) => setQForm({ ...qForm, expectedAnswer: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Explanation (Optional)</label>
                <textarea
                  rows={2}
                  value={qForm.explanation}
                  onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setQEditOpen(false); setEditingQuestion(null); }} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">Save Question</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---- FULL-SCREEN EXAM BUILDER VIEW ----
  if (manageAssessment && !qModalAssessment && !attemptsModal && !createOpen && !coverageOpen) {
    const a = manageAssessment;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setManageAssessment(null)}
            className="text-sm font-semibold text-[#183b6d] hover:underline"
          >
            ← Back to All Assessments
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {a.status === 'DRAFT' ? (
              <button
                onClick={async () => {
                  await changeStatus(a.id, 'PUBLISHED');
                  setManageAssessment({ ...a, status: 'PUBLISHED' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <PlayCircle className="w-4 h-4" /> Publish Exam Globally
              </button>
            ) : (
              <button
                onClick={async () => {
                  const next = a.status === 'PUBLISHED' || a.status === 'ACTIVE' ? 'COMPLETED' : 'PUBLISHED';
                  await changeStatus(a.id, next);
                  setManageAssessment({ ...a, status: next });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#183b6d] text-white text-xs font-semibold"
              >
                <Archive className="w-4 h-4" /> {a.status === 'COMPLETED' ? 'Re-Publish Globally' : 'Mark Completed'}
              </button>
            )}
            <button
              onClick={async () => {
                await allowReattempt(a);
                setManageAssessment({ ...a, maxAttempts: Math.max(2, (a.maxAttempts || 1) + 1) });
              }}
              className="hidden"
            >
              Allow Reattempt
            </button>
          </div>
        </div>

        {/* Exam Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-bold">{a.course?.code}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{a.assessmentType}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                a.status === 'PUBLISHED' || a.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700'
                  : a.status === 'DRAFT'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}>{a.status}</span>
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1.5">{a.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {new Date(a.startDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} →{' '}
              {new Date(a.endDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} • {a.durationMins} mins • Max {a.maxAttempts} attempt(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openAttemptsSummary(a)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
            >
              <Users className="w-4 h-4" /> Attempts ({a._count?.attempts ?? 0})
            </button>
          </div>
        </div>

        {/* Course-wise Coverage Table (Click a course to map its questions) */}
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b bg-[#f5f8fc] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0f172a]">Course-Wise Mapping & Individual Statistics</h3>
            <span className="text-xs text-slate-500">{builderCoverage.length} course(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-500 font-semibold">
                <tr>
                  <th className="px-5 py-3">Course</th>
                  <th className="px-5 py-3">Individual Progress</th>
                  <th className="px-5 py-3 text-center">Completed</th>
                  <th className="px-5 py-3 text-center">Ongoing</th>
                  <th className="px-5 py-3 text-center">Not Covered</th>
                  <th className="px-5 py-3 text-center">Reattempt</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {builderCoverage.map((c) => (
                  <tr
                    key={c.courseId}
                    onClick={() => openCourseMapping(a, c)}
                    className="hover:bg-[#ebf3fd]/40 cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-xs font-bold text-[#183b6d]">{c.code}</div>
                      <div className="font-semibold text-slate-900">{c.name}</div>
                    </td>
                    <td className="px-5 py-3.5 min-w-[180px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden flex">
                          <div className="bg-emerald-500 h-full" style={{ width: `${c.totalTopics ? (c.completedTopics / c.totalTopics) * 100 : 0}%` }} />
                          <div className="bg-[#0ea5e9] h-full" style={{ width: `${c.totalTopics ? (c.ongoingTopics / c.totalTopics) * 100 : 0}%` }} />
                        </div>
                        <span className="text-xs font-bold text-[#183b6d] w-10 text-right">{c.coveragePercentage}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">{c.completedTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-bold">{c.ongoingTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-bold">{c.notCoveredTopics}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">{c.reattemptTopics ?? 0}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openCourseMapping(a, c);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-xs font-semibold"
                      >
                        <ListChecks className="w-3.5 h-3.5" /> Map Questions
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
                          <div key={idx} className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border ${short ? 'bg-red-50/50 border-red-200' : 'bg-[#f5f8fc] border-slate-200'}`}>
                            <select value={d.topicId} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, topicId: Number(e.target.value) } : x)))} className="col-span-4 px-2 py-1.5 rounded-lg border text-xs bg-white">
                              {courseTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                            </select>
                            <select value={d.difficulty} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, difficulty: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                              <option value="ANY">Any</option>
                              <option value="EASY">Easy</option>
                              <option value="MEDIUM">Medium</option>
                              <option value="HARD">Hard</option>
                            </select>
                            <select value={d.questionType} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionType: e.target.value } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white">
                              <option value="ANY">Any</option>
                              <option value="MCQ">MCQ</option>
                              <option value="THEORY">Theory</option>
                            </select>
                            <input type="number" min={1} value={d.questionCount} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionCount: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 rounded-lg border text-xs bg-white" />
                            <div className={`col-span-1 text-center text-xs font-bold ${short ? 'text-red-600' : 'text-emerald-700'}`}>{available}</div>
                            <div className="col-span-1 text-right">
                              <button
                                type="button"
                                onClick={() => setDistributions((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1 text-slate-400 hover:text-red-600"
                                title="Remove Rule"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => courseTopics[0] && setDistributions((prev) => [...prev, { topicId: courseTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 1 }])}
                        className="text-xs font-semibold text-[#183b6d] hover:underline"
                      >
                        + Add Topic Rule
                      </button>
                    </div>
                    <div className="flex flex-wrap justify-between items-center gap-2 pt-4">
                      <span className="text-sm font-medium text-slate-700">
                        Rules: <strong>{distributions.length}</strong> • Total Questions to Pick:{' '}
                        <strong className="text-[#183b6d]">{totalRulesQ}</strong>
                      </span>
                      <div className="flex gap-2">
                        <button onClick={() => setQModalAssessment(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                        <button onClick={() => saveAutomaticSelection()} className="px-4 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">Auto-Select & Save</button>
                      </div>
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>
      )}
    </div>
  );
}
