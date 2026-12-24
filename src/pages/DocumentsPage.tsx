import { useEffect, useState } from 'react';
import { Upload, Download } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { ApplicationSummary } from '../types';
import { useAuth } from '../context/AuthContext';

interface DocRow {
  id: number;
  application_id: number;
  application_number: string;
  applicant_name?: string;
  program_name: string;
  doc_type: string;
  original_name: string;
  file_size: number;
  verification_status: string;
  reviewer_note: string;
  uploaded_at: string;
}

export function DocumentsPage() {
  const { user } = useAuth();
  const isStaff = ['Admin', 'Admission Officer', 'Reviewer / Faculty'].includes(user?.role || '');
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [appId, setAppId] = useState('');
  const [docType, setDocType] = useState('Transcript');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadData = async () => {
    try {
      const [docsRes, appsRes] = await Promise.all([
        api.get<DocRow[]>('/applications/docs/all'),
        api.get<ApplicationSummary[]>('/applications'),
      ]);
      setDocs(docsRes.data);
      setApps(appsRes.data);
      if (!appId && appsRes.data.length > 0) setAppId(String(appsRes.data[0].id));
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appId || !file) {
      setToast({ type: 'error', text: 'Please select an application and a file.' });
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('doc_type', docType);
      await api.post(`/applications/${appId}/documents`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setFile(null);
      setToast({ type: 'success', text: 'Document uploaded and checklist updated.' });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    } finally {
      setUploading(false);
    }
  };

  const downloadDoc = async (doc: DocRow) => {
    try {
      const res = await api.get(`/applications/documents/${doc.id}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.original_name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const verifyDoc = async (docId: number, status: string) => {
    try {
      await api.patch(`/applications/documents/${docId}/verify`, {
        verification_status: status,
        reviewer_note: status === 'Verified' ? 'Reviewed and accepted by admissions' : 'Please re-upload an official copy',
      });
      setToast({ type: 'success', text: `Document marked ${status}.` });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Documents & Transcripts">
      <div className="space-y-6">
        <form onSubmit={handleUpload} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold mb-4">Upload Supporting Document</h2>
          <div className="grid sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium mb-1">Application</label>
              <select value={appId} onChange={(e) => setAppId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>{a.application_number} — {a.program_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Document Type</label>
              <select value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {['Transcript', 'Certificate', 'ID Proof', 'Statement of Purpose', 'Recommendation Letter', 'Financial Document'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">File (PDF, PNG, JPG, TXT, DOC)</label>
              <input
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 dark:file:bg-blue-950 dark:file:text-blue-300"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={uploading} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Document'}
            </button>
          </div>
        </form>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">File</th>
                  <th className="text-left px-5 py-3 font-medium">Application</th>
                  <th className="text-left px-5 py-3 font-medium">Type</th>
                  <th className="text-right px-5 py-3 font-medium">Size</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {docs.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500">No documents uploaded yet.</td></tr>
                ) : (
                  docs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3">
                        <div className="font-medium">{d.original_name}</div>
                        {d.reviewer_note && <div className="text-xs text-slate-500">{d.reviewer_note}</div>}
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <div className="font-mono">{d.application_number}</div>
                        {d.applicant_name && <div className="text-slate-500">{d.applicant_name}</div>}
                      </td>
                      <td className="px-5 py-3 text-xs">{d.doc_type}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">{Math.max(1, Math.round(d.file_size / 1024))} KB</td>
                      <td className="px-5 py-3"><StatusBadge status={d.verification_status} /></td>
                      <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button onClick={() => downloadDoc(d)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                        {isStaff && (
                          <>
                            <button onClick={() => verifyDoc(d.id, 'Verified')} className="px-2 py-1 text-xs text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-50">Verify</button>
                            <button onClick={() => verifyDoc(d.id, 'Missing')} className="px-2 py-1 text-xs text-amber-700 border border-amber-200 rounded hover:bg-amber-50">Flag Missing</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
