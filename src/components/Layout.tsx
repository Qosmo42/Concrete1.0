import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  Bell,
  Briefcase,
  Building2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  FilePlus2,
  FolderLock,
  GitBranch,
  Landmark,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Network,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PAGE_TITLES, ROLE_LABELS, type CaseRecord, type NotificationItem, type PageId, type PublicUser } from '../types/sentrix';
import { apiRequest, formatDateTime } from '../lib/api';

interface NavGroup {
  label: string;
  items: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard; roles?: PublicUser['role'][] }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'OVERVIEW',
    items: [{ id: 'overview', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'INVESTIGATION',
    items: [
      { id: 'cases', label: 'Cases', icon: Briefcase },
      { id: 'new-case', label: 'New Investigation', icon: FilePlus2, roles: ['agency_admin', 'supervisor', 'investigator'] },
      { id: 'evidence', label: 'Evidence Vault', icon: FolderLock },
      { id: 'timeline', label: 'Investigation Timeline', icon: Clock },
      { id: 'tasks', label: 'Tasks & Approvals', icon: CheckSquare },
    ],
  },
  {
    label: 'INTELLIGENCE',
    items: [
      { id: 'ai-command', label: 'AI Command Center', icon: Activity },
      { id: 'identity-graph', label: 'Identity Intelligence', icon: Network },
      { id: 'financial', label: 'Financial Intelligence', icon: Landmark },
      { id: 'threat-intel', label: 'Threat Intelligence', icon: ShieldAlert },
      { id: 'cross-case', label: 'Cross-Case Intelligence', icon: GitBranch },
      { id: 'campaigns', label: 'Scam Campaigns', icon: ShieldCheck },
      { id: 'communications', label: 'Communication Analysis', icon: Mail },
    ],
  },
  {
    label: 'DOCUMENTATION',
    items: [
      { id: 'reports', label: 'Reports', icon: FileCheck2 },
      { id: 'legal-requests', label: 'Legal Request Tracker', icon: Scale },
    ],
  },
  {
    label: 'ADMINISTRATION',
    items: [
      { id: 'audit', label: 'Security & Audit', icon: ShieldCheck },
      { id: 'agencies', label: 'Agency Management', icon: Building2 },
      { id: 'users', label: 'User Management', icon: Users },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Layout({
  user,
  activePage,
  onNavigate,
  onOpenCase,
  onLogout,
  notifications,
  onMarkNotificationsRead,
  breadcrumbSuffix,
  children,
}: {
  user: PublicUser;
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onOpenCase: (caseId: string) => void;
  onLogout: () => void;
  notifications: NotificationItem[];
  onMarkNotificationsRead: () => void;
  breadcrumbSuffix?: string;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CaseRecord[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ cases: CaseRecord[] }>(`/api/v1/cases?q=${encodeURIComponent(q)}`)
        .then((res) => setSearchResults(res.cases.slice(0, 6)))
        .catch(() => setSearchResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleNav = (id: PageId) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderSidebar = (isMobile = false) => {
    const compact = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-[#172B43] text-white">
        <div className={`h-16 flex items-center border-b border-[#233D59] shrink-0 ${compact ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <button type="button" onClick={() => handleNav('overview')} className="cursor-pointer" title="SENTRIX AI Dashboard">
            <BrandLogo size={26} showText={!compact} variant="light" />
          </button>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="text-[#A9C2DE] hover:text-white p-1 cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto sidebar-scroll py-3 px-2.5 space-y-4" aria-label="Primary navigation">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.roles || item.roles.includes(user.role)
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label}>
                {!compact && (
                  <div className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-wider text-[#8BA6C4]">
                    {group.label}
                  </div>
                )}
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      activePage === item.id ||
                      (item.id === 'cases' && activePage === 'case-workspace') ||
                      (item.id === 'evidence' && activePage === 'evidence-detail');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={compact ? item.label : undefined}
                        onClick={() => handleNav(item.id)}
                        className={`w-full flex items-center ${compact ? 'justify-center px-0' : 'gap-2.5 px-2.5'} py-2 rounded-[5px] text-[13px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#2865A6] text-white'
                            : 'text-[#C7D7E8] hover:bg-[#233D59] hover:text-white'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#8BA6C4]'}`} aria-hidden="true" />
                        {!compact && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#233D59] shrink-0 space-y-2">
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="w-full flex items-center justify-center gap-2 py-1.5 rounded-[5px] text-[12px] text-[#A9C2DE] hover:bg-[#233D59] hover:text-white transition-colors cursor-pointer"
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {compact ? <ChevronRight className="w-4 h-4" /> : (
                <>
                  <ChevronLeft className="w-4 h-4" />
                  <span>Collapse Menu</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            title={compact ? 'Sign Out' : undefined}
            className="w-full flex items-center justify-center gap-2 py-2 px-2 rounded-[5px] text-[12px] font-medium text-[#C7D7E8] border border-[#2C486B] hover:bg-[#233D59] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!compact && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F5F6F7] text-[#202C39]">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-150 no-print ${
          collapsed ? 'w-[64px]' : 'w-[248px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-[#172B43]/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-[248px] max-w-[85vw] h-full z-10">{renderSidebar(true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#E2E6EA] px-4 lg:px-7 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          {/* Left: Breadcrumbs */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-[#64748B] hover:text-[#202C39] cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <span className="text-[#64748B] hidden sm:inline whitespace-nowrap">SENTRIX AI</span>
              <span className="text-[#CBD5E1] hidden sm:inline">/</span>
              <span className="font-semibold text-[#202C39] truncate">{PAGE_TITLES[activePage]}</span>
              {breadcrumbSuffix && (
                <>
                  <span className="text-[#CBD5E1]">/</span>
                  <span className="font-mono text-[12px] text-[#2865A6] truncate">{breadcrumbSuffix}</span>
                </>
              )}
            </div>
          </div>

          {/* Center: Global Case Search */}
          <div className="relative hidden md:block flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cases by ID, title, or indicator..."
              aria-label="Global case search"
              className="w-full bg-[#F5F6F7] border border-[#E2E6EA] rounded-md pl-9 pr-3 py-1.5 text-[13px] text-[#202C39] placeholder:text-[#64748B] focus:bg-white focus:border-[#2865A6] transition-colors"
            />
            {searchFocused && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E2E6EA] rounded-md shadow-md overflow-hidden z-40">
                {searchResults.length === 0 ? (
                  <div className="px-3.5 py-3 text-[12px] text-[#64748B]">No matching cases in your agency.</div>
                ) : (
                  <div className="divide-y divide-[#F1F3F5]">
                    {searchResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={() => {
                          onOpenCase(c.id);
                          setSearchQuery('');
                          setSearchFocused(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#F5F6F7] transition-colors cursor-pointer"
                      >
                        <div className="font-mono text-[11px] text-[#2865A6]">{c.caseNumber}</div>
                        <div className="text-[12px] font-medium text-[#202C39] truncate">{c.title}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Agency context, Notifications, User Profile */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden xl:block text-right pr-3 border-r border-[#E2E6EA]">
              <div className="text-[12px] font-medium text-[#202C39] leading-tight truncate max-w-[190px]">{user.agencyName}</div>
              <div className="text-[11px] text-[#64748B] leading-tight truncate">{user.unit}</div>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-md text-[#64748B] hover:text-[#202C39] hover:bg-[#F5F6F7] transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded text-[10px] font-mono font-semibold bg-[#B94D4D] text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E6EA] rounded-md shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#E2E6EA] flex items-center justify-between bg-[#FAFBFC]">
                    <span className="text-[12px] font-semibold text-[#202C39]">Alerts</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onMarkNotificationsRead();
                          setNotifOpen(false);
                        }}
                        className="text-[11px] text-[#2865A6] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F3F5]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-[12px] text-[#64748B] text-center">No alerts.</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`px-4 py-3 text-[12px] ${n.read ? 'opacity-60' : ''}`}>
                          <div className="font-medium text-[#202C39]">{n.title}</div>
                          <div className="text-[#64748B] mt-0.5 leading-relaxed">{n.message}</div>
                          <div className="text-[10px] font-mono text-[#94A3B8] mt-1">{formatDateTime(n.createdAt)}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-2.5 pl-1">
              <div className="w-8 h-8 rounded-md bg-[#172B43] text-white text-[12px] font-semibold flex items-center justify-center shrink-0">
                {user.fullName
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')}
              </div>
              <div className="leading-tight">
                <div className="text-[12px] font-semibold text-[#202C39] whitespace-nowrap">{user.fullName}</div>
                <div className="text-[11px] text-[#64748B] whitespace-nowrap">{ROLE_LABELS[user.role]}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1480px] mx-auto px-4 lg:px-7 py-5">
          <div className="mb-4 text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E2E6EA] no-print">
            <span>Synthetic demonstration environment — all cases, identifiers, domains, and transactions are fictional training records.</span>
            <span className="font-mono text-[#64748B]">Human review required before approving AI findings</span>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
