import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, LogOut, ShieldCheck, X } from 'lucide-react';
import { NAVIGATION } from '../constants.tsx';
import { canAccessRoute, CrmRole } from '../services/roles';
import { groupNavigation, initialsOf, isActivePath, type NavGroup } from './shell/sidebarConfig';

export interface SidebarUser {
  name: string;
  email: string;
  roleName: string;
}

interface SidebarProps {
  currentPath: string;
  roles: CrmRole[];
  permissions: Record<string, boolean>;
  /** mobile drawer state (owned by App so the header can open it) */
  isOpen: boolean;
  onClose: () => void;
  user: SidebarUser;
  onLogout: () => void;
}

const COLLAPSED_KEY = 'wl-sidebar-collapsed';

const readCollapsed = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};

// WaruBuddy can only see these menu items (unchanged business rule).
const WARU_BUDDY_ALLOWED_PATHS = ['#/travel-mgmt', '#/communications', '#/whatsapp', '#/vault', '#/logistics', '#/patients'];

const Sidebar: React.FC<SidebarProps> = ({ currentPath, roles, permissions, isOpen, onClose, user, onLogout }) => {
  const [collapsed, setCollapsed] = useState<string[]>(readCollapsed);

  const isWaruBuddyOnly =
    roles.length > 0 &&
    roles.every(
      (role) =>
        String(role.key || '').toLowerCase().replace(/[^a-z]/g, '') === 'warubuddy' ||
        String(role.name || '').toLowerCase().replace(/[^a-z]/g, '') === 'warubuddy',
    );

  // The dedicated "User & Role Management" link replaces the generic user-management items.
  const visible = useMemo(() => {
    const base = NAVIGATION.filter(
      (item) =>
        item.path !== '#/crm-users' &&
        item.name !== 'User Management' &&
        item.name !== 'User & Role Management' &&
        canAccessRoute(roles, permissions, item.path) &&
        (!isWaruBuddyOnly || WARU_BUDDY_ALLOWED_PATHS.includes(item.path)),
    );
    const showUserManagement = permissions['users.manage'] || roles.some((role) => role.key === 'super_admin');
    return showUserManagement
      ? [...base, { name: 'User & Role Management', icon: <ShieldCheck size={18} />, path: '#/crm-users' }]
      : base;
  }, [roles, permissions, isWaruBuddyOnly]);

  const groups: NavGroup<(typeof visible)[number]>[] = useMemo(() => groupNavigation(visible), [visible]);

  const toggle = (id: string) => {
    setCollapsed((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  };

  // the group that holds the current page is always open
  const activeGroupId = groups.find((g) => g.items.some((i) => isActivePath(currentPath, i.path)))?.id;
  useEffect(() => {
    if (activeGroupId && collapsed.includes(activeGroupId)) setCollapsed((prev) => prev.filter((x) => x !== activeGroupId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px] lg:hidden" onClick={onClose} aria-hidden="true" />}

      <aside
        id="app-sidebar"
        aria-label="Application sidebar"
        className={`fixed inset-y-0 left-0 z-50 w-[272px] max-w-[85vw] flex flex-col bg-[#0b1220] text-slate-200 border-r border-white/5 transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        } lg:translate-x-0 lg:static lg:z-auto lg:shadow-none`}
      >
        {/* brand */}
        <div className="flex items-center gap-3 px-5 h-16 flex-shrink-0 border-b border-white/5">
          <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center overflow-hidden ring-1 ring-white/20">
            <img src="/logo-mark.png" alt="" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold tracking-tight text-white leading-none">WaruWenJo</p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-400 leading-none">Medical CRM</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close navigation menu" className="lg:hidden p-2 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400">
            <X size={20} />
          </button>
        </div>

        {/* navigation */}
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4 space-y-4 custom-scrollbar">
          {groups.map((group) => {
            const open = !collapsed.includes(group.id);
            const panelId = `nav-group-${group.id}`;
            return (
              <div key={group.id}>
                <button
                  type="button"
                  onClick={() => toggle(group.id)}
                  aria-expanded={open}
                  aria-controls={panelId}
                  className="w-full flex items-center justify-between px-3 py-1.5 rounded-md text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-500 hover:text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
                >
                  <span>{group.label}</span>
                  <ChevronDown size={14} className={`transition-transform duration-200 ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
                </button>
                {open && (
                  <ul id={panelId} className="mt-1 space-y-0.5">
                    {group.items.map((item) => {
                      const active = isActivePath(currentPath, item.path);
                      return (
                        <li key={item.path}>
                          <a
                            href={item.path}
                            onClick={onClose}
                            aria-current={active ? 'page' : undefined}
                            className={`group relative flex items-center gap-3 pl-3 pr-3 py-2 rounded-lg text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                              active ? 'bg-white/[0.09] text-white' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                            }`}
                          >
                            {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-teal-400" aria-hidden="true" />}
                            <span className={`flex-shrink-0 ${active ? 'text-teal-300' : 'text-slate-500 group-hover:text-slate-300'}`}>{item.icon}</span>
                            <span className="truncate">{item.name}</span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>

        {/* signed-in user */}
        <div className="flex-shrink-0 border-t border-white/5 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-cyan-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0" aria-hidden="true">{initialsOf(user.name)}</div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] text-slate-400 truncate" title={user.email}>{user.roleName}</p>
            </div>
            <button type="button" onClick={onLogout} aria-label="Sign out" title="Sign out" className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
