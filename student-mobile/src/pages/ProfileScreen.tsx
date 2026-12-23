import React, { useState } from 'react';
import { LogOut, User, KeyRound } from 'lucide-react';
import { api, StudentUser } from '../lib/api';

export function ProfileScreen({
  user,
  onUpdate,
  onLogout,
}: {
  user: StudentUser;
  onUpdate: (u: StudentUser) => void;
  onLogout: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [department, setDepartment] = useState(user.department || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await api.put('/auth/profile', { name, phone, department });
    onUpdate(res.data);
    setMsg('Profile updated!');
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setMsg('Password changed!');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err: any) {
      setMsg(err.response?.data?.error || 'Failed to change password');
    }
  }

  return (
    <div className="p-4 space-y-4">
      <div className="bg-white p-5 rounded-3xl border border-slate-200 flex items-center gap-3.5">
        <div className="w-14 h-14 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xl">
          {user.name.charAt(0).toUpperCase()}
        </div>
        <div>
          <div className="font-bold text-slate-900">{user.name}</div>
          <div className="text-xs text-slate-500">{user.email}</div>
          {user.rollNumber && <div className="text-xs font-medium text-indigo-600 mt-0.5">{user.rollNumber}</div>}
        </div>
      </div>

      {msg && <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-700 text-xs font-medium">{msg}</div>}

      <form onSubmit={saveProfile} className="bg-white p-4 rounded-3xl border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5"><User className="w-4 h-4 text-indigo-600" /> Edit Profile</h3>
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
        <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Department" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
        <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Save Changes</button>
      </form>

      <form onSubmit={changePassword} className="bg-white p-4 rounded-3xl border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5"><KeyRound className="w-4 h-4 text-indigo-600" /> Change Password</h3>
        <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current Password" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
        <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New Password" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
        <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold">Update Password</button>
      </form>

      <button onClick={onLogout} className="w-full py-3 rounded-2xl bg-red-50 text-red-700 font-semibold text-sm flex items-center justify-center gap-2 border border-red-200">
        <LogOut className="w-4 h-4" /> Sign Out
      </button>
    </div>
  );
}
