import { useEffect, useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';

export function ApplicantProfilePage() {
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    date_of_birth: '',
    gender: '',
    nationality: '',
    address: '',
    city: '',
    state: '',
    postal_code: '',
    high_school: '',
    graduation_year: '2026',
    gpa: '',
    test_score_type: 'SAT',
    test_score: '',
    emergency_contact: '',
    bio: '',
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    api.get('/applications/applicants/me')
      .then((res) => {
        const d = res.data || {};
        setForm({
          full_name: d.full_name || '',
          phone: d.phone || '',
          date_of_birth: d.date_of_birth || '',
          gender: d.gender || '',
          nationality: d.nationality || '',
          address: d.address || '',
          city: d.city || '',
          state: d.state || '',
          postal_code: d.postal_code || '',
          high_school: d.high_school || '',
          graduation_year: d.graduation_year ? String(d.graduation_year) : '2026',
          gpa: d.gpa !== null && d.gpa !== undefined ? String(d.gpa) : '',
          test_score_type: d.test_score_type || 'SAT',
          test_score: d.test_score || '',
          emergency_contact: d.emergency_contact || '',
          bio: d.bio || '',
        });
      })
      .catch((err) => setToast({ type: 'error', text: extractErrorMessage(err) }));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/applications/applicants/me', form);
      await refreshUser();
      setToast({ type: 'success', text: 'Applicant profile saved to database.' });
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Applicant Profile">
      <form onSubmit={handleSubmit} className="max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold">Personal Details</h2>
          <p className="text-xs text-slate-500 mt-0.5">Saved permanently in SQLite and reused across all program applications.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date of Birth</label>
              <input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Gender</label>
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="">Select</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Non-binary">Non-binary</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Nationality</label>
              <input value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Emergency Contact</label>
              <input value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Mailing Address</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Street Address</label>
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">City</label>
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">State / Postal</label>
              <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="TX" />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Academic Record</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Previous School / University</label>
              <input value={form.high_school} onChange={(e) => setForm({ ...form, high_school: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Graduation Year</label>
              <input type="number" value={form.graduation_year} onChange={(e) => setForm({ ...form, graduation_year: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">GPA (0.0 – 4.0)</label>
              <input type="number" step="0.01" min="0" max="4" value={form.gpa} onChange={(e) => setForm({ ...form, gpa: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Test Type</label>
              <select value={form.test_score_type} onChange={(e) => setForm({ ...form, test_score_type: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="SAT">SAT</option>
                <option value="ACT">ACT</option>
                <option value="GRE">GRE</option>
                <option value="GMAT">GMAT</option>
                <option value="IELTS">IELTS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Test Score</label>
              <input value={form.test_score} onChange={(e) => setForm({ ...form, test_score: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" placeholder="1480" />
            </div>
          </div>
          <div className="mt-4">
            <label className="block text-xs font-medium mb-1">Short Academic Biography</label>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg">
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
