import {
  Activity,
  BarChart3,
  Bell,
  Box,
  FolderGit2,
  GitBranch,
  Github,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Rocket,
  Settings,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { PageRoute, PublicUser } from '../types';

interface AppShellProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  user: PublicUser;
  unreadNotifications: number;
  darkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  wsConnected: boolean;
  children: ReactNode;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ route: PageRoute; label: string; Icon: typeof LayoutDashboard }>;
}> = [
  {
    title: 'Overview',
    items: [
      { route: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
      { route: 'analytics', label: 'Analytics', Icon: BarChart3 },
    ],
  },
  {
    title: 'Delivery',
    items: [
      { route: 'github', label: 'GitHub Integration', Icon: Github },
      { route: 'projects', label: 'Projects', Icon: FolderGit2 },
      { route: 'pipelines', label: 'Pipeline Builder', Icon: GitBranch },
      { route: 'builds', label: 'Build Monitoring', Icon: Terminal },
      { route: 'docker', label: 'Docker', Icon: Box },
    ],
  },
  {
    title: 'Operations',
    items: [
      { route: 'deployments', label: 'Deployments', Icon: Rocket },
      { route: 'history', label: 'Deployment History', Icon: History },
      { route: 'notifications', label: 'Notifications', Icon: Bell },
      { route: 'settings', label: 'Settings', Icon: Settings },
    ],
  },
];

const ROUTE_TITLES: Record<PageRoute, string> = {
  landing: 'Home',
  login: 'Sign In',
  register: 'Create Account',
  dashboard: 'Dashboard',
  github: 'GitHub Integration',
  projects: 'Projects',
  pipelines: 'Pipeline Builder',
  builds: 'Build Monitoring',
  deployments: 'Deployments',
  history: 'Deployment History',
  docker: 'Docker Management',
  analytics: 'Analytics',
  notifications: 'Notifications',
  settings: 'Settings',
};

export function AppShell({
  activeRoute,
  onNavigate,
  user,
  unreadNotifications,
  darkMode,
  onToggleTheme,
  onLogout,
  wsConnected,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (route: PageRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0f172a] text-slate-200 border-r border-slate-800/80">
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white shrink-0">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            DeployFlow
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto custom-scroll px-3 py-4 space-y-6" aria-label="Workspace navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="px-3 mb-2 text-xs font-medium text-slate-400">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map(({ route, label, Icon }) => {
                const isActive = activeRoute === route;
                return (
                  <button
                    key={route}
                    type="button"
                    onClick={() => handleSelect(route)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </span>
                    {route === 'notifications' && unreadNotifications > 0 && (
                      <span className="font-mono text-xs tabular-nums text-white bg-indigo-500 px-1.5 py-0.5 rounded">
                        {unreadNotifications}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800/80 p-3 space-y-2">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full object-cover shrink-0 border border-slate-700"
            />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-white shrink-0">
              {user.name.slice(0, 2).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-400">
              {user.isDemo ? 'Demo Workspace' : user.githubLogin ? `@${user.githubLogin}` : user.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur px-4 sm:px-6 h-14">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                Workspace
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {ROUTE_TITLES[activeRoute]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {wsConnected && (
              <span
                title="Live log stream connected"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
                Live stream
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="relative rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={`Notifications (${unreadNotifications} unread)`}
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 && (
                <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-medium text-white tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </header>

        {user.isDemo && (
          <div className="border-b border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>
              <strong>Demo Mode:</strong> Sample projects, builds, and deployments are clearly labeled and do not execute real GitHub Actions or production deploys.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('github')}
              className="font-medium underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-100 whitespace-nowrap cursor-pointer"
            >
              Connect GitHub account
            </button>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
