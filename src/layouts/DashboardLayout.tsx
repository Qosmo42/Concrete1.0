import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  BookOpen,
  FilePlus2,
  FileCheck2,
  FolderOpen,
  ClipboardCheck,
  Scale,
  GraduationCap,
  Award,
  CalendarDays,
  Megaphone,
  MessageSquare,
  Bot,
  BarChart3,
  UserCircle,
  Settings,
  Bell,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { NotificationItem, getRoleDashboardPath } from '../types';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: string[];
}

export function DashboardLayout({ title, children }: { title: string; children: React.ReactNode }) {
  const { user, logout, theme, toggleTheme } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const role = user?.role || 'Student / Applicant';
  const homePath = getRoleDashboardPath(role);

  const navItems: NavItem[] = [
    { label: 'Dashboard', to: homePath, icon: LayoutDashboard },
    { label: 'Programs', to: '/programs', icon: BookOpen },
    { label: 'Application Form', to: '/apply', icon: FilePlus2, roles: ['Student / Applicant', 'Admin', 'Admission Officer'] },
    { label: 'Application Tracking', to: '/applications', icon: FileCheck2 },
    { label: 'Documents', to: '/documents', icon: FolderOpen },
    { label: 'Applicant Profile', to: '/profile', icon: UserCircle, roles: ['Student / Applicant', 'Admin', 'Admission Officer'] },
    { label: 'Reviewer Workspace', to: '/reviewer', icon: ClipboardCheck, roles: ['Admin', 'Admission Officer', 'Reviewer / Faculty'] },
    { label: 'Admission Decisions', to: '/decisions', icon: Scale, roles: ['Admin', 'Admission Officer', 'Student / Applicant', 'Reviewer / Faculty'] },
    { label: 'Enrollments', to: '/enrollments', icon: GraduationCap },
    { label: 'Scholarships & Aid', to: '/scholarships', icon: Award },
    { label: 'Events', to: '/events', icon: CalendarDays },
    { label: 'Recruitment CRM', to: '/campaigns', icon: Megaphone, roles: ['Admin', 'Admission Officer'] },
    { label: 'Communications', to: '/communications', icon: MessageSquare },
    { label: 'FAQ Assistant', to: '/chatbot', icon: Bot },
    { label: 'Analytics & Reports', to: '/analytics', icon: BarChart3, roles: ['Admin', 'Admission Officer', 'Financial Aid Officer', 'Reviewer / Faculty'] },
    { label: 'Account Settings', to: '/settings', icon: Settings },
  ].filter((item) => !item.roles || item.roles.includes(role));

  useEffect(() => {
    setSidebarOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    api.get<NotificationItem[]>('/engagement/notifications')
      .then((res) => { if (active) setNotifications(res.data); })
      .catch(() => {});
    return () => { active = false; };
  }, [location.pathname]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markRead = async (n: NotificationItem) => {
    try {
      await api.patch(`/engagement/notifications/${n.id}/read`);
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      setNotifOpen(false);
      if (n.link) navigate(n.link);
    } catch {
      // noop
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/engagement/notifications/mark-all-read');
      setNotifications((prev) => prev.map((x) => ({ ...x, is_read: 1 })));
    } catch {
      // noop
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <Link to={homePath} className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
          Nexgile EduSage
        </Link>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.role}</div>
        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{user?.full_name}</div>
        <button
          onClick={handleLogout}
          className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-64 max-w-[82vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">{title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={toggleTheme}
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded bg-blue-700 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold">Notifications</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-sm text-slate-500 text-center">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => markRead(n)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                            n.is_read ? 'opacity-70' : ''
                          }`}
                        >
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="w-7 h-7 rounded-md bg-blue-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {user?.avatar_initials || 'U'}
                </span>
                <span className="hidden sm:block text-sm font-medium max-w-[140px] truncate">{user?.full_name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1 z-40">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-sm font-medium truncate">{user?.full_name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.email}</div>
                  </div>
                  <Link
                    to="/settings"
                    className="block px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Account Settings
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-sm text-rose-700 dark:text-rose-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
