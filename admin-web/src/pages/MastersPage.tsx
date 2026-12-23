import React, { useEffect, useState } from 'react';
import { ShieldCheck, Users, Plus, Save, Trash2, History } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';
import { StudentsPage } from './StudentsPage';

interface RoleItem {
  id: number;
  name: string;
  description?: string | null;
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

export function MastersPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'ROLES' | 'USERS' | 'LOGS'>('ROLES');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Role Master state
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [allRoleMenus, setAllRoleMenus] = useState<any[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);
  const [draftPerms, setDraftPerms] = useState<Record<number, PermState>>({});
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Create Role modal
  const [roleModal, setRoleModal] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');

  async function loadMatrix() {
    try {
      const res = await api.get('/menus/role-matrix');
      setRoles(res.data.roles);
      setMenus(res.data.menus);
      setAllRoleMenus(res.data.roleMenus);
      if (!selectedRoleId && res.data.roles.length > 0) {
        setSelectedRoleId(res.data.roles[0].id);
      }
    } catch {
      showToast('Failed to load Role Master (ensure backend is restarted)', 'error');
    }
  }

  useEffect(() => {
    if (tab === 'ROLES') loadMatrix();
    if (tab === 'LOGS') {
      api.get('/menus/audit-logs').then((res) => setAuditLogs(res.data)).catch(() => {});
    }
  }, [tab]);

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
          ...(field !== 'canView' && nextVal ? { canView: true } : {}),
        },
      };
    });
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post('/menus/roles', { name: roleName, description: roleDesc });
      showToast(`Role "${res.data.name}" created`);
      setRoleModal(false);
      setRoleName('');
      setRoleDesc('');
      await loadMatrix();
      setSelectedRoleId(res.data.id);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create role', 'error');
    }
  }

  async function handleDeleteRole(r: RoleItem) {
    if (!confirm(`Delete role "${r.name}"?`)) return;
    try {
      await api.delete(`/menus/roles/${r.id}`);
      showToast('Role deleted');
      setSelectedRoleId(0);
      loadMatrix();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Cannot delete role', 'error');
    }
  }

  async function saveMatrix() {
    if (!selectedRoleId) return;
    setSavingMatrix(true);
    try {
      await api.put('/menus/role-matrix', {
        roleId: selectedRoleId,
        permissions: Object.values(draftPerms),
      });
      showToast('Menu permissions saved for role!');
      await loadMatrix();
    } catch {
      showToast('Failed to save permissions', 'error');
    } finally {
      setSavingMatrix(false);
    }
  }

  const activeRole = roles.find((r) => r.id === selectedRoleId);

  return (
    <div className="space-y-5">
      {/* Masters Sub-Menu Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200/70 w-fit shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        <button
          onClick={() => setTab('ROLES')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
            tab === 'ROLES' ? 'bg-[#183b6d] text-white shadow-sm' : 'text-slate-600 hover:bg-[#ebf3fd]'
          }`}
        >
          <ShieldCheck className="w-4 h-4" /> Role Master & Menu Access
        </button>
        <button
          onClick={() => setTab('USERS')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
            tab === 'USERS' ? 'bg-[#183b6d] text-white shadow-sm' : 'text-slate-600 hover:bg-[#ebf3fd]'
          }`}
        >
          <Users className="w-4 h-4" /> User Master (Manual & Bulk)
        </button>
        <button
          onClick={() => setTab('LOGS')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
            tab === 'LOGS' ? 'bg-[#183b6d] text-white shadow-sm' : 'text-slate-600 hover:bg-[#ebf3fd]'
          }`}
        >
          <History className="w-4 h-4" /> Audit Logs
        </button>
      </div>

      {/* 1. ROLE MASTER WITH MENU ACCESS */}
      {tab === 'ROLES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Roles List */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/70 p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0f172a]">Roles</h3>
              <button
                onClick={() => setRoleModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0ea5e9] hover:bg-sky-600 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> New Role
              </button>
            </div>
            <div className="space-y-1.5">
              {roles.map((r) => {
                const selected = r.id === selectedRoleId;
                const isSystem = ['SUPER_ADMIN', 'ADMIN', 'STUDENT'].includes(r.name);
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelectedRoleId(r.id)}
                    className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition ${
                      selected
                        ? 'bg-[#ebf3fd] border-[#0ea5e9]/40 text-[#183b6d]'
                        : 'bg-white border-slate-100 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{r.name.replace(/_/g, ' ')}</div>
                      {r.description && <div className="text-[11px] text-slate-400 truncate mt-0.5">{r.description}</div>}
                    </div>
                    {!isSystem && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteRole(r);
                        }}
                        className="p-1 rounded-lg hover:bg-red-50 text-red-500 shrink-0"
                        title="Delete Role"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Menu Permissions Matrix */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/70 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0f172a]">
                  Menu Access — {activeRole ? activeRole.name.replace(/_/g, ' ') : 'Select a Role'}
                </h3>
                <p className="text-xs text-slate-500">Toggle View, Create, Update, Delete, and Approve per menu.</p>
              </div>
              <button
                onClick={saveMatrix}
                disabled={savingMatrix || !selectedRoleId}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold disabled:opacity-50"
              >
                <Save className="w-4 h-4" /> {savingMatrix ? 'Saving...' : 'Save Permissions'}
              </button>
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
        </div>
      )}

      {/* 2. USER MASTER (MANUAL + BULK) */}
      {tab === 'USERS' && <StudentsPage />}

      {/* 3. AUDIT LOGS (WHO, WHERE, WHEN, ACTION, WHAT) */}
      {tab === 'LOGS' && (
        <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b bg-[#f5f8fc] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0f172a]">System Audit Logs</h3>
              <p className="text-xs text-slate-500">Full activity trail: Who, Where, When, Uploaded/Updated, and What changed.</p>
            </div>
            <span className="text-xs font-semibold text-[#183b6d] bg-[#ebf3fd] px-2.5 py-1 rounded-full">
              {auditLogs.length} Events
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b text-slate-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Who</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Where (Module / IP)</th>
                  <th className="px-4 py-3">What (Details)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">No audit logs recorded yet.</td></tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{log.user?.name || 'System'}</div>
                        <div className="text-[11px] text-slate-400">{log.user?.email || '-'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-[#ebf3fd] text-[#183b6d] font-semibold">{log.action}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{log.entityType} {log.entityId ? `#${log.entityId}` : ''}</div>
                        {log.ipAddress && <div className="text-[11px] text-slate-400">{log.ipAddress}</div>}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600 max-w-xs truncate">{log.details || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Role Modal */}
      {roleModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#0f172a] mb-4">Create New Role</h2>
            <form onSubmit={handleCreateRole} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role Name *</label>
                <input
                  required
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  placeholder="e.g., HOD or FACULTY"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={roleDesc}
                  onChange={(e) => setRoleDesc(e.target.value)}
                  placeholder="What can this role manage?"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRoleModal(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">Create Role</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
