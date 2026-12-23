import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Sparkles,
  Users,
  TrendingUp,
  CalendarCheck2,
  BookOpenCheck,
  FolderKanban,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Maximize2,
  Minimize2,
  Clock,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  RotateCcw,
  ArrowRight,
  Flame,
  Sun,
  Moon,
  Menu,
  LogIn,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import SaarthiLogo from './SaarthiLogo';
import ExamRadarDrawer from './ExamRadarDrawer';
import AstralSkyCanvas from './AstralSkyCanvas';
import { useApp } from '../context/AppContext';
import { getDefaultSemesterForYear } from '../data/pecStudyData';

const PRIMARY_NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'study-room', label: 'AI Study Room', icon: Sparkles },
  { id: 'group-study', label: 'Group Study', icon: Users },
  { id: 'cgpa-roadmap', label: 'CGPA Roadmap', icon: TrendingUp },
  { id: 'daily-tracker', label: 'Daily Tracker', icon: CalendarCheck2 },
  { id: 'pyq-bank', label: 'PYQ Bank', icon: BookOpenCheck },
];

const VIEW_TITLES = {
  dashboard: 'Dashboard',
  'study-room': 'AI Study Room',
  'group-study': 'Group Study',
  'cgpa-roadmap': 'CGPA Roadmap',
  'daily-tracker': 'Daily Tracker',
  'pyq-bank': 'PYQ Bank',
  sources: 'Sources & My Files',
  settings: 'Settings',
};

