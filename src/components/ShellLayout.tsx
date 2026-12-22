import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react';
import {
  Bell,
  CalendarDays,
  ChartNoAxesColumn,
  Ellipsis,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Settings,
  SlidersHorizontal,
  SquareCheckBig,
  Sun,
  Target,
  UserRound,
  Wallet,
  X,
  Flag,
  type LucideIcon,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { RouteId } from '../types';
import { AvatarImg } from './AvatarImg';
import { AnimatedTabBar, type TabItem } from './ui/animated-tab-bar';

const E_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const E_IN: [number, number, number, number] = [0.4, 0, 1, 1];
const E_INOUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

interface NavItem {
  id: RouteId;
  label: string;
  icon: LucideIcon;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'workspace',
    title: 'Menu',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'tasks', label: 'Tasks', icon: SquareCheckBig },
      { id: 'calendar', label: 'Calendar', icon: CalendarDays },
      { id: 'projects', label: 'Projects', icon: FolderKanban },
    ],
  },
  {
    id: 'growth',
    title: 'Finance & Growth',
    items: [
      { id: 'finance', label: 'Finance', icon: Wallet },
      { id: 'habits-and-goals', label: 'Habits & Goals', icon: Target },
      { id: 'insights', label: 'Insights', icon: ChartNoAxesColumn },
    ],
  },
  {
    id: 'general',
    title: 'General',
    items: [
      { id: 'notifications', label: 'Alerts', icon: Bell },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ALL_NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
const PHONE_IDS: RouteId[] = ['overview', 'tasks', 'calendar'];
const PHONE_MAIN = ALL_NAV.filter((n) => PHONE_IDS.includes(n.id));
const PHONE_MORE = NAV_GROUPS.map((g) => ({
  ...g,
  items: g.items.filter((n) => !PHONE_IDS.includes(n.id)),
})).filter((g) => g.items.length > 0);

function LifeOSMark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3.5" y="3.5" width="25" height="25" rx="8.5" />
      <path d="M16 23.5v-9" />
      <path d="M16 16c0-4.2 2.9-6.9 7-6.9 0 4.2-2.9 6.9-7 6.9Z" />
      <path d="M16 19c0-3.3-2.3-5.4-5.6-5.4 0 3.3 2.3 5.4 5.6 5.4Z" />
    </svg>
  );
}

