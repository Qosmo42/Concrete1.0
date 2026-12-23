import React, { useEffect, useState } from 'react';
import { Shield, KeyRound, UserCheck, Save, CheckSquare } from 'lucide-react';
import { api, UserInfo } from '../lib/api';
import { useToast } from '../components/Toast';

interface RoleItem {
  id: number;
  name: string;
  description?: string;
}

interface MenuItem {
  id: number;
  key: string;
  label: string;
  sortOrder: number;
}

interface PermState {
  menuId: number;
  canView: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

export function SettingsPage({ user, onUserUpdate }: { user: UserInfo; onUserUpdate: (u: UserInfo) => void }) {
  const { showToast } = useToast();
  const [name, setName] = useState(user.name);
  const [department, setDepartment] = useState(user.department || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Role-Based Menu Matrix State
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [allRoleMenus, setAllRoleMenus] = useState<any[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);
  const [draftPerms, setDraftPerms] = useState<Record<number, PermState>>({});
  const [savingMatrix, setSavingMatrix] = useState(false);

  const canManageMatrix = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';

  async function loadMatrix() {
    if (!canManageMatrix) return;
    try {
      const res = await api.get('/menus/role-matrix');
      setRoles(res.data.roles);
      setMenus(res.data.menus);
      setAllRoleMenus(res.data.roleMenus);
      if (!selectedRoleId && res.data.roles.length > 0) {
        const defaultRole = res.data.roles.find((r: RoleItem) => r.name === 'CONTENT_MANAGER') || res.data.roles[0];
        setSelectedRoleId(defaultRole.id);
      }
    } catch {
      // ignore if unauthorized
    }
  }

  useEffect(() => {
    loadMatrix();
  }, [canManageMatrix]);

  useEffect(() => {
    if (!selectedRoleId || menus.length === 0) return;
    const next: Record<number, PermState> = {};
    for (const m of menus) {
      const existing = allRoleMenus.find((rm) => rm.roleId === selectedRoleId && rm.menuId === m.id);
      next[m.id] = {
        menuId: m.id,
        canView: existing?.canView ?? false,
        canCreate: existing?.canCreate ?? false,
        canUpdate: existing?.canUpdate ?? false,
        canDelete: existing?.canDelete ?? false,
        canApprove: existing?.canApprove ?? false,
      };
    }
    setDraftPerms(next);
  }, [selectedRoleId, menus, allRoleMenus]);

  function togglePerm(menuId: number, field: keyof Omit<PermState, 'menuId'>) {
    setDraftPerms((prev) => {
      const cur = prev[menuId];
      const nextVal = !cur[field];
      return {
        ...prev,
        [menuId]: {
          ...cur,
          [field]: nextVal,
          // Auto-enable View if any write/approve permission is enabled
          ...(field !== 'canView' && nextVal ? { canView: true } : {}),
        },
      };
    });
  }

  async function saveMatrix() {
    if (!selectedRoleId) return;
    setSavingMatrix(true);
    try {
      await api.put('/menus/role-matrix', {
        roleId: selectedRoleId,
        permissions: Object.values(draftPerms),
      });
      showToast('Role menu permissions saved to database!');
      await loadMatrix();
    } catch {
      showToast('Failed to save permissions', 'error');
    } finally {
      setSavingMatrix(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await api.put('/auth/profile', { name, department });
    onUserUpdate(res.data);
    showToast('Profile updated');
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      showToast('Password changed successfully');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Password change failed', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Role-Based Menu Access Matrix (menus + role_menus tables) */}
      {canManageMatrix && (
        <div className="bg-white rounded-2xl border border-slate-200/70 p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0f172a] flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-[#0ea5e9]" /> Role-Based Menu Access (CRUD & Approve)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure which menus each role can access and perform View / Create / Update / Delete / Approve operations.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(Number(e.target.value))}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-[#f5f8fc] text-sm font-semibold text-[#183b6d]"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name.replace('_', ' ')}</option>
                ))}
              </select>
              <button
                onClick={saveMatrix}
                disabled={savingMatrix}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0ea5e9] hover:bg-sky-600 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
              >
                <Save className="w-4 h-4" /> {savingMatrix ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200/80 rounded-2xl">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#f5f8fc] border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Menu</th>
                  <th className="px-4 py-3 text-center">View</th>
                  <th className="px-4 py-3 text-center">Create</th>
                  <th className="px-4 py-3 text-center">Update</th>
                  <th className="px-4 py-3 text-center">Delete</th>
                  <th className="px-4 py-3 text-center">Approve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {menus.map((m) => {
                  const p = draftPerms[m.id] || {
                    menuId: m.id,
                    canView: false,
                    canCreate: false,
                    canUpdate: false,
                    canDelete: false,
                    canApprove: false,
                  };
                  return (
                    <tr key={m.id} className="hover:bg-[#ebf3fd]/30">
                      <td className="px-4 py-3 font-semibold text-slate-800">{m.label}</td>
                      {(['canView', 'canCreate', 'canUpdate', 'canDelete', 'canApprove'] as const).map((field) => (
                        <td key={field} className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={p[field]}
                            onChange={() => togglePerm(m.id, field)}
                            className="w-4 h-4 accent-[#183b6d] cursor-pointer rounded"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        <h3 className="text-base font-bold text-[#0f172a] mb-3 flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#183b6d]" /> System Roles Reference
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {[
            ['SUPER_ADMIN', 'Full system access, role menu matrix, courses, assessments, analytics.'],
            ['ADMIN', 'Manage courses, users, question bank, assessments, and reports.'],
            ['CONTENT_MANAGER', 'Manage courses, chapters, topics, learning materials, and question bank.'],
            ['ASSESSMENT_MANAGER', 'Create, configure, and publish/approve assessments.'],
            ['EVALUATOR', 'Evaluate theory responses and approve/publish assessment results.'],
            ['STUDENT', 'Access enrolled courses, materials, assessments, and results via Mobile App.'],
          ].map(([role, desc]) => (
            <div key={role} className="p-3.5 rounded-xl bg-[#f5f8fc] border border-slate-200/70">
              <div className="font-bold text-[#183b6d]">{role}</div>
              <div className="text-slate-600 mt-1">{desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
