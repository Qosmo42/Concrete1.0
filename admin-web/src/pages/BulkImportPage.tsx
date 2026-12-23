import React, { useEffect, useState } from 'react';
import { Upload, Download, CheckCircle2, AlertTriangle, History, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

export function BulkImportPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [courseId, setCourseId] = useState(0);
  const [questionType, setQuestionType] = useState<'MCQ' | 'THEORY'>('MCQ');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const token = localStorage.getItem('lms_admin_token') || '';

  useEffect(() => {
    api.get('/courses', { params: { includeInactive: true } }).then((res) => {
      setCourses(res.data);
      if (res.data.length > 0) setCourseId(res.data[0].id);
    });
    loadHistory();
  }, []);

  async function loadHistory() {
    const res = await api.get('/questions/import/history');
    setHistory(res.data);
  }

  async function handlePreview(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !courseId) return showToast('Select course and file', 'error');
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('courseId', String(courseId));
      fd.append('questionType', questionType);
      const res = await api.post('/questions/import/preview', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPreview(res.data);
      setRows(res.data.rows);
      loadHistory();
      showToast(`Parsed ${res.data.totalRows} rows: ${res.data.validRows} valid, ${res.data.invalidRows} invalid`);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to parse file', 'error');
    } finally {
      setLoading(false);
    }
  }

  function excludeRow(rowNumber: number) {
    setRows((prev) => prev.filter((r) => r.rowNumber !== rowNumber));
  }

  async function handleConfirmImport() {
    const validRows = rows.filter((r) => r.isValid);
    if (validRows.length === 0) return showToast('No valid rows to import', 'error');
    setLoading(true);
    try {
      const res = await api.post('/questions/import/confirm', {
        batchId: preview.batchId,
        courseId: preview.courseId,
        questionType: preview.questionType,
        rows: validRows,
      });
      showToast(res.data.message);
      setPreview(null);
      setRows([]);
      setFile(null);
      loadHistory();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Import failed', 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Templates & Upload Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Bulk Question Import (Excel / CSV)</h2>
            <p className="text-xs text-slate-500 mt-0.5">Download a template, upload your file, validate rows & duplicates, and confirm import.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/questions/import/template?type=MCQ&format=xlsx&token=${token}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-medium">
              <Download className="w-3.5 h-3.5" /> MCQ Template (.xlsx)
            </a>
            <a href={`/api/questions/import/template?type=MCQ&format=csv&token=${token}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-medium">
              <Download className="w-3.5 h-3.5" /> MCQ (.csv)
            </a>
            <a href={`/api/questions/import/template?type=THEORY&format=xlsx&token=${token}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 text-purple-700 text-xs font-medium">
              <Download className="w-3.5 h-3.5" /> Theory Template (.xlsx)
            </a>
          </div>
        </div>

        <form onSubmit={handlePreview} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">1. Question Type</label>
            <select value={questionType} onChange={(e) => setQuestionType(e.target.value as 'MCQ' | 'THEORY')} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
              <option value="MCQ">MCQ Questions</option>
              <option value="THEORY">Theory Questions</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">2. Target Course</label>
            <select value={courseId} onChange={(e) => setCourseId(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">3. Upload .xlsx or .csv</label>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-600 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-slate-100 file:font-medium" />
          </div>
          <button type="submit" disabled={loading} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium">
            <Upload className="w-4 h-4" /> {loading ? 'Parsing...' : 'Parse & Validate'}
          </button>
        </form>
      </div>

      {/* Preview Table */}
      {preview && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-semibold text-slate-800">Total: {rows.length}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">Valid: {rows.filter((r) => r.isValid).length}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 font-medium">Invalid/Duplicate: {rows.filter((r) => !r.isValid).length}</span>
            </div>
            <div className="flex items-center gap-2">
              {preview.invalidRows > 0 && (
                <a href={`/api/questions/import/${preview.batchId}/errors?token=${token}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-medium">
                  <Download className="w-3.5 h-3.5" /> Download Error Report
                </a>
              )}
              <button
                onClick={handleConfirmImport}
                disabled={loading || rows.filter((r) => r.isValid).length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" /> Confirm Import ({rows.filter((r) => r.isValid).length} Valid)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96 border rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Ch / Topic</th>
                  <th className="px-3 py-2">Statement</th>
                  <th className="px-3 py-2">Validation Errors</th>
                  <th className="px-3 py-2 text-right">Exclude</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.rowNumber} className={r.isValid ? 'bg-white' : 'bg-red-50/50'}>
                    <td className="px-3 py-2 font-mono">{r.rowNumber}</td>
                    <td className="px-3 py-2">
                      {r.isValid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium"><CheckCircle2 className="w-3.5 h-3.5" /> Valid</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium"><AlertTriangle className="w-3.5 h-3.5" /> {r.errorType}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">Ch {r.chapterNumber} / {r.topicName}</td>
                    <td className="px-3 py-2 max-w-xs truncate">{r.statement}</td>
                    <td className="px-3 py-2 text-red-600">{r.errors?.join('; ')}</td>
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => excludeRow(r.rowNumber)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import History */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6">
        <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2"><History className="w-4 h-4" /> Import History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-slate-600">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">File</th>
                <th className="px-3 py-2">Course / Type</th>
                <th className="px-3 py-2">Total / Valid / Invalid / Dup</th>
                <th className="px-3 py-2">Imported</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Error Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="px-3 py-2 text-slate-500">{new Date(h.createdAt).toLocaleString()}</td>
                  <td className="px-3 py-2 font-medium">{h.fileName}</td>
                  <td className="px-3 py-2">{h.course?.code} ({h.questionType})</td>
                  <td className="px-3 py-2">{h.totalRows} / {h.validRows} / {h.invalidRows} / {h.duplicateRows}</td>
                  <td className="px-3 py-2 font-semibold text-emerald-700">{h.importedCount}</td>
                  <td className="px-3 py-2">{h.status}</td>
                  <td className="px-3 py-2 text-right">
                    {h.invalidRows > 0 && (
                      <a href={`/api/questions/import/${h.id}/errors?token=${token}`} className="text-indigo-600 hover:underline">Download</a>
                    )}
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