function getInitials(name = 'PS') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function Layout({ children }) {
  const {
    profile,
    theme,
    toggleTheme,
    activeView,
    setActiveView,
    sidebarOpen,
    toggleSidebar,
    examRadarOpen,
    setExamRadarOpen,
    toggleExamRadar,
    toggleFocusMode,
    isFocusMode,
    todayBlocks,
    toggleBlock,
    completionPct,
    completedBlocks,
    totalBlocks,
    activePecPacks,
    personalFiles,
    resetOnboarding,
    activeStudyContext,
    authUser,
    openAuthModal,
    signOut,
  } = useApp();

  const [trackerOpen, setTrackerOpen] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const popoverRef = useRef(null);
  const mainScrollRef = useRef(null);

  useEffect(() => {
    setScrollPct(0);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeView]);

  function handleMainScroll(e) {
    const el = e.currentTarget;
    const max = el.scrollHeight - el.clientHeight;
    setScrollPct(max > 0 ? Math.min(100, Math.max(0, (el.scrollTop / max) * 100)) : 0);
  }

  useEffect(() => {
    if (!trackerOpen) return;
    function handleOutside(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setTrackerOpen(false);
      }
    }
    function handleKey(e) {
      if (e.key === 'Escape') setTrackerOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [trackerOpen]);

  useEffect(() => {
    setTrackerOpen(false);
  }, [activeView]);

  const currentViewTitle = VIEW_TITLES[activeView] || 'Dashboard';

  function handleNavSelect(viewId) {
    setActiveView(viewId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      toggleSidebar();
    }
  }

  return (
    <>
      <AstralSkyCanvas />
      <div className="saarthi-shell-bg relative z-[1] flex h-screen w-full overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)] transition-colors duration-200">
      {/* Mobile / Tablet Backdrop for Left Sidebar */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={toggleSidebar}
          className="fixed inset-0 z-20 bg-black/35 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Left Collapsible Sidebar (244px <-> 68px mini rail on lg+; overlay drawer on < lg) */}
      <aside
        aria-label="Primary Navigation"
        onDoubleClick={(e) => {
          if (e.target.closest('button, a, input')) return;
          toggleSidebar();
        }}
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-[var(--bg-sidebar)] transition-[width] duration-200 ease-out max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 lg:relative lg:z-30 ${
          sidebarOpen
            ? 'w-[244px] border-r border-[var(--border-subtle)] max-lg:shadow-xl lg:w-[244px]'
            : 'max-lg:w-0 max-lg:border-r-0 lg:w-[68px] lg:border-r lg:border-[var(--border-subtle)]'
        }`}
      >
        <div className="flex h-full w-full flex-col max-lg:w-[244px] lg:w-full">
          {/* Top Brand + Collapse / Hover-Expand Toggle */}
          <div
            className={`flex h-14 shrink-0 items-center border-b border-[var(--border-subtle)] ${
              sidebarOpen ? 'justify-between px-3.5' : 'justify-between px-3.5 lg:justify-center lg:px-0'
            }`}
          >
            {sidebarOpen ? (
              <>
                <button
                  type="button"
                  onClick={() => handleNavSelect('dashboard')}
                  className="min-w-0 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <SaarthiLogo size="sm" />
                </button>
                <button
                  type="button"
                  onClick={toggleSidebar}
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={toggleSidebar}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                className="group relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-elevated)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              >
                <span className="transition-opacity duration-150 group-hover:opacity-0">
                  <SaarthiLogo size="sm" iconOnly />
                </span>
                <PanelLeftOpen className="absolute h-4 w-4 text-[var(--text-primary)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
              </button>
            )}
          </div>

          {/* Primary Nav */}
          <nav className="flex-1 overflow-y-auto px-2.5 py-4">
            <div className="space-y-0.5">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    onClick={() => handleNavSelect(item.id)}
                    className={`group flex w-full items-center rounded-lg py-2 text-[13.5px] transition-colors ${
                      sidebarOpen
                        ? 'gap-2.5 px-2.5'
                        : 'gap-2.5 px-2.5 lg:justify-center lg:gap-0 lg:px-0'
                    } ${
                      isActive
                        ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                        : 'font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        isActive
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
                      }`}
                    />
                    <span
                      className={`truncate whitespace-nowrap ${
                        sidebarOpen ? '' : 'lg:hidden'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Secondary Nav above Profile */}
          <div className="shrink-0 px-2.5 pb-2.5">
            <div className="mb-2.5 border-t border-[var(--border-subtle)]" />
            <div className="space-y-0.5">
              <button
                type="button"
                title="Sources & Files"
                aria-label="Sources & Files"
                onClick={() => handleNavSelect('sources')}
                className={`group flex w-full items-center rounded-lg py-2 text-[13.5px] transition-colors ${
                  sidebarOpen
                    ? 'justify-between gap-2 px-2.5'
                    : 'justify-between gap-2 px-2.5 lg:justify-center lg:gap-0 lg:px-0'
                } ${
                  activeView === 'sources'
                    ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                    : 'font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className={`flex min-w-0 items-center ${
                    sidebarOpen ? 'gap-2.5' : 'gap-2.5 lg:gap-0'
                  }`}
                >
                  <FolderKanban
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      activeView === 'sources'
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
                    }`}
                  />
                  <span
                    className={`truncate whitespace-nowrap ${
                      sidebarOpen ? '' : 'lg:hidden'
                    }`}
                  >
                    Sources &amp; Files
                  </span>
                </span>
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)] ${
                    sidebarOpen ? '' : 'lg:hidden'
                  }`}
                >
                  {personalFiles.length > 0
                    ? `${activePecPacks} PEC + ${personalFiles.length}`
                    : `${activePecPacks} PEC`}
                </span>
              </button>

              <button
                type="button"
                title="Settings"
                aria-label="Settings"
                onClick={() => handleNavSelect('settings')}
                className={`group flex w-full items-center rounded-lg py-2 text-[13.5px] transition-colors ${
                  sidebarOpen
                    ? 'gap-2.5 px-2.5'
                    : 'gap-2.5 px-2.5 lg:justify-center lg:gap-0 lg:px-0'
                } ${
                  activeView === 'settings'
                    ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                    : 'font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Settings
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    activeView === 'settings'
                      ? 'text-[var(--accent)]'
                      : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
                  }`}
                />
                <span
                  className={`truncate whitespace-nowrap ${
                    sidebarOpen ? '' : 'lg:hidden'
                  }`}
                >
                  Settings
                </span>
              </button>
            </div>
          </div>

          {/* Bottom Profile Card / Mini Avatar */}
          <div className="shrink-0 border-t border-[var(--border-subtle)] p-2.5">
            {sidebarOpen ? (
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] font-serif text-[13px] font-semibold text-[var(--accent)]">
                    {getInitials(profile.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="truncate whitespace-nowrap text-[13px] font-medium text-[var(--text-primary)]">
                        {profile.name}
                      </p>
                      {authUser && (
                        <CheckCircle2
                          title={`Signed in as ${authUser.email}`}
                          className="h-3.5 w-3.5 shrink-0 text-[var(--success)]"
                        />
                      )}
                    </div>
                    <p className="truncate whitespace-nowrap text-[11px] text-[var(--text-muted)]">
                      {profile.year} • {profile.semester || getDefaultSemesterForYear(profile.year)} •{' '}
                      {profile.branch}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetOnboarding}
                    title="Re-open Onboarding Wizard"
                    aria-label="Re-open Onboarding Wizard"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--accent)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {authUser ? (
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    <LogOut className="h-3 w-3" />
                    Sign Out
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] py-1.5 text-[11.5px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                  >
                    <LogIn className="h-3 w-3" />
                    Sign In
                  </button>
                )}
              </div>
            ) : (
              <div className="flex justify-center py-1">
                <button
                  type="button"
                  onClick={() => handleNavSelect('settings')}
                  title={`${profile.name} — Settings`}
                  aria-label={`${profile.name} — Settings`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] font-serif text-[13px] font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]/40 hover:bg-[var(--accent-soft)]"
                >
                  {getInitials(profile.name)}
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Center Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Minimal 56px Top Header Bar */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/90 px-4 backdrop-blur-md transition-colors">
          {/* Left: Expand toggle (mobile/tablet only when collapsed) + Editorial Breadcrumb */}
          <div className="flex min-w-0 items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={toggleSidebar}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] lg:hidden"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <span className="hidden font-serif text-[14.5px] font-medium tracking-tight text-[var(--text-secondary)] sm:inline">
                PEC-SAARTHI
              </span>
              <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] sm:inline" />
              <span className="truncate font-medium text-[var(--text-primary)]">
                {currentViewTitle}
              </span>
            </div>
          </div>

          {/* Right: Sleek Compact Controls */}
          <div className="flex shrink-0 items-center gap-2">
            {/* Daily Tracker Pill + Popover */}
            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setTrackerOpen((prev) => !prev)}
                aria-expanded={trackerOpen}
                className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors ${
                  trackerOpen
                    ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span className="whitespace-nowrap">
                  Today{' '}
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {completionPct}%
                  </span>
                </span>
                <span className="text-[var(--border-strong)]">•</span>
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-[var(--warning)]">
                  <Flame className="h-3 w-3" />
                  {profile.streakDays}d
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
                    trackerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {trackerOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_12px_32px_-8px_rgba(25,25,24,0.16)]">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                    <div>
                      <p className="font-serif text-[14px] font-medium text-[var(--text-primary)]">
                        Today&apos;s Study Blocks
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {completedBlocks} of {totalBlocks} completed • {profile.dailyHours}h goal
                      </p>
                    </div>
                    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                      {completionPct}%
                    </span>
                  </div>

                  {/* Slim progress bar */}
                  <div className="h-[3px] w-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${completionPct}%` }}
                    />
                  </div>

                  <div className="max-h-72 overflow-y-auto p-1.5">
                    {todayBlocks.map((block) => (
                      <button
                        key={block.id}
                        type="button"
                        onClick={() => toggleBlock(block.id)}
                        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            block.completed
                              ? 'border-[var(--success)] bg-[var(--success)] text-white dark:text-[#151413]'
                              : block.type === 'Active Now'
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-strong)] bg-[var(--bg-card)]'
                          }`}
                        >
                          {block.completed && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-[12.5px] font-medium ${
                              block.completed
                                ? 'text-[var(--text-muted)] line-through'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {block.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                            <span>{block.timeRange}</span>
                            {block.type === 'Active Now' && !block.completed && (
                              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-px text-[10px] font-medium text-[var(--accent)]">
                                Now
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTrackerOpen(false);
                        setActiveView('daily-tracker');
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      View Full Tracker
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Exam Radar Drawer Toggle */}
            <button
              type="button"
              onClick={toggleExamRadar}
              aria-expanded={examRadarOpen}
              title={examRadarOpen ? 'Close Exam Radar' : 'Open Exam Radar'}
              className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors ${
                examRadarOpen
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span className="hidden whitespace-nowrap sm:inline">Exam Radar</span>
              <PanelRightOpen className="h-3.5 w-3.5" />
            </button>

            {/* Day / Night Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              aria-label={theme === 'dark' ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-[var(--warning)]" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            {/* Focus Mode Toggle (desktop) */}
            <button
              type="button"
              onClick={toggleFocusMode}
              title={isFocusMode ? 'Exit Focus Mode' : 'Distraction-Free Focus Mode'}
              aria-label={isFocusMode ? 'Exit Focus Mode' : 'Distraction-Free Focus Mode'}
              className={`hidden h-8 w-8 items-center justify-center rounded-full border transition-colors sm:flex ${
                isFocusMode
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isFocusMode ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </header>

        {/* Hairline Scroll Progress Bar */}
        <div aria-hidden="true" className="h-[2px] w-full shrink-0 bg-transparent">
          <div
            className="h-full bg-[var(--accent)] transition-[width] duration-75 ease-out"
            style={{ width: `${scrollPct}%` }}
          />
        </div>

        {/* Main Scrollable Content Area */}
        <main
          ref={mainScrollRef}
          onScroll={handleMainScroll}
          className="saarthi-shell-bg flex-1 overflow-y-auto overflow-x-hidden bg-[var(--bg-app)] pb-20 transition-colors md:pb-0"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-7 sm:py-6">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (md:hidden) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur-md md:hidden"
        style={{ paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="grid grid-cols-5 items-center px-1 pt-1.5">
          {[
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'study-room', label: 'AI Room', icon: Sparkles },
            { id: 'group-study', label: 'Group', icon: Users },
            { id: 'cgpa-roadmap', label: 'SGPA', icon: TrendingUp },
          ].map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium transition-colors ${
                  isActive
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Open more navigation options"
            className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium transition-colors ${
              sidebarOpen || ['daily-tracker', 'pyq-bank', 'sources', 'settings'].includes(activeView)
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Menu className="h-[18px] w-[18px]" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile / Tablet Backdrop for Right Exam Radar Drawer */}
      {examRadarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setExamRadarOpen(false)}
          className="fixed inset-0 z-20 bg-black/35 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Right Slide-Over Exam Radar Drawer (340px wide, closed by default; overlay on < lg) */}
      <aside
        aria-label="Exam Radar Drawer"
        aria-hidden={!examRadarOpen}
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-[var(--bg-sidebar)] transition-[width,border-color,background-color] duration-200 ease-out max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 lg:relative lg:z-30 ${
          examRadarOpen
            ? 'w-[min(340px,100vw)] border-l border-[var(--border-subtle)] max-lg:shadow-xl lg:w-[340px]'
            : 'w-0 border-l-0 border-transparent'
        }`}
      >
        <div className="flex h-full w-[min(340px,100vw)] flex-col lg:w-[340px]">
          {/* Drawer Header */}
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
            <div className="flex items-center gap-2.5">
              <span className="saarthi-radar-badge" aria-hidden="true">
                <span className="saarthi-radar-sweep" />
                <span className="saarthi-radar-dot" />
              </span>
              <h2 className="font-serif text-[15.5px] font-semibold text-[var(--text-primary)]">
                Exam Radar
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setExamRadarOpen(false)}
              title="Close Exam Radar"
              aria-label="Close Exam Radar"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Active Topic Context Strip */}
          <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5">
            <p className="text-[10.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Synced Topic Context
            </p>
            <p className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--text-primary)]">
              <span className="font-mono font-medium text-[var(--accent)]">
                {activeStudyContext.subjectCode}
              </span>
              <span className="mx-1.5 text-[var(--border-strong)]">•</span>
              {activeStudyContext.topic}
            </p>
          </div>

          {/* Live Exam Radar Drawer Content */}
          <ExamRadarDrawer />
        </div>
      </aside>
      </div>
    </>
  );
}
