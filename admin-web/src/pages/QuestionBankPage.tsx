import React, { useEffect, useState } from 'react';
import {
  Plus,
  Download,
  Edit2,
  Trash2,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  BookOpen,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

function MultiSelectDropdown({
  label,
  options,
  selectedIds,
  onChange,
}: {
  label: string;
  options: { id: number; label: string }[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const allSelected = options.length > 0 && selectedIds.length === options.length;
  const buttonText =
    selectedIds.length === 0
      ? `Select ${label}`
      : allSelected
      ? `All ${label} (${options.length})`
      : selectedIds.length === 1
      ? options.find((o) => o.id === selectedIds[0])?.label || '1 selected'
      : `${selectedIds.length} ${label} selected`;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 rounded-xl border bg-white text-xs text-left flex items-center justify-between gap-2"
      >
        <span className="truncate">{buttonText}</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1">
          <div className="flex items-center justify-between px-1 pb-1.5 border-b text-[11px] font-semibold">
            <button type="button" onClick={() => onChange(options.map((o) => o.id))} className="text-[#183b6d] hover:underline">
              Select All
            </button>
            <button type="button" onClick={() => onChange([])} className="text-red-500 hover:underline">
              Clear
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {options.length === 0 ? (
              <div className="text-[11px] text-slate-400 px-1 py-2">No options</div>
            ) : (
              options.map((opt) => (
                <label key={opt.id} className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(opt.id)}
                    onChange={(e) =>
                      onChange(e.target.checked ? [...selectedIds, opt.id] : selectedIds.filter((id) => id !== opt.id))
                    }
                    className="accent-[#183b6d]"
                  />
                  <span className="truncate">{opt.label}</span>
                </label>
              ))
            )}
          </div>
          <button type="button" onClick={() => setOpen(false)} className="w-full py-1 rounded-lg bg-[#ebf3fd] text-[#183b6d] text-[11px] font-semibold">
            Done
          </button>
        </div>
      )}
    </div>
  );
}

