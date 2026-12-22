import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronUp,
  ListChecks,
  Pause,
  Play,
  Plus,
  Square,
  Wallet,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { formatCurrency } from '../data/initialData';
import { QuickAddModal } from '../components/QuickAddModal';

const E_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const E_INOUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

const PICO_CLASSES = [
  'rounded-[6px] [background:repeating-linear-gradient(-60deg,transparent_0_4px,#3b5bdb_4px_7px,transparent_7px_9px)]',
  'rounded-full [background:conic-gradient(#1f9e8f_0_33%,#0b5f6b_0_66%,#6bd1c2_0)]',
  'rounded-[8px] [background:linear-gradient(#f08c3c,#f08c3c)_50%_0/6px_11px_no-repeat,linear-gradient(#4ab6e8,#4ab6e8)_50%_100%/6px_11px_no-repeat,linear-gradient(#e64980,#e64980)_0_50%/11px_6px_no-repeat,linear-gradient(#40c057,#40c057)_100%_50%/11px_6px_no-repeat]',
  'rounded-full [background:conic-gradient(from_200deg,#f59f00_0_50%,#fd7e14_0_75%,transparent_0)]',
  'rounded-[8px] [background:radial-gradient(circle_at_50%_30%,#e8590c_0_5px,transparent_5.5px),radial-gradient(circle_at_28%_70%,#6741d9_0_5px,transparent_5.5px),radial-gradient(circle_at_72%_70%,#364fc7_0_5px,transparent_5.5px)]',
];

const hms = (s: number) =>
  [s / 3600, (s % 3600) / 60, s % 60]
    .map((v) => String(Math.floor(v)).padStart(2, '0'))
    .join(':');

function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);
  const current = useRef(reduce ? value : 0);
  const first = useRef(true);

  useEffect(() => {
    if (reduce) {
      current.current = value;
      setDisplay(value);
      return;
    }
    const ctrl = animate(current.current, value, {
      duration: 1.0,
      delay: first.current ? 0.15 : 0,
      ease: E_OUT,
      onUpdate: (v) => {
        current.current = v;
        setDisplay(v);
      },
    });
    first.current = false;
    return () => ctrl.stop();
  }, [value, reduce]);

  return (
    <>
      {Math.round(display)}
      {suffix}
    </>
  );
}

function Digit({ d }: { d: number }) {
  return (
    <span className="inline-block h-[1.15em] overflow-hidden leading-[1.15]">
      <motion.span
        className="grid"
        initial={{ y: '0%' }}
        animate={{ y: `${-d * 10}%` }}
        transition={{ duration: 0.45, ease: E_OUT }}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span key={n} className="h-[1.15em]">
            {n}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

function MagneticButton({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick: () => void;
}) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 260, damping: 26, mass: 0.6 });
  const y = useSpring(my, { stiffness: 260, damping: 26, mass: 0.6 });

  return (
    <motion.button
      type="button"
      onClick={onClick}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left - r.width / 2) * 0.2);
        my.set((e.clientY - r.top - r.height / 2) * 0.25);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      className={`fy-focus inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[14.5px] font-medium transition-[background-color,box-shadow,color] duration-200 cursor-pointer ${className}`}
    >
      {children}
    </motion.button>
  );
}

