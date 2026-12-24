import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { cn } from '../../lib/utils';
import { Avatar, Dropdown } from '../ui';
import {
  LayoutDashboard, Users, UserPlus, CalendarCheck, BookOpen, GraduationCap,
  ClipboardList, FileText, DollarSign, Library, MessageSquare, BarChart3,
  Settings, Shield, LogOut, Menu, X, Sun, Moon, Monitor, Search,
  Bell, ChevronDown, Building2, AlertTriangle, ChevronRight
} from 'lucide-react';

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  path: string;
  permissions?: string[];
  badge?: number;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} />, path: '/', permissions: ['dashboard.view'] },
  { id: 'students', label: 'Students', icon: <Users size={20} />, path: '/students', permissions: ['students.view'] },
  { id: 'admissions', label: 'Admissions', icon: <UserPlus size={20} />, path: '/admissions', permissions: ['admissions.view'] },
  { id: 'attendance', label: 'Attendance', icon: <CalendarCheck size={20} />, path: '/attendance', permissions: ['attendance.view'] },
  { id: 'academics', label: 'Academics', icon: <BookOpen size={20} />, path: '/academics', permissions: ['subjects.view'] },
  { id: 'assessments', label: 'Assessments', icon: <ClipboardList size={20} />, path: '/assessments', permissions: ['assessments.view'] },
  { id: 'results', label: 'Results', icon: <GraduationCap size={20} />, path: '/results', permissions: ['results.view'] },
  { id: 'finance', label: 'Finance', icon: <DollarSign size={20} />, path: '/finance', permissions: ['fees.view'] },
  { id: 'library', label: 'Library', icon: <Library size={20} />, path: '/library', permissions: ['library.view'] },
  { id: 'communication', label: 'Announcements', icon: <MessageSquare size={20} />, path: '/announcements', permissions: ['announcements.view'] },
  { id: 'reports', label: 'Reports', icon: <BarChart3 size={20} />, path: '/reports', permissions: ['reports.view'] },
  { id: 'users', label: 'Users & Roles', icon: <Shield size={20} />, path: '/users', permissions: ['users.view'] },
  { id: 'settings', label: 'Settings', icon: <Settings size={20} />, path: '/settings', permissions: ['settings.view'] },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, signOut, hasPermission, isDemo, switchDemoUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  // Filter nav items by permission
  const filteredNav = NAV_ITEMS.filter((item) => {
    if (!item.permissions) return true;
    return item.permissions.some((p) => hasPermission(p));
  });

  // Keyboard shortcut for command palette
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  const themeIcons = {
    light: <Sun size={16} />,
    dark: <Moon size={16} />,
    system: <Monitor size={16} />,
  };

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-surface-dark overflow-hidden">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={cn(
        'fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white dark:bg-surface-dark-secondary border-r border-gray-100 dark:border-gray-800 flex flex-col transition-transform duration-300',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      )}>
        {/* Logo */}
        <div className="h-16 flex items-center gap-3 px-6 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-navy-700 flex items-center justify-center">
            <Building2 size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold text-gray-900 dark:text-white tracking-tight">ALI School</h1>
            <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wider">Management System</p>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="ml-auto lg:hidden text-gray-400">
            <X size={20} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3">
          <div className="space-y-0.5">
            {filteredNav.map((item) => {
              const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
              return (
                <Link
                  key={item.id}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
                    isActive
                      ? 'bg-navy-50 text-navy-700 dark:bg-navy-900/30 dark:text-navy-300'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200'
                  )}
                >
                  <span className={cn(isActive ? 'text-navy-600 dark:text-navy-400' : 'text-gray-400 dark:text-gray-500')}>
                    {item.icon}
                  </span>
                  {item.label}
                  {item.badge && item.badge > 0 && (
                    <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </nav>

        {/* User section */}
        <div className="border-t border-gray-100 dark:border-gray-800 p-4 shrink-0">
          <div className="flex items-center gap-3">
            <Avatar name={user?.full_name || 'User'} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{user?.full_name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate capitalize">{user?.role?.replace('_', ' ')}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-16 bg-white dark:bg-surface-dark-secondary border-b border-gray-100 dark:border-gray-800 flex items-center justify-between px-4 lg:px-6 shrink-0">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-gray-500 hover:text-gray-700 dark:text-gray-400">
              <Menu size={24} />
            </button>
            <button
              onClick={() => setCommandOpen(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-500 hover:border-gray-300 transition-colors min-w-[200px]"
            >
              <Search size={14} />
              <span>Search...</span>
              <kbd className="ml-auto text-[10px] font-mono bg-white dark:bg-gray-700 px-1.5 py-0.5 rounded border border-gray-200 dark:border-gray-600">⌘K</kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isDemo && (
              <div className="hidden md:block">
                <select
                  value={user?.role || ''}
                  onChange={(e) => switchDemoUser(e.target.value as any)}
                  className="text-xs bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-md px-2 py-1 text-amber-700 dark:text-amber-400"
                >
                  <option value="super_admin">Demo: Super Admin</option>
                  <option value="school_admin">Demo: School Admin</option>
                  <option value="academic_coordinator">Demo: Coordinator</option>
                  <option value="teacher">Demo: Teacher</option>
                  <option value="registrar">Demo: Registrar</option>
                  <option value="accountant">Demo: Accountant</option>
                  <option value="student">Demo: Student</option>
                  <option value="guardian">Demo: Parent</option>
                </select>
              </div>
            )}

            {/* Theme toggle */}
            <Dropdown
              trigger={
                <button className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                  {themeIcons[theme]}
                </button>
              }
              items={[
                { label: 'Light', icon: <Sun size={14} />, onClick: () => setTheme('light') },
                { label: 'Dark', icon: <Moon size={14} />, onClick: () => setTheme('dark') },
                { label: 'System', icon: <Monitor size={14} />, onClick: () => setTheme('system') },
              ]}
            />

            {/* Notifications */}
            <button className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors relative">
              <Bell size={20} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse-dot" />
            </button>

            {/* User menu */}
            <Dropdown
              trigger={
                <button className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                  <Avatar name={user?.full_name || 'User'} size="sm" />
                  <ChevronDown size={14} className="text-gray-400 hidden sm:block" />
                </button>
              }
              items={[
                { label: 'Profile', icon: <Users size={14} />, onClick: () => navigate('/profile') },
                { label: 'Settings', icon: <Settings size={14} />, onClick: () => navigate('/settings') },
                { divider: true, label: '', onClick: () => {} },
                { label: 'Sign Out', icon: <LogOut size={14} />, onClick: () => signOut(), danger: true },
              ]}
            />
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <div className="p-4 lg:p-6 max-w-7xl mx-auto animate-fade-in">
            {children}
          </div>
        </main>
      </div>

      {/* Command Palette */}
      {commandOpen && <CommandPalette onClose={() => setCommandOpen(false)} />}
    </div>
  );
}

// Command Palette
function CommandPalette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const commands = [
    { label: 'Go to Dashboard', path: '/', icon: <LayoutDashboard size={16} />, permission: 'dashboard.view' },
    { label: 'View Students', path: '/students', icon: <Users size={16} />, permission: 'students.view' },
    { label: 'Add Student', path: '/students/new', icon: <UserPlus size={16} />, permission: 'students.create' },
    { label: 'Take Attendance', path: '/attendance', icon: <CalendarCheck size={16} />, permission: 'attendance.record' },
    { label: 'View Assessments', path: '/assessments', icon: <ClipboardList size={16} />, permission: 'assessments.view' },
    { label: 'View Results', path: '/results', icon: <GraduationCap size={16} />, permission: 'results.view' },
    { label: 'Finance', path: '/finance', icon: <DollarSign size={16} />, permission: 'fees.view' },
    { label: 'Create Announcement', path: '/announcements', icon: <MessageSquare size={16} />, permission: 'announcements.create' },
    { label: 'Reports', path: '/reports', icon: <BarChart3 size={16} />, permission: 'reports.view' },
    { label: 'Settings', path: '/settings', icon: <Settings size={16} />, permission: 'settings.view' },
    { label: 'Users & Roles', path: '/users', icon: <Shield size={16} />, permission: 'users.view' },
  ].filter((cmd) => !cmd.permission || hasPermission(cmd.permission));

  const filtered = commands.filter((cmd) =>
    cmd.label.toLowerCase().includes(query.toLowerCase())
  );

  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[20vh]">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white dark:bg-surface-dark-secondary rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden animate-fade-in">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 dark:border-gray-800">
          <Search size={18} className="text-gray-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or search..."
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none"
          />
          <kbd className="text-[10px] font-mono bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded text-gray-500">ESC</kbd>
        </div>
        <div className="max-h-[300px] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-gray-500">No commands found</div>
          ) : (
            filtered.map((cmd, i) => (
              <button
                key={i}
                onClick={() => { navigate(cmd.path); onClose(); }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                <span className="text-gray-400">{cmd.icon}</span>
                {cmd.label}
                <ChevronRight size={14} className="ml-auto text-gray-300" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
