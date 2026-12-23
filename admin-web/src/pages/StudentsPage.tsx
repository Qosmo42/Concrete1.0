import React, { useEffect, useState } from 'react';
import { Plus, Search, Upload, BookOpen, Power, History, Trash2, Edit2 } from 'lucide-react';
import { api } from '../lib/api';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useToast } from '../components/Toast';

export function StudentsPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [roles, setRoles] = useState<{ id: number; name: string }[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [enrollUser, setEnrollUser] = useState<any>(null);
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [historyUser, setHistoryUser] = useState<any>(null);
  const [historyData, setHistoryData] = useState<any[]>([]);

  const emptyForm = {
    name: '',
    email: '',
    password: 'Student@123',
    roleName: 'STUDENT',
    phone: '',
    institutionType: 'COLLEGE',
    institutionName: '',
    studentClass: '',
    section: '',
    department: '',
    semester: '',
    academicYear: '',
    rollNumber: '',
    guardianName: '',
    guardianPhone: '',
    dateOfBirth: '',
    address: '',
  };

  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');

  // Debounce search so typing doesn't fire an API request on every keystroke.
  const debouncedSearch = useDebouncedValue(search, 350);

  async function loadUsers() {
    const res = await api.get('/users', { params: { search: debouncedSearch, role: roleFilter, limit: 100 } });
    setUsers(res.data.data);
  }

  useEffect(() => {
    api.get('/courses', { params: { includeInactive: true } }).then((res) => setCourses(res.data));
    api.get('/users/roles').then((res) => {
      setRoles(res.data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, roleFilter]);

  function openEditUser(u: any) {
    setEditingUser(u);
    setFormError('');
    setForm({
      name: u.name || '',
      email: u.email || '',
      password: '',
      roleName: u.role || 'STUDENT',
      phone: u.phone || '',
      institutionType: u.institutionType || 'SCHOOL',
      institutionName: u.institutionName || '',
      studentClass: u.studentClass || '',
      section: u.section || '',
      department: u.department || '',
      semester: u.semester || '',
      academicYear: u.academicYear || '',
      rollNumber: u.rollNumber || '',
      guardianName: u.guardianName || '',
      guardianPhone: u.guardianPhone || '',
      dateOfBirth: u.dateOfBirth || '',
      address: u.address || '',
    });
    setCreateOpen(true);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    try {
      const payload = {
        name: form.name,
        email: form.email,
        ...(editingUser ? (form.password.trim() ? { password: form.password.trim() } : {}) : { password: form.password }),
        roleName: form.roleName,
        phone: form.phone || null,
        rollNumber: form.rollNumber || null,
        department: form.department || null,
        institutionType: form.roleName === 'STUDENT' ? form.institutionType : null,
        institutionName: form.institutionName || null,
        studentClass: form.studentClass || null,
        section: form.section || null,
        semester: form.semester || null,
        academicYear: form.academicYear || null,
        guardianName: form.guardianName || null,
        guardianPhone: form.guardianPhone || null,
        dateOfBirth: form.dateOfBirth || null,
        address: form.address || null,
      };
      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, payload);
        showToast('User updated successfully');
      } else {
        await api.post('/users', payload);
        showToast('User created successfully');
      }
      setCreateOpen(false);
      setEditingUser(null);
      setForm(emptyForm);
      loadUsers();
    } catch (err: any) {
      const data = err.response?.data;
      const fieldErrors = data?.details?.fieldErrors
        ? Object.entries(data.details.fieldErrors)
            .map(([k, v]) => `${k}: ${(v as string[]).join(', ')}`)
            .join(' | ')
        : '';
      const msg = fieldErrors ? `${data?.error || 'Validation error'}: ${fieldErrors}` : data?.error || err.message || 'Failed to create user';
      setFormError(msg);
      showToast(msg, 'error');
    }
  }

  async function toggleActive(u: any) {
    await api.put(`/users/${u.id}`, { isActive: !u.isActive });
    showToast(`User ${!u.isActive ? 'activated (login enabled)' : 'deactivated (login blocked)'}`);
    loadUsers();
  }

  async function softDeleteUser(u: any) {
    if (!confirm(`Soft delete "${u.name}"? Their login will be blocked and record archived.`)) return;
    try {
      await api.delete(`/users/${u.id}`);
      showToast('User soft deleted');
      loadUsers();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to delete user', 'error');
    }
  }

  async function saveEnrollments() {
    if (!enrollUser) return;
    await api.post(`/users/${enrollUser.id}/courses`, { courseIds: selectedCourseIds });
    showToast('Course assignments updated');
    setEnrollUser(null);
    loadUsers();
  }

  async function openHistory(u: any) {
    setHistoryUser(u);
    const res = await api.get(`/users/${u.id}/assessments`);
    setHistoryData(res.data);
  }

  async function handleBulkImport(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/users/bulk-import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast(`Imported ${res.data.imported} of ${res.data.totalRows} users`);
      loadUsers();
    } catch {
      showToast('Bulk import failed', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              placeholder="Search name, email, roll..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          >
            <option value="">All Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.name}>
                {r.name.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium cursor-pointer hover:bg-slate-50">
            <Upload className="w-4 h-4" /> Bulk Import (.csv/.xlsx)
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleBulkImport(e.target.files[0])}
            />
          </label>
          <button
            onClick={() => {
              setEditingUser(null);
              setForm(emptyForm);
              setFormError('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Add User
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#f5f8fc] border-b text-slate-600 font-semibold text-xs uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Academic Info</th>
                <th className="px-4 py-3">Enrolled Courses</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-xs text-slate-500">
                      {u.email} {u.rollNumber ? `• ${u.rollNumber}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] text-xs font-semibold">
                      {u.role.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {u.institutionName && <div className="font-medium text-slate-800">{u.institutionName}</div>}
                    <div>
                      {[
                        u.studentClass && `Class ${u.studentClass}`,
                        u.section && `Sec ${u.section}`,
                        u.department,
                        u.semester && `Sem ${u.semester}`,
                      ]
                        .filter(Boolean)
                        .join(' • ') || '-'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {u.enrollments?.length > 0 ? u.enrollments.map((c: any) => c.code).join(', ') : 'None'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button
                      onClick={() => {
                        setEnrollUser(u);
                        setSelectedCourseIds((u.enrollments || []).map((c: any) => c.id));
                      }}
                      title="Assign Courses"
                      className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600"
                    >
                      <BookOpen className="w-4 h-4" />
                    </button>
                    <button onClick={() => openHistory(u)} title="Assessment History" className="p-1.5 rounded-lg hover:bg-sky-50 text-sky-600">
                      <History className="w-4 h-4" />
                    </button>
                    <button onClick={() => openEditUser(u)} title="Edit User" className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => toggleActive(u)} title={u.isActive ? 'Block Login (Deactivate)' : 'Enable Login (Activate)'} className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600">
                      <Power className="w-4 h-4" />
                    </button>
                    <button onClick={() => softDeleteUser(u)} title="Soft Delete User" className="p-1.5 rounded-lg hover:bg-red-50 text-red-600">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal with Dynamic Roles & Optional Student Details */}
      {createOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-[#0f172a] mb-4">{editingUser ? 'Edit User' : 'Create User'}</h2>
            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium break-words">
                {formError}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="Full Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                <input required type="email" placeholder="Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                <input
                  type="password"
                  required={!editingUser}
                  placeholder={editingUser ? 'New Password (leave blank to keep)' : 'Password *'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <select value={form.roleName} onChange={(e) => setForm({ ...form, roleName: e.target.value })} className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                  {roles.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                <input placeholder="Phone (optional)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                <input placeholder="Roll / ID Number (optional)" value={form.rollNumber} onChange={(e) => setForm({ ...form, rollNumber: e.target.value })} className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>

              {/* Optional Student Academic & Personal Details */}
              {form.roleName === 'STUDENT' && (
                <div className="p-4 rounded-2xl bg-[#f5f8fc] border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#183b6d]">Student Details (All Optional)</span>
                    <div className="flex gap-1.5">
                      {(['SCHOOL', 'COLLEGE'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setForm({ ...form, institutionType: t })}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                            form.institutionType === t ? 'bg-[#183b6d] text-white' : 'bg-white border text-slate-600'
                          }`}
                        >
                          {t === 'SCHOOL' ? 'School Student' : 'College Student'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {form.institutionType === 'SCHOOL' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input placeholder="School Name" value={form.institutionName} onChange={(e) => setForm({ ...form, institutionName: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input placeholder="Class / Grade (e.g., 10)" value={form.studentClass} onChange={(e) => setForm({ ...form, studentClass: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input placeholder="Section (e.g., A)" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input placeholder="Academic Year (e.g., 2026-27)" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input type="date" placeholder="Date of Birth" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input placeholder="College / University Name" value={form.institutionName} onChange={(e) => setForm({ ...form, institutionName: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input placeholder="Department (e.g., CSE)" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input placeholder="Semester (e.g., 6)" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input placeholder="Batch / Year (e.g., 2023-2027)" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                      <input type="date" placeholder="Date of Birth" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input placeholder="Guardian / Parent Name" value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                    <input placeholder="Guardian Phone" value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                    <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm" />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-sm">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">
                  {editingUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Courses Modal */}
      {enrollUser && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-3">Assign Courses — {enrollUser.name}</h2>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {courses.map((c) => (
                <label key={c.id} className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedCourseIds.includes(c.id)}
                    onChange={(e) =>
                      setSelectedCourseIds((prev) =>
                        e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                      )
                    }
                  />
                  <span>
                    <strong className="text-indigo-600">{c.code}</strong> — {c.name}
                  </span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setEnrollUser(null)} className="px-4 py-2 rounded-xl border text-sm">
                Cancel
              </button>
              <button onClick={saveEnrollments} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assessment History Modal */}
      {historyUser && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-3">Assessment History — {historyUser.name}</h2>
            <div className="space-y-2 max-h-72 overflow-y-auto text-sm">
              {historyData.length === 0 ? (
                <div className="text-slate-400 text-center py-6">No assessment attempts yet.</div>
              ) : (
                historyData.map((a) => (
                  <div key={a.id} className="p-3 rounded-xl bg-slate-50 border text-xs flex justify-between">
                    <div>
                      <div className="font-semibold text-slate-800">{a.assessment?.title}</div>
                      <div className="text-slate-500">
                        {a.assessment?.course?.code} • Attempt #{a.attemptNumber}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-indigo-600">
                        {a.result ? `${a.result.marksObtained}/${a.result.totalMarks}` : a.status}
                      </div>
                      <div className="text-slate-500">{a.result ? `${a.result.percentage}%` : ''}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end pt-4">
              <button onClick={() => setHistoryUser(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
