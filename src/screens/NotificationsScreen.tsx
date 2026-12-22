import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { WorkspaceSuggestionItem } from '../types';

type FilterTab = 'All' | 'Unread' | 'Events' | 'Tasks' | 'Budget Alert' | 'Habits' | 'Suggested Actions';

function getCategoryStyle(cat: string) {
  switch (cat) {
    case 'Budget Alert':
      return {
        border: 'border-l-amber-500',
        badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
        iconBox: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
        dot: 'bg-amber-500',
        link: 'text-amber-700 dark:text-amber-300',
        icon: 'account_balance_wallet',
      };
    case 'Tasks':
      return {
        border: 'border-l-emerald-500',
        badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
        iconBox: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
        dot: 'bg-emerald-500',
        link: 'text-emerald-700 dark:text-emerald-300',
        icon: 'task_alt',
      };
    case 'Events':
      return {
        border: 'border-l-blue-500',
        badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
        iconBox: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
        dot: 'bg-blue-500',
        link: 'text-blue-700 dark:text-blue-300',
        icon: 'event',
      };
    case 'Habits':
      return {
        border: 'border-l-violet-500',
        badge: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
        iconBox: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
        dot: 'bg-violet-500',
        link: 'text-violet-700 dark:text-violet-300',
        icon: 'local_fire_department',
      };
    default:
      return {
        border: 'border-l-slate-400 dark:border-l-slate-500',
        badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
        iconBox: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
        dot: 'bg-slate-400',
        link: 'text-slate-700 dark:text-slate-300',
        icon: 'notifications',
      };
  }
}

