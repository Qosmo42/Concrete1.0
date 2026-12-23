import React, { useEffect, useState } from 'react';
import { Upload, FileText, Download, Eye, RefreshCw, History, Trash2, Power } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

export function MaterialsPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [chapters, setChapters] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);

  const [courseId, setCourseId] = useState(0);
  const [chapterId, setChapterId] = useState(0);
  const [topicId, setTopicId] = useState(0);

  const [uploadModal, setUploadModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState(false);

  const [previewMat, setPreviewMat] = useState<any>(null);
  const [versionsMat, setVersionsMat] = useState<any>(null);
  const [replaceId, setReplaceId] = useState<number | null>(null);

  const token = localStorage.getItem('lms_admin_token') || '';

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

  useEffect(() => {
    if (!chapterId) {
      setTopics([]);
      setTopicId(0);
      return;
    }
    api.get(`/courses/chapters/${chapterId}/topics`).then((res) => {
      setTopics(res.data);
      setTopicId(res.data.length > 0 ? res.data[0].id : 0);
    });
  }, [chapterId]);

  async function loadMaterials() {
    const res = await api.get('/materials', {
      params: {
        ...(courseId ? { courseId } : {}),
        ...(chapterId ? { chapterId } : {}),
        ...(topicId ? { topicId } : {}),
      },
    });
    setMaterials(res.data);
  }

  useEffect(() => {
    loadMaterials();
  }, [courseId, chapterId, topicId]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!files || files.length === 0) return showToast('Select at least one file', 'error');
    if (!courseId || !chapterId || !topicId) return showToast('Select Course, Chapter, and Topic', 'error');

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('courseId', String(courseId));
      fd.append('chapterId', String(chapterId));
      fd.append('topicId', String(topicId));
      fd.append('title', title);
      fd.append('description', description);
      Array.from(files).forEach((f) => fd.append('files', f));

      await api.post('/materials/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('Learning material(s) uploaded successfully');
      setUploadModal(false);
      setTitle('');
      setDescription('');
      setFiles(null);
      loadMaterials();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleReplaceFile(id: number, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('changeNote', 'Replaced via Admin Portal');
    try {
      await api.post(`/materials/${id}/replace`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('New version uploaded');
      setReplaceId(null);
      loadMaterials();
    } catch {
      showToast('Replace failed', 'error');
    }
  }

  async function toggleMaterial(m: any, field: 'isActive' | 'isPublished') {
    await api.patch(`/materials/${m.id}`, { [field]: !m[field] });
    showToast('Material updated');
    loadMaterials();
  }

  async function deleteMaterial(m: any) {
    if (!confirm(`Delete "${m.title}"?`)) return;
    await api.delete(`/materials/${m.id}`);
    showToast('Material deleted');
    loadMaterials();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-3">
          <select value={courseId} onChange={(e) => setCourseId(Number(e.target.value))} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value={0}>All Courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
          </select>
          <select value={chapterId} onChange={(e) => setChapterId(Number(e.target.value))} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value={0}>All Chapters</option>
            {chapters.map((ch) => <option key={ch.id} value={ch.id}>Ch {ch.chapterNumber}: {ch.title}</option>)}
          </select>
          <select value={topicId} onChange={(e) => setTopicId(Number(e.target.value))} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value={0}>All Topics</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>

        <button
          onClick={() => setUploadModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
        >
          <Upload className="w-4 h-4" /> Upload Material (PDF/DOC/DOCX)
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-3">Title & File</th>
                <th className="px-4 py-3">Mapped Hierarchy</th>
                <th className="px-4 py-3">Version</th>
                <th className="px-4 py-3">Uploaded By</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No learning materials uploaded for this filter.
                  </td>
                </tr>
              ) : (
                materials.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{m.title}</div>
                      <div className="text-xs text-slate-500">
                        {m.fileType} • {(m.fileSize / 1024).toFixed(1)} KB • {m.originalName}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <span className="font-semibold text-indigo-600">{m.course?.code}</span> → Ch {m.chapter?.chapterNumber} → {m.topic?.name}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setVersionsMat(m)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                      >
                        <History className="w-3 h-3" /> v{m.currentVersion}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{m.uploadedBy?.name}</div>
                      <div className="text-slate-400">{new Date(m.createdAt).toLocaleDateString()}</div>
                    </td>
                    <td className="px-4 py-3 space-x-1">
                      <button
                        onClick={() => toggleMaterial(m, 'isPublished')}
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${m.isPublished ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}
                      >
                        {m.isPublished ? 'Published' : 'Draft'}
                      </button>
                      <button
                        onClick={() => toggleMaterial(m, 'isActive')}
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${m.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}
                      >
                        {m.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      {m.fileType === 'PDF' && (
                        <button onClick={() => setPreviewMat(m)} title="Preview PDF" className="p-1.5 rounded-lg hover:bg-sky-50 text-sky-600">
                          <Eye className="w-4 h-4" />
                        </button>
                      )}
                      <a
                        href={`/api/materials/${m.id}/file?mode=download&token=${token}`}
                        title="Download"
                        className="inline-flex p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <label title="Replace Document" className="inline-flex p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 cursor-pointer">
                        <RefreshCw className="w-4 h-4" />
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) handleReplaceFile(m.id, e.target.files[0]);
                          }}
                        />
                      </label>
                      <button onClick={() => toggleMaterial(m, 'isActive')} title="Toggle Active" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                        <Power className="w-4 h-4" />
                      </button>
                      <button onClick={() => deleteMaterial(m)} title="Delete" className="p-1.5 rounded-lg hover:bg-red-50 text-red-600">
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

      {/* Upload Modal */}
      {uploadModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Upload Learning Material(s)</h2>
            <form onSubmit={handleUpload} className="space-y-4">
              <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl">
                Mapping to: <strong>{courses.find((c) => c.id === courseId)?.code || 'Select Course'}</strong> → Chapter{' '}
                <strong>{chapters.find((c) => c.id === chapterId)?.chapterNumber || '-'}</strong> →{' '}
                <strong>{topics.find((t) => t.id === topicId)?.name || 'Select Topic'}</strong>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Material Title (for single file)</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., OSI Model Lecture Notes" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Select PDF, DOC, or DOCX (Multiple allowed)</label>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => setFiles(e.target.files)}
                  className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-medium"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setUploadModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Cancel</button>
                <button type="submit" disabled={uploading} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">
                  {uploading ? 'Uploading...' : 'Upload'}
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
            <iframe
              src={`/api/materials/${previewMat.id}/file?mode=inline&token=${token}`}
              className="flex-1 w-full"
              title={previewMat.title}
            />
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {versionsMat && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 className="font-bold text-slate-900 mb-3">Version History — {versionsMat.title}</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(versionsMat.versions || []).map((v: any) => (
                <div key={v.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="font-semibold text-slate-800">Version {v.version} — {v.originalName}</div>
                  <div className="text-slate-500 mt-0.5">{v.changeNote} • {new Date(v.createdAt).toLocaleString()}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => setVersionsMat(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