function CompletionGauge({
  completed,
  inProgress,
  pending,
}: {
  completed: number;
  inProgress: number;
  pending: number;
}) {
  const raw = useId();
  const pid = `lo-hatch-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const total = Math.max(1, completed + inProgress + pending);
  const share = (v: number) => (v / total) * 100;
  const pct = Math.round(share(completed));

  let at = 0;
  const segs = [
    { k: 'done', len: share(completed), off: -at },
    { k: 'prog', len: share(inProgress), off: -(at += share(completed)) },
    { k: 'todo', len: share(pending), off: -(at += share(inProgress)) },
  ] as const;

  const strokes = {
    done: 'var(--fy-700)',
    prog: 'var(--fy-strong)',
    todo: `url(#${pid})`,
  };
  const D = 'M32 120a98 98 0 0 1 196 0';

  return (
    <div className="relative mx-auto mt-2 grid w-full max-w-[260px] place-items-end">
      <svg viewBox="0 0 260 140" className="h-auto w-full overflow-visible" aria-hidden="true">
        <defs>
          <pattern id={pid} patternUnits="userSpaceOnUse" width="8" height="8">
            <rect width="8" height="8" style={{ fill: 'var(--card)' }} />
            <path d="M-2 2l4-4M0 8l8-8M6 10l4-4" style={{ stroke: 'var(--fy-hatch)', strokeWidth: 2 }} />
          </pattern>
        </defs>
        <path d={D} pathLength={100} fill="none" strokeWidth={40} strokeLinecap="round" style={{ stroke: 'var(--muted)' }} />
        {[...segs].reverse().map((s, i) => (
          <motion.path
            key={s.k}
            d={D}
            pathLength={100}
            fill="none"
            strokeWidth={40}
            strokeLinecap="round"
            style={{ stroke: strokes[s.k] }}
            initial={{ strokeDasharray: '0 100', strokeDashoffset: 0, opacity: 0 }}
            animate={{
              strokeDasharray: `${s.len} 100`,
              strokeDashoffset: s.off,
              opacity: s.len < 0.5 ? 0 : 1,
            }}
            transition={{ duration: 1.1, ease: E_INOUT, delay: 0.25 + i * 0.08 }}
          />
        ))}
      </svg>
      <p className="absolute inset-x-0 bottom-0 grid justify-items-center">
        <span className="text-[40px] font-semibold leading-none tracking-[-0.04em] text-foreground tabular-nums">
          <CountUp value={pct} suffix="%" />
        </span>
        <span className="mt-1 text-[12.5px] text-muted-foreground">Tasks completed</span>
      </p>
    </div>
  );
}

