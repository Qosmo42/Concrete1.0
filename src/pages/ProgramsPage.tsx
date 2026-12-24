import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, X } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { SafeImage } from '../components/ui/SafeImage';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { Program } from '../types';
import { useAuth } from '../context/AuthContext';

const emptyForm = {
  code: '',
  name: '',
  department: 'Engineering & Computing',
  degree_level: 'Undergraduate',
  duration_years: 4,
  tuition_per_year: 32000,
  application_fee: 75,
  seat_capacity: 60,
  application_deadline: '2026-07-15',
  requirements: '',
  description: '',
};

export function ProgramsPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'Admin' || user?.role === 'Admission Officer';
  const [programs, setPrograms] = useState<Program[]>([]);
  const [search, setSearch] = useState('');
  const [degree, setDegree] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Program | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadPrograms = async () => {
    try {
      const { data } = await api.get<Program[]>('/programs', { params: { search, degree } });
      setPrograms(data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadPrograms();
  }, [search, degree]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (p: Program) => {
    setEditing(p);
    setForm({
      code: p.code,
      name: p.name,
      department: p.department,
      degree_level: p.degree_level,
      duration_years: p.duration_years,
      tuition_per_year: p.tuition_per_year,
      application_fee: p.application_fee,
      seat_capacity: p.seat_capacity,
      application_deadline: p.application_deadline,
      requirements: p.requirements,
      description: p.description,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/programs/${editing.id}`, form);
        setToast({ type: 'success', text: 'Program updated successfully.' });
      } else {
        await api.post('/programs', form);
        setToast({ type: 'success', text: 'New academic program created.' });
      }
      setModalOpen(false);
      loadPrograms();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const handleDelete = async (p: Program) => {
    try {
      await api.delete(`/programs/${p.id}`);
      setToast({ type: 'success', text: `Deleted ${p.name}.` });
      loadPrograms();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Academic Programs">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search programs or codes..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              {['All', 'Undergraduate', 'Graduate'].map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setDegree(lvl)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    degree === lvl
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {canManage && (
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Program
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {programs.map((p) => (
            <div key={p.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="h-40 overflow-hidden bg-slate-100 dark:bg-slate-800">
                <SafeImage src={p.image_url} alt={p.name} fallbackLabel={p.name} />
              </div>
              <div className="p-5 flex-1 flex flex-col">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {p.code} · {p.degree_level} · {p.duration_years} yrs
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white mt-1">{p.name}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 flex-1">{p.description}</p>
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <div className="flex justify-between">
                    <span>Tuition / Year</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">${p.tuition_per_year.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Application Fee</span>
                    <span className="font-mono tabular-nums">${p.application_fee}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Deadline</span>
                    <span className="font-mono tabular-nums">{p.application_deadline}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Applications / Seats</span>
                    <span className="font-mono tabular-nums">{p.application_count || 0} / {p.seat_capacity}</span>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <Link
                    to={`/apply?program_id=${p.id}`}
                    className="flex-1 text-center py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    Apply Now
                  </Link>
                  {canManage && (
                    <>
                      <button
                        onClick={() => openEdit(p)}
                        className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Pencil className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                      </button>
                      {user?.role === 'Admin' && (
                        <button
                          onClick={() => handleDelete(p)}
                          className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          aria-label={`Delete ${p.name}`}
                        >
                          <Trash2 className="w-4 h-4 text-rose-600" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold">{editing ? 'Edit Program' : 'Create Academic Program'}</h2>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-500 hover:text-slate-800"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Program Code</label>
                  <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="BSAI-2026" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Degree Level</label>
                  <select value={form.degree_level} onChange={(e) => setForm({ ...form, degree_level: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="Undergraduate">Undergraduate</option>
                    <option value="Graduate">Graduate</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Program Name</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Department</label>
                  <input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Application Deadline</label>
                  <input required type="date" value={form.application_deadline} onChange={(e) => setForm({ ...form, application_deadline: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Years</label>
                  <input type="number" step="0.5" value={form.duration_years} onChange={(e) => setForm({ ...form, duration_years: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tuition ($)</label>
                  <input type="number" value={form.tuition_per_year} onChange={(e) => setForm({ ...form, tuition_per_year: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Fee ($)</label>
                  <input type="number" value={form.application_fee} onChange={(e) => setForm({ ...form, application_fee: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Seats</label>
                  <input type="number" value={form.seat_capacity} onChange={(e) => setForm({ ...form, seat_capacity: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Admission Requirements</label>
                <textarea rows={2} value={form.requirements} onChange={(e) => setForm({ ...form, requirements: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Save Program</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
