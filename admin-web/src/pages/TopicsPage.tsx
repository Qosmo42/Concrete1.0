import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, ListTree } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

export function TopicsPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<{ id: number; code: string; name: string }[]>([]);
  const [chapters, setChapters] = useState<{ id: number; chapterNumber: number; title: string }[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [courseId, setCourseId] = useState(0);
  const [chapterId, setChapterId] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ name: '', description: '', sequenceOrder: 1, isActive: true });

  useEffect(() => {
    api.get('/courses', { params: { includeInactive: true } }).then((res) => {
      setCourses(res.data);
      if (res.data.length > 0) setCourseId(res.data[0].id);
    });
  }, []);

  useEffect(() => {
    if (!courseId) return;
    api.get(`/courses/${courseId}/chapters`).then((res) => {
      setChapters(res.data);
      setChapterId(res.data.length > 0 ? res.data[0].id : 0);
    });
  }, [courseId]);

  async function loadTopics() {
    if (!chapterId) {
      setTopics([]);
      return;
    }
    const res = await api.get(`/courses/chapters/${chapterId}/topics`);
    setTopics(res.data);
  }

  useEffect(() => {
    loadTopics();
  }, [chapterId]);

  function openCreate() {
    setEditing(null);
    setForm({ name: '', description: '', sequenceOrder: topics.length + 1, isActive: true });
    setModalOpen(true);
  }

  function openEdit(t: any) {
    setEditing(t);
    setForm({ name: t.name, description: t.description || '', sequenceOrder: t.sequenceOrder, isActive: t.isActive });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/courses/topics/${editing.id}`, form);
        showToast('Topic updated');
      } else {
        await api.post(`/courses/chapters/${chapterId}/topics`, form);
        showToast('Topic created');
      }
      setModalOpen(false);
      loadTopics();
    } catch {
      showToast('Failed to save topic', 'error');
    }
  }

  async function handleDelete(t: any) {
    if (!confirm(`Delete topic "${t.name}"?`)) return;
    await api.delete(`/courses/topics/${t.id}`);
    showToast('Topic deleted');
    loadTopics();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={courseId}
            onChange={(e) => setCourseId(Number(e.target.value))}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
            ))}
          </select>
          <select
            value={chapterId}
            onChange={(e) => setChapterId(Number(e.target.value))}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium"
          >
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>Ch {ch.chapterNumber}: {ch.title}</option>
            ))}
          </select>
        </div>
        <button
          onClick={openCreate}
          disabled={!chapterId}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Add Topic
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
            <tr>
              <th className="px-4 py-3">Seq</th>
              <th className="px-4 py-3">Topic Name</th>
              <th className="px-4 py-3">Materials / Questions</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {topics.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-slate-400">
                  <ListTree className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No topics in this chapter yet.
                </td>
              </tr>
            ) : (
              topics.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-slate-500 font-medium">#{t.sequenceOrder}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{t.name}</div>
                    {t.description && <div className="text-xs text-slate-500">{t.description}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {t._count?.learningMaterials ?? 0} materials / {t._count?.questions ?? 0} Qs
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${t.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {t.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button onClick={() => openEdit(t)} className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => handleDelete(t)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"><Trash2 className="w-4 h-4" /></button>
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
            <h2 className="text-lg font-bold text-slate-900 mb-4">{editing ? 'Edit Topic' : 'Add Topic'}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Topic Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sequence Order *</label>
                <input type="number" min={1} required value={form.sequenceOrder} onChange={(e) => setForm({ ...form, sequenceOrder: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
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