export function DashboardScreen() {
  const {
    state,
    setActiveRoute,
    toggleTaskComplete,
    toggleHabitToday,
    resolveScheduleConflicts,
    showToast,
  } = useLifeOS();

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [listTab, setListTab] = useState<'priorities' | 'habits'>('priorities');
  const [selectedBar, setSelectedBar] = useState(new Date().getDay());

  // Live focus stopwatch (matches Fernly's Time Tracker swirl card)
  const [tracker, setTracker] = useState<{ acc: number; since: number | null }>({
    acc: 0,
    since: null,
  });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (tracker.since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [tracker.since]);

  const elapsed = Math.floor(
    tracker.acc + (tracker.since !== null ? Math.max(0, now - tracker.since) / 1000 : 0)
  );
  const digits = hms(elapsed).replace(/:/g, '').split('').map(Number);

  const handleTracker = (action: 'toggle' | 'stop') => {
    const t = Date.now();
    setNow(t);
    if (action === 'toggle') {
      setTracker((s) =>
        s.since !== null
          ? { acc: s.acc + (t - s.since) / 1000, since: null }
          : { acc: s.acc, since: t }
      );
      return;
    }
    if (elapsed > 0) {
      showToast('success', `Focus session logged: ${hms(elapsed)}`);
    } else {
      showToast('success', 'Timer is already at zero');
    }
    setTracker({ acc: 0, since: null });
  };

  // Real LifeOS derived stats
  const pendingTasks = useMemo(
    () => state.tasks.filter((t) => t.status !== 'Completed'),
    [state.tasks]
  );
  const inProgressTasks = useMemo(
    () => state.tasks.filter((t) => t.status === 'In progress'),
    [state.tasks]
  );
  const completedTasks = useMemo(
    () => state.tasks.filter((t) => t.status === 'Completed'),
    [state.tasks]
  );
  const todoTasks = useMemo(
    () => state.tasks.filter((t) => t.status === 'To do'),
    [state.tasks]
  );
  const urgentTodayCount = useMemo(
    () => pendingTasks.filter((t) => t.priority === 'Urgent' || t.priority === 'High').length,
    [pendingTasks]
  );
  const conflictCount = useMemo(
    () => state.events.filter((e) => e.hasConflict).length,
    [state.events]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const todaysEvents = useMemo(
    () => state.events.filter((e) => e.date === todayIso),
    [state.events, todayIso]
  );
  const nextEvent = todaysEvents.find((e) => !e.completed) || todaysEvents[0];

  const todayExpenses = useMemo(
    () =>
      state.transactions
        .filter((tx) => tx.type === 'Expense' && tx.date === todayIso)
        .reduce((sum, tx) => sum + tx.amount, 0),
    [state.transactions, todayIso]
  );

  const habitsDoneCount = useMemo(
    () => state.habits.filter((h) => h.completedToday).length,
    [state.habits]
  );
  const habitPct =
    state.habits.length > 0 ? Math.round((habitsDoneCount / state.habits.length) * 100) : 0;

  const totalMonthlyBudget = useMemo(
    () => state.budgets.reduce((s, b) => s + b.limit, 0),
    [state.budgets]
  );
  const totalMonthlySpent = useMemo(
    () => state.budgets.reduce((s, b) => s + b.spent, 0),
    [state.budgets]
  );
  const budgetPct =
    totalMonthlyBudget > 0
      ? Math.min(100, Math.round((totalMonthlySpent / totalMonthlyBudget) * 100))
      : 0;
  const remainingBudget = Math.max(0, totalMonthlyBudget - totalMonthlySpent);

  const priorityTasks = useMemo(
    () =>
      state.tasks
        .filter((t) => t.isTodayPriority || t.priority === 'Urgent' || t.priority === 'High')
        .slice(0, 5),
    [state.tasks]
  );

  // Weekly rhythm bars derived from habit recentDots + real activity
  const weeklyBars = useMemo(() => {
    const labels = [
      { short: 'S', full: 'Sunday' },
      { short: 'M', full: 'Monday' },
      { short: 'T', full: 'Tuesday' },
      { short: 'W', full: 'Wednesday' },
      { short: 'T', full: 'Thursday' },
      { short: 'F', full: 'Friday' },
      { short: 'S', full: 'Saturday' },
    ];
    const todayIdx = new Date().getDay();
    return labels.map((l, idx) => {
      const habitHits = state.habits.filter((h) => h.recentDots[idx]).length;
      const base =
        state.habits.length > 0
          ? Math.round((habitHits / state.habits.length) * 100)
          : idx === todayIdx
          ? Math.max(35, Math.min(100, state.tasks.length * 10))
          : 40;
      const isFuture = idx > todayIdx;
      const kind: 'plan' | 'mid' | 'light' | 'dark' = isFuture
        ? 'plan'
        : idx === todayIdx
        ? 'dark'
        : base >= 75
        ? 'mid'
        : 'light';
      return {
        ...l,
        pct: Math.max(24, isFuture ? Math.max(48, base) : idx === todayIdx ? Math.max(base, habitPct || 40) : base),
        kind,
      };
    });
  }, [state.habits, state.tasks.length, habitPct]);

  const activeBar = weeklyBars[selectedBar] || weeklyBars[0];

  const primaryGoal = state.goals[0];
  const primaryGoalPct = primaryGoal?.milestones.length
    ? Math.round(
        (primaryGoal.milestones.filter((m) => m.completed).length /
          primaryGoal.milestones.length) *
          100
      )
    : 0;

  return (
    <div className="flex flex-col w-full">
      {/* Fernly ViewHead */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 sm:mb-6">
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
            {todayFormatted}
          </p>
          <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.035em] text-foreground sm:text-[34px] xl:text-[38px]">
            Good morning{state.profile.firstName ? `, ${state.profile.firstName}` : ''}
          </h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">
            Everything across your schedule, tasks, finances, and habits in one calm place.
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-2.5 sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">
          <MagneticButton className="fy-primary" onClick={() => setQuickAddOpen(true)}>
            <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} />
            Quick Add
          </MagneticButton>
          <MagneticButton className="fy-ghost" onClick={() => setActiveRoute('tasks')}>
            <ListChecks className="h-[18px] w-[18px]" strokeWidth={2} />
            View Tasks
          </MagneticButton>
        </div>
      </div>

      {/* 4 Fernly KPI Stat Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 mb-4">
        {/* Hero Forest Gradient Card */}
        <motion.article
          whileHover={{ y: -3 }}
          transition={{ duration: 0.35, ease: E_OUT }}
          className="fy-hero relative flex min-h-[150px] flex-col rounded-[20px] p-[18px] sm:p-5 overflow-hidden"
        >
          <div className="flex items-start justify-between gap-2 relative z-[1]">
            <h2 className="text-[14.5px] font-medium tracking-[-0.015em] sm:text-[16px]">
              Pending Tasks
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('tasks')}
              aria-label="Open Tasks"
              className="fy-focus grid h-8 w-8 flex-none place-items-center rounded-full bg-[#f1f8f3] text-[var(--fy-950)] transition-transform duration-300 hover:rotate-45 hover:bg-[var(--fy-400)] sm:h-9 sm:w-9 cursor-pointer"
            >
              <ArrowUpRight className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
            </button>
          </div>
          <p className="relative z-[1] mb-2 mt-auto pt-3 text-[38px] font-semibold leading-none tracking-[-0.04em] sm:text-[46px] tabular-nums">
            <CountUp value={pendingTasks.length} />
          </p>
          <p className="relative z-[1] flex items-center gap-2 text-[12px] sm:text-[13px] text-[#b9e6cb]">
            <span className="inline-flex items-center gap-px rounded-[5px] px-1 text-[10.5px] leading-4 shadow-[inset_0_0_0_1px_currentColor]">
              {urgentTodayCount}
              <ChevronUp className="h-2.5 w-2.5" strokeWidth={2.6} />
            </span>
            priority active
          </p>
        </motion.article>

        {/* Events Card */}
        <motion.article
          whileHover={{ y: -3 }}
          transition={{ duration: 0.35, ease: E_OUT }}
          className="fy-card flex min-h-[150px] flex-col p-[18px] sm:p-5"
        >
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[14.5px] font-medium tracking-[-0.015em] text-foreground sm:text-[16px]">
              Today&apos;s Events
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('calendar')}
              aria-label="Open Calendar"
              className="fy-focus grid h-8 w-8 flex-none place-items-center rounded-full shadow-[inset_0_0_0_1.5px_currentColor] text-foreground transition-[transform,background-color,color] duration-300 hover:rotate-45 hover:bg-foreground hover:text-card sm:h-9 sm:w-9 cursor-pointer"
            >
              <ArrowUpRight className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
            </button>
          </div>
          <p className="mb-2 mt-auto pt-3 text-[38px] font-semibold leading-none tracking-[-0.04em] text-foreground sm:text-[46px] tabular-nums">
            <CountUp value={todaysEvents.length} />
          </p>
          <p className="text-[12px] sm:text-[13px] text-[var(--fy-text)] truncate">
            {nextEvent ? `Next at ${nextEvent.startTime}` : 'Clear schedule today'}
          </p>
        </motion.article>

        {/* Expenses Card */}
        <motion.article
          whileHover={{ y: -3 }}
          transition={{ duration: 0.35, ease: E_OUT }}
          className="fy-card flex min-h-[150px] flex-col p-[18px] sm:p-5"
        >
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[14.5px] font-medium tracking-[-0.015em] text-foreground sm:text-[16px]">
              Today&apos;s Spend
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('finance')}
              aria-label="Open Finance"
              className="fy-focus grid h-8 w-8 flex-none place-items-center rounded-full shadow-[inset_0_0_0_1.5px_currentColor] text-foreground transition-[transform,background-color,color] duration-300 hover:rotate-45 hover:bg-foreground hover:text-card sm:h-9 sm:w-9 cursor-pointer"
            >
              <ArrowUpRight className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
            </button>
          </div>
          <p className="mb-2 mt-auto pt-3 text-[28px] font-semibold leading-none tracking-[-0.04em] text-foreground sm:text-[36px] font-financial-tabular truncate">
            {formatCurrency(todayExpenses, state.settings.currency)}
          </p>
          <p className="text-[12px] sm:text-[13px] text-muted-foreground font-financial-tabular truncate">
            {formatCurrency(remainingBudget, state.settings.currency)} budget left
          </p>
        </motion.article>

        {/* Habits Card */}
        <motion.article
          whileHover={{ y: -3 }}
          transition={{ duration: 0.35, ease: E_OUT }}
          className="fy-card flex min-h-[150px] flex-col p-[18px] sm:p-5"
        >
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[14.5px] font-medium tracking-[-0.015em] text-foreground sm:text-[16px]">
              Habit Streak
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('habits-and-goals')}
              aria-label="Open Habits and Goals"
              className="fy-focus grid h-8 w-8 flex-none place-items-center rounded-full shadow-[inset_0_0_0_1.5px_currentColor] text-foreground transition-[transform,background-color,color] duration-300 hover:rotate-45 hover:bg-foreground hover:text-card sm:h-9 sm:w-9 cursor-pointer"
            >
              <ArrowUpRight className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
            </button>
          </div>
          <p className="mb-2 mt-auto pt-3 text-[38px] font-semibold leading-none tracking-[-0.04em] text-foreground sm:text-[46px] tabular-nums">
            <CountUp value={habitPct} suffix="%" />
          </p>
          <p className="text-[12px] sm:text-[13px] text-[var(--fy-text)] tabular-nums">
            {habitsDoneCount}/{state.habits.length} completed today
          </p>
        </motion.article>
      </div>

      {/* Main Fernly-inspired Bento Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left + Middle Column (9 cols on xl) */}
        <div className="flex flex-col gap-4 xl:col-span-9">
          {/* Top Row: Weekly Analytics + Up Next Reminder */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Weekly Habit & Activity Bars */}
            <section className="fy-card relative flex flex-col p-[18px] sm:p-5 md:col-span-7">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-medium tracking-[-0.02em] text-foreground">
                  Weekly Rhythm
                </h2>
                <span className="rounded-full bg-[var(--fy-soft)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--fy-text)] tabular-nums">
                  {activeBar.kind === 'plan' ? 'Plan ' : ''}
                  {activeBar.full} · {activeBar.pct}%
                </span>
              </div>
              <ol className="mt-6 grid min-h-[168px] flex-1 grid-cols-7 gap-2.5 sm:gap-3.5 items-end">
                {weeklyBars.map((bar, i) => {
                  const selected = selectedBar === i;
                  return (
                    <li key={bar.full} className="grid h-full grid-rows-[1fr_auto] gap-2.5">
                      <button
                        type="button"
                        onPointerEnter={() => setSelectedBar(i)}
                        onFocus={() => setSelectedBar(i)}
                        onClick={() => setSelectedBar(i)}
                        aria-label={`${bar.full}, ${bar.pct}%`}
                        style={{ height: `${bar.pct}%` }}
                        className="fy-focus relative min-h-10 w-full self-end overflow-hidden rounded-full cursor-pointer"
                      >
                        <motion.span
                          initial={{ y: '101%' }}
                          animate={{ y: '0%' }}
                          transition={{ duration: 0.75, ease: E_OUT, delay: 0.12 + i * 0.05 }}
                          className={`absolute inset-0 rounded-[inherit] transition-[filter] hover:brightness-110 ${
                            bar.kind === 'plan'
                              ? 'fy-hatch'
                              : bar.kind === 'mid'
                              ? 'bg-[var(--fy-700)]'
                              : bar.kind === 'light'
                              ? 'bg-[var(--fy-400)]'
                              : 'bg-[var(--fy-strong)]'
                          }`}
                        />
                      </button>
                      <span
                        className={`text-center text-sm ${
                          selected ? 'font-semibold text-foreground' : 'text-[var(--fy-faint)]'
                        }`}
                      >
                        {bar.short}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Up Next / Reminder Card */}
            <section className="fy-card flex flex-col p-[18px] sm:p-5 md:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-medium tracking-[-0.02em] text-foreground">
                  Reminders
                </h2>
                {conflictCount > 0 && (
                  <span className="rounded-md bg-[var(--fy-rose-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fy-rose)]">
                    {conflictCount} conflict{conflictCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              {nextEvent ? (
                <>
                  <p className="mt-5 text-[21px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--fy-text)]">
                    {nextEvent.title}
                  </p>
                  <p className="mt-2 text-[14px] text-muted-foreground">
                    Time: {nextEvent.startTime} – {nextEvent.endTime} · {nextEvent.location}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-5 text-[20px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--fy-text)]">
                    No events left today
                  </p>
                  <p className="mt-2 text-[14px] text-muted-foreground">
                    Enjoy uninterrupted focus time or schedule a new block.
                  </p>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  if (conflictCount > 0) resolveScheduleConflicts();
                  setActiveRoute('calendar');
                }}
                className="fy-primary fy-focus mt-auto pt-0 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14.5px] font-medium cursor-pointer mt-6"
              >
                <CalendarDays className="h-[18px] w-[18px]" strokeWidth={2} />
                {conflictCount > 0 ? 'Resolve & Open Calendar' : 'Open Calendar'}
              </button>
            </section>
          </div>

          {/* Bottom Row: Priorities/Habits Card + Task Progress Gauge */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Interactive Priorities & Habits Card */}
            <section className="fy-card flex flex-col p-[18px] sm:p-5 md:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-[18px] font-medium tracking-[-0.02em] text-foreground">
                  {listTab === 'priorities' ? "Today's Priorities" : "Today's Habits"}
                </h2>
                <div
                  role="group"
                  aria-label="Dashboard focus list"
                  className="inline-flex gap-0.5 rounded-full bg-muted p-1"
                >
                  {(
                    [
                      { id: 'priorities', label: 'Priorities' },
                      { id: 'habits', label: 'Habits' },
                    ] as const
                  ).map((opt) => {
                    const on = listTab === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setListTab(opt.id)}
                        className={`fy-focus-in relative h-8 rounded-full px-3.5 text-[12.5px] font-medium transition-colors cursor-pointer ${
                          on ? 'text-[#f2f8f4]' : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {on && (
                          <motion.span
                            layoutId="lo-dash-seg"
                            className="fy-primary absolute inset-0 rounded-full"
                            transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
                          />
                        )}
                        <span className="relative">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {listTab === 'priorities' ? (
                  <motion.ul
                    key="priorities"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className="grid gap-2.5 flex-1 content-start"
                  >
                    {priorityTasks.length === 0 ? (
                      <li className="rounded-2xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
                        No priority tasks queued right now.
                      </li>
                    ) : (
                      priorityTasks.map((task) => {
                        const done = task.status === 'Completed';
                        const badgeCls = done
                          ? 'bg-[var(--fy-soft)] text-[var(--fy-text)]'
                          : task.priority === 'Urgent'
                          ? 'bg-[var(--fy-rose-bg)] text-[var(--fy-rose)]'
                          : 'bg-[var(--fy-amber-bg)] text-[var(--fy-amber)]';
                        return (
                          <li key={task.id}>
                            <button
                              type="button"
                              onClick={() => toggleTaskComplete(task.id)}
                              className="fy-focus w-full flex items-center gap-3 rounded-[14px] bg-muted px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--fy-soft)] cursor-pointer"
                            >
                              <span
                                className={`grid h-6 w-6 flex-none place-items-center rounded-full transition-colors ${
                                  done
                                    ? 'bg-[var(--fy-700)] text-[#f2f8f4]'
                                    : 'shadow-[inset_0_0_0_1.75px_var(--fy-hatch)]'
                                }`}
                              >
                                {done && <Check className="h-3.5 w-3.5" strokeWidth={2.6} />}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span
                                  className={`block truncate text-[14.5px] font-medium ${
                                    done ? 'line-through text-muted-foreground' : 'text-foreground'
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <span className="block truncate text-xs text-[var(--fy-faint)]">
                                  {task.project} · {task.dueLabel}
                                </span>
                              </span>
                              <span
                                className={`flex-none rounded-md px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}
                              >
                                {done ? 'Completed' : task.priority}
                              </span>
                            </button>
                          </li>
                        );
                      })
                    )}
                  </motion.ul>
                ) : (
                  <motion.ul
                    key="habits"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className="grid gap-2.5 flex-1 content-start"
                  >
                    {state.habits.length === 0 ? (
                      <li className="rounded-2xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
                        No habits configured yet.
                      </li>
                    ) : (
                      state.habits.slice(0, 5).map((habit) => (
                        <li key={habit.id}>
                          <button
                            type="button"
                            onClick={() => toggleHabitToday(habit.id)}
                            className="fy-focus w-full flex items-center gap-3 rounded-[14px] bg-muted px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--fy-soft)] cursor-pointer"
                          >
                            <span
                              className={`grid h-6 w-6 flex-none place-items-center rounded-full transition-colors ${
                                habit.completedToday
                                  ? 'bg-[var(--fy-700)] text-[#f2f8f4]'
                                  : 'shadow-[inset_0_0_0_1.75px_var(--fy-hatch)]'
                              }`}
                            >
                              {habit.completedToday && <Check className="h-3.5 w-3.5" strokeWidth={2.6} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={`block truncate text-[14.5px] font-medium ${
                                  habit.completedToday
                                    ? 'line-through text-muted-foreground'
                                    : 'text-foreground'
                                }`}
                              >
                                {habit.title}
                              </span>
                              <span className="block truncate text-xs text-[var(--fy-faint)]">
                                {habit.frequency} · {habit.streakDays}d streak
                              </span>
                            </span>
                            <span
                              className={`flex-none rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                habit.completedToday
                                  ? 'bg-[var(--fy-soft)] text-[var(--fy-text)]'
                                  : 'bg-[var(--fy-amber-bg)] text-[var(--fy-amber)]'
                              }`}
                            >
                              {habit.completedToday ? 'Done' : 'Pending'}
                            </span>
                          </button>
                        </li>
                      ))
                    )}
                  </motion.ul>
                )}
              </AnimatePresence>
            </section>

            {/* Fernly Semi-Circular Gauge Card */}
            <section className="fy-card flex flex-col justify-between p-[18px] sm:p-5 md:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-medium tracking-[-0.02em] text-foreground">
                  Task Progress
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveRoute('insights')}
                  className="text-xs font-semibold text-[var(--fy-text)] hover:underline cursor-pointer"
                >
                  Insights
                </button>
              </div>
              <CompletionGauge
                completed={completedTasks.length}
                inProgress={inProgressTasks.length}
                pending={todoTasks.length}
              />
              <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-[12.5px] text-muted-foreground">
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full bg-[var(--fy-700)]" />
                  Completed ({completedTasks.length})
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full bg-[var(--fy-strong)]" />
                  Active ({inProgressTasks.length})
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="fy-sw-hatch h-3.5 w-3.5 rounded-full" />
                  To do ({todoTasks.length})
                </li>
              </ul>
            </section>
          </div>

          {/* Finance & Accounts Strip */}
          <section className="fy-card p-[18px] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--fy-soft)] text-[var(--fy-text)]">
                  <Wallet className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </span>
                <div>
                  <h2 className="text-[18px] font-medium tracking-[-0.02em] text-foreground">
                    Budget &amp; Accounts
                  </h2>
                  <p className="text-xs text-muted-foreground font-financial-tabular">
                    {formatCurrency(totalMonthlySpent, state.settings.currency)} spent of{' '}
                    {formatCurrency(totalMonthlyBudget, state.settings.currency)} monthly limit ({budgetPct}%)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveRoute('finance')}
                className="fy-chip fy-focus inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium cursor-pointer"
              >
                Open Finance
              </button>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-muted mb-4">
              <motion.div
                className="h-full origin-left rounded-full bg-[var(--fy-700)]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: budgetPct / 100 }}
                transition={{ duration: 0.9, ease: E_OUT }}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {state.accounts.slice(0, 3).map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 rounded-[14px] bg-muted px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-foreground">{acc.name}</p>
                    <p className="truncate text-[11.5px] text-[var(--fy-faint)]">{acc.identifier}</p>
                  </div>
                  <p
                    className={`shrink-0 text-[14px] font-semibold font-financial-tabular ${
                      acc.balance < 0 ? 'text-[var(--fy-rose)]' : 'text-foreground'
                    }`}
                  >
                    {formatCurrency(acc.balance, state.settings.currency)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column (3 cols on xl): Projects + Swirl Focus Timer */}
        <div className="flex flex-col gap-4 xl:col-span-3">
          {/* Projects List Card */}
          <section className="fy-card flex flex-1 flex-col p-[18px] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-medium tracking-[-0.02em] text-foreground">
                Projects
              </h2>
              <button
                type="button"
                onClick={() => setActiveRoute('projects')}
                className="fy-chip fy-focus inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                New
              </button>
            </div>

            <ul className="fy-scroll mt-4 grid gap-3.5 overflow-y-auto pr-1 flex-1 content-start max-h-[290px]">
              {state.projects.length === 0 ? (
                <li className="text-[13.5px] text-[var(--fy-faint)]">No projects yet.</li>
              ) : (
                state.projects.slice(0, 5).map((proj, i) => {
                  const pct =
                    proj.totalTasks > 0
                      ? Math.round((proj.completedTasks / proj.totalTasks) * 100)
                      : 0;
                  return (
                    <li key={proj.id}>
                      <button
                        type="button"
                        onClick={() => setActiveRoute('projects')}
                        className="fy-focus w-full flex items-center gap-3 rounded-xl p-1 text-left hover:bg-muted transition-colors cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className={`h-7 w-7 flex-none ${PICO_CLASSES[i % PICO_CLASSES.length]}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px] font-medium leading-tight text-foreground">
                            {proj.name}
                          </span>
                          <span className="block text-[11.5px] text-[var(--fy-faint)] tabular-nums">
                            Due {proj.deadline} · {pct}%
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>

            {primaryGoal && (
              <div className="mt-4 border-t border-border pt-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold uppercase tracking-[0.05em] text-[var(--fy-faint)]">
                    Active Goal
                  </span>
                  <span className="font-semibold text-[var(--fy-text)] tabular-nums">
                    {primaryGoalPct}%
                  </span>
                </div>
                <p className="truncate text-[13.5px] font-semibold text-foreground">
                  {primaryGoal.title}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--fy-700)] transition-all"
                    style={{ width: `${primaryGoalPct}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Fernly Swirl Time Tracker Card */}
          <section
            aria-label="Focus Time Tracker"
            className="fy-swirl flex min-h-[210px] flex-col rounded-[20px] p-[18px] shadow-[var(--fy-shadow)] sm:p-5"
          >
            <h2 className="text-[18px] font-medium tracking-[-0.02em]">Time Tracker</h2>
            <p
              role="timer"
              aria-label={`Tracked time ${hms(elapsed)}`}
              className="mt-auto flex justify-center pt-3 text-center text-[38px] font-semibold tracking-[-0.02em] xl:text-[40px]"
            >
              <span aria-hidden="true" className="flex">
                {digits.map((d, i) => (
                  <span key={i} className="flex">
                    {i === 2 || i === 4 ? <span className="px-[0.02em]">:</span> : null}
                    <Digit d={d} />
                  </span>
                ))}
              </span>
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => handleTracker('toggle')}
                aria-label={tracker.since !== null ? 'Pause timer' : 'Start timer'}
                className="grid h-12 w-12 place-items-center rounded-full bg-[#f1f8f3] text-[var(--fy-950)] outline-none focus-visible:shadow-[0_0_0_3px_var(--fy-deep),0_0_0_5px_#f1f8f3] cursor-pointer"
              >
                {tracker.since !== null ? (
                  <Pause className="h-5 w-5" fill="currentColor" strokeWidth={0} />
                ) : (
                  <Play className="h-5 w-5 translate-x-px" fill="currentColor" strokeWidth={0} />
                )}
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => handleTracker('stop')}
                aria-label="Stop and log focus session"
                className="grid h-12 w-12 place-items-center rounded-full bg-[#d63a3a] text-[#f1f8f3] outline-none focus-visible:shadow-[0_0_0_3px_var(--fy-deep),0_0_0_5px_#f1f8f3] cursor-pointer"
              >
                <Square className="h-[17px] w-[17px]" fill="currentColor" strokeWidth={0} />
              </motion.button>
            </div>
          </section>
        </div>
      </div>

      <QuickAddModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
    </div>
  );
}
