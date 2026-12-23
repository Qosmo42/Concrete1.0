import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  BookOpen,
  Power,
  Layers,
  ListTree,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FileText,
  Upload,
  Eye,
  Download,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useToast } from '../components/Toast';

interface Course {
  id: number;
  code: string;
  name: string;
  description: string | null;
  category: string;
  isAvailable: boolean;
  isActive: boolean;
  _count?: {
    chapters: number;
    enrollments: number;
    questions: number;
    assessments: number;
    learningMaterials: number;
  };
}

export function CoursesPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<Course[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    description: '',
    category: 'Computer Science',
    isAvailable: true,
    isActive: true,
  });

  // Inline Course -> Chapter -> Topic -> Learning Content state
  const [managingCourse, setManagingCourse] = useState<any>(null);
  const [expandedChapters, setExpandedChapters] = useState<Record<number, boolean>>({});
  const [chapterModal, setChapterModal] = useState(false);
  const [editingChapter, setEditingChapter] = useState<any>(null);
  const [chapterForm, setChapterForm] = useState({
    chapterNumber: 1,
    title: '',
    description: '',
    sequenceOrder: 1,
    isActive: true,
  });

  const [topicModal, setTopicModal] = useState(false);
  const [targetChapterId, setTargetChapterId] = useState<number>(0);
  const [editingTopic, setEditingTopic] = useState<any>(null);
  const [topicForm, setTopicForm] = useState({
    name: '',
    description: '',
    sequenceOrder: 1,
    isActive: true,
  });

  // Learning Material upload & preview state
  const [uploadTarget, setUploadTarget] = useState<{ chapterId: number; topicId: number; topicName: string } | null>(null);
  const [matTitle, setMatTitle] = useState('');
  const [matDescription, setMatDescription] = useState('');
  const [matFiles, setMatFiles] = useState<FileList | null>(null);
  const [uploadingMat, setUploadingMat] = useState(false);
  const [previewMat, setPreviewMat] = useState<any>(null);

  const token = localStorage.getItem('lms_admin_token') || '';

  // Debounce search so typing doesn't fire an API request on every keystroke.
  const debouncedSearch = useDebouncedValue(search, 350);

  async function loadCourses() {
    setLoading(true);
    try {
      const res = await api.get('/courses', { params: { includeInactive: true, search: debouncedSearch } });
      setCourses(res.data);
    } finally {
      setLoading(false);
    }
  }

  async function loadCourseDetail(courseId: number) {
    const res = await api.get(`/courses/${courseId}`);
    setManagingCourse(res.data);
    const expanded: Record<number, boolean> = {};
    for (const ch of res.data.chapters || []) {
      expanded[ch.id] = expandedChapters[ch.id] ?? true;
    }
    setExpandedChapters(expanded);
  }

  useEffect(() => {
    loadCourses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  function openCreate() {
    setEditing(null);
    setForm({ code: '', name: '', description: '', category: 'Computer Science', isAvailable: true, isActive: true });
    setModalOpen(true);
  }

  function openEdit(c: Course) {
    setEditing(c);
    setForm({
      code: c.code,
      name: c.name,
      description: c.description || '',
      category: c.category,
      isAvailable: c.isAvailable,
      isActive: c.isActive,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/courses/${editing.id}`, form);
        showToast('Course updated');
      } else {
        await api.post('/courses', form);
        showToast('Course created');
      }
      setModalOpen(false);
      loadCourses();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to save course';
      showToast(msg, 'error');
    }
  }

  async function toggleActive(c: Course) {
    await api.put(`/courses/${c.id}`, { isActive: !c.isActive });
    showToast(`Course ${!c.isActive ? 'activated' : 'deactivated'}`);
    loadCourses();
  }

  async function handleDelete(c: Course) {
    if (!confirm(`Delete course "${c.name}"?`)) return;
    await api.delete(`/courses/${c.id}`);
    showToast('Course deleted');
    loadCourses();
  }

  // ---- Inline Chapter Handlers ----
  function openCreateChapter() {
    const list = managingCourse?.chapters || [];
    const nextNum = Math.max(0, ...list.map((c: any) => c.chapterNumber || 0)) + 1;
    const nextSeq = Math.max(0, ...list.map((c: any) => c.sequenceOrder || 0)) + 1;
    setEditingChapter(null);
    setChapterForm({ chapterNumber: nextNum, title: '', description: '', sequenceOrder: nextSeq, isActive: true });
    setChapterModal(true);
  }

  function openEditChapter(ch: any) {
    setEditingChapter(ch);
    setChapterForm({
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      description: ch.description || '',
      sequenceOrder: ch.sequenceOrder,
      isActive: ch.isActive,
    });
    setChapterModal(true);
  }

  async function saveChapter(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingChapter) {
        await api.put(`/courses/chapters/${editingChapter.id}`, chapterForm);
        showToast('Chapter updated');
      } else {
        const { chapterNumber: _auto, ...createPayload } = chapterForm;
        await api.post(`/courses/${managingCourse.id}/chapters`, createPayload);
        showToast('Chapter added to course');
      }
      setChapterModal(false);
      loadCourseDetail(managingCourse.id);
      loadCourses();
    } catch {
      showToast('Failed to save chapter', 'error');
    }
  }

  async function deleteChapter(ch: any) {
    if (!confirm(`Delete chapter "${ch.title}"?`)) return;
    await api.delete(`/courses/chapters/${ch.id}`);
    showToast('Chapter deleted');
    loadCourseDetail(managingCourse.id);
    loadCourses();
  }

  // ---- Inline Topic Handlers ----
  function openCreateTopic(ch: any) {
    setTargetChapterId(ch.id);
    setEditingTopic(null);
    setTopicForm({ name: '', description: '', sequenceOrder: (ch.topics?.length || 0) + 1, isActive: true });
    setTopicModal(true);
  }

  function openEditTopic(t: any, chId: number) {
    setTargetChapterId(chId);
    setEditingTopic(t);
    setTopicForm({ name: t.name, description: t.description || '', sequenceOrder: t.sequenceOrder, isActive: t.isActive });
    setTopicModal(true);
  }

  async function saveTopic(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingTopic) {
        await api.put(`/courses/topics/${editingTopic.id}`, topicForm);
        showToast('Topic updated');
      } else {
        await api.post(`/courses/chapters/${targetChapterId}/topics`, topicForm);
        showToast('Topic added to chapter');
      }
      setTopicModal(false);
      loadCourseDetail(managingCourse.id);
    } catch {
      showToast('Failed to save topic', 'error');
    }
  }

  async function deleteTopic(t: any) {
    if (!confirm(`Delete topic "${t.name}"?`)) return;
    await api.delete(`/courses/topics/${t.id}`);
    showToast('Topic deleted');
    loadCourseDetail(managingCourse.id);
  }

  // ---- Inline Learning Material Handlers ----
  async function handleUploadMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadTarget || !matFiles || matFiles.length === 0) {
      return showToast('Select at least one PDF, DOC, or DOCX file', 'error');
    }
    setUploadingMat(true);
    try {
      const fd = new FormData();
      fd.append('courseId', String(managingCourse.id));
      fd.append('chapterId', String(uploadTarget.chapterId));
      fd.append('topicId', String(uploadTarget.topicId));
      fd.append('title', matTitle);
      fd.append('description', matDescription);
      Array.from(matFiles).forEach((f) => fd.append('files', f));

      await api.post('/materials/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('Learning material(s) uploaded');
      setUploadTarget(null);
      setMatTitle('');
      setMatDescription('');
      setMatFiles(null);
      loadCourseDetail(managingCourse.id);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Upload failed', 'error');
    } finally {
      setUploadingMat(false);
    }
  }

  async function replaceMaterial(id: number, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('changeNote', 'Replaced from Course Builder');
    try {
      await api.post(`/materials/${id}/replace`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('Material updated to new version');
      loadCourseDetail(managingCourse.id);
    } catch {
      showToast('Replace failed', 'error');
    }
  }

  async function toggleMaterial(m: any, field: 'isActive' | 'isPublished') {
    await api.patch(`/materials/${m.id}`, { [field]: !m[field] });
    showToast('Material updated');
    loadCourseDetail(managingCourse.id);
  }

  async function deleteMaterial(m: any) {
    if (!confirm(`Delete "${m.title}"?`)) return;
    await api.delete(`/materials/${m.id}`);
    showToast('Material deleted');
    loadCourseDetail(managingCourse.id);
  }

  // ---- INSIDE COURSE: CHAPTER -> TOPIC -> LEARNING CONTENT BUILDER ----
  if (managingCourse) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            data-tour="course-back"
            onClick={() => setManagingCourse(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            <ArrowLeft className="w-4 h-4" /> Back to All Courses
          </button>
          <button
            data-tour="chapter-add"
            onClick={openCreateChapter}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> Add Chapter
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-mono text-xs font-semibold">
                {managingCourse.code}
              </span>
              <span className="ml-2 text-xs text-slate-500">{managingCourse.category}</span>
              <h2 className="text-xl font-bold text-slate-900 mt-1">{managingCourse.name}</h2>
              {managingCourse.description && <p className="text-sm text-slate-500 mt-1">{managingCourse.description}</p>}
            </div>
            <div className="text-xs text-slate-500 bg-slate-50 px-3.5 py-2 rounded-xl border">
              <strong>{managingCourse.chapters?.length || 0}</strong> Chapters •{' '}
              <strong>
                {(managingCourse.chapters || []).reduce((acc: number, ch: any) => acc + (ch.topics?.length || 0), 0)}
              </strong>{' '}
              Topics
            </div>
          </div>
        </div>

        {(managingCourse.chapters || []).length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
            <Layers className="w-9 h-9 mx-auto mb-2 opacity-40" />
            <div className="text-sm font-medium text-slate-600">No chapters yet in {managingCourse.code}</div>
            <p className="text-xs mt-1">Click "Add Chapter" above to start building your course curriculum.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {managingCourse.chapters.map((ch: any) => {
              const isOpen = !!expandedChapters[ch.id];
              return (
                <div key={ch.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <button
                      onClick={() => setExpandedChapters((p) => ({ ...p, [ch.id]: !p[ch.id] }))}
                      className="flex items-center gap-3 text-left"
                    >
                      {isOpen ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-indigo-600">Chapter {ch.chapterNumber}</span>
                          <span className="text-xs text-slate-400">Seq #{ch.sequenceOrder}</span>
                          {!ch.isActive && <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px]">Inactive</span>}
                        </div>
                        <div className="font-bold text-slate-900">{ch.title}</div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        data-tour="topic-add"
                        onClick={() => openCreateTopic(ch)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Topic
                      </button>
                      <button onClick={() => openEditChapter(ch)} className="p-1.5 rounded-lg hover:bg-white text-indigo-600" title="Edit Chapter">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => deleteChapter(ch)} className="p-1.5 rounded-lg hover:bg-white text-red-600" title="Delete Chapter">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="divide-y divide-slate-100">
                      {(ch.topics || []).length === 0 ? (
                        <div className="px-5 py-6 text-xs text-slate-400 flex items-center justify-between">
                          <span>No topics in this chapter yet.</span>
                          <button onClick={() => openCreateTopic(ch)} className="text-indigo-600 font-medium hover:underline">
                            + Add first topic
                          </button>
                        </div>
                      ) : (
                        ch.topics.map((t: any) => (
                          <div key={t.id} className="px-5 py-4 space-y-3 hover:bg-slate-50/40">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-start gap-3">
                                <ListTree className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-mono text-slate-400">#{t.sequenceOrder}</span>
                                    <span className="font-semibold text-sm text-slate-900">{t.name}</span>
                                    {!t.isActive && <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px]">Inactive</span>}
                                  </div>
                                  {t.description && <div className="text-xs text-slate-500 mt-0.5">{t.description}</div>}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  data-tour="content-add"
                                  onClick={() => setUploadTarget({ chapterId: ch.id, topicId: t.id, topicName: t.name })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
                                >
                                  <Upload className="w-3.5 h-3.5" /> Add Learning Content
                                </button>
                                <button onClick={() => openEditTopic(t, ch.id)} className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600" title="Edit Topic">
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => deleteTopic(t)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-600" title="Delete Topic">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Topic Learning Content List */}
                            {(t.learningMaterials || []).length > 0 && (
                              <div className="ml-7 space-y-1.5">
                                {t.learningMaterials.map((m: any) => (
                                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                                      <div className="min-w-0">
                                        <span className="font-medium text-slate-900">{m.title}</span>
                                        <span className="ml-2 text-slate-400">
                                          {m.fileType} • {(m.fileSize / 1024).toFixed(1)} KB • v{m.currentVersion}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        onClick={() => toggleMaterial(m, 'isPublished')}
                                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${m.isPublished ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-200 text-slate-600'}`}
                                      >
                                        {m.isPublished ? 'Published' : 'Draft'}
                                      </button>
                                      <button
                                        onClick={() => toggleMaterial(m, 'isActive')}
                                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${m.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}
                                      >
                                        {m.isActive ? 'Active' : 'Inactive'}
                                      </button>
                                      {m.fileType === 'PDF' && (
                                        <button onClick={() => setPreviewMat(m)} title="Preview PDF" className="p-1 rounded-lg hover:bg-sky-50 text-sky-600">
                                          <Eye className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <a href={`/api/materials/${m.id}/file?mode=download&token=${token}`} title="Download" className="p-1 rounded-lg hover:bg-emerald-50 text-emerald-600">
                                        <Download className="w-3.5 h-3.5" />
                                      </a>
                                      <label title="Replace Document" className="p-1 rounded-lg hover:bg-amber-50 text-amber-600 cursor-pointer">
                                        <RefreshCw className="w-3.5 h-3.5" />
                                        <input
                                          type="file"
                                          accept=".pdf,.doc,.docx"
                                          className="hidden"
                                          onChange={(e) => {
                                            if (e.target.files?.[0]) replaceMaterial(m.id, e.target.files[0]);
                                          }}
                                        />
                                      </label>
                                      <button onClick={() => deleteMaterial(m)} title="Delete Material" className="p-1 rounded-lg hover:bg-red-50 text-red-600">
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Chapter Modal */}
        {chapterModal && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-900 mb-4">{editingChapter ? 'Edit Chapter' : 'Add Chapter'}</h2>
              <form onSubmit={saveChapter} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Chapter Number {!editingChapter && <span className="text-indigo-600">(Auto)</span>}
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      disabled={!editingChapter}
                      value={chapterForm.chapterNumber}
                      onChange={(e) => setChapterForm({ ...chapterForm, chapterNumber: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Sequence Order *</label>
                    <input type="number" min={1} required value={chapterForm.sequenceOrder} onChange={(e) => setChapterForm({ ...chapterForm, sequenceOrder: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Chapter Title *</label>
                  <input required value={chapterForm.title} onChange={(e) => setChapterForm({ ...chapterForm, title: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <textarea rows={3} value={chapterForm.description} onChange={(e) => setChapterForm({ ...chapterForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={chapterForm.isActive} onChange={(e) => setChapterForm({ ...chapterForm, isActive: e.target.checked })} />
                  Active
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setChapterModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Cancel</button>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Save Chapter</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Topic Modal */}
        {topicModal && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-900 mb-4">{editingTopic ? 'Edit Topic' : 'Add Topic'}</h2>
              <form onSubmit={saveTopic} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic Name *</label>
                  <input required value={topicForm.name} onChange={(e) => setTopicForm({ ...topicForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sequence Order *</label>
                  <input type="number" min={1} required value={topicForm.sequenceOrder} onChange={(e) => setTopicForm({ ...topicForm, sequenceOrder: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <textarea rows={3} value={topicForm.description} onChange={(e) => setTopicForm({ ...topicForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={topicForm.isActive} onChange={(e) => setTopicForm({ ...topicForm, isActive: e.target.checked })} />
                  Active
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setTopicModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Cancel</button>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Save Topic</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Upload Learning Content Modal */}
        {uploadTarget && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-900 mb-1">Upload Learning Content</h2>
              <p className="text-xs text-slate-500 mb-4">Topic: <strong>{uploadTarget.topicName}</strong></p>
              <form onSubmit={handleUploadMaterial} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Material Title (for single file)</label>
                  <input value={matTitle} onChange={(e) => setMatTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Lecture Notes PDF" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <textarea rows={2} value={matDescription} onChange={(e) => setMatDescription(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Select PDF, DOC, or DOCX (Multiple allowed)</label>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setMatFiles(e.target.files)}
                    className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-medium"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setUploadTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Cancel</button>
                  <button type="submit" disabled={uploadingMat} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">
                    {uploadingMat ? 'Uploading...' : 'Upload'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* PDF Preview Modal */}
        {previewMat && (
          <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden">
              <div className="px-5 py-3 border-b flex items-center justify-between">
                <h3 className="font-semibold text-slate-800">{previewMat.title}</h3>
                <button onClick={() => setPreviewMat(null)} className="px-3 py-1 rounded-lg bg-slate-100 text-sm">Close</button>
              </div>
              <iframe src={`/api/materials/${previewMat.id}/file?mode=inline&token=${token}`} className="flex-1 w-full" title={previewMat.title} />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- COURSES LIST VIEW ----
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            data-tour="courses-search"
            placeholder="Search courses by code or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
        <button
          data-tour="courses-create"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-xs"
        >
          <Plus className="w-4 h-4" /> Create Course
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Course Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Chapters / Qs</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Loading courses...</td></tr>
              ) : courses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No courses found. Create your first course to begin.
                  </td>
                </tr>
              ) : (
                courses.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td
                      onClick={() => loadCourseDetail(c.id)}
                      className="px-4 py-3 font-mono font-semibold text-indigo-600 cursor-pointer hover:underline"
                    >
                      {c.code}
                    </td>
                    <td onClick={() => loadCourseDetail(c.id)} className="px-4 py-3 cursor-pointer">
                      <div className="font-medium text-slate-900 hover:text-indigo-600">{c.name}</div>
                      {c.description && <div className="text-xs text-slate-500 line-clamp-1">{c.description}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.category}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {c._count?.chapters ?? 0} ch / {c._count?.questions ?? 0} Qs
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.isAvailable ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>
                        {c.isAvailable ? 'Available' : 'Hidden'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                        {c.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        data-tour="courses-manage"
                        onClick={() => loadCourseDetail(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-medium mr-1"
                      >
                        <Layers className="w-3.5 h-3.5" /> Manage Content
                      </button>
                      <button data-tour="courses-toggle" onClick={() => toggleActive(c)} title="Toggle Active" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                        <Power className="w-4 h-4" />
                      </button>
                      <button data-tour="courses-edit" onClick={() => openEdit(c)} title="Edit" className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button data-tour="courses-delete" onClick={() => handleDelete(c)} title="Delete" className="p-1.5 rounded-lg hover:bg-red-50 text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{editing ? 'Edit Course' : 'Create Course'}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Course Code *</label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    placeholder="CS301"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Course Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  placeholder="Computer Networks"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
                  Available for Students
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                  Active
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">
                  {editing ? 'Save Changes' : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
