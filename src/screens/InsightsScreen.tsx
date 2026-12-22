import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { formatCurrency } from '../data/initialData';

type TimeRange = 'Daily' | 'Weekly' | 'Monthly' | 'Custom';

export function InsightsScreen() {
  const { state } = useLifeOS();
  const [range, setRange] = useState<TimeRange>('Weekly');
  const [customStart, setCustomStart] = useState('2025-10-01');
  const [customEnd, setCustomEnd] = useState(new Date().toISOString().slice(0, 10));
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<number | null>(null);

  const [deepReport, setDeepReport] = useState<{ highlight: string; summary: string } | null>(null);

  const currency = state.settings.currency;

  const taskStats = useMemo(() => {
    const total = state.tasks.length;
    const completed = state.tasks.filter((t) => t.status === 'Completed').length;
    const overdue = state.tasks.filter((t) => {
      if (t.status === 'Completed') return false;
      const parsed = Date.parse(t.dueDateTime);
      return !Number.isNaN(parsed) && parsed < Date.now();
    }).length;
    const rate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;
    return { total, completed, overdue, rate };
  }, [state.tasks]);

  const financeStats = useMemo(() => {
    const income = state.transactions.filter((t) => t.type === 'Income').reduce((s, t) => s + t.amount, 0);
    const expenses = state.transactions.filter((t) => t.type === 'Expense').reduce((s, t) => s + t.amount, 0);
    const budgetSpent = state.budgets.reduce((s, b) => s + b.spent, 0);
    const totalExpenses = Math.max(expenses, budgetSpent);
    const net = income - totalExpenses;
    const savingsRate = income > 0 ? Math.max(0, Math.round((net / income) * 100)) : 0;
    const ratioPct = income + totalExpenses > 0 ? Math.round((income / (income + totalExpenses)) * 100) : 50;
    return { income, totalExpenses, net, savingsRate, ratioPct };
  }, [state.transactions, state.budgets]);

  const habitStats = useMemo(() => {
    const completedToday = state.habits.filter((h) => h.completedToday).length;
    const bestStreak = Math.max(0, ...state.habits.map((h) => h.streakDays));
    const consistency = state.habits.length > 0 ? Math.round((completedToday / state.habits.length) * 1000) / 10 : 0;
    return { completedToday, total: state.habits.length, bestStreak, consistency };
  }, [state.habits]);

  const expenseBreakdown = useMemo(() => {
    const housingUtil = state.budgets
      .filter((b) => b.name === 'Housing' || b.name === 'Utilities')
      .reduce((s, b) => s + b.spent, 0);
    const foodTransport = state.budgets
      .filter((b) => b.name === 'Food & Dining' || b.name === 'Transportation')
      .reduce((s, b) => s + b.spent, 0);
    const shoppingSubs = state.budgets
      .filter((b) => !['Housing', 'Utilities', 'Food & Dining', 'Transportation'].includes(b.name))
      .reduce((s, b) => s + b.spent, 0);

    const rawTotal = housingUtil + foodTransport + shoppingSubs;
    const denom = Math.max(1, rawTotal);
    const p1 = rawTotal > 0 ? Math.round((housingUtil / denom) * 100) : 0;
    const p2 = rawTotal > 0 ? Math.round((foodTransport / denom) * 100) : 0;
    const p3 = rawTotal > 0 ? Math.max(0, 100 - p1 - p2) : 0;

    return {
      total: rawTotal,
      slices: [
        {
          label: 'Housing & Utilities',
          amount: housingUtil,
          pct: p1,
          colorClass: 'text-emerald-500 dark:text-emerald-400',
          dotClass: 'bg-emerald-500',
          rowBg: 'bg-emerald-50/70 dark:bg-emerald-950/25',
          offset: 0,
        },
        {
          label: 'Food & Transit',
          amount: foodTransport,
          pct: p2,
          colorClass: 'text-blue-500 dark:text-blue-400',
          dotClass: 'bg-blue-500',
          rowBg: 'bg-blue-50/70 dark:bg-blue-950/25',
          offset: -p1,
        },
        {
          label: 'Shopping & Subscriptions',
          amount: shoppingSubs,
          pct: p3,
          colorClass: 'text-amber-500 dark:text-amber-400',
          dotClass: 'bg-amber-500',
          rowBg: 'bg-amber-50/70 dark:bg-amber-950/25',
          offset: -(p1 + p2),
        },
      ],
    };
  }, [state.budgets]);

  const currentFlow = useMemo(() => {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const incomeBuckets = [0, 0, 0, 0, 0, 0, 0];
    const expenseBuckets = [0, 0, 0, 0, 0, 0, 0];

    state.transactions.forEach((tx) => {
      if (range === 'Custom' && (tx.date < customStart || tx.date > customEnd)) return;
      const d = new Date(tx.date);
      const dayIdx = Number.isNaN(d.getTime()) ? 0 : (d.getDay() + 6) % 7;
      if (tx.type === 'Income') incomeBuckets[dayIdx] += tx.amount;
      if (tx.type === 'Expense') expenseBuckets[dayIdx] += tx.amount;
    });

    return { labels, income: incomeBuckets, expenses: expenseBuckets };
  }, [state.transactions, range, customStart, customEnd]);

  const taskVelocityBars = useMemo(() => {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return labels.map((label, idx) => {
      const bucket = state.tasks.filter((t) => {
        const d = new Date(t.dueDateTime);
        const dayIdx = Number.isNaN(d.getTime()) ? 0 : (d.getDay() + 6) % 7;
        return dayIdx === idx;
      });
      if (bucket.length === 0) return { label, scheduled: 12, completed: 0 };
      const done = bucket.filter((t) => t.status === 'Completed').length;
      return {
        label,
        scheduled: Math.min(100, Math.max(25, bucket.length * 25)),
        completed: Math.round((done / bucket.length) * 100),
      };
    });
  }, [state.tasks]);

  const chartGeom = useMemo(() => {
    const maxVal = Math.max(...currentFlow.income, ...currentFlow.expenses, 1);
    const ptsIncome = currentFlow.income.map((val, i) => ({
      x: (i / (currentFlow.income.length - 1)) * 700,
      y: 200 - (val / maxVal) * 170,
      val,
      label: currentFlow.labels[i],
    }));
    const ptsExp = currentFlow.expenses.map((val, i) => ({
      x: (i / (currentFlow.expenses.length - 1)) * 700,
      y: 200 - (val / maxVal) * 170,
      val,
      label: currentFlow.labels[i],
    }));

    const buildSmoothPath = (pts: { x: number; y: number }[]) => {
      if (pts.length === 0) return '';
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const cx = (prev.x + curr.x) / 2;
        d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
      }
      return d;
    };

    const buildAreaPath = (pts: { x: number; y: number }[]) => {
      if (pts.length === 0) return '';
      return `${buildSmoothPath(pts)} L ${pts[pts.length - 1].x} 210 L ${pts[0].x} 210 Z`;
    };

    return {
      ptsIncome,
      ptsExp,
      incomePath: buildSmoothPath(ptsIncome),
      incomeArea: buildAreaPath(ptsIncome),
      expensePath: buildSmoothPath(ptsExp),
    };
  }, [currentFlow]);

  const timeAllocations = useMemo(() => {
    const proTasks = state.tasks.filter((t) => t.category === 'Professional').length;
    const persTasks = state.tasks.filter((t) => t.category === 'Personal').length;
    const proEvents = state.events.filter((e) => e.category === 'Professional').length;
    const habitCount = state.habits.length;
    const total = Math.max(1, proTasks + persTasks + proEvents + habitCount);

    return [
      {
        label: 'Deep Work & Tasks',
        hrs: String(proTasks),
        pct: Math.round((proTasks / total) * 100),
        barClass: 'bg-emerald-500',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
        icon: 'task_alt',
      },
      {
        label: 'Calendar & Syncs',
        hrs: String(proEvents),
        pct: Math.round((proEvents / total) * 100),
        barClass: 'bg-blue-500',
        badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
        icon: 'event',
      },
      {
        label: 'Health & Habits',
        hrs: String(habitCount),
        pct: Math.round((habitCount / total) * 100),
        barClass: 'bg-violet-500',
        badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
        icon: 'local_fire_department',
      },
      {
        label: 'Personal Initiatives',
        hrs: String(persTasks),
        pct: Math.round((persTasks / total) * 100),
        barClass: 'bg-amber-500',
        badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
        icon: 'explore',
      },
    ];
  }, [state.tasks, state.events, state.habits]);

  const budgetSummary = useMemo(() => {
    const limit = state.budgets.reduce((s, b) => s + b.limit, 0);
    const spent = state.budgets.reduce((s, b) => s + b.spent, 0);
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    return { limit, spent, pct };
  }, [state.budgets]);

  const handleGenerateReport = () => {
    const lines = [
      `Range: ${range}`,
      `Tasks: ${taskStats.completed} of ${taskStats.total} completed (${taskStats.rate}% completion rate, ${taskStats.overdue} overdue).`,
      `Finances: Income ${formatCurrency(financeStats.income, currency)}, Expenses ${formatCurrency(
        financeStats.totalExpenses,
        currency
      )}, Net Flow ${formatCurrency(financeStats.net, currency, true)} (${financeStats.savingsRate}% savings rate).`,
      `Budgets: ${budgetSummary.pct}% utilized (${formatCurrency(budgetSummary.spent, currency)} of ${formatCurrency(
        budgetSummary.limit,
        currency
      )}).`,
      `Habits: ${habitStats.completedToday} of ${habitStats.total} completed today (${habitStats.consistency}% consistency, longest active streak ${habitStats.bestStreak} days).`,
    ];
    setDeepReport({
      highlight: `${range} Workspace Summary`,
      summary: lines.join('\n\n'),
    });
  };

  const handleDownloadReport = () => {
    if (!deepReport) return;
    const content = `LifeOS ${deepReport.highlight}\nGenerated: ${new Date().toLocaleString()}\n\n${deepReport.summary}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifeos-${range.toLowerCase()}-summary.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const netIsNegative = financeStats.net < 0;

  return (
    <div className="flex flex-col w-full pb-12">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 mb-8">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Analytics Overview
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Productivity &amp; Financial Insights
          </h1>
          <p className="text-sm text-on-surface-variant mt-1.5">
            Live metrics calculated directly from your tasks, transactions, budgets, and habits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          {range === 'Custom' && (
            <div className="flex items-center gap-2 bg-card px-3.5 py-2 rounded-2xl border border-border text-sm shadow-sm">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-transparent outline-none text-on-surface"
              />
              <span className="text-outline">→</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-transparent outline-none text-on-surface"
              />
            </div>
          )}
          <div className="flex items-center bg-card border border-border p-1.5 rounded-2xl shadow-sm gap-1">
            {(['Daily', 'Weekly', 'Monthly', 'Custom'] as TimeRange[]).map((item) => {
              const active = range === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setRange(item)}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1d7347] text-white shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-muted'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5 Distinctly Colored Overview Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-5 mb-8">
        {/* 1. COMPLETION RATE — Emerald */}
        <div className="relative overflow-hidden rounded-[22px] border border-emerald-200 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 dark:from-emerald-950/50 dark:via-card dark:to-emerald-950/20 p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-emerald-400 to-emerald-600" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
              Completion Rate
            </span>
            <span className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">task_alt</span>
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-emerald-950 dark:text-emerald-100 tabular-nums">
                {taskStats.rate}%
              </span>
            </div>
            <p className="text-xs font-medium text-emerald-700/80 dark:text-emerald-300/80 mt-1.5 tabular-nums">
              {taskStats.completed} of {taskStats.total} tasks completed
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="w-full bg-emerald-200/70 dark:bg-emerald-950 h-2 rounded-full overflow-hidden">
              <div
                className="bg-gradient-to-r from-emerald-500 to-emerald-600 h-full rounded-full transition-all duration-500"
                style={{ width: `${taskStats.rate}%` }}
              />
            </div>
          </div>
        </div>

        {/* 2. OVERDUE TASKS — Rose */}
        <div className="relative overflow-hidden rounded-[22px] border border-rose-200 dark:border-rose-800/60 bg-gradient-to-br from-rose-50 via-white to-rose-50/40 dark:from-rose-950/50 dark:via-card dark:to-rose-950/20 p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-rose-400 to-red-600" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider">
              Overdue Tasks
            </span>
            <span className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">warning</span>
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-rose-950 dark:text-rose-100 tabular-nums">
                {taskStats.overdue}
              </span>
              {taskStats.overdue === 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                  Clear
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-rose-700/80 dark:text-rose-300/80 mt-1.5">
              {taskStats.overdue > 0 ? 'Past scheduled deadline' : 'All tasks on schedule'}
            </p>
          </div>
          <div className="w-full bg-rose-200/70 dark:bg-rose-950 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-rose-500 to-red-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, taskStats.overdue * 12)}%` }}
            />
          </div>
        </div>

        {/* 3. CASH FLOW RATIO — Blue */}
        <div className="relative overflow-hidden rounded-[22px] border border-blue-200 dark:border-blue-800/60 bg-gradient-to-br from-blue-50 via-white to-blue-50/40 dark:from-blue-950/50 dark:via-card dark:to-blue-950/20 p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-blue-400 to-blue-600" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-bold text-blue-800 dark:text-blue-300 uppercase tracking-wider">
              Cash Flow Ratio
            </span>
            <span className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">payments</span>
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-2xl font-bold text-blue-950 dark:text-blue-100 font-financial-tabular">
                {formatCurrency(financeStats.income, currency)}
              </span>
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 font-financial-tabular">
                / {formatCurrency(financeStats.totalExpenses, currency)}
              </span>
            </div>
            <p className="text-xs font-medium text-blue-700/80 dark:text-blue-300/80 mt-1.5">
              Income ({financeStats.ratioPct}%) vs Expenses
            </p>
          </div>
          <div className="w-full bg-blue-200/60 dark:bg-blue-950 h-2 rounded-full overflow-hidden flex">
            <div
              className="bg-blue-500 h-full transition-all duration-500"
              style={{ width: `${financeStats.ratioPct}%` }}
            />
            <div
              className="bg-amber-400 h-full transition-all duration-500"
              style={{ width: `${100 - financeStats.ratioPct}%` }}
            />
          </div>
        </div>

        {/* 4. NET CASH FLOW — Teal (or Amber/Rose if negative) */}
        <div
          className={`relative overflow-hidden rounded-[22px] border p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5 ${
            netIsNegative
              ? 'border-orange-200 dark:border-orange-800/60 bg-gradient-to-br from-orange-50 via-white to-orange-50/40 dark:from-orange-950/50 dark:via-card dark:to-orange-950/20'
              : 'border-teal-200 dark:border-teal-800/60 bg-gradient-to-br from-teal-50 via-white to-cyan-50/40 dark:from-teal-950/50 dark:via-card dark:to-cyan-950/20'
          }`}
        >
          <div
            className={`absolute top-0 inset-x-0 h-1.5 ${
              netIsNegative
                ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                : 'bg-gradient-to-r from-teal-400 to-cyan-600'
            }`}
          />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                netIsNegative
                  ? 'text-orange-800 dark:text-orange-300'
                  : 'text-teal-800 dark:text-teal-300'
              }`}
            >
              Net Cash Flow
            </span>
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                netIsNegative
                  ? 'bg-orange-100 dark:bg-orange-900/60 text-orange-700 dark:text-orange-300'
                  : 'bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300'
              }`}
            >
              <span className="material-symbols-outlined text-xl">
                {netIsNegative ? 'trending_down' : 'trending_up'}
              </span>
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span
                className={`text-2xl font-bold font-financial-tabular ${
                  netIsNegative
                    ? 'text-orange-950 dark:text-orange-100'
                    : 'text-teal-950 dark:text-teal-100'
                }`}
              >
                {formatCurrency(financeStats.net, currency, true)}
              </span>
            </div>
            <p
              className={`text-xs font-medium mt-1.5 tabular-nums ${
                netIsNegative
                  ? 'text-orange-700/80 dark:text-orange-300/80'
                  : 'text-teal-700/80 dark:text-teal-300/80'
              }`}
            >
              Savings rate: {financeStats.savingsRate}%
            </p>
          </div>
          <div
            className={`w-full h-2 rounded-full overflow-hidden ${
              netIsNegative ? 'bg-orange-200/70 dark:bg-orange-950' : 'bg-teal-200/70 dark:bg-teal-950'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                netIsNegative
                  ? 'bg-gradient-to-r from-orange-500 to-rose-500'
                  : 'bg-gradient-to-r from-teal-500 to-cyan-600'
              }`}
              style={{ width: `${financeStats.savingsRate}%` }}
            />
          </div>
        </div>

        {/* 5. HABIT STREAK — Violet */}
        <div className="relative overflow-hidden rounded-[22px] border border-violet-200 dark:border-violet-800/60 bg-gradient-to-br from-violet-50 via-white to-purple-50/40 dark:from-violet-950/50 dark:via-card dark:to-purple-950/20 p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-violet-400 to-purple-600" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-bold text-violet-800 dark:text-violet-300 uppercase tracking-wider">
              Habit Streak
            </span>
            <span className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">local_fire_department</span>
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-3xl font-bold text-violet-950 dark:text-violet-100 tabular-nums">
                {habitStats.consistency}%
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-300 tabular-nums">
                {habitStats.bestStreak}d best
              </span>
            </div>
            <p className="text-xs font-medium text-violet-700/80 dark:text-violet-300/80 mt-1.5 tabular-nums">
              {habitStats.completedToday} of {habitStats.total} logged today
            </p>
          </div>
          <div className="w-full bg-violet-200/70 dark:bg-violet-950 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-violet-500 to-purple-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${habitStats.consistency}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Charts Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
        {/* Financial Cash Flow & Spending Trend (8 Cols) */}
        <div className="lg:col-span-8 fy-card border border-border p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-on-surface">
                Financial Cash Flow &amp; Spending Trend
              </h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Comparing rolling income against variable expenditures ({range.toLowerCase()} view).
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Income</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-50 dark:bg-rose-950/40">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">Expenses</span>
              </div>
            </div>
          </div>

          <div className="w-full h-64 relative flex items-end pt-6">
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-40">
              <div className="border-b border-border w-full" />
              <div className="border-b border-border w-full" />
              <div className="border-b border-border w-full" />
              <div className="border-b border-border w-full" />
            </div>

            {hoveredIdx !== null && chartGeom.ptsIncome[hoveredIdx] && (
              <div
                className="absolute top-2 z-20 bg-inverse-surface text-inverse-on-surface px-3.5 py-2.5 rounded-xl shadow-lg text-xs pointer-events-none transition-all"
                style={{
                  left: `${Math.min(76, Math.max(4, (hoveredIdx / (chartGeom.ptsIncome.length - 1)) * 88))}%`,
                }}
              >
                <p className="font-bold mb-1">{chartGeom.ptsIncome[hoveredIdx].label}</p>
                <p className="font-financial-tabular text-emerald-300">
                  Income: {formatCurrency(chartGeom.ptsIncome[hoveredIdx].val, currency)}
                </p>
                <p className="font-financial-tabular text-rose-300">
                  Expenses: {formatCurrency(chartGeom.ptsExp[hoveredIdx].val, currency)}
                </p>
              </div>
            )}

            <svg className="w-full h-full overflow-visible z-10" preserveAspectRatio="none" viewBox="0 0 700 220">
              <defs>
                <linearGradient id="insightsIncomeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={chartGeom.incomeArea} fill="url(#insightsIncomeFill)" />
              <path
                className="text-emerald-500 transition-all duration-300"
                d={chartGeom.incomePath}
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="3"
              />
              <path
                className="text-rose-500 transition-all duration-300"
                d={chartGeom.expensePath}
                fill="none"
                stroke="currentColor"
                strokeDasharray="5 5"
                strokeLinecap="round"
                strokeWidth="3"
              />
              {chartGeom.ptsIncome.map((pt, idx) => (
                <g key={pt.label}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredIdx === idx ? 7 : 5}
                    className="fill-emerald-500 cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                  <circle
                    cx={chartGeom.ptsExp[idx].x}
                    cy={chartGeom.ptsExp[idx].y}
                    r={hoveredIdx === idx ? 6 : 4}
                    className="fill-rose-500 cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                </g>
              ))}
            </svg>
          </div>

          <div className="flex justify-between text-xs font-medium text-outline border-t border-border pt-3">
            {currentFlow.labels.map((lbl, idx) => (
              <button
                key={lbl}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                  hoveredIdx === idx
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold'
                    : ''
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Expense Breakdown Donut (4 Cols) */}
        <div className="lg:col-span-4 fy-card border border-border p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div>
            <h2 className="text-lg font-bold text-on-surface">Expense Breakdown</h2>
            <p className="text-sm text-on-surface-variant mt-1">Distribution by live budget category.</p>
          </div>

          <div className="flex items-center justify-center py-2">
            <div className="relative w-44 h-44 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                <path
                  className="text-muted"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                {expenseBreakdown.slices.map((slice, idx) => (
                  <path
                    key={slice.label}
                    className={`${slice.colorClass} cursor-pointer transition-opacity`}
                    style={{ opacity: hoveredSlice === null || hoveredSlice === idx ? 1 : 0.35 }}
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeDasharray={`${slice.pct}, 100`}
                    strokeDashoffset={slice.offset}
                    strokeLinecap="round"
                    strokeWidth={hoveredSlice === idx ? '4.8' : '4'}
                    onMouseEnter={() => setHoveredSlice(idx)}
                    onMouseLeave={() => setHoveredSlice(null)}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                <span className="text-lg font-bold text-on-surface font-financial-tabular">
                  {formatCurrency(
                    hoveredSlice !== null
                      ? expenseBreakdown.slices[hoveredSlice].amount
                      : expenseBreakdown.total,
                    currency
                  )}
                </span>
                <span className="text-[11px] font-medium text-outline mt-0.5">
                  {hoveredSlice !== null ? expenseBreakdown.slices[hoveredSlice].label : 'Total Spent'}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {expenseBreakdown.slices.map((slice, idx) => (
              <div
                key={slice.label}
                onMouseEnter={() => setHoveredSlice(idx)}
                onMouseLeave={() => setHoveredSlice(null)}
                className={`flex items-center justify-between text-xs sm:text-sm rounded-xl px-3.5 py-2.5 transition-colors cursor-pointer ${
                  hoveredSlice === idx ? slice.rowBg : 'bg-muted/60 hover:bg-muted'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${slice.dotClass}`} />
                  <span className="text-on-surface font-medium truncate">{slice.label}</span>
                </div>
                <span className="font-financial-tabular font-semibold text-on-surface shrink-0 ml-2">
                  {formatCurrency(slice.amount, currency)} ({slice.pct}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Secondary Metrics Row: Task Trend & Time Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="fy-card border border-border p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <h2 className="text-lg font-bold text-on-surface">Task Completion Trend</h2>
              <span className="text-xs bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 px-3 py-1 rounded-full font-semibold shrink-0">
                {range} Velocity
              </span>
            </div>
            <p className="text-sm text-on-surface-variant">
              Volume of tasks completed versus scheduled deadlines.
            </p>
          </div>

          <div className="h-52 flex items-end justify-between gap-3 sm:gap-4 pt-6 px-1 relative">
            {taskVelocityBars.map((bar, idx) => (
              <div
                key={bar.label}
                className="flex-1 flex flex-col items-center gap-2.5 h-full justify-end relative"
                onMouseEnter={() => setHoveredBarIdx(idx)}
                onMouseLeave={() => setHoveredBarIdx(null)}
              >
                {hoveredBarIdx === idx && (
                  <div className="absolute -top-2 bg-inverse-surface text-inverse-on-surface text-[11px] font-semibold px-2.5 py-1 rounded-lg whitespace-nowrap shadow-md z-10">
                    {bar.completed}% done
                  </div>
                )}
                <div
                  className="w-full bg-blue-100 dark:bg-blue-950/50 rounded-t-xl transition-all hover:bg-blue-200/80 dark:hover:bg-blue-900/50 relative cursor-pointer overflow-hidden"
                  style={{ height: `${bar.scheduled}%` }}
                >
                  <div
                    className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-blue-600 to-cyan-500 rounded-t-xl transition-all duration-300"
                    style={{ height: `${bar.completed}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-outline">{bar.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="fy-card border border-border p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <h2 className="text-lg font-bold text-on-surface">Time Allocation</h2>
              <span className="text-xs bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 px-3 py-1 rounded-full font-semibold shrink-0">
                By Category
              </span>
            </div>
            <p className="text-sm text-on-surface-variant">
              Distribution of tracked activity across LifeOS projects &amp; domains.
            </p>
          </div>

          <div className="space-y-4">
            {timeAllocations.map((row) => (
              <div key={row.label} className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${row.badgeClass}`}>
                      <span className="material-symbols-outlined text-base">{row.icon}</span>
                    </span>
                    <span className="font-semibold text-on-surface">{row.label}</span>
                  </div>
                  <span className="font-financial-tabular text-xs font-semibold text-on-surface-variant">
                    {row.hrs} items ({row.pct}%)
                  </span>
                </div>
                <div className="w-full bg-muted h-2.5 rounded-full overflow-hidden">
                  <div
                    className={`${row.barClass} h-full rounded-full transition-all duration-500`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Workspace Performance Summary Banner */}
      <div className="fy-hero relative overflow-hidden rounded-[24px] p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-start gap-4 relative z-10">
          <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm text-white flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">summarize</span>
          </div>
          <div>
            <h3 className="text-lg font-bold text-white mb-1.5">
              Workspace Performance Summary
            </h3>
            <p className="text-sm text-emerald-50/90 max-w-2xl leading-relaxed">
              Task completion stands at <strong className="tabular-nums text-white">{taskStats.rate}%</strong>, monthly budgets are{' '}
              <strong className="tabular-nums text-white">{budgetSummary.pct}%</strong> utilized, and{' '}
              <strong className="tabular-nums text-white">
                {habitStats.completedToday}/{habitStats.total}
              </strong>{' '}
              habits are logged today.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerateReport}
          className="relative z-10 px-5 py-3 bg-white text-[#10472b] hover:bg-emerald-50 rounded-2xl font-semibold text-sm transition-all shadow-md whitespace-nowrap flex items-center gap-2 cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-lg">analytics</span>
          <span>Generate Summary Report</span>
        </button>
      </div>

      {/* Summary Report Modal */}
      {deepReport && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border w-full max-w-xl rounded-[24px] p-6 sm:p-7 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined">analytics</span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300 font-bold">
                    {range} Workspace Report
                  </span>
                  <h3 className="text-xl font-bold text-on-surface">
                    {deepReport.highlight}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeepReport(null)}
                className="w-9 h-9 rounded-xl hover:bg-muted flex items-center justify-center text-outline cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="bg-muted rounded-2xl p-5 text-sm text-on-surface leading-relaxed whitespace-pre-line">
              {deepReport.summary}
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl p-3.5">
                <p className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">Task Velocity</p>
                <p className="text-lg font-bold text-emerald-950 dark:text-emerald-100 tabular-nums mt-1">{taskStats.rate}%</p>
              </div>
              <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/50 rounded-2xl p-3.5">
                <p className="text-[11px] font-semibold uppercase text-teal-700 dark:text-teal-300">Net Flow</p>
                <p className="text-lg font-bold text-teal-950 dark:text-teal-100 font-financial-tabular mt-1">
                  {formatCurrency(financeStats.net, currency, true)}
                </p>
              </div>
              <div className="bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/50 rounded-2xl p-3.5">
                <p className="text-[11px] font-semibold uppercase text-violet-700 dark:text-violet-300">Best Streak</p>
                <p className="text-lg font-bold text-violet-950 dark:text-violet-100 tabular-nums mt-1">{habitStats.bestStreak} days</p>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={handleDownloadReport}
                className="px-4 py-2.5 rounded-xl bg-muted border border-border text-on-surface font-semibold text-sm hover:bg-surface-container-high flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                <span>Download .txt</span>
              </button>
              <button
                type="button"
                onClick={() => setDeepReport(null)}
                className="px-5 py-2.5 rounded-xl fy-primary font-semibold text-sm cursor-pointer"
              >
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