export function ShellLayout({ children }: { children: React.ReactNode }) {
  const {
    state,
    activeRoute,
    setActiveRoute,
    globalSearch,
    setGlobalSearch,
    updateSettings,
    signOut,
    toast,
    clearToast,
  } = useLifeOS();

  const reduce = useReducedMotion();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [railScope, runRail] = useAnimate<HTMLSpanElement>();
  const navRefs = useRef<Partial<Record<RouteId, HTMLButtonElement | null>>>({});
  const lastRailY = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);
  const sheetId = useId();

  const unreadCount = useMemo(
    () =>
      state.notifications.filter((n) => n.unread).length +
      state.approvals.filter((a) => a.status === 'pending').length,
    [state.notifications, state.approvals]
  );

  const openTasksCount = useMemo(
    () => state.tasks.filter((t) => t.status !== 'Completed').length,
    [state.tasks]
  );
  const doneTasksCount = state.tasks.length - openTasksCount;
  const completionPct = useMemo(
    () => (state.tasks.length > 0 ? Math.round((doneTasksCount / state.tasks.length) * 100) : 0),
    [doneTasksCount, state.tasks.length]
  );

  const isDark = useMemo(() => {
    if (state.settings.theme === 'dark') return true;
    if (state.settings.theme === 'light') return false;
    return (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  }, [state.settings.theme]);

  const toggleTheme = () => {
    void updateSettings({ theme: isDark ? 'light' : 'dark' });
  };

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: { label: string; category: string; route: RouteId }[] = [];
    state.tasks.forEach((t) => {
      if (t.title.toLowerCase().includes(q) || t.project.toLowerCase().includes(q)) {
        results.push({ label: t.title, category: `Task · ${t.priority}`, route: 'tasks' });
      }
    });
    state.events.forEach((e) => {
      if (e.title.toLowerCase().includes(q) || e.location.toLowerCase().includes(q)) {
        results.push({ label: e.title, category: `Event · ${e.startTime}`, route: 'calendar' });
      }
    });
    state.projects.forEach((p) => {
      if (p.name.toLowerCase().includes(q)) {
        results.push({ label: p.name, category: `Project · ${p.status}`, route: 'projects' });
      }
    });
    state.transactions.forEach((tx) => {
      if (tx.title.toLowerCase().includes(q) || tx.category.toLowerCase().includes(q)) {
        results.push({ label: tx.title, category: `Finance · ${tx.category}`, route: 'finance' });
      }
    });
    return results.slice(0, 6);
  }, [globalSearch, state.tasks, state.events, state.projects, state.transactions]);

  const initials = `${state.profile.firstName[0] || 'L'}${state.profile.lastName[0] || 'O'}`.toUpperCase();
  const fullName = `${state.profile.firstName} ${state.profile.lastName}`.trim() || 'LifeOS User';

  const handleNavigate = (id: RouteId) => {
    setActiveRoute(id);
    setMoreOpen(false);
    setProfileMenuOpen(false);
    setGlobalSearch('');
    mainRef.current?.scrollTo({ top: 0 });
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.scrollTo({ top: 0 });
    }
  };

  // Animated sliding left indicator rail (Fernly signature)
  useLayoutEffect(() => {
    const el = navRefs.current[activeRoute];
    const rail = railScope.current;
    if (!el || !rail) return;
    const y = el.offsetTop + (el.offsetHeight - 36) / 2;
    if (lastRailY.current === null || reduce) {
      runRail(rail, { y, opacity: 1 }, { duration: 0 });
      if (lastRailY.current === null && !reduce) {
        runRail(rail, { scaleY: [0, 1] }, { duration: 0.55, delay: 0.25, ease: E_OUT });
      }
    } else {
      runRail(rail, { y }, { duration: 0.45, ease: E_INOUT });
    }
    lastRailY.current = y;
  }, [activeRoute, reduce, runRail, railScope]);

  // Close profile menu on outside click / Escape
  useEffect(() => {
    if (!profileMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!profileRef.current?.contains(e.target as Node)) setProfileMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [profileMenuOpen]);

  // Close mobile More sheet on Escape / desktop resize
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        moreRef.current?.focus();
      }
    };
    const mq = window.matchMedia('(min-width: 1024px)');
    const onWide = () => {
      if (mq.matches) setMoreOpen(false);
    };
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onWide);
    };
  }, [moreOpen]);

  const moreOn = !PHONE_IDS.includes(activeRoute);

  const mobileTabColors: Record<RouteId | 'more', string> = useMemo(
    () => ({
      overview: '#1d7347',
      tasks: '#2563eb',
      calendar: '#176B5B',
      projects: '#0f766e',
      finance: '#16a34a',
      'habits-and-goals': '#2D8C7B',
      insights: '#0284c7',
      notifications: '#e11d48',
      settings: '#475569',
      more: '#d97706',
    }),
    []
  );

  const mobileTabItems: TabItem[] = useMemo(
    () => [
      ...PHONE_MAIN.map((item) => {
        const Icon = item.icon;
        return {
          label: item.label,
          ariaLabel: item.label,
          color: mobileTabColors[item.id],
          badge: item.id === 'tasks' ? openTasksCount : undefined,
          icon: <Icon className="icon" strokeWidth={1.85} />,
        };
      }),
      {
        label: 'More',
        ariaLabel: unreadCount > 0 ? `More pages, ${unreadCount} unread alerts` : 'More pages',
        color: mobileTabColors.more,
        dot: unreadCount > 0,
        icon: <Ellipsis className="icon" strokeWidth={1.85} />,
      },
    ],
    [mobileTabColors, openTasksCount, unreadCount]
  );

  const mobileTabIndex = useMemo(() => {
    if (moreOpen || moreOn) return PHONE_MAIN.length;
    const idx = PHONE_MAIN.findIndex((item) => item.id === activeRoute);
    return idx >= 0 ? idx : 0;
  }, [activeRoute, moreOn, moreOpen]);

  const handleMobileTabChange = (index: number) => {
    if (index < PHONE_MAIN.length) {
      handleNavigate(PHONE_MAIN[index].id);
    } else {
      setMoreOpen((v) => !v);
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground">
      <div className="fy-bg-ambient" aria-hidden="true" />
      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-[100rem] gap-[14px] p-2.5 sm:p-[14px] lg:h-[100dvh] lg:min-h-0 lg:overflow-hidden">
        {/* Floating Sidebar matching Fernly */}
        <motion.aside
          aria-label="Primary Navigation"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: E_OUT }}
          className="fy-scroll hidden h-full w-[232px] flex-none flex-col overflow-y-auto overscroll-contain rounded-[26px] bg-muted pb-[18px] pt-[22px] lg:flex xl:w-[256px]"
        >
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="fy-focus mx-4 flex items-center gap-3 rounded-2xl px-2.5 py-1.5 text-left"
          >
            <LifeOSMark className="h-9 w-9 text-[var(--fy-mark)] shrink-0" />
            <span className="truncate text-[22px] font-semibold tracking-[-0.03em] text-foreground">
              LifeOS
            </span>
          </button>

          <div className="relative mt-7 flex-1">
            <span
              ref={railScope}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 z-[1] h-9 w-[5px] origin-center rounded-r-md bg-[var(--fy-700)] opacity-0"
            />
            {NAV_GROUPS.map((group, gi) => (
              <nav key={group.id} aria-labelledby={`lo-nav-${group.id}`} className={gi ? 'mt-5' : ''}>
                <p
                  id={`lo-nav-${group.id}`}
                  className="px-7 pb-2.5 text-[11px] font-medium uppercase tracking-[0.07em] text-[var(--fy-faint)]"
                >
                  {group.title}
                </p>
                <ul>
                  {group.items.map((item) => {
                    const isActive = activeRoute === item.id;
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <button
                          ref={(el) => {
                            navRefs.current[item.id] = el;
                          }}
                          type="button"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => handleNavigate(item.id)}
                          className={`fy-focus-in relative flex w-full items-center gap-3.5 px-7 py-2.5 text-left text-[15px] transition-colors duration-200 cursor-pointer ${
                            isActive
                              ? 'font-semibold text-foreground'
                              : 'font-medium text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Icon
                            className={`h-[20px] w-[20px] flex-none transition-colors ${
                              isActive ? 'text-[var(--fy-mark)]' : ''
                            }`}
                            strokeWidth={isActive ? 2.1 : 1.75}
                          />
                          <span className="truncate">{item.label}</span>

                          {item.id === 'tasks' && openTasksCount > 0 && (
                            <span className="ml-auto rounded-md bg-[var(--fy-950)] px-[7px] py-0.5 text-[10.5px] font-semibold text-[#f0f7f2] tabular-nums">
                              {openTasksCount}
                            </span>
                          )}

                          {item.id === 'notifications' && unreadCount > 0 && (
                            <span className="ml-auto rounded-md bg-[var(--fy-rose)] px-[7px] py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
                              {unreadCount}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ))}
          </div>

          {/* Fernly Swirl Summary Card powered by real LifeOS tasks */}
          <div className="fy-swirl mx-[18px] mt-6 rounded-[20px] px-4 pb-4 pt-[18px]">
            <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[#eef6f1] text-[#071a10]">
              <Flag className="h-[13px] w-[13px]" strokeWidth={2.2} />
            </span>
            <p className="mt-3 max-w-[11em] text-[18px] font-semibold leading-[1.2] tracking-[-0.02em]">
              Workspace pulse
            </p>
            <p className="mt-1.5 text-xs text-[#b9d4c3] tabular-nums">
              {openTasksCount} open tasks · {completionPct}% done
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[rgb(238_246_241/0.18)]">
              <motion.div
                className="h-full origin-left rounded-full bg-[#eef6f1]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: completionPct / 100 }}
                transition={{ duration: 0.9, ease: E_OUT, delay: 0.35 }}
              />
            </div>
            <button
              type="button"
              onClick={() => handleNavigate('tasks')}
              className="mt-4 block w-full rounded-full bg-[var(--fy-800)] py-2.5 text-center text-[13px] font-semibold text-inherit transition-colors hover:bg-[var(--fy-700)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#eef6f1] cursor-pointer"
            >
              Open board
            </button>
          </div>
        </motion.aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:gap-[14px] lg:min-h-0">
          {/* Floating Top Header matching Fernly */}
          <motion.header
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: E_OUT, delay: 0.05 }}
            className="relative z-30 flex items-center gap-2 rounded-[22px] bg-muted p-2.5 sm:gap-3 sm:rounded-[26px] sm:px-4 sm:py-3"
          >
            <button
              type="button"
              onClick={() => handleNavigate('overview')}
              className="grid h-10 w-10 flex-none place-items-center lg:hidden"
              aria-label="LifeOS Home"
            >
              <LifeOSMark className="h-8 w-8 text-[var(--fy-mark)]" />
            </button>

            {/* Pill Search */}
            <div className="relative min-w-0 flex-1 sm:max-w-[400px]">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                autoComplete="off"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setGlobalSearch('');
                }}
                placeholder="Search tasks, events, projects, or expenses..."
                className="h-11 w-full rounded-full border-0 bg-card pl-11 pr-9 text-[14.5px] text-foreground outline-none placeholder:text-[var(--fy-faint)] focus-visible:shadow-[0_0_0_3px_var(--muted),0_0_0_5px_var(--fy-600)] sm:h-12 sm:pl-12 [&::-webkit-search-cancel-button]:hidden"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}

              {/* Search Results Popover */}
              <AnimatePresence>
                {searchResults.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.98 }}
                    transition={{ duration: 0.18 }}
                    className="absolute top-full left-0 right-0 mt-2 rounded-[18px] bg-card p-1.5 shadow-[var(--fy-pop)] overflow-hidden z-50"
                  >
                    {searchResults.map((res, idx) => (
                      <button
                        key={`${res.route}-${idx}`}
                        type="button"
                        onClick={() => handleNavigate(res.route)}
                        className="w-full rounded-[12px] px-3.5 py-2.5 text-left hover:bg-[var(--fy-soft)] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <span className="text-sm font-medium text-foreground truncate">{res.label}</span>
                        <span className="text-xs text-[var(--fy-faint)] shrink-0">{res.category}</span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Controls */}
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
              {/* Theme Toggle Pill */}
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="fy-focus relative grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-card text-foreground sm:h-12 sm:w-12 cursor-pointer"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={isDark ? 'dark' : 'light'}
                    initial={{ y: 8, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -8, opacity: 0 }}
                    transition={{ duration: 0.25, ease: E_OUT }}
                  >
                    {isDark ? (
                      <Sun className="h-[19px] w-[19px]" strokeWidth={1.8} />
                    ) : (
                      <Moon className="h-[19px] w-[19px]" strokeWidth={1.8} />
                    )}
                  </motion.span>
                </AnimatePresence>
              </motion.button>

              {/* Alerts Bell Pill */}
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                onClick={() => handleNavigate('notifications')}
                aria-label={
                  unreadCount > 0
                    ? `Alerts and suggested actions, ${unreadCount} unread`
                    : 'Alerts and suggested actions'
                }
                className="fy-focus relative grid h-11 w-11 place-items-center rounded-full bg-card text-foreground sm:h-12 sm:w-12 cursor-pointer"
              >
                <Bell className="h-[19px] w-[19px]" strokeWidth={1.8} />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-[11px] top-[10px] h-2 w-2 rounded-full bg-[var(--fy-rose)] shadow-[0_0_0_2px_var(--card)] sm:right-[13px] sm:top-3"
                  />
                )}
              </motion.button>

              {/* User Profile Pill */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="fy-focus flex items-center gap-2.5 rounded-full py-0.5 pl-0.5 pr-1 sm:pr-2.5 text-left transition-colors hover:bg-card/80 cursor-pointer"
                  aria-expanded={profileMenuOpen}
                >
                  <AvatarImg
                    src={state.profile.avatarUrl}
                    alt={fullName}
                    fallbackText={initials}
                    className="h-10 w-10 sm:h-11 sm:w-11 rounded-full object-cover ring-2 ring-card"
                  />
                  <span className="hidden xl:grid">
                    <span className="max-w-[160px] truncate text-[14.5px] font-semibold leading-tight text-foreground">
                      {fullName}
                    </span>
                    <span className="max-w-[160px] truncate text-[12.5px] text-muted-foreground">
                      {state.profile.email}
                    </span>
                  </span>
                </button>

                <AnimatePresence>
                  {profileMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.94, y: -6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: -4 }}
                      transition={{ duration: 0.18, ease: E_OUT }}
                      className="absolute right-0 mt-2 w-60 origin-top-right rounded-[18px] bg-card p-1.5 shadow-[var(--fy-pop)] z-50"
                    >
                      <div className="px-3.5 py-2.5 border-b border-border mb-1">
                        <p className="text-sm font-semibold text-foreground truncate">{fullName}</p>
                        <p className="text-xs text-muted-foreground truncate">{state.profile.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleNavigate('settings')}
                        className="w-full rounded-[11px] px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-[var(--fy-soft)] flex items-center gap-2.5 cursor-pointer"
                      >
                        <UserRound className="h-4 w-4 text-muted-foreground" />
                        <span>Profile &amp; Settings</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          void signOut('onboarding');
                        }}
                        className="w-full rounded-[11px] px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-[var(--fy-soft)] flex items-center gap-2.5 cursor-pointer"
                      >
                        <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                        <span>Setup Wizard</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          void signOut('login');
                        }}
                        className="w-full rounded-[11px] px-3 py-2 text-left text-sm font-medium text-[var(--fy-rose)] hover:bg-[var(--fy-rose-bg)] flex items-center gap-2.5 cursor-pointer"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sign Out</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.header>

          {/* Floating Main Viewport matching Fernly */}
          <main
            ref={mainRef}
            className="fy-scroll min-w-0 flex-1 rounded-[22px] bg-muted px-3 pb-28 pt-5 sm:rounded-[26px] sm:px-6 sm:pt-6 lg:min-h-0 lg:overflow-y-auto lg:pb-6"
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeRoute}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: E_OUT }}
                className="mx-auto w-full max-w-[1440px]"
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Mobile Floating Bottom Tab Bar matching Fernly */}
      <div className="lg:hidden">
        <AnimatePresence>
          {moreOpen && (
            <motion.button
              type="button"
              tabIndex={-1}
              aria-label="Close more pages"
              onClick={() => setMoreOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[39] cursor-default bg-[rgb(13_24_17/0.35)] backdrop-blur-[2px]"
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {moreOpen && (
            <motion.div
              ref={sheetRef}
              id={sheetId}
              role="dialog"
              aria-modal="true"
              aria-label="More pages"
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
              className="fixed inset-x-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-[41] mx-auto max-w-[360px] origin-bottom-right rounded-[22px] bg-card p-2.5 shadow-[var(--fy-pop)]"
            >
              <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
                <p className="text-[15px] font-semibold text-foreground">More</p>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close"
                  className="fy-focus grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-[18px] w-[18px]" />
                </button>
              </div>
              {PHONE_MORE.map((group) => (
                <nav key={group.id} className="mt-1">
                  <p className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                    {group.title}
                  </p>
                  <ul className="grid gap-0.5">
                    {group.items.map((item) => {
                      const on = activeRoute === item.id;
                      const Icon = item.icon;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            aria-current={on ? 'page' : undefined}
                            onClick={() => handleNavigate(item.id)}
                            className={`fy-focus-in flex h-11 w-full items-center gap-3 rounded-[14px] px-3 text-left text-[14.5px] transition-colors ${
                              on
                                ? 'bg-[var(--fy-soft)] font-semibold text-foreground'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            }`}
                          >
                            <Icon
                              className={`h-[18px] w-[18px] flex-none ${
                                on ? 'text-[var(--fy-mark)]' : ''
                              }`}
                              strokeWidth={1.85}
                            />
                            <span>{item.label}</span>
                            {item.id === 'notifications' && unreadCount > 0 && (
                              <span className="ml-auto rounded-md bg-[var(--fy-rose)] px-1.5 py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
                                {unreadCount}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <nav
          aria-label="Mobile Navigation"
          className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 pb-[env(safe-area-inset-bottom)]"
        >
          <AnimatedTabBar
            items={mobileTabItems}
            activeIndex={mobileTabIndex}
            onTabChange={handleMobileTabChange}
            allowReselect
            ariaLabel="Mobile Navigation"
          />
        </nav>
      </div>

      {/* Fernly Dark-Forest Pill Toast */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[84px] z-[70] flex justify-center px-4 lg:bottom-6"
      >
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.message}
              role="status"
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
              className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-full px-5 py-3 text-sm font-medium shadow-[0_16px_40px_-14px_rgb(13_58_35/0.6)] ${
                toast.type === 'error'
                  ? 'bg-[var(--fy-rose)] text-white'
                  : 'bg-[var(--fy-950)] text-[#f1f8f3]'
              }`}
            >
              <span className="flex-1">{toast.message}</span>
              <button
                type="button"
                onClick={clearToast}
                className="opacity-75 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
