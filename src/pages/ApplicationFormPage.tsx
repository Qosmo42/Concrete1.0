import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Save, RotateCcw } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { Program } from '../types';
import { useAuth } from '../context/AuthContext';
import { clearApplicationDraft, getApplicationDraft, saveApplicationDraft } from '../utils/storage';

export function ApplicationFormPage() {
  const { prefs } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [programs, setPrograms] = useState<Program[]>([]);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [form, setForm] = useState({
    program_id: searchParams.get('program_id') || '',
    intake_term: prefs.defaultIntake || 'Fall 2026',
    statement_of_purpose: '',
    extracurriculars: '',
    academic_highlights: '',
    fee_waiver_requested: false,
    fee_waiver_reason: '',
  });

  useEffect(() => {
    api.get<Program[]>('/programs').then((res) => setPrograms(res.data)).catch(() => {});
    const draft = getApplicationDraft();
    if (draft && !searchParams.get('program_id')) {
      setForm({
        program_id: draft.program_id,
        intake_term: draft.intake_term,
        statement_of_purpose: draft.statement_of_purpose,
        extracurriculars: draft.extracurriculars,
        academic_highlights: draft.academic_highlights,
        fee_waiver_requested: draft.fee_waiver_requested,
        fee_waiver_reason: draft.fee_waiver_reason,
      });
      setDraftSavedAt(draft.savedAt);
    }
  }, []);

  const selectedProgram = programs.find((p) => String(p.id) === String(form.program_id));

  const handleSaveDraft = () => {
    saveApplicationDraft(form);
    const now = new Date().toISOString();
    setDraftSavedAt(now);
    setToast({ type: 'success', text: 'Draft saved in Browser Local Storage.' });
  };

  const handleClearDraft = () => {
    clearApplicationDraft();
    setDraftSavedAt(null);
    setForm({
      program_id: '',
      intake_term: prefs.defaultIntake || 'Fall 2026',
      statement_of_purpose: '',
      extracurriculars: '',
      academic_highlights: '',
      fee_waiver_requested: false,
      fee_waiver_reason: '',
    });
    setToast({ type: 'success', text: 'Local draft cleared.' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.program_id) {
      setToast({ type: 'error', text: 'Please select an academic program.' });
      return;
    }
    if (form.statement_of_purpose.trim().length < 20) {
      setToast({ type: 'error', text: 'Statement of purpose must be at least 20 characters.' });
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/applications', {
        ...form,
        program_id: Number(form.program_id),
      });
      clearApplicationDraft();
      setToast({ type: 'success', text: 'Application submitted successfully to SQLite database.' });
      setTimeout(() => navigate('/applications'), 900);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="Application Form">
      <div className="max-w-4xl space-y-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">Centralized Program Application</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {draftSavedAt
                ? `Draft restored from Local Storage (saved ${new Date(draftSavedAt).toLocaleString()})`
                : 'Save incomplete drafts locally at any time before final submission to the SQL database.'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleSaveDraft} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </button>
            <button type="button" onClick={handleClearDraft} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Academic Program</label>
              <select
                required
                value={form.program_id}
                onChange={(e) => setForm({ ...form, program_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
              >
                <option value="">Choose a program</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.degree_level})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Intake Term</label>
              <select
                value={form.intake_term}
                onChange={(e) => setForm({ ...form, intake_term: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Fall 2026">Fall 2026</option>
                <option value="Spring 2027">Spring 2027</option>
                <option value="Fall 2027">Fall 2027</option>
              </select>
            </div>
          </div>

          {selectedProgram && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">{selectedProgram.name} — Program Checklist Preview</div>
              <div className="text-slate-600 dark:text-slate-300">{selectedProgram.requirements}</div>
              <div className="text-slate-500 pt-1">
                Application Fee: <span className="font-mono">${selectedProgram.application_fee}</span> · Deadline: <span className="font-mono">{selectedProgram.application_deadline}</span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Statement of Purpose *</label>
            <textarea
              required
              rows={5}
              value={form.statement_of_purpose}
              onChange={(e) => setForm({ ...form, statement_of_purpose: e.target.value })}
              placeholder="Describe your academic goals, relevant preparation, and why this program aligns with your plans..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Academic Honors &amp; Highlights</label>
              <textarea
                rows={3}
                value={form.academic_highlights}
                onChange={(e) => setForm({ ...form, academic_highlights: e.target.value })}
                placeholder="AP awards, olympiads, dean's list, research projects..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Extracurriculars &amp; Leadership</label>
              <textarea
                rows={3}
                value={form.extracurriculars}
                onChange={(e) => setForm({ ...form, extracurriculars: e.target.value })}
                placeholder="Clubs, athletics, volunteering, internships..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.fee_waiver_requested}
                onChange={(e) => setForm({ ...form, fee_waiver_requested: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              Request an application fee waiver
            </label>
            {form.fee_waiver_requested && (
              <textarea
                rows={2}
                value={form.fee_waiver_reason}
                onChange={(e) => setForm({ ...form, fee_waiver_reason: e.target.value })}
                placeholder="Briefly state the reason for requesting a fee waiver..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={handleSaveDraft} className="px-4 py-2.5 text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">
              Save Draft Locally
            </button>
            <button type="submit" disabled={submitting} className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg">
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
