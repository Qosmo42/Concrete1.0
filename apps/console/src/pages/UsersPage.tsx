import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  FileClock,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch, AuditLogItem, setStoredToken, UserItem, UsersListResponse } from '../lib/api';

type UserRole = 'super_admin' | 'ops' | 'agent';

const ROLE_OPTIONS: Array<{
  value: UserRole;
  label: string;
  badgeCls: string;
  desc: string;
}> = [
  {
    value: 'agent',
    label: '普通用户',
    badgeCls: 'badge-gray',
    desc: '日常会话接待、线索跟进与知识维护',
  },
  {
    value: 'ops',
    label: '运营管理员',
    badgeCls: 'badge-blue',
    desc: '站点接入、模型策略、流程护栏与前端发版',
  },
  {
    value: 'super_admin',
    label: '超级管理员',
    badgeCls: 'badge-purple',
    desc: '全量系统权限，含后台用户与安全审计管理',
  },
];

const ROLE_BADGE: Record<string, { label: string; cls: string }> = {
  super_admin: { label: '超级管理员', cls: 'badge-purple' },
  ops: { label: '运营管理员', cls: 'badge-blue' },
  agent: { label: '普通用户', cls: 'badge-gray' },
};

const USERNAME_RE = /^[a-zA-Z0-9._-]+$/;

function generateRandomPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getActionBadge(action: string): { label: string; cls: string } {
  if (action === 'auth.login') return { label: '登录成功', cls: 'badge-green' };
  if (action === 'auth.login_failed') return { label: '登录失败', cls: 'badge-red' };
  if (action === 'auth.logout') return { label: '退出登录', cls: 'badge-gray' };
  if (action === 'auth.change_password' || action === 'users.reset_password') {
    return { label: '密码变更', cls: 'badge-purple' };
  }
  if (action.startsWith('users.')) return { label: '用户管理', cls: 'badge-amber' };
  return { label: '业务操作', cls: 'badge-blue' };
}

function formatTime(ts?: string | null): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return ts;
  }
}

