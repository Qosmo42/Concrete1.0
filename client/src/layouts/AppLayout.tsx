import { useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  Plus,
  Settings,
  Sun,
  Wallet,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import { useTheme } from '@/hooks/useTheme';
import { authApi } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { QuickAddModal } from '@/components/business/QuickAddModal';
import { currentMonth, monthLabel, shiftMonth } from '@/utils/date';
import { cn } from '@/utils/cn';

const NAV = [
  { to: '/dashboard', label: '总览', icon: LayoutDashboard },
  { to: '/transactions', label: '流水', icon: ListOrdered },
  { to: '/budgets', label: '预算', icon: PiggyBank },
  { to: '/analytics', label: '报表', icon: BarChart3 },
  { to: '/settings', label: '设置', icon: Settings },
];

const TITLES: Record<string, string> = {
  '/dashboard': '财务总览',
  '/transactions': '收支流水',
  '/budgets': '月度预算',
  '/analytics': '深度报表',
  '/settings': '系统设置',
};

export function AppLayout() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const month = useUIStore((s) => s.month);
  const setMonth = useUIStore((s) => s.setMonth);
  const setQuickAddOpen = useUIStore((s) => s.setQuickAddOpen);
  const { resolved, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // 会话刷新：核验 Token 有效性并同步最新用户信息
  useEffect(() => {
    authApi
      .me()
      .then((u) => setUser(u))
      .catch(() => {
        /* 401 已由拦截器处理 */
      });
  }, [setUser]);

  // 键盘快捷键：按 N 快捷记账
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setQuickAddOpen]);

  const showMonthPicker = location.pathname === '/dashboard' || location.pathname === '/budgets';
  const pageTitle = TITLES[location.pathname] ?? 'FinFlow';
  const maxMonth = currentMonth();

  const handleLogout = () => {
    logout();
    qc.clear();
    toast.success('已退出登录');
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-canvas text-fg">
      {/* 左侧可折叠圆角导航栏（桌面端） */}
      <aside
        aria-label="主导航栏"
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col p-3 transition-[width] duration-200 md:flex',
          collapsed ? 'w-[84px]' : 'w-[244px]',
        )}
      >
        <div className="bento flex h-full flex-col justify-between p-3">
          <div>
            {/* Brand */}
            <div className={cn('mb-5 flex items-center gap-2.5 px-1.5 pt-1', collapsed && 'justify-center px-0')}>
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-inner bg-primary text-white shadow-sm shadow-primary/30">
                <Wallet className="h-5 w-5" aria-hidden />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold tracking-tight">FinFlow</p>
                  <p className="truncate text-[11px] text-muted">个人财务看板</p>
                </div>
              )}
            </div>

            {/* 导航菜单 */}
            <nav aria-label="功能模块" className="space-y-1">
              {NAV.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-inner px-3 py-2.5 text-sm font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive
                        ? 'bg-primary text-white shadow-sm shadow-primary/25'
                        : 'text-muted hover:bg-subtle hover:text-fg',
                    )
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  {!collapsed && <span>{label}</span>}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* 底部用户信息与折叠按钮 */}
          <div className="space-y-2 border-t hairline pt-3">
            <div className={cn('flex items-center gap-2.5 px-1.5', collapsed && 'justify-center px-0')}>
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                {(user?.nickname || user?.username || 'U').slice(0, 1).toUpperCase()}
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-fg">{user?.nickname || user?.username}</p>
                  <p className="truncate text-[11px] text-muted">@{user?.username}</p>
                </div>
              )}
              {!collapsed && (
                <button
                  onClick={handleLogout}
                  title="退出登录"
                  aria-label="退出登录"
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-subtle hover:text-expense"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              onClick={toggleSidebar}
              aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'}
              className="flex w-full items-center justify-center gap-2 rounded-inner py-2 text-xs text-muted transition hover:bg-subtle hover:text-fg"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              {!collapsed && <span>收起侧边栏</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* 主区域 */}
      <div className={cn('flex min-h-screen flex-col transition-[padding] duration-200', collapsed ? 'md:pl-[84px]' : 'md:pl-[244px]')}>
        {/* 顶部粘性毛玻璃状态栏 */}
        <header className="glass sticky top-0 z-20 border-b hairline">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid h-8 w-8 place-items-center rounded-ctl bg-primary text-white md:hidden">
                <Wallet className="h-4 w-4" aria-hidden />
              </div>
              <h1 className="truncate text-base font-bold tracking-tight md:text-lg">{pageTitle}</h1>
            </div>

            <div className="flex items-center gap-2">
              {showMonthPicker && (
                <div className="inner flex items-center gap-0.5 p-1" role="group" aria-label="月份切换">
                  <button
                    onClick={() => setMonth(shiftMonth(month, -1))}
                    aria-label="上个月"
                    className="grid h-7 w-7 place-items-center rounded-lg text-muted transition hover:bg-card hover:text-fg"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setMonth(maxMonth)}
                    title="回到本月"
                    className="num whitespace-nowrap px-2 text-xs font-semibold text-fg hover:text-primary"
                  >
                    {monthLabel(month)}
                  </button>
                  <button
                    onClick={() => setMonth(shiftMonth(month, 1))}
                    disabled={month >= maxMonth}
                    aria-label="下个月"
                    className="grid h-7 w-7 place-items-center rounded-lg text-muted transition hover:bg-card hover:text-fg disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              <Button
                variant="outline"
                size="icon"
                onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
                aria-label={resolved === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
                title={resolved === 'dark' ? '切换浅色模式' : '切换深色模式'}
              >
                {resolved === 'dark' ? <Sun className="h-4 w-4 text-warn" /> : <Moon className="h-4 w-4" />}
              </Button>

              <Button onClick={() => setQuickAddOpen(true)} size="sm" className="h-9 px-2.5 text-xs sm:px-3.5 sm:text-sm">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">记一笔</span>
                <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-normal lg:inline">N</kbd>
              </Button>
            </div>
          </div>
        </header>

        {/* 页面内容 */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-24 pt-5 md:px-6 md:pb-8">
          <Outlet />
        </main>
      </div>

      {/* 移动端底部 Tab 栏 */}
      <nav
        aria-label="移动端主导航"
        className="glass fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t hairline px-2 py-1.5 md:hidden"
      >
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-0.5 rounded-ctl px-3 py-1 text-[11px] font-medium transition-colors',
                isActive ? 'text-primary' : 'text-muted',
              )
            }
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <QuickAddModal />
    </div>
  );
}
