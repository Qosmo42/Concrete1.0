import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  HelpCircle,
  Upload,
  ClipboardCheck,
  CheckSquare,
  Users,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  GraduationCap,
  Bell,
  Search,
  Database,
  Compass,
} from 'lucide-react';
import { api, onApiLoadingChange, UserInfo } from '../lib/api';
import { TourGuide } from './TourGuide';

export type AdminNavKey =
  | 'dashboard'
  | 'courses'
  | 'questions'
  | 'assessments'
  | 'evaluation'
  | 'analytics'
  | 'masters'
  | 'settings';

const NAV_ITEMS: { key: AdminNavKey; label: string; icon: React.ElementType }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'courses', label: 'Courses', icon: BookOpen },
  { key: 'questions', label: 'Question Bank', icon: HelpCircle },
  { key: 'assessments', label: 'Assessments', icon: ClipboardCheck },
  { key: 'evaluation', label: 'Evaluation', icon: CheckSquare },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'masters', label: 'Masters', icon: Database },
  { key: 'settings', label: 'Settings', icon: Settings },
];

interface LayoutProps {
  user: UserInfo;
  activeNav: AdminNavKey;
  onNavigate: (key: AdminNavKey) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function Layout({ user, activeNav, onNavigate, onLogout, children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [loadingCount, setLoadingCount] = useState(0);
  const [tourOpen, setTourOpen] = useState(() => !localStorage.getItem('lms_tour_seen'));
  useEffect(() => onApiLoadingChange(setLoadingCount), []);
  const [allowedKeys, setAllowedKeys] = useState<Set<string> | null>(null);
  const firstName = user.name.split(' ')[0];
  const currentLabel = NAV_ITEMS.find((n) => n.key === activeNav)?.label ?? 'Dashboard';

  useEffect(() => {
    api
      .get('/menus/my')
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          setAllowedKeys(new Set(res.data.map((m: { key: string }) => m.key)));
        }
      })
      .catch(() => {
        setAllowedKeys(null);
      });
  }, [user.id, user.role]);

  const visibleNav = allowedKeys ? NAV_ITEMS.filter((item) => allowedKeys.has(item.key)) : NAV_ITEMS;

  return (
    <div className="min-h-screen flex bg-[#f5f8fc]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Eduva Pure-White Sidebar with Deep Navy (#1E437A) Active Pill */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[236px] bg-white border-r border-slate-200/70 flex flex-col transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
      >
        <div className="h-[76px] px-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#0ea5e9] flex items-center justify-center shadow-sm">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-[19px] tracking-tight text-[#1e437a]">ACADEXA</span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  onNavigate(item.key);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-[13.5px] font-medium transition-all ${active
                    ? 'bg-[#1e437a] text-white shadow-sm'
                    : 'text-slate-500 hover:bg-[#ebf3fd] hover:text-[#1e437a]'
                  }`}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100">
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 text-sm font-medium transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Global Top Progress Bar */}
        {loadingCount > 0 && (
          <div className="fixed top-0 left-0 right-0 h-[3px] z-[60] bg-[#ebf3fd]/90 overflow-hidden">
            <div className="h-full w-1/3 rounded-r-full bg-gradient-to-r from-[#183b6d] via-[#0ea5e9] to-[#0ea5e9] animate-indeterminate" />
          </div>
        )}
        <header className="h-[68px] sm:h-[76px] px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-2 bg-[#f5f8fc] sticky top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-white border border-slate-200 text-slate-600 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-xl font-bold text-[#0f172a] truncate">
              {activeNav === 'dashboard' ? (
                <>
                  <span className="sm:hidden">Dashboard</span>
                  <span className="hidden sm:inline">{getGreeting()}, {firstName}!</span>
                </>
              ) : (
                currentLabel
              )}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="hidden md:flex items-center relative">
              <input
                type="text"
                placeholder="Search anything"
                className="w-56 lg:w-64 pl-4 pr-9 py-2 rounded-full bg-white border border-slate-200/80 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/15 transition"
              />
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5" />
            </div>

            <button
              onClick={() => setTourOpen(true)}
              title="Start Guided Tour"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#ebf3fd] hover:bg-[#dceafb] text-[#1e437a] text-xs font-semibold transition"
            >
              <Compass className="w-4 h-4 text-[#0ea5e9]" />
              <span className="hidden sm:inline">Tour</span>
            </button>

            <button
              title="Notifications"
              className="relative p-2.5 rounded-xl bg-[#ebf3fd] hover:bg-[#dceafb] text-[#1e437a] transition"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#0ea5e9]" />
            </button>

            <button
              onClick={() => onNavigate('settings')}
              title="Settings"
              className="p-2.5 rounded-xl bg-[#ebf3fd] hover:bg-[#dceafb] text-[#1e437a] transition hidden sm:flex"
            >
              <Settings className="w-4 h-4" />
            </button>

            <div className="relative pl-1">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                className="flex items-center gap-2.5 p-1 pr-2 rounded-xl hover:bg-[#ebf3fd]/70 transition text-left"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1e437a] to-[#0ea5e9] text-white flex items-center justify-center font-bold text-sm shadow-sm">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div className="hidden xl:block leading-tight">
                  <div className="text-[13px] font-semibold text-slate-900">{user.name}</div>
                  <div className="text-[11px] text-slate-400">{user.role.replace('_', ' ')}</div>
                </div>
              </button>

              {accountOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setAccountOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-52 bg-white rounded-2xl border border-slate-200 shadow-lg py-2 z-50">
                    <div className="px-4 py-2 border-b border-slate-100">
                      <div className="text-xs font-bold text-slate-900 truncate">{user.name}</div>
                      <div className="text-[11px] text-slate-400">{user.role.replace('_', ' ')}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition"
                    >
                      <LogOut className="w-4 h-4" />
                      Logout
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-3 sm:px-5 lg:px-8 pb-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      <TourGuide open={tourOpen} activeNav={activeNav} onClose={() => setTourOpen(false)} />
    </div>
  );
}
