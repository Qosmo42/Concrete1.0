import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Layers } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

interface CourseOption {
  id: number;
  code: string;
  name: string;
}

interface Chapter {
  id: number;
  courseId: number;
  chapterNumber: number;
  title: string;
  description: string | null;
  sequenceOrder: number;
  isActive: boolean;
  _count?: { topics: number; questions: number };
}

export function ChaptersPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Chapter | null>(null);
  const [form, setForm] = useState({ chapterNumber: 1, title: '', description: '', sequenceOrder: 1, isActive: true });

  useEffect(() => {
    api.get('/courses', { params: { includeInactive: true } }).then((res) => {
      setCourses(res.data);
      if (res.data.length > 0) setSelectedCourseId(res.data[0].id);
    });
  }, []);

  async function loadChapters() {
    if (!selectedCourseId) return;
    const res = await api.get(`/courses/${selectedCourseId}/chapters`);
    setChapters(res.data);
  }

  useEffect(() => {
    loadChapters();
  }, [selectedCourseId]);

  function openCreate() {
    setEditing(null);
    const nextNum = Math.max(0, ...chapters.map((c) => c.chapterNumber || 0)) + 1;
    const nextSeq = Math.max(0, ...chapters.map((c) => c.sequenceOrder || 0)) + 1;
    setForm({ chapterNumber: nextNum, title: '', description: '', sequenceOrder: nextSeq, isActive: true });
    setModalOpen(true);
  }

  function openEdit(ch: Chapter) {
    setEditing(ch);
    setForm({
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      description: ch.description || '',
      sequenceOrder: ch.sequenceOrder,
      isActive: ch.isActive,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/courses/chapters/${editing.id}`, form);
        showToast('Chapter updated');
      } else {
        const { chapterNumber: _auto, ...createPayload } = form;
        await api.post(`/courses/${selectedCourseId}/chapters`, createPayload);
        showToast('Chapter created');
      }
      setModalOpen(false);
      loadChapters();
    } catch {
      showToast('Failed to save chapter', 'error');
    }
  }

  async function handleDelete(ch: Chapter) {
    if (!confirm(`Delete chapter "${ch.title}"?`)) return;
    await api.delete(`/courses/chapters/${ch.id}`);
    showToast('Chapter deleted');
    loadChapters();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium text-slate-700">Course:</label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
            ))}
          </select>
        </div>
        <button
          onClick={openCreate}
          disabled={!selectedCourseId}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Add Chapter
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
            <tr>
              <th className="px-4 py-3">Ch #</th>
              <th className="px-4 py-3">Sequence</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Topics / Questions</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {chapters.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                  <Layers className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No chapters in this course yet.
                </td>
              </tr>
            ) : (
              chapters.map((ch) => (
                <tr key={ch.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-indigo-600">Chapter {ch.chapterNumber}</td>
                  <td className="px-4 py-3 text-slate-500">#{ch.sequenceOrder}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{ch.title}</div>
                    {ch.description && <div className="text-xs text-slate-500">{ch.description}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {ch._count?.topics ?? 0} topics / {ch._count?.questions ?? 0} Qs
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${ch.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {ch.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button onClick={() => openEdit(ch)} className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(ch)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-600">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{editing ? 'Edit Chapter' : 'Add Chapter'}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Chapter Number {!editing && <span className="text-indigo-600">(Auto)</span>}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    disabled={!editing}
                    value={form.chapterNumber}
                    onChange={(e) => setForm({ ...form, chapterNumber: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sequence Order *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.sequenceOrder}
                    onChange={(e) => setForm({ ...form, sequenceOrder: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Chapter Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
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
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Active
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