export function QuestionBankPage() {
  const { showToast } = useToast();
  const token = localStorage.getItem('lms_admin_token') || '';

  // Drill-down navigation: Course -> Chapter -> Topic (or All Topics)
  const [courses, setCourses] = useState<any[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [courseChapters, setCourseChapters] = useState<any[]>([]);
  const [selectedChapter, setSelectedChapter] = useState<any>(null);
  const [chapterTopics, setChapterTopics] = useState<any[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<any>(null); // null = All Topics
  const [filterTopicIds, setFilterTopicIds] = useState<number[]>([]);

  const [questions, setQuestions] = useState<any[]>([]);
  const [total, setTotal] = useState(0);

  // Add/Edit Question modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({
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

  // Bulk Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [impType, setImpType] = useState<'MCQ' | 'THEORY'>('MCQ');
  const [impFile, setImpFile] = useState<File | null>(null);
  const [impPreview, setImpPreview] = useState<any>(null);
  const [impLoading, setImpLoading] = useState(false);

  // Separate Marking Config modal (Supabase public.marking_configs)
  const [marksConfigOpen, setMarksConfigOpen] = useState(false);
  const [impAllowedMarks, setImpAllowedMarks] = useState('1');
  const [markingConfigs, setMarkingConfigs] = useState<any[]>([]);
  const [mcForm, setMcForm] = useState({
    courseId: 0,
    questionType: 'MCQ',
    partName: 'Part A',
    marksPerQuestion: 1,
    questionsNeeded: 10,
  });
  const [mcChapters, setMcChapters] = useState<any[]>([]);
  const [mcTopics, setMcTopics] = useState<any[]>([]);
  const [selectedChapterIds, setSelectedChapterIds] = useState<number[]>([]);
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);

  useEffect(() => {
    api.get('/courses', { params: { includeInactive: true } }).then((res) => setCourses(res.data));
  }, []);

  async function openCourse(c: any) {
    setSelectedCourse(c);
    setSelectedChapter(null);
    setSelectedTopic(null);
    setQuestions([]);
    const res = await api.get(`/courses/${c.id}/chapters`);
    setCourseChapters(res.data);
  }

  async function openChapter(ch: any) {
    setSelectedChapter(ch);
    setSelectedTopic(null);
    setFilterTopicIds([]);
    const tRes = await api.get(`/courses/chapters/${ch.id}/topics`);
    setChapterTopics(tRes.data);
    loadQuestions(selectedCourse.id, ch.id, null);
  }

  function selectTopic(t: any | null) {
    setSelectedTopic(t);
    loadQuestions(selectedCourse.id, selectedChapter.id, t?.id || null);
  }

  async function loadQuestions(cId: number, chId: number, tId: number | null) {
    const res = await api.get('/questions', {
      params: {
        courseId: cId,
        chapterId: chId,
        ...(tId ? { topicId: tId } : {}),
        limit: 200,
      },
    });
    setQuestions(res.data.data);
    setTotal(res.data.total);
  }

  async function loadMarkingConfigs() {
    try {
      const res = await api.get('/questions/marking-configs');
      setMarkingConfigs(res.data);
    } catch {
      // ignore if backend not restarted
    }
  }

  useEffect(() => {
    if (marksConfigOpen) loadMarkingConfigs();
  }, [marksConfigOpen]);

  useEffect(() => {
    if (!mcForm.courseId) {
      setMcChapters([]);
      setSelectedChapterIds([]);
      return;
    }
    api.get(`/courses/${mcForm.courseId}/chapters`).then((res) => {
      setMcChapters(res.data);
      setSelectedChapterIds([]);
      setMcTopics([]);
      setSelectedTopicIds([]);
    });
  }, [mcForm.courseId]);

  useEffect(() => {
    if (selectedChapterIds.length === 0) {
      setMcTopics([]);
      setSelectedTopicIds([]);
      return;
    }
    Promise.all(selectedChapterIds.map((chId) => api.get(`/courses/chapters/${chId}/topics`))).then((results) => {
      const merged = results.flatMap((r, i) => r.data.map((t: any) => ({ ...t, _chapterId: selectedChapterIds[i] })));
      setMcTopics(merged);
      setSelectedTopicIds((prev) => prev.filter((id) => merged.some((m) => m.id === id)));
    });
  }, [selectedChapterIds]);

  async function handleAddMarkingConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!mcForm.courseId || selectedChapterIds.length === 0 || selectedTopicIds.length === 0) {
      return showToast('Select a Course, at least one Chapter, and at least one Topic', 'error');
    }
    try {
      let savedCount = 0;
      for (const tId of selectedTopicIds) {
        const topicObj = mcTopics.find((t) => t.id === tId);
        if (!topicObj) continue;
        await api.post('/questions/marking-configs', {
          courseId: mcForm.courseId,
          chapterId: topicObj._chapterId || topicObj.chapterId,
          topicId: tId,
          questionType: mcForm.questionType,
          partName: mcForm.partName,
          marksPerQuestion: mcForm.marksPerQuestion,
          questionsNeeded: mcForm.questionsNeeded,
        });
        savedCount++;
      }
      showToast(`Saved ${savedCount} marking config(s) to Supabase!`);
      setImpAllowedMarks(String(mcForm.marksPerQuestion));
      loadMarkingConfigs();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save marking config', 'error');
    }
  }

  async function handleDeleteMarkingConfig(id: number) {
    await api.delete(`/questions/marking-configs/${id}`);
    showToast('Marking config deleted');
    loadMarkingConfigs();
  }

  async function handleImportPreview(e: React.FormEvent) {
    e.preventDefault();
    if (!impFile) return showToast('Select an Excel (.xlsx) or CSV (.csv) file', 'error');
    setImpLoading(true);
    try {
      const fd = new FormData();
      fd.append('courseId', String(selectedCourse.id));
      fd.append('chapterId', String(selectedChapter.id));
      if (selectedTopic) fd.append('topicId', String(selectedTopic.id));
      fd.append('questionType', impType);
      fd.append('allowedMarks', impAllowedMarks);
      fd.append('file', impFile);
      const res = await api.post('/questions/import/preview', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImpPreview(res.data);
      showToast(`Validated ${res.data.totalRows} rows: ${res.data.validRows} valid, ${res.data.invalidRows} rejected`);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Validation failed', 'error');
    } finally {
      setImpLoading(false);
    }
  }

  async function handleImportConfirm() {
    if (!impPreview) return;
    const validRows = (impPreview.rows || []).filter((r: any) => r.isValid);
    if (validRows.length === 0) return showToast('No valid rows to import', 'error');
    setImpLoading(true);
    try {
      const res = await api.post('/questions/import/confirm', {
        batchId: impPreview.batchId,
        courseId: impPreview.courseId,
        questionType: impPreview.questionType,
        rows: validRows,
      });
      showToast(res.data.message);
      setImportOpen(false);
      setImpPreview(null);
      setImpFile(null);
      loadQuestions(selectedCourse.id, selectedChapter.id, selectedTopic?.id || null);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Import failed', 'error');
    } finally {
      setImpLoading(false);
    }
  }

  function openAddQuestion() {
    setEditing(null);
    setForm({
      questionType: 'MCQ',
      statement: '',
      difficulty: 'MEDIUM',
      marks: Number(impAllowedMarks) || 1,
      explanation: '',
      expectedAnswer: '',
      evalGuidelines: '',
      isActive: true,
      topicId: selectedTopic?.id || chapterTopics[0]?.id || 0,
      options: [
        { label: 'A', text: '', isCorrect: true },
        { label: 'B', text: '', isCorrect: false },
        { label: 'C', text: '', isCorrect: false },
        { label: 'D', text: '', isCorrect: false },
      ],
    });
    setModalOpen(true);
  }

  async function handleSaveQuestion(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        courseId: selectedCourse.id,
        chapterId: selectedChapter.id,
        topicId: form.topicId || selectedTopic?.id,
        options: form.questionType === 'MCQ' ? form.options.filter((o) => o.text.trim()) : undefined,
      };
      if (editing) {
        await api.put(`/questions/${editing.id}`, payload);
        showToast('Question updated');
      } else {
        await api.post('/questions', payload);
        showToast('Question added');
      }
      setModalOpen(false);
      loadQuestions(selectedCourse.id, selectedChapter.id, selectedTopic?.id || null);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save question', 'error');
    }
  }

  async function handleDeleteQuestion(id: number) {
    if (!confirm('Delete this question?')) return;
    await api.delete(`/questions/${id}`);
    showToast('Question deleted');
    loadQuestions(selectedCourse.id, selectedChapter.id, selectedTopic?.id || null);
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar with Breadcrumb + Marks Config */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#183b6d]">
          {selectedCourse && (
            <button
              onClick={() => {
                if (selectedChapter) {
                  setSelectedChapter(null);
                  setSelectedTopic(null);
                } else {
                  setSelectedCourse(null);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ebf3fd] hover:bg-[#dceafb] text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          )}
          <span className="cursor-pointer hover:underline" onClick={() => { setSelectedCourse(null); setSelectedChapter(null); setSelectedTopic(null); }}>
            Courses
          </span>
          {selectedCourse && (
            <>
              <ChevronRight className="w-4 h-4 text-slate-400" />
              <span className="cursor-pointer hover:underline" onClick={() => { setSelectedChapter(null); setSelectedTopic(null); }}>
                {selectedCourse.code} — {selectedCourse.name}
              </span>
            </>
          )}
          {selectedChapter && (
            <>
              <ChevronRight className="w-4 h-4 text-slate-400" />
              <span>Ch {selectedChapter.chapterNumber}: {selectedChapter.title}</span>
            </>
          )}
        </div>

        <button
          data-tour="qb-marks-config"
          onClick={() => setMarksConfigOpen(true)}
          className="px-3.5 py-2 rounded-xl border border-[#0ea5e9]/40 bg-[#ebf3fd] text-[#183b6d] text-xs font-semibold hover:bg-[#dceafb]"
        >
          Marks Config ({impAllowedMarks})
        </button>
      </div>

      {/* LEVEL 1: COURSE COLUMN-WISE TABLE */}
      {!selectedCourse && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#f5f8fc] border-b text-xs uppercase tracking-wide text-slate-500 font-semibold">
              <tr>
                <th className="px-5 py-3.5">Course Code</th>
                <th className="px-5 py-3.5">Course Name</th>
                <th className="px-5 py-3.5">Chapters</th>
                <th className="px-5 py-3.5">Questions</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {courses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No courses found. Create a course first.
                  </td>
                </tr>
              ) : (
                courses.map((c) => (
                  <tr key={c.id} onClick={() => openCourse(c)} className="hover:bg-[#ebf3fd]/30 cursor-pointer">
                    <td className="px-5 py-3.5 font-mono font-bold text-[#183b6d]">{c.code}</td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{c.name}</td>
                    <td className="px-5 py-3.5 text-slate-600">{c._count?.chapters ?? 0}</td>
                    <td className="px-5 py-3.5 text-slate-600">{c._count?.questions ?? 0}</td>
                    <td className="px-5 py-3.5 text-right">
                      <span data-tour="qb-open-chapters" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#183b6d] text-white text-xs font-semibold">
                        Open Chapters <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* LEVEL 2: CHAPTER COLUMN-WISE TABLE */}
      {selectedCourse && !selectedChapter && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#f5f8fc] border-b text-xs uppercase tracking-wide text-slate-500 font-semibold">
              <tr>
                <th className="px-5 py-3.5">Chapter #</th>
                <th className="px-5 py-3.5">Chapter Title</th>
                <th className="px-5 py-3.5">Topics</th>
                <th className="px-5 py-3.5">Questions</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {courseChapters.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">No chapters in this course.</td></tr>
              ) : (
                courseChapters.map((ch) => (
                  <tr key={ch.id} onClick={() => openChapter(ch)} className="hover:bg-[#ebf3fd]/30 cursor-pointer">
                    <td className="px-5 py-3.5 font-bold text-[#183b6d]">Chapter {ch.chapterNumber}</td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{ch.title}</td>
                    <td className="px-5 py-3.5 text-slate-600">{ch._count?.topics ?? 0}</td>
                    <td className="px-5 py-3.5 text-slate-600">{ch._count?.questions ?? 0}</td>
                    <td className="px-5 py-3.5 text-right">
                      <span data-tour="qb-open-topics" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0ea5e9] text-white text-xs font-semibold">
                        Open Topics <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* LEVEL 3: TOPIC TABS + QUESTIONS + ADD / BULK IMPORT */}
      {selectedCourse && selectedChapter && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
            <div data-tour="qb-topic-dropdown" className="w-64">
              <MultiSelectDropdown
                label="Topics"
                options={chapterTopics.map((t) => ({ id: t.id, label: t.name }))}
                selectedIds={filterTopicIds}
                onChange={(ids) => {
                  setFilterTopicIds(ids);
                  if (ids.length === 1) {
                    setSelectedTopic(chapterTopics.find((t) => t.id === ids[0]) || null);
                  } else {
                    setSelectedTopic(null);
                  }
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                data-tour="qb-export"
                href={`/api/questions/export?token=${token}&courseId=${selectedCourse.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> Export Excel
              </a>
              <button
                data-tour="qb-bulk-import"
                onClick={() => { setImpPreview(null); setImpFile(null); setImportOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0ea5e9] hover:bg-sky-600 text-white text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5" /> Bulk Import
              </button>
              <button
                data-tour="qb-add-question"
                onClick={openAddQuestion}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> Add Question
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
            <div className="px-5 py-3 bg-[#f5f8fc] border-b text-xs font-semibold text-slate-600">
              Showing {total} question(s) for {selectedCourse.code} → Ch {selectedChapter.chapterNumber} →{' '}
              {selectedTopic ? selectedTopic.name : 'All Topics'}
            </div>
            <table className="w-full text-sm text-left">
              <thead className="border-b text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Topic</th>
                  <th className="px-4 py-3">Type / Diff</th>
                  <th className="px-4 py-3">Marks</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {questions.filter((q) => filterTopicIds.length === 0 || filterTopicIds.includes(q.topicId)).length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">No questions yet. Use Add Question or Bulk Import above.</td></tr>
                ) : (
                  questions
                    .filter((q) => filterTopicIds.length === 0 || filterTopicIds.includes(q.topicId))
                    .map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 max-w-md font-medium text-slate-900">{q.statement}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{q.topic?.name}</td>
                      <td className="px-4 py-3 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold mr-1">{q.questionType}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{q.difficulty}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold">{q.marks}</td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <button onClick={() => { setEditing(q); setForm({ ...form, ...q, options: q.options?.length ? q.options : form.options }); setModalOpen(true); }} className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600"><Edit2 className="w-4 h-4" /></button>
                        <button onClick={() => handleDeleteQuestion(q.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {importOpen && selectedCourse && selectedChapter && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">Bulk Import — {selectedCourse.code} / Ch {selectedChapter.chapterNumber}</h2>
                <p className="text-xs text-slate-500">
                  {selectedTopic
                    ? `Target Topic: ${selectedTopic.name} (no topicName column needed in Excel)`
                    : 'All Topics mode (topicName column is required in Excel)'}
                </p>
              </div>
              <button onClick={() => setImportOpen(false)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border text-xs">
              <span className="font-semibold text-slate-600 mr-1">Download Template:</span>
              <a href={`/api/questions/import/template?type=MCQ&format=xlsx&token=${token}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ebf3fd] text-[#183b6d] font-semibold">
                <Download className="w-3.5 h-3.5" /> MCQ (.xlsx)
              </a>
              <a href={`/api/questions/import/template?type=MCQ&format=csv&token=${token}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                <Download className="w-3.5 h-3.5" /> MCQ (.csv)
              </a>
              <a href={`/api/questions/import/template?type=THEORY&format=xlsx&token=${token}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 font-semibold">
                <Download className="w-3.5 h-3.5" /> Theory (.xlsx)
              </a>
            </div>

            <form onSubmit={handleImportPreview} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end bg-[#f5f8fc] p-4 rounded-2xl border">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Type</label>
                <select value={impType} onChange={(e) => setImpType(e.target.value as 'MCQ' | 'THEORY')} className="w-full px-3 py-2 rounded-xl border bg-white text-sm">
                  <option value="MCQ">MCQ</option>
                  <option value="THEORY">Theory</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Excel / CSV File</label>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setImpFile(e.target.files?.[0] || null)} className="w-full text-xs" />
              </div>
              <button type="submit" disabled={impLoading} className="px-4 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">
                {impLoading ? 'Validating...' : 'Validate File'}
              </button>
            </form>

            {impPreview && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">Valid: {impPreview.validRows}</span>
                    <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 font-semibold">Rejected: {impPreview.invalidRows}</span>
                  </div>
                  <button
                    onClick={handleImportConfirm}
                    disabled={impLoading || impPreview.validRows === 0}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Confirm Import ({impPreview.validRows} Valid Only)
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto border rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Marks</th>
                        <th className="px-3 py-2">Statement</th>
                        <th className="px-3 py-2">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(impPreview.rows || []).map((r: any) => (
                        <tr key={r.rowNumber} className={r.isValid ? 'bg-white' : 'bg-red-50/50'}>
                          <td className="px-3 py-2 font-mono">{r.rowNumber}</td>
                          <td className="px-3 py-2">
                            {r.isValid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Valid</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700 font-semibold"><AlertTriangle className="w-3.5 h-3.5" /> Rejected</span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-semibold">{r.marks}</td>
                          <td className="px-3 py-2 max-w-xs truncate">{r.statement}</td>
                          <td className="px-3 py-2 text-red-600">{r.errors?.join('; ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Separate Marking Config Modal with Checkbox Multi-Select */}
      {marksConfigOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">Marking Configuration (Blueprint)</h2>
                <p className="text-xs text-slate-500">Multi-select Chapters & Topics and configure Type, Part, Marks/Q & Questions Needed.</p>
              </div>
              <button onClick={() => setMarksConfigOpen(false)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>

            <form onSubmit={handleAddMarkingConfig} className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f5f8fc] p-4 rounded-2xl border">
              <select required value={mcForm.courseId} onChange={(e) => setMcForm({ ...mcForm, courseId: Number(e.target.value) })} className="px-3 py-2 rounded-xl border bg-white text-xs">
                <option value={0}>Select Course</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <MultiSelectDropdown
                label="Chapters"
                options={mcChapters.map((ch) => ({ id: ch.id, label: `Ch ${ch.chapterNumber}: ${ch.title}` }))}
                selectedIds={selectedChapterIds}
                onChange={setSelectedChapterIds}
              />
              <MultiSelectDropdown
                label="Topics"
                options={mcTopics.map((t) => ({ id: t.id, label: t.name }))}
                selectedIds={selectedTopicIds}
                onChange={setSelectedTopicIds}
              />
              <select value={mcForm.questionType} onChange={(e) => setMcForm({ ...mcForm, questionType: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs">
                <option value="MCQ">MCQ</option>
                <option value="THEORY">Theory</option>
              </select>
              <input required value={mcForm.partName} onChange={(e) => setMcForm({ ...mcForm, partName: e.target.value })} placeholder="Part (e.g., Part A)" className="px-3 py-2 rounded-xl border bg-white text-xs" />
              <input required type="number" step="0.5" min="0.5" value={mcForm.marksPerQuestion} onChange={(e) => setMcForm({ ...mcForm, marksPerQuestion: Number(e.target.value) })} placeholder="Marks / Q" className="px-3 py-2 rounded-xl border bg-white text-xs" />
              <input required type="number" min="1" value={mcForm.questionsNeeded} onChange={(e) => setMcForm({ ...mcForm, questionsNeeded: Number(e.target.value) })} placeholder="Questions Needed" className="px-3 py-2 rounded-xl border bg-white text-xs" />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMcForm({ courseId: 0, questionType: 'MCQ', partName: 'Part A', marksPerQuestion: 1, questionsNeeded: 10 });
                    setSelectedChapterIds([]);
                    setSelectedTopicIds([]);
                  }}
                  className="px-3 py-2 rounded-xl border bg-white text-slate-600 text-xs font-semibold"
                >
                  Clear
                </button>
                <button type="submit" className="flex-1 px-3 py-2 rounded-xl bg-[#183b6d] text-white text-xs font-semibold">+ Save</button>
              </div>
            </form>

            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Course / Ch / Topic</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Part</th>
                    <th className="px-3 py-2">Marks / Q</th>
                    <th className="px-3 py-2">Needed</th>
                    <th className="px-3 py-2">Total</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {markingConfigs.length === 0 ? (
                    <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No marking configs saved yet.</td></tr>
                  ) : (
                    markingConfigs.map((mc) => (
                      <tr key={mc.id}>
                        <td className="px-3 py-2">Course #{mc.courseId} → Ch #{mc.chapterId} → Topic #{mc.topicId}</td>
                        <td className="px-3 py-2 font-semibold">{mc.questionType}</td>
                        <td className="px-3 py-2">{mc.partName}</td>
                        <td className="px-3 py-2 font-semibold text-[#183b6d]">{mc.marksPerQuestion}</td>
                        <td className="px-3 py-2">{mc.questionsNeeded}</td>
                        <td className="px-3 py-2 font-bold text-emerald-700">{mc.marksPerQuestion * mc.questionsNeeded}</td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => handleDeleteMarkingConfig(mc.id)} className="text-red-500 hover:underline">Delete</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Question Modal */}
      {modalOpen && selectedCourse && selectedChapter && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{editing ? 'Edit Question' : 'Add Question'}</h2>
            <form onSubmit={handleSaveQuestion} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <select value={form.topicId} onChange={(e) => setForm({ ...form, topicId: Number(e.target.value) })} className="px-3 py-2 rounded-xl border text-sm">
                  {chapterTopics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <select value={form.questionType} onChange={(e) => setForm({ ...form, questionType: e.target.value })} className="px-3 py-2 rounded-xl border text-sm">
                  <option value="MCQ">MCQ</option>
                  <option value="THEORY">Theory</option>
                </select>
                <div className="flex gap-2">
                  <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })} className="flex-1 px-2 py-2 rounded-xl border text-sm">
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                  <input type="number" step="0.5" min="0.5" value={form.marks} onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })} className="w-16 px-2 py-2 rounded-xl border text-sm" />
                </div>
              </div>
              <textarea required rows={3} value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} placeholder="Question statement *" className="w-full px-3 py-2 rounded-xl border text-sm" />
              {form.questionType === 'MCQ' ? (
                <div className="space-y-2">
                  {form.options.map((opt, idx) => (
                    <div key={opt.label} className="flex items-center gap-2">
                      <input type="radio" name="correctOpt" checked={opt.isCorrect} onChange={() => setForm({ ...form, options: form.options.map((o, i) => ({ ...o, isCorrect: i === idx })) })} />
                      <span className="font-semibold text-sm w-5">{opt.label}.</span>
                      <input required={idx < 2} value={opt.text} onChange={(e) => setForm({ ...form, options: form.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)) })} className="flex-1 px-3 py-1.5 rounded-xl border text-sm" placeholder={`Option ${opt.label}`} />
                    </div>
                  ))}
                  <textarea rows={2} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} placeholder="Explanation (optional)" className="w-full px-3 py-2 rounded-xl border text-sm" />
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea required rows={3} value={form.expectedAnswer} onChange={(e) => setForm({ ...form, expectedAnswer: e.target.value })} placeholder="Expected answer *" className="w-full px-3 py-2 rounded-xl border text-sm" />
                  <textarea rows={2} value={form.evalGuidelines} onChange={(e) => setForm({ ...form, evalGuidelines: e.target.value })} placeholder="Evaluation guidelines" className="w-full px-3 py-2 rounded-xl border text-sm" />
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">Save Question</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