export function NotificationsScreen() {
  const {
    state,
    globalSearch,
    setActiveRoute,
    resolveApproval,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    clearReadNotifications,
  } = useLifeOS();

  const [activeFilter, setActiveFilter] = useState<FilterTab>('All');
  const [editingApproval, setEditingApproval] = useState<WorkspaceSuggestionItem | null>(null);
  const [editText, setEditText] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => n.unread).length,
    [state.notifications]
  );

  const pendingApprovals = useMemo(
    () => state.approvals.filter((a) => a.status === 'pending'),
    [state.approvals]
  );

  const filteredNotifications = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return state.notifications.filter((item) => {
      if (activeFilter === 'Unread' && !item.unread) return false;
      if (activeFilter === 'Events' && item.category !== 'Events') return false;
      if (activeFilter === 'Tasks' && item.category !== 'Tasks') return false;
      if (activeFilter === 'Budget Alert' && item.category !== 'Budget Alert') return false;
      if (activeFilter === 'Habits' && item.category !== 'Habits') return false;
      if (activeFilter === 'Suggested Actions') return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.notifications, activeFilter, globalSearch]);

  const [savingApproval, setSavingApproval] = useState(false);

  const handleSaveEditApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApproval || savingApproval) return;
    setSavingApproval(true);
    const res = await resolveApproval(editingApproval.id, 'modified');
    setSavingApproval(false);
    if (!res.error) {
      setEditingApproval(null);
      setEditText('');
    }
  };

  const filterTabs: {
    id: FilterTab;
    label: string;
    dotClass: string;
    activeClass: string;
    badge?: number;
    badgeClass?: string;
  }[] = [
    {
      id: 'All',
      label: `All (${state.notifications.length + pendingApprovals.length})`,
      dotClass: 'bg-[#1d7347]',
      activeClass: 'bg-[#1d7347] text-white shadow-sm',
    },
    {
      id: 'Unread',
      label: 'Unread',
      dotClass: 'bg-rose-500',
      activeClass: 'bg-rose-600 text-white shadow-sm',
      badge: unreadCount,
      badgeClass: activeFilter === 'Unread' ? 'bg-white text-rose-700' : 'bg-rose-600 text-white',
    },
    {
      id: 'Events',
      label: 'Events',
      dotClass: 'bg-blue-500',
      activeClass: 'bg-blue-600 text-white shadow-sm',
    },
    {
      id: 'Tasks',
      label: 'Tasks & Deadlines',
      dotClass: 'bg-emerald-500',
      activeClass: 'bg-emerald-600 text-white shadow-sm',
    },
    {
      id: 'Budget Alert',
      label: 'Budgets',
      dotClass: 'bg-amber-500',
      activeClass: 'bg-amber-600 text-white shadow-sm',
    },
    {
      id: 'Habits',
      label: 'Habits',
      dotClass: 'bg-violet-500',
      activeClass: 'bg-violet-600 text-white shadow-sm',
    },
    {
      id: 'Suggested Actions',
      label: 'Suggested Actions',
      dotClass: 'bg-teal-500',
      activeClass: 'bg-teal-600 text-white shadow-sm',
      badge: pendingApprovals.length,
      badgeClass:
        activeFilter === 'Suggested Actions' ? 'bg-white text-teal-700' : 'bg-teal-600 text-white',
    },
  ];

  return (
    <div className="flex flex-col w-full pb-16 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-teal-700 dark:text-teal-300 font-bold">
              <span className="w-2 h-2 rounded-full bg-teal-500" />
              Activity Center
            </span>
            <span className="text-outline text-xs">/</span>
            <span className="text-xs font-medium text-on-surface-variant">Workspace Feed</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Alerts &amp; Suggested Actions
          </h1>
          <p className="text-sm text-on-surface-variant mt-1.5 max-w-2xl">
            Review schedule alerts, budget notices, and optional workspace adjustments before they apply.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="px-4 py-2.5 rounded-2xl bg-card border border-border hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-on-surface text-sm font-semibold transition-all flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg text-emerald-600 dark:text-emerald-400">
              done_all
            </span>
            <span>Mark All Read</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute('settings')}
            className="px-4 py-2.5 rounded-2xl bg-card border border-border hover:bg-blue-50 dark:hover:bg-blue-950/40 text-on-surface text-sm font-semibold transition-all flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg text-blue-600 dark:text-blue-400">
              settings
            </span>
            <span>Alert Settings</span>
          </button>
        </div>
      </div>

      {/* Category Quick Overview Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-rose-200 dark:border-rose-800/50 bg-rose-50/70 dark:bg-rose-950/30 p-4 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">mark_email_unread</span>
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Unread
            </p>
            <p className="text-xl font-bold text-rose-950 dark:text-rose-100 tabular-nums">
              {unreadCount}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-teal-200 dark:border-teal-800/50 bg-teal-50/70 dark:bg-teal-950/30 p-4 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">playlist_add_check</span>
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
              Pending
            </p>
            <p className="text-xl font-bold text-teal-950 dark:text-teal-100 tabular-nums">
              {pendingApprovals.length}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">account_balance_wallet</span>
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Budgets
            </p>
            <p className="text-xl font-bold text-amber-950 dark:text-amber-100 tabular-nums">
              {state.notifications.filter((n) => n.category === 'Budget Alert').length}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200 dark:border-blue-800/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">event</span>
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              Events &amp; Tasks
            </p>
            <p className="text-xl font-bold text-blue-950 dark:text-blue-100 tabular-nums">
              {state.notifications.filter((n) => n.category === 'Events' || n.category === 'Tasks').length}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="fy-card border border-border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
          {filterTabs.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                  active
                    ? tab.activeClass
                    : 'bg-muted/80 hover:bg-muted text-on-surface-variant border border-transparent'
                }`}
              >
                {!active && <span className={`w-2 h-2 rounded-full ${tab.dotClass}`} />}
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`${tab.badgeClass} text-[11px] min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center font-bold tabular-nums`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={clearReadNotifications}
          className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-sm font-semibold flex items-center gap-2 self-end lg:self-center px-3.5 py-2 transition-colors shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-lg">delete_sweep</span>
          <span>Clear All Read</span>
        </button>
      </div>

      {/* Main Grid Layout with Generous Separation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Suggested Actions */}
        <section
          className={`${
            activeFilter === 'Suggested Actions' ? 'lg:col-span-12' : 'lg:col-span-6'
          } flex flex-col gap-5`}
        >
          <div className="rounded-2xl border border-teal-200 dark:border-teal-800/50 bg-gradient-to-r from-teal-50 to-transparent dark:from-teal-950/40 dark:to-transparent p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <span className="material-symbols-outlined text-xl">playlist_add_check</span>
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-on-surface">Suggested Actions</h2>
                <p className="text-xs sm:text-sm text-on-surface-variant">
                  Optional adjustments generated from your tasks, calendar, and budgets
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300 text-xs font-bold shrink-0 tabular-nums">
              {pendingApprovals.length} Pending
            </span>
          </div>

          <div className="flex flex-col gap-5">
            {pendingApprovals.length === 0 ? (
              <div className="fy-card border border-dashed border-teal-300 dark:border-teal-800/60 p-10 text-center flex flex-col items-center gap-3">
                <span className="w-12 h-12 rounded-2xl bg-teal-100 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <span className="material-symbols-outlined text-2xl">verified</span>
                </span>
                <h3 className="text-base font-bold text-on-surface">No pending suggestions</h3>
                <p className="text-sm text-on-surface-variant max-w-sm">
                  You&apos;re all caught up on workspace action items.
                </p>
              </div>
            ) : (
              pendingApprovals.map((item) => (
                <div
                  key={item.id}
                  className="fy-card border border-border border-l-4 border-l-teal-500 p-5 sm:p-6 flex flex-col gap-5 transition-all hover:shadow-md"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-lg">{item.icon}</span>
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-teal-700 dark:text-teal-300 font-bold">
                        {item.moduleTag}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-outline shrink-0">{item.timeAgo}</span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-on-surface">{item.title}</h3>
                    <p className="text-sm text-on-surface-variant leading-relaxed">{item.description}</p>
                  </div>

                  <div className="bg-teal-50/60 dark:bg-teal-950/25 border border-teal-200/70 dark:border-teal-800/40 p-4 rounded-2xl flex flex-col gap-2.5 text-xs sm:text-sm">
                    <div className="flex items-start justify-between gap-4">
                      <span className="font-semibold text-on-surface shrink-0">Triggered by:</span>
                      <span className="text-on-surface-variant text-right">{item.sourceData}</span>
                    </div>
                    <div className="h-px bg-teal-200/60 dark:bg-teal-800/40" />
                    <div className="flex items-start justify-between gap-4">
                      <span className="font-semibold text-on-surface shrink-0">If accepted:</span>
                      <span className="text-teal-700 dark:text-teal-300 font-semibold text-right">
                        {item.expectedBenefit}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => resolveApproval(item.id, 'rejected')}
                      className="px-4 py-2 rounded-xl bg-muted hover:bg-surface-container-high text-on-surface-variant text-sm font-semibold transition-all cursor-pointer"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingApproval(item);
                        setEditText(item.description);
                      }}
                      className="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-on-surface text-sm font-semibold transition-all cursor-pointer"
                    >
                      Edit First
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveApproval(item.id, 'accepted')}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">check</span>
                      <span>Accept Action</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {state.auditLogs.length > 0 && (
            <div className="fy-card border border-border p-4 sm:p-5">
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="w-full flex items-center justify-between text-sm font-bold text-on-surface cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-lg text-outline">history</span>
                  Recent Action History ({state.auditLogs.length})
                </span>
                <span className="material-symbols-outlined text-lg text-outline">
                  {historyOpen ? 'expand_less' : 'expand_more'}
                </span>
              </button>
              {historyOpen && (
                <div className="mt-4 space-y-2.5 border-t border-border pt-4">
                  {state.auditLogs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 text-xs sm:text-sm bg-muted/60 rounded-xl px-3.5 py-2.5"
                    >
                      <span className="text-on-surface truncate">{log.action}</span>
                      <span className="text-outline shrink-0 font-medium">{log.timestamp}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Notification Stream */}
        {activeFilter !== 'Suggested Actions' && (
          <section className="lg:col-span-6 flex flex-col gap-5">
            <div className="rounded-2xl border border-blue-200 dark:border-blue-800/50 bg-gradient-to-r from-blue-50 to-transparent dark:from-blue-950/40 dark:to-transparent p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <span className="material-symbols-outlined text-xl">notifications</span>
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-on-surface">Notification Stream</h2>
                  <p className="text-xs sm:text-sm text-on-surface-variant">
                    Real-time alerts, budget warnings, and event reminders
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 text-xs font-bold shrink-0 tabular-nums">
                {filteredNotifications.length} Shown
              </span>
            </div>

            <div className="flex flex-col gap-4">
              {filteredNotifications.length === 0 ? (
                <div className="fy-card border border-dashed border-border p-10 text-center flex flex-col items-center gap-3">
                  <span className="w-12 h-12 rounded-2xl bg-muted text-outline flex items-center justify-center">
                    <span className="material-symbols-outlined text-2xl">notifications_off</span>
                  </span>
                  <h3 className="text-base font-bold text-on-surface">
                    No notifications match this filter
                  </h3>
                  <p className="text-sm text-on-surface-variant">
                    Try selecting All or clearing your search query.
                  </p>
                </div>
              ) : (
                filteredNotifications.map((item) => {
                  const style = getCategoryStyle(item.category);
                  return (
                    <article
                      key={item.id}
                      className={`fy-card border border-border border-l-4 ${style.border} p-5 sm:p-6 flex items-start gap-4 relative group transition-all hover:shadow-md`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl ${style.iconBox} flex items-center justify-center shrink-0 mt-0.5`}
                      >
                        <span className="material-symbols-outlined text-xl">{style.icon}</span>
                      </div>

                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${style.badge}`}>
                              {item.category}
                            </span>
                            {item.unread && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                New
                              </span>
                            )}
                            <span className="text-xs text-outline font-medium">{item.timeAgo}</span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {item.unread && (
                              <button
                                type="button"
                                onClick={() => markNotificationRead(item.id)}
                                className="w-8 h-8 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center transition-colors cursor-pointer"
                                title="Mark as Read"
                              >
                                <span className="material-symbols-outlined text-lg">done</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => dismissNotification(item.id)}
                              className="w-8 h-8 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 text-outline hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                              title="Dismiss"
                            >
                              <span className="material-symbols-outlined text-lg">close</span>
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-base font-bold text-on-surface leading-snug">
                            {item.title}
                          </h3>
                          <p className="text-sm text-on-surface-variant leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <div className="pt-1 border-t border-border/70">
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationRead(item.id);
                              setActiveRoute(item.targetRoute);
                            }}
                            className={`inline-flex items-center gap-1.5 font-semibold text-sm hover:underline cursor-pointer ${style.link}`}
                          >
                            <span>{item.linkLabel}</span>
                            <span className="material-symbols-outlined text-base">arrow_forward</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        )}
      </div>

      {/* Edit First Modal */}
      {editingApproval && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditApproval}
            className="bg-card border border-border w-full max-w-md rounded-[24px] p-6 sm:p-7 shadow-2xl flex flex-col gap-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-on-surface">Edit Action Before Approval</h3>
              <button
                type="button"
                onClick={() => setEditingApproval(null)}
                className="w-9 h-9 rounded-xl hover:bg-muted flex items-center justify-center text-outline cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">
              {editingApproval.title}
            </p>
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              rows={4}
              className="bg-muted border border-border p-3.5 rounded-2xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-teal-500"
            />
            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditingApproval(null)}
                className="px-4 py-2.5 rounded-xl bg-muted border border-border text-on-surface text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingApproval}
                className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingApproval ? 'Saving...' : 'Save & Accept'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