function RoleDropdown({
  value,
  onChange,
}: {
  value: UserRole;
  onChange: (next: UserRole) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const current = ROLE_OPTIONS.find((o) => o.value === value) || ROLE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="od-dropdown" ref={wrapRef}>
      <button
        type="button"
        className={`od-dropdown-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className={`badge ${current.badgeCls}`}>{current.label}</span>
          <span
            style={{
              fontSize: 12.5,
              color: 'var(--color-sub)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {current.desc}
          </span>
        </div>
        <ChevronDown size={15} className="od-dropdown-chevron" />
      </button>

      {open && (
        <div className="od-dropdown-menu" role="listbox">
          {ROLE_OPTIONS.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={`od-dropdown-option ${selected ? 'is-selected' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    {opt.value === 'super_admin' ? (
                      <ShieldCheck size={13} style={{ color: 'var(--status-purple)', flexShrink: 0 }} />
                    ) : opt.value === 'ops' ? (
                      <UserCog size={13} style={{ color: 'var(--color-brand)', flexShrink: 0 }} />
                    ) : (
                      <UserCheck size={13} style={{ color: 'var(--color-sub)', flexShrink: 0 }} />
                    )}
                    <strong style={{ fontSize: 13, color: 'var(--color-ink)' }}>{opt.label}</strong>
                    <span className={`badge ${opt.badgeCls}`} style={{ fontSize: 10.5 }}>
                      {opt.value === 'super_admin' ? '全量' : opt.value === 'ops' ? '运维' : '协办'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--color-sub)', paddingLeft: 20 }}>
                    {opt.desc}
                  </div>
                </div>
                {selected && (
                  <Check size={15} style={{ color: 'var(--color-brand)', flexShrink: 0, marginTop: 2 }} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'users' | 'logs'>('users');
  const [logUserId, setLogUserId] = useState<string>('all');
  const [logCategory, setLogCategory] = useState<'all' | 'login' | 'operation'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [toast, setToast] = useState('');

  // Create user modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('agent');

  // Edit user modal
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('agent');
  const [editStatus, setEditStatus] = useState<'active' | 'disabled'>('active');

  // Reset other user's password modal
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);

  // Change own password modal
  const [showMyPwdModal, setShowMyPwdModal] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [myNewPwd, setMyNewPwd] = useState('');
  const [myConfirmPwd, setMyConfirmPwd] = useState('');
  const [showMyPwd, setShowMyPwd] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreateModal(false);
        setEditingUser(null);
        setResetTarget(null);
        setShowMyPwdModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { data: usersData, refetch: refetchUsers } = useQuery({
    queryKey: ['users-list'],
    queryFn: () => apiFetch<UsersListResponse>('/api/v1/users'),
  });

  const { data: logsData, refetch: refetchLogs } = useQuery({
    queryKey: ['users-audit-logs', logUserId, logCategory, logSearch],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '150', category: logCategory });
      if (logSearch.trim()) qs.set('q', logSearch.trim());
      if (logUserId !== 'all') {
        return apiFetch<{ items: AuditLogItem[] }>(
          `/api/v1/users/${encodeURIComponent(logUserId)}/logs?${qs.toString()}`,
        );
      }
      return apiFetch<{ items: AuditLogItem[] }>(`/api/v1/audit?${qs.toString()}`);
    },
    enabled: tab === 'logs',
  });

  const users = usersData?.items || [];
  const summary = usersData?.summary;
  const canManage = Boolean(usersData?.canManageUsers);
  const logs = logsData?.items || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['users-list'] });
    queryClient.invalidateQueries({ queryKey: ['users-audit-logs'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
  };

  const trimmedUsername = newUsername.trim();
  const usernameInvalid =
    trimmedUsername.length > 0 &&
    (trimmedUsername.length < 2 || !USERNAME_RE.test(trimmedUsername));

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          username: trimmedUsername,
          password: newPassword,
          role: newRole,
        }),
      }),
    onSuccess: () => {
      setShowCreateModal(false);
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setShowNewPwd(false);
      setNewRole('agent');
      invalidateAll();
      showToast('新用户账号已创建，可立即使用该用户名和密码登录');
    },
    onError: (err: Error) => showToast(`创建失败：${err.message}`),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/users/${editingUser!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          role: editRole,
          status: editStatus,
        }),
      }),
    onSuccess: () => {
      setEditingUser(null);
      invalidateAll();
      showToast('用户信息与权限已更新');
    },
    onError: (err: Error) => showToast(`更新失败：${err.message}`),
  });

  const resetPwdMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/users/${resetTarget!.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetNewPwd }),
      }),
    onSuccess: () => {
      const name = resetTarget?.name || '';
      setResetTarget(null);
      setResetNewPwd('');
      setShowResetPwd(false);
      invalidateAll();
      showToast(`已重置「${name}」的登录密码`);
    },
    onError: (err: Error) => showToast(`重置失败：${err.message}`),
  });

  const changeMyPwdMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; token?: string }>('/api/v1/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ oldPassword: oldPwd, newPassword: myNewPwd }),
      }),
    onSuccess: (res) => {
      if (res.token) setStoredToken(res.token);
      setShowMyPwdModal(false);
      setOldPwd('');
      setMyNewPwd('');
      setMyConfirmPwd('');
      setShowMyPwd(false);
      invalidateAll();
      showToast('您的登录密码已成功修改，历史设备会话已自动失效');
    },
    onError: (err: Error) => showToast(`修改失败：${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateAll();
      showToast('用户账号已删除（历史登录与操作日志已保留）');
    },
    onError: (err: Error) => showToast(`删除失败：${err.message}`),
  });

  const openUserLogs = (userId: string) => {
    setLogUserId(userId);
    setLogCategory('all');
    setTab('logs');
  };

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab ${tab === 'users' ? 'on' : ''}`}
              onClick={() => setTab('users')}
            >
              用户账号 ({users.length})
            </button>
            <button
              type="button"
              className={`seg-tab ${tab === 'logs' ? 'on' : ''}`}
              onClick={() => setTab('logs')}
            >
              登录与操作日志 ({summary?.totalLogs ?? 0})
            </button>
          </div>
          <button
            type="button"
            className="btn btn-soft"
            onClick={() => {
              setOldPwd('');
              setMyNewPwd('');
              setMyConfirmPwd('');
              setShowMyPwd(false);
              setShowMyPwdModal(true);
            }}
          >
            <Lock size={14} /> 修改我的密码
          </button>
          {canManage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setNewName('');
                setNewUsername('');
                setNewPassword('');
                setShowNewPwd(false);
                setNewRole('agent');
                setShowCreateModal(true);
              }}
            >
              <Plus size={15} /> 新增用户
            </button>
          )}
        </div>
      }
    >
      {/* Top 4 KPI Cards */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-top">
            <span>系统用户总数</span>
            <span className="badge badge-green">启用 {summary?.activeUsers ?? 0}</span>
          </div>
          <div className="metric-val num">{summary?.totalUsers ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>管理员账号</span>
            <span className="badge badge-purple">超级 / 运营</span>
          </div>
          <div className="metric-val num">{summary?.adminUsers ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>普通用户</span>
            <span className="badge badge-gray">日常协作</span>
          </div>
          <div className="metric-val num">{summary?.regularUsers ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>累计审计日志</span>
            <span className="badge badge-blue">全量留痕</span>
          </div>
          <div className="metric-val num">{summary?.totalLogs ?? 0}</div>
          <div className="metric-foot">
            登录 {summary?.loginLogs ?? 0} · 操作 {summary?.operationLogs ?? 0}
          </div>
        </div>
      </div>

      {/* Tab 1: Users Table */}
      {tab === 'users' && (
        <section className="panel">
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={16} />
              <h2>后台用户账号台账 ({users.length})</h2>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => refetchUsers()}>
              <RefreshCw size={13} /> 刷新
            </button>
          </div>
          <table className="data-table desktop-table-only">
            <thead>
              <tr>
                <th>用户姓名 / 用户名</th>
                <th>角色权限</th>
                <th>状态</th>
                <th>最近登录时间 / IP</th>
                <th>登录 / 操作次数</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const rb = ROLE_BADGE[u.role] || { label: u.roleLabel, cls: 'badge-gray' };
                return (
                  <tr key={u.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className="avatar" style={{ flexShrink: 0 }}>
                          {u.name.slice(0, 2)}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                            <span>{u.name}</span>
                            {u.isCurrentUser && <span className="badge badge-blue">当前登录</span>}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 2 }}>
                            用户名：<code>{u.username}</code>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${rb.cls}`}>
                        {u.role === 'super_admin' ? (
                          <ShieldCheck size={11} style={{ marginRight: 3 }} />
                        ) : u.role === 'ops' ? (
                          <UserCog size={11} style={{ marginRight: 3 }} />
                        ) : (
                          <UserCheck size={11} style={{ marginRight: 3 }} />
                        )}
                        {rb.label}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.status === 'active' ? 'badge-green' : 'badge-red'}`}>
                        {u.status === 'active' ? '启用中' : '已停用'}
                      </span>
                    </td>
                    <td className="num" style={{ fontSize: 12 }}>
                      <div>{formatTime(u.lastLoginAt)}</div>
                      {u.lastLoginIp && (
                        <div style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                          IP: {u.lastLoginIp}
                        </div>
                      )}
                    </td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      <span className="badge badge-green" style={{ marginRight: 6 }}>
                        登录 {u.loginCount}
                      </span>
                      <span className="badge badge-blue">操作 {u.operationCount}</span>
                      {u.failedLoginCount > 0 && (
                        <span className="badge badge-red" style={{ marginLeft: 6 }}>
                          失败 {u.failedLoginCount}
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-soft"
                          onClick={() => openUserLogs(u.id)}
                        >
                          <FileClock size={13} /> 查看日志
                        </button>
                        {u.isCurrentUser && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setOldPwd('');
                              setMyNewPwd('');
                              setMyConfirmPwd('');
                              setShowMyPwd(false);
                              setShowMyPwdModal(true);
                            }}
                          >
                            <Lock size={13} /> 改密码
                          </button>
                        )}
                        {canManage && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              title="编辑姓名、角色与启用状态"
                              onClick={() => {
                                setEditingUser(u);
                                setEditName(u.name);
                                setEditRole(u.role);
                                setEditStatus(u.status);
                              }}
                            >
                              <Pencil size={13} /> 编辑
                            </button>
                            {!u.isCurrentUser && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                title="管理员直接重置该用户密码"
                                onClick={() => {
                                  setResetTarget(u);
                                  setResetNewPwd('');
                                  setShowResetPwd(false);
                                }}
                              >
                                <KeyRound size={13} /> 重置密码
                              </button>
                            )}
                            {!u.isCurrentUser && (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                title="删除用户"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `确认删除用户「${u.name}」(${u.username})？\n该账号将无法再登录，但历史登录与操作日志仍会保留以供审计。`,
                                    )
                                  ) {
                                    deleteMutation.mutate(u.id);
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--color-faint)' }}>
                    暂无用户记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Mobile Native User Cards (<= 768px) */}
          <div className="mobile-card-list">
            {users.map((u) => {
              const rb = ROLE_BADGE[u.role] || { label: u.roleLabel, cls: 'badge-gray' };
              return (
                <div key={u.id} className="mobile-data-card">
                  <div className="mobile-card-head">
                    <div className="mobile-card-head-main">
                      <div className="avatar" style={{ flexShrink: 0 }}>
                        {u.name.slice(0, 2)}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontWeight: 700, fontSize: 14, lineHeight: 1.35 }}>
                          <span>{u.name}</span>
                          {u.isCurrentUser && <span className="badge badge-blue">当前登录</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--color-sub)', marginTop: 3 }}>
                          用户名：<code>{u.username}</code>
                        </div>
                      </div>
                    </div>
                    <span className={`badge ${u.status === 'active' ? 'badge-green' : 'badge-red'}`} style={{ flexShrink: 0 }}>
                      {u.status === 'active' ? '启用中' : '已停用'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`badge ${rb.cls}`}>
                      {u.role === 'super_admin' ? (
                        <ShieldCheck size={11} style={{ marginRight: 3 }} />
                      ) : u.role === 'ops' ? (
                        <UserCog size={11} style={{ marginRight: 3 }} />
                      ) : (
                        <UserCheck size={11} style={{ marginRight: 3 }} />
                      )}
                      {rb.label}
                    </span>
                    <span className="badge badge-green num">登录 {u.loginCount}</span>
                    <span className="badge badge-blue num">操作 {u.operationCount}</span>
                    {u.failedLoginCount > 0 && (
                      <span className="badge badge-red num">失败 {u.failedLoginCount}</span>
                    )}
                  </div>

                  <div className="mobile-card-meta">
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>最近登录</div>
                      <div className="num" style={{ color: 'var(--color-ink)', marginTop: 2 }}>
                        {formatTime(u.lastLoginAt)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>来源 IP</div>
                      <div className="num" style={{ color: 'var(--color-ink)', marginTop: 2 }}>
                        {u.lastLoginIp || '—'}
                      </div>
                    </div>
                  </div>

                  <div className="mobile-card-actions">
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      onClick={() => openUserLogs(u.id)}
                    >
                      <FileClock size={13} /> 查看日志
                    </button>
                    {u.isCurrentUser && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setOldPwd('');
                          setMyNewPwd('');
                          setMyConfirmPwd('');
                          setShowMyPwd(false);
                          setShowMyPwdModal(true);
                        }}
                      >
                        <Lock size={13} /> 改密码
                      </button>
                    )}
                    {canManage && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setEditingUser(u);
                            setEditName(u.name);
                            setEditRole(u.role);
                            setEditStatus(u.status);
                          }}
                        >
                          <Pencil size={13} /> 编辑
                        </button>
                        {!u.isCurrentUser && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setResetTarget(u);
                              setResetNewPwd('');
                              setShowResetPwd(false);
                            }}
                          >
                            <KeyRound size={13} /> 重置密码
                          </button>
                        )}
                        {!u.isCurrentUser && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            title="删除用户"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `确认删除用户「${u.name}」(${u.username})？\n该账号将无法再登录，但历史登录与操作日志仍会保留以供审计。`,
                                )
                              ) {
                                deleteMutation.mutate(u.id);
                              }
                            }}
                          >
                            <Trash2 size={13} /> 删除
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            {users.length === 0 && (
              <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-faint)', fontSize: 13 }}>
                暂无用户记录
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 2: User Login & Operation Logs */}
      {tab === 'logs' && (
        <section className="panel">
          <div className="panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileClock size={16} />
              <h2>用户登录与操作日志 ({logs.length})</h2>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="select"
                style={{ width: 185, height: 32, padding: '0 36px 0 10px' }}
                value={logUserId}
                onChange={(e) => setLogUserId(e.target.value)}
              >
                <option value="all">{canManage ? '全部用户' : '仅我的日志'}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.username})
                  </option>
                ))}
              </select>
              <div className="scope-pills">
                {(
                  [
                    ['all', '全部日志'],
                    ['login', '登录与安全'],
                    ['operation', '业务操作'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`scope-pill-btn ${logCategory === k ? 'active' : ''}`}
                    onClick={() => setLogCategory(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <input
                className="input"
                style={{ width: 190, height: 32 }}
                placeholder="搜索摘要、动作码或 IP…"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
              />
              <button type="button" className="btn btn-sm" onClick={() => refetchLogs()}>
                <RefreshCw size={13} /> 刷新
              </button>
            </div>
          </div>

          <table className="data-table desktop-table-only">
            <thead>
              <tr>
                <th>发生时间</th>
                <th>操作用户</th>
                <th>日志类型</th>
                <th>动作标识</th>
                <th>操作详情摘要</th>
                <th>来源 IP</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const badge = getActionBadge(log.action);
                return (
                  <tr key={log.id}>
                    <td className="num" style={{ fontSize: 12, whiteSpace: 'nowrap', color: 'var(--color-sub)' }}>
                      {formatTime(log.createdAt)}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{log.actorLabel}</div>
                      <div style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                        {log.actorType === 'admin'
                          ? '后台账号'
                          : log.actorType === 'cli_device'
                            ? 'CLI 设备'
                            : '系统任务'}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    </td>
                    <td>
                      <code style={{ fontSize: 11.5 }}>{log.action}</code>
                    </td>
                    <td style={{ fontSize: 12.5, lineHeight: 1.5 }}>{log.summary}</td>
                    <td className="num" style={{ fontSize: 12, color: 'var(--color-sub)', whiteSpace: 'nowrap' }}>
                      {log.ip || '—'}
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 34, color: 'var(--color-faint)' }}>
                    当前筛选条件下暂无登录或操作日志记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Mobile Native Audit Log Cards (<= 768px) */}
          <div className="mobile-card-list">
            {logs.map((log) => {
              const badge = getActionBadge(log.action);
              return (
                <div key={log.id} className="mobile-data-card" style={{ gap: 8 }}>
                  <div className="mobile-card-head" style={{ alignItems: 'center' }}>
                    <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    <span className="num" style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>
                      {formatTime(log.createdAt)}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--color-ink)' }}>
                    {log.summary}
                  </div>
                  <div className="mobile-card-meta">
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>操作用户</div>
                      <div style={{ color: 'var(--color-ink)', fontWeight: 600, marginTop: 2 }}>
                        {log.actorLabel}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>来源 IP</div>
                      <div className="num" style={{ color: 'var(--color-ink)', marginTop: 2 }}>
                        {log.ip || '—'}
                      </div>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <code style={{ fontSize: 11, color: 'var(--color-sub)', overflowWrap: 'anywhere' }}>
                        {log.action}
                      </code>
                    </div>
                  </div>
                </div>
              );
            })}
            {logs.length === 0 && (
              <div style={{ textAlign: 'center', padding: 34, color: 'var(--color-faint)', fontSize: 13 }}>
                当前筛选条件下暂无登录或操作日志记录
              </div>
            )}
          </div>
        </section>
      )}

      {/* Modal 1: Create User */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div
            className="modal-card modal-visible-overflow"
            style={{ width: 'min(520px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head" style={{ padding: '14px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'var(--color-brand-soft)',
                    color: 'var(--color-brand)',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <UserPlus size={17} />
                </div>
                <h3 style={{ margin: 0, fontSize: 15 }}>新增后台用户</h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: 30, padding: 0 }}
                aria-label="关闭弹窗"
                onClick={() => setShowCreateModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 15, padding: '18px 20px 20px' }}>
              <div className="grid-2" style={{ gap: 12 }}>
                <div>
                  <label className="field-label">用户姓名</label>
                  <input
                    className="input"
                    placeholder="例如：林晓 · 客服坐席"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="field-label">登录用户名</label>
                  <input
                    className="input"
                    type="text"
                    autoComplete="off"
                    placeholder="例如：linxiao"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                  />
                  {usernameInvalid && (
                    <div style={{ fontSize: 11, color: 'var(--status-red)', marginTop: 4 }}>
                      至少 2 位，仅支持字母、数字、点、下划线或短横线
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="field-label">角色类型</label>
                <RoleDropdown value={newRole} onChange={setNewRole} />
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <label className="field-label" style={{ marginBottom: 0 }}>
                    初始登录密码（至少 8 位）
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className="num"
                      style={{
                        fontSize: 11,
                        color: newPassword.length >= 8 ? 'var(--status-green)' : 'var(--color-faint)',
                        fontWeight: newPassword.length >= 8 ? 600 : 400,
                      }}
                    >
                      {newPassword.length >= 8 ? '✓ 已满足 8 位要求' : `${newPassword.length}/8 位`}
                    </span>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                      onClick={() => {
                        const pwd = generateRandomPassword(10);
                        setNewPassword(pwd);
                        setShowNewPwd(true);
                        navigator.clipboard?.writeText(pwd);
                        showToast('已生成 10 位初始密码并复制到剪贴板');
                      }}
                    >
                      <Sparkles size={11} /> 随机生成
                    </button>
                  </div>
                </div>
                <div className="od-pwd-wrap">
                  <input
                    className="input"
                    type={showNewPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="请输入至少 8 位初始密码"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="od-pwd-eye"
                    aria-label={showNewPwd ? '隐藏密码' : '显示密码'}
                    onClick={() => setShowNewPwd((v) => !v)}
                  >
                    {showNewPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  paddingTop: 12,
                  borderTop: '1px solid var(--color-line)',
                }}
              >
                <button type="button" className="btn" onClick={() => setShowCreateModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    !newName.trim() ||
                    trimmedUsername.length < 2 ||
                    usernameInvalid ||
                    newPassword.length < 8 ||
                    createMutation.isPending
                  }
                  onClick={() => createMutation.mutate()}
                >
                  {createMutation.isPending ? '创建中…' : '创建账号'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Edit User */}
      {editingUser && (
        <div className="modal-backdrop" onClick={() => setEditingUser(null)}>
          <div
            className="modal-card modal-visible-overflow"
            style={{ width: 'min(500px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head" style={{ padding: '14px 18px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15 }}>编辑用户档案</h3>
                <div style={{ fontSize: 11.5, color: 'var(--color-faint)', marginTop: 1 }}>
                  登录用户名：<code>{editingUser.username}</code>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: 30, padding: 0 }}
                aria-label="关闭弹窗"
                onClick={() => setEditingUser(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '18px 20px 20px' }}>
              <div>
                <label className="field-label">用户姓名</label>
                <input
                  className="input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">角色权限</label>
                <RoleDropdown value={editRole} onChange={setEditRole} />
              </div>
              <div>
                <label className="field-label">账号状态</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(
                    [
                      ['active', '启用中（允许登录）'],
                      ['disabled', '已停用（禁止登录）'],
                    ] as const
                  ).map(([val, label]) => {
                    const active = editStatus === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        disabled={editingUser.isCurrentUser && val === 'disabled'}
                        className={`btn ${active ? (val === 'active' ? 'btn-soft' : 'btn-danger') : ''}`}
                        style={{
                          flex: 1,
                          height: 38,
                          fontSize: 12.5,
                          fontWeight: active ? 600 : 500,
                        }}
                        onClick={() => setEditStatus(val)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  paddingTop: 12,
                  borderTop: '1px solid var(--color-line)',
                }}
              >
                <button type="button" className="btn" onClick={() => setEditingUser(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!editName.trim() || updateMutation.isPending}
                  onClick={() => updateMutation.mutate()}
                >
                  保存修改
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Admin Reset Another User's Password */}
      {resetTarget && (
        <div className="modal-backdrop" onClick={() => setResetTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>重置密码：{resetTarget.name}</h3>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: 30, padding: 0 }}
                aria-label="关闭弹窗"
                onClick={() => setResetTarget(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--color-sub)' }}>
                目标用户名：<code>{resetTarget.username}</code>（重置后将强制旧会话下线并记录审计日志）
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label className="field-label" style={{ marginBottom: 0 }}>新登录密码（至少 8 位）</label>
                  <span
                    className="num"
                    style={{
                      fontSize: 11,
                      color: resetNewPwd.length >= 8 ? 'var(--status-green)' : 'var(--color-faint)',
                    }}
                  >
                    {resetNewPwd.length >= 8 ? '✓ 已满足 8 位' : `${resetNewPwd.length}/8 位`}
                  </span>
                </div>
                <div className="od-pwd-wrap">
                  <input
                    className="input"
                    type={showResetPwd ? 'text' : 'password'}
                    placeholder="请输入新密码（至少 8 位）"
                    value={resetNewPwd}
                    onChange={(e) => setResetNewPwd(e.target.value)}
                  />
                  <button
                    type="button"
                    className="od-pwd-eye"
                    aria-label={showResetPwd ? '隐藏密码' : '显示密码'}
                    onClick={() => setShowResetPwd((v) => !v)}
                  >
                    {showResetPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setResetTarget(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={resetNewPwd.length < 8 || resetPwdMutation.isPending}
                  onClick={() => resetPwdMutation.mutate()}
                >
                  确认重置
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Change Own Password */}
      {showMyPwdModal && (
        <div className="modal-backdrop" onClick={() => setShowMyPwdModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>修改我的登录密码</h3>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: 30, padding: 0 }}
                aria-label="关闭弹窗"
                onClick={() => setShowMyPwdModal(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="field-label">当前密码</label>
                <input
                  className="input"
                  type="password"
                  placeholder="请输入当前正在使用的密码"
                  value={oldPwd}
                  onChange={(e) => setOldPwd(e.target.value)}
                />
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label className="field-label" style={{ marginBottom: 0 }}>新密码（至少 8 位）</label>
                  <span
                    className="num"
                    style={{
                      fontSize: 11,
                      color: myNewPwd.length >= 8 ? 'var(--status-green)' : 'var(--color-faint)',
                    }}
                  >
                    {myNewPwd.length >= 8 ? '✓ 已满足 8 位' : `${myNewPwd.length}/8 位`}
                  </span>
                </div>
                <div className="od-pwd-wrap">
                  <input
                    className="input"
                    type={showMyPwd ? 'text' : 'password'}
                    placeholder="请输入至少 8 位新密码"
                    value={myNewPwd}
                    onChange={(e) => setMyNewPwd(e.target.value)}
                  />
                  <button
                    type="button"
                    className="od-pwd-eye"
                    aria-label={showMyPwd ? '隐藏密码' : '显示密码'}
                    onClick={() => setShowMyPwd((v) => !v)}
                  >
                    {showMyPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="field-label">确认新密码</label>
                <input
                  className="input"
                  type={showMyPwd ? 'text' : 'password'}
                  placeholder="请再次输入新密码"
                  value={myConfirmPwd}
                  onChange={(e) => setMyConfirmPwd(e.target.value)}
                />
                {myConfirmPwd && myConfirmPwd !== myNewPwd && (
                  <div style={{ fontSize: 11.5, color: 'var(--status-red)', marginTop: 4 }}>
                    两次输入的新密码不一致
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="btn" onClick={() => setShowMyPwdModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    oldPwd.length < 4 ||
                    myNewPwd.length < 8 ||
                    myNewPwd !== myConfirmPwd ||
                    changeMyPwdMutation.isPending
                  }
                  onClick={() => changeMyPwdMutation.mutate()}
                >
                  {changeMyPwdMutation.isPending ? '保存中…' : '确认修改密码'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}
