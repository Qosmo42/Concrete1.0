import { useEffect, useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../services/api';
import { User } from '../types';

export function SettingsPage() {
  const { user, refreshUser, theme, toggleTheme, prefs, updatePrefs } = useAuth();
  const [profile, setProfile] = useState({ full_name: user?.full_name || '', phone: user?.phone || '', department: user?.department || '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [users, setUsers] = useState<User[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (user?.role === 'Admin') {
      api.get<User[]>('/auth/users').then((r) => setUsers(r.data)).catch(() => {});
    }
  }, [user?.role]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/auth/profile', profile);
      await refreshUser();
      setToast({ type: 'success', text: 'Account profile updated.' });
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/auth/password', pw);
      setPw({ currentPassword: '', newPassword: '' });
      setToast({ type: 'success', text: 'Password updated successfully.' });
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const toggleUserStatus = async (u: User) => {
    const next = u.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await api.patch(`/auth/users/${u.id}/status`, { status: next });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, status: next } : x)));
      setToast({ type: 'success', text: `${u.full_name} set to ${next}.` });
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="User Profile & Settings">
      <div className="space-y-6 max-w-4xl">
        <div className="grid md:grid-cols-2 gap-6">
          <form onSubmit={saveProfile} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold">Account Profile</h2>
            <input required value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} placeholder="Full Name" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="Phone" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input value={profile.department} onChange={(e) => setProfile({ ...profile, department: e.target.value })} placeholder="Department" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Save Changes</button>
          </form>

          <form onSubmit={changePassword} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold">Change Password</h2>
            <input type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} placeholder="Current Password" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="password" required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} placeholder="New Password (min 6 chars)" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Update Password</button>
          </form>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold">Display Preferences (Saved in Local Storage)</h2>
          <div className="flex flex-wrap items-center justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-sm font-medium">Interface Theme</div>
              <div className="text-xs text-slate-500">Current: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</div>
            </div>
            <button onClick={toggleTheme} className="px-4 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">
              Toggle Theme
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-sm font-medium">Compact Table Rows</div>
              <div className="text-xs text-slate-500">Show more rows per viewport in tracking tables.</div>
            </div>
            <input type="checkbox" checked={prefs.compactTables} onChange={(e) => updatePrefs({ compactTables: e.target.checked })} className="w-4 h-4 rounded text-blue-700" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 py-2">
            <div>
              <div className="text-sm font-medium">Default Application Intake</div>
              <div className="text-xs text-slate-500">Pre-selected term on new applications.</div>
            </div>
            <select value={prefs.defaultIntake} onChange={(e) => updatePrefs({ defaultIntake: e.target.value })} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="Fall 2026">Fall 2026</option>
              <option value="Spring 2027">Spring 2027</option>
              <option value="Fall 2027">Fall 2027</option>
            </select>
          </div>
        </div>

        {user?.role === 'Admin' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Portal Users Directory</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Name</th>
                    <th className="text-left px-5 py-3 font-medium">Email</th>
                    <th className="text-left px-5 py-3 font-medium">Role</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                    <th className="text-right px-5 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-3 font-medium">{u.full_name}</td>
                      <td className="px-5 py-3 text-xs font-mono">{u.email}</td>
                      <td className="px-5 py-3 text-xs">{u.role}</td>
                      <td className="px-5 py-3"><StatusBadge status={u.status} /></td>
                      <td className="px-5 py-3 text-right">
                        {u.id !== user.id && (
                          <button onClick={() => toggleUserStatus(u)} className="text-xs text-blue-700 dark:text-blue-400 hover:underline">
                            {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
