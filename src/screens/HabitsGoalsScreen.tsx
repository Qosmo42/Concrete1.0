import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { GoalItem } from '../types';

export function HabitsGoalsScreen() {
  const {
    state,
    toggleHabitToday,
    addHabit,
    deleteHabit,
    toggleGoalMilestone,
    addGoal,
    deleteGoal,
  } = useLifeOS();

  const [activeTab, setActiveTab] = useState<'habits' | 'goals'>('habits');
  const [goalFilter, setGoalFilter] = useState<'All' | 'Professional' | 'Personal'>('All');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const [selectedGoal, setSelectedGoal] = useState<GoalItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Professional');
  const [frequency, setFrequency] = useState<'Daily' | 'Weekdays' | 'Weekly'>('Daily');
  const [targetOrDesc, setTargetOrDesc] = useState('');
  const [goalDueDate, setGoalDueDate] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
    []
  );

  const habitMetrics = useMemo(() => {
    const total = state.habits.length;
    const completed = state.habits.filter((h) => h.completedToday).length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const bestHabit = state.habits.reduce(
      (best, curr) => (curr.streakDays > best.streakDays ? curr : best),
      state.habits[0] || { streakDays: 0, title: 'No habits yet' }
    );
    const categories = new Set(state.habits.map((h) => h.category)).size;
    const totalDots = state.habits.reduce((acc, h) => acc + h.recentDots.length, 0);
    const completedDots = state.habits.reduce(
      (acc, h) => acc + h.recentDots.filter(Boolean).length,
      0
    );
    const consistency =
      total === 0 ? 0 : totalDots > 0 ? Math.round((completedDots / totalDots) * 1000) / 10 : pct;
    return { total, completed, pct, bestHabit, categories, consistency };
  }, [state.habits]);

  const matrixDays = useMemo(() => {
    return Array.from({ length: 30 }, (_, idx) => {
      if (state.habits.length === 0) return 0;
      const activeAtOffset = state.habits.filter((h) => {
        if (idx === 29) return h.completedToday;
        const dotIdx = idx % Math.max(1, h.recentDots.length);
        return h.streakDays >= 30 - idx || Boolean(h.recentDots[dotIdx]);
      }).length;
      return Math.round((activeAtOffset / state.habits.length) * 100);
    });
  }, [state.habits]);

  const goalStats = useMemo(() => {
    let completedGoals = 0;
    let nearingCompletion = 0;
    for (const g of state.goals) {
      const done = g.milestones.filter((m) => m.completed).length;
      const total = Math.max(1, g.milestones.length);
      const pct = (done / total) * 100;
      if (pct === 100) completedGoals += 1;
      else if (pct >= 50) nearingCompletion += 1;
    }
    return { completedGoals, nearingCompletion };
  }, [state.goals]);

  const categoryBreakdown = useMemo(() => {
    const total = state.habits.length;
    if (total === 0) {
      return [
        { label: 'Professional & Deep Work', pct: 0, barClass: 'bg-primary' },
        { label: 'Health & Vitality', pct: 0, barClass: 'bg-secondary' },
        { label: 'Mindfulness & Growth', pct: 0, barClass: 'bg-tertiary' },
      ];
    }
    const prof = state.habits.filter((h) => h.category === 'Professional').length;
    const health = state.habits.filter((h) => h.category === 'Health' || h.category === 'Health & Fitness').length;
    const mind = Math.max(0, total - prof - health);
    return [
      { label: 'Professional & Deep Work', pct: Math.round((prof / total) * 100), barClass: 'bg-primary' },
      { label: 'Health & Vitality', pct: Math.round((health / total) * 100), barClass: 'bg-secondary' },
      { label: 'Mindfulness & Growth', pct: Math.round((mind / total) * 100), barClass: 'bg-tertiary' },
    ];
  }, [state.habits]);

  const filteredGoals = useMemo(() => {
    if (goalFilter === 'All') return state.goals;
    if (goalFilter === 'Professional') {
      return state.goals.filter((g) => g.category.toLowerCase().includes('professional'));
    }
    return state.goals.filter((g) => !g.category.toLowerCase().includes('professional'));
  }, [state.goals, goalFilter]);

  const liveSelectedGoal = useMemo(
    () => (selectedGoal ? state.goals.find((g) => g.id === selectedGoal.id) || null : null),
    [selectedGoal, state.goals]
  );

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Please enter a title.');
      return;
    }

    setSaving(true);
    setFormError(null);

    const res =
      activeTab === 'habits'
        ? await addHabit({
            title: title.trim(),
            category,
            frequency,
            targetLabel: targetOrDesc.trim() || '20 mins',
            streakDays: 0,
            completedToday: false,
            recentDots: [false, false, false],
          })
        : await addGoal({
            title: title.trim(),
            description: targetOrDesc.trim() || 'Strategic milestone execution pipeline tracked inside LifeOS.',
            category,
            dueDate: goalDueDate,
            accent: (['primary', 'secondary', 'tertiary'] as const)[state.goals.length % 3],
            milestones: [
              { id: `gm-${Date.now()}-1`, title: 'Define scope & key metrics', completed: false },
              { id: `gm-${Date.now()}-2`, title: 'Complete foundational sprint', completed: false },
              { id: `gm-${Date.now()}-3`, title: 'Final review & delivery', completed: false },
            ],
          });

    setSaving(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }

    setTitle('');
    setTargetOrDesc('');
    setCreateOpen(false);
  };

  const categoryLabelClass = (cat: string) => {
    if (cat === 'Professional') return 'text-primary font-semibold';
    if (cat === 'Health' || cat === 'Health & Fitness') return 'text-tertiary font-semibold';
    return 'text-secondary font-semibold';
  };

  return (
    <div className="flex flex-col w-full">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md mb-space-xl">
        <div>
          <div className="flex items-center gap-space-xs text-outline mb-space-xs">
            <span className="text-label-sm uppercase tracking-wider">LifeOS</span>
            <span className="text-label-sm">/</span>
            <span className="text-label-sm uppercase tracking-wider text-primary font-semibold">
              Execution Engine
            </span>
          </div>
          <h1 className="text-headline-xl font-headline-xl text-on-surface">Habits &amp; Goals</h1>
        </div>

        <div className="flex items-center gap-space-md">
          <div className="flex bg-surface-container p-space-xs rounded-xl shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab('habits')}
              className={`px-space-lg py-space-sm rounded-lg font-headline-sm text-headline-sm transition-all ${
                activeTab === 'habits'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Habits
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('goals')}
              className={`px-space-lg py-space-sm rounded-lg font-headline-sm text-headline-sm transition-all ${
                activeTab === 'goals'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Goals
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="flex items-center gap-space-sm bg-primary hover:bg-primary-container text-on-primary px-space-lg py-space-sm rounded-xl font-headline-sm text-headline-sm transition-all shadow-[0_4px_20px_-2px_rgba(79,70,229,0.3)]"
          >
            <span className="material-symbols-outlined text-xl">add</span>
            <span>{activeTab === 'habits' ? 'New Habit' : 'New Goal'}</span>
          </button>
        </div>
      </div>

      {/* HABITS TAB */}
      {activeTab === 'habits' ? (
        <div className="flex flex-col gap-space-xl">
          {/* 4 Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-gutter">
            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Today&apos;s Completion</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {habitMetrics.pct}%
                </div>
                <span className="text-body-sm text-primary font-medium mt-1 inline-block">
                  {habitMetrics.completed} of {habitMetrics.total} completed
                </span>
              </div>
              <div className="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center text-primary relative">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-surface-container-high"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                  />
                  <path
                    className="text-primary transition-all duration-300"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeDasharray={`${habitMetrics.pct}, 100`}
                    strokeLinecap="round"
                    strokeWidth="3"
                  />
                </svg>
                <span className="absolute text-label-sm font-headline-sm">{habitMetrics.pct}%</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Best Streak</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {habitMetrics.bestHabit.streakDays} Days
                </div>
                <span className="text-body-sm text-outline mt-1 inline-block truncate max-w-[150px]">
                  {habitMetrics.bestHabit.title}
                </span>
              </div>
              <div className="w-12 h-12 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center">
                <span className="material-symbols-outlined material-symbols-filled text-2xl">
                  local_fire_department
                </span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Recent Consistency</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {habitMetrics.consistency}%
                </div>
                <span className="text-body-sm text-primary font-medium mt-1 inline-block">
                  {habitMetrics.total > 0 ? 'Live tracking active' : 'Add habits to track'}
                </span>
              </div>
              <div className="w-12 h-12 rounded-xl bg-tertiary-fixed text-tertiary flex items-center justify-center">
                <span className="material-symbols-outlined text-2xl">trending_up</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Active Habits</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {habitMetrics.total} Tracked
                </div>
                <span className="text-body-sm text-outline mt-1 inline-block">
                  Across {habitMetrics.categories} categories
                </span>
              </div>
              <div className="w-12 h-12 rounded-xl bg-surface-container text-on-surface-variant flex items-center justify-center">
                <span className="material-symbols-outlined text-2xl">track_changes</span>
              </div>
            </div>
          </div>

          {/* Main Habits Section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-space-xl">
            <div className="lg:col-span-2 flex flex-col gap-space-lg">
              <div className="flex items-center justify-between">
                <h2 className="text-headline-md font-headline-md text-on-surface">Today&apos;s Habits</h2>
                <span className="text-body-sm text-outline">{todayFormatted}</span>
              </div>

              <div className="flex flex-col gap-space-md">
                {state.habits.length === 0 && (
                  <div className="bg-surface-container-lowest p-space-xl rounded-xl text-center text-body-md text-outline">
                    No habits tracked yet. Click &ldquo;New Habit&rdquo; to create your first daily routine.
                  </div>
                )}
                {state.habits.map((habit) => (
                  <div
                    key={habit.id}
                    className={`bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between transition-all ${
                      habit.completedToday ? 'opacity-85' : 'hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-center gap-space-md">
                      <button
                        type="button"
                        onClick={() => toggleHabitToday(habit.id)}
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                          habit.completedToday
                            ? 'bg-primary text-on-primary'
                            : 'border-2 border-primary text-transparent hover:bg-primary/10'
                        }`}
                        aria-label={`Toggle ${habit.title}`}
                      >
                        <span className="material-symbols-outlined text-lg">check</span>
                      </button>
                      <div>
                        <h3
                          className={`text-headline-sm font-headline-sm ${
                            habit.completedToday ? 'line-through text-outline' : 'text-on-surface'
                          }`}
                        >
                          {habit.title}
                        </h3>
                        <div className="text-body-sm text-outline mt-1">
                          <span className={categoryLabelClass(habit.category)}>{habit.category}</span> · {habit.frequency} ·{' '}
                          {habit.targetLabel}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-space-md">
                      <div className="flex items-center gap-1 text-secondary font-headline-sm text-headline-sm">
                        <span className="material-symbols-outlined material-symbols-filled text-lg">
                          local_fire_department
                        </span>
                        <span className="font-financial-tabular">{habit.streakDays}d</span>
                      </div>
                      <div className="flex gap-1" title="Last 3 days">
                        {habit.recentDots.map((ok, idx) => (
                          <div
                            key={idx}
                            className={`w-3 h-3 rounded-full ${ok ? 'bg-primary' : 'bg-surface-container-high'}`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteHabit(habit.id)}
                        className="p-1.5 rounded-lg hover:bg-error-container/30 text-error cursor-pointer"
                        title="Delete habit"
                        aria-label={`Delete ${habit.title}`}
                      >
                        <span className="material-symbols-outlined text-base">delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Col: Consistency Matrix & Category Distribution */}
            <div className="flex flex-col gap-space-lg">
              <h2 className="text-headline-md font-headline-md text-on-surface">Consistency Matrix</h2>

              <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col gap-space-md relative">
                <div className="flex items-center justify-between">
                  <span className="text-headline-sm font-headline-sm text-on-surface">Last 30 Days</span>
                  <span className="text-label-md text-primary font-medium">{habitMetrics.consistency}% Success</span>
                </div>
                <p className="text-body-sm text-outline">
                  Darker squares show higher completion across your habits. Hover any day to view the exact completion percentage.
                </p>

                <div className="grid grid-cols-6 gap-2 my-space-sm relative">
                  {matrixDays.map((score, idx) => (
                    <div
                      key={idx}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      className="h-8 bg-primary rounded-md cursor-pointer transition-transform hover:scale-105 relative"
                      style={{ opacity: Math.max(0.12, score / 100) }}
                    >
                      {hoveredDayIdx === idx && (
                        <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-inverse-surface text-inverse-on-surface text-[10px] px-2 py-0.5 rounded whitespace-nowrap z-20 shadow">
                          Day {idx + 1}: {score}%
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-label-sm text-outline pt-space-xs">
                  <span>Less</span>
                  <div className="flex gap-1">
                    <div className="w-3 h-3 bg-surface-container rounded-sm" />
                    <div className="w-3 h-3 bg-primary/30 rounded-sm" />
                    <div className="w-3 h-3 bg-primary/70 rounded-sm" />
                    <div className="w-3 h-3 bg-primary rounded-sm" />
                  </div>
                  <span>More</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col gap-space-md">
                <h3 className="text-headline-sm font-headline-sm text-on-surface">Category Distribution</h3>
                <div className="flex flex-col gap-space-sm">
                  {categoryBreakdown.map((cat) => (
                    <div key={cat.label}>
                      <div className="flex justify-between text-body-sm mb-1">
                        <span className="text-on-surface-variant font-medium">{cat.label}</span>
                        <span className="text-outline font-financial-tabular">{cat.pct}%</span>
                      </div>
                      <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
                        <div className={`h-full ${cat.barClass} transition-all`} style={{ width: `${cat.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* GOALS TAB */
        <div className="flex flex-col gap-space-xl">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-gutter">
            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Active Goals</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {state.goals.length} Objectives
                </div>
                <span className="text-body-sm text-primary font-medium mt-1 inline-block">
                  {goalStats.nearingCompletion} nearing completion
                </span>
              </div>
              <div className="w-12 h-12 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-2xl">flag</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Completed Goals</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {goalStats.completedGoals} {goalStats.completedGoals === 1 ? 'Goal' : 'Goals'}
                </div>
                <span className="text-body-sm text-secondary font-medium mt-1 inline-block">
                  {state.goals.length > 0
                    ? `${Math.round((goalStats.completedGoals / state.goals.length) * 100)}% achieved`
                    : 'No goals yet'}
                </span>
              </div>
              <div className="w-12 h-12 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center">
                <span className="material-symbols-outlined material-symbols-filled text-2xl">military_tech</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex items-center justify-between">
              <div>
                <span className="text-label-md text-outline">Linked Habits / Tasks</span>
                <div className="text-headline-lg font-headline-lg text-on-surface mt-space-xs">
                  {state.habits.length + state.tasks.length} Connected
                </div>
                <span className="text-body-sm text-outline mt-1 inline-block">Active execution pipeline</span>
              </div>
              <div className="w-12 h-12 rounded-xl bg-tertiary-fixed text-tertiary flex items-center justify-center">
                <span className="material-symbols-outlined text-2xl">hub</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-space-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-headline-md font-headline-md text-on-surface">Active Strategic Goals</h2>
                <p className="text-xs text-outline">Open any goal card to check off milestones and advance completion %</p>
              </div>
              <div className="flex gap-2">
                {(['All', 'Professional', 'Personal'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setGoalFilter(tab)}
                    className={`px-3 py-1.5 rounded-lg text-label-sm font-medium transition-colors cursor-pointer ${
                      goalFilter === tab
                        ? 'bg-surface-container text-on-surface font-semibold'
                        : 'hover:bg-surface-container text-outline'
                    }`}
                  >
                    {tab === 'All' ? 'All Categories' : tab}
                  </button>
                ))}
              </div>
            </div>

            {filteredGoals.length === 0 ? (
              <div className="bg-surface-container-lowest p-10 rounded-xl text-center shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)]">
                <p className="text-sm text-on-surface-variant mb-3">
                  No goals found in the {goalFilter} category.
                </p>
                <div className="flex items-center justify-center gap-3">
                  {goalFilter !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setGoalFilter('All')}
                      className="px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-semibold cursor-pointer"
                    >
                      Show All Categories
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                  >
                    + New Goal
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-gutter">
                {filteredGoals.map((goal) => {
                  const doneCount = goal.milestones.filter((m) => m.completed).length;
                  const totalCount = Math.max(1, goal.milestones.length);
                  const pct = Math.round((doneCount / totalCount) * 100);
                  const barBg =
                    goal.accent === 'primary'
                      ? 'bg-primary'
                      : goal.accent === 'secondary'
                      ? 'bg-secondary'
                      : 'bg-tertiary';
                  const textColor =
                    goal.accent === 'primary'
                      ? 'text-primary'
                      : goal.accent === 'secondary'
                      ? 'text-secondary'
                      : 'text-tertiary';

                  return (
                    <div
                      key={goal.id}
                      className="bg-surface-container-lowest p-space-lg rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col justify-between gap-space-lg relative overflow-hidden"
                    >
                      <div className={`absolute top-0 left-0 w-full h-1 ${barBg}`} />
                      <div className="flex flex-col gap-space-sm">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={`font-semibold ${textColor}`}>{goal.category}</span>
                          <span className="text-outline flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">calendar_month</span>
                            Due {goal.dueDate}
                          </span>
                        </div>
                        <h3 className="text-headline-md font-headline-md text-on-surface mt-1">{goal.title}</h3>
                        <p className="text-body-md text-outline">{goal.description}</p>
                      </div>

                      <div className="flex flex-col gap-space-md">
                        <div>
                          <div className="flex justify-between text-body-sm mb-1">
                            <span className="text-on-surface font-medium">Progress</span>
                            <span className={`${textColor} font-headline-sm font-financial-tabular`}>{pct}%</span>
                          </div>
                          <div className="w-full h-2.5 bg-surface-container rounded-full overflow-hidden">
                            <div className={`h-full ${barBg} transition-all`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-surface-container pt-space-md">
                          <div className="flex items-center gap-1 text-outline text-body-sm">
                            <span className="material-symbols-outlined text-base">task_alt</span>
                            <span>
                              {doneCount}/{goal.milestones.length} Milestones
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedGoal(goal)}
                            className={`${textColor} font-headline-sm text-body-md hover:underline flex items-center gap-1 cursor-pointer`}
                          >
                            View details <span className="material-symbols-outlined text-sm">arrow_forward</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Goal Details & Milestone Modal */}
      {liveSelectedGoal && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-label-sm uppercase tracking-wider text-primary font-semibold">
                  {liveSelectedGoal.category} · Due {liveSelectedGoal.dueDate}
                </span>
                <h3 className="font-headline-lg text-headline-lg text-on-surface mt-1">
                  {liveSelectedGoal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGoal(null)}
                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <p className="text-body-md text-on-surface-variant">{liveSelectedGoal.description}</p>

            <div className="flex flex-col gap-2">
              <h4 className="text-label-md uppercase tracking-wider text-outline font-semibold">
                Strategic Milestones
              </h4>
              {liveSelectedGoal.milestones.map((ms) => (
                <button
                  key={ms.id}
                  type="button"
                  onClick={() => toggleGoalMilestone(liveSelectedGoal.id, ms.id)}
                  className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors text-left"
                >
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center ${
                      ms.completed ? 'bg-primary text-on-primary' : 'border-2 border-outline'
                    }`}
                  >
                    {ms.completed && <span className="material-symbols-outlined text-sm">check</span>}
                  </span>
                  <span className={`text-body-md ${ms.completed ? 'line-through text-outline' : 'text-on-surface'}`}>
                    {ms.title}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-surface-container">
              <button
                type="button"
                onClick={async () => {
                  const res = await deleteGoal(liveSelectedGoal.id);
                  if (!res.error) setSelectedGoal(null);
                }}
                className="px-4 py-2 rounded-xl text-error hover:bg-error-container/20 font-medium text-body-md flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-base">delete</span>
                <span>Delete Goal</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedGoal(null)}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary font-semibold text-body-md"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Habit / Goal Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSubmit}
            className="bg-surface-container-lowest w-full max-w-lg p-space-xl rounded-2xl shadow-2xl flex flex-col gap-space-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-headline-lg font-headline-lg text-on-surface">
                {activeTab === 'habits' ? 'Create New Habit' : 'Create New Strategic Goal'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {formError && (
              <div className="px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                <span className="material-symbols-outlined text-base">error</span>
                <span>{formError}</span>
              </div>
            )}

            <div className="flex flex-col gap-space-md">
              <div className="flex flex-col gap-1">
                <label className="text-label-md text-on-surface-variant">Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="bg-surface-container-low px-space-md py-space-sm rounded-xl border-none outline-none text-body-md text-on-surface"
                  placeholder={
                    activeTab === 'habits'
                      ? 'e.g. Morning 5km Run, Journaling...'
                      : 'e.g. Ship LifeOS V3 Beta...'
                  }
                  type="text"
                />
              </div>

              <div className="grid grid-cols-2 gap-space-md">
                <div className="flex flex-col gap-1">
                  <label className="text-label-md text-on-surface-variant">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="bg-surface-container-low px-space-md py-space-sm rounded-xl border-none outline-none text-body-md text-on-surface"
                  >
                    <option value="Professional">Professional</option>
                    <option value="Health & Fitness">Health &amp; Fitness</option>
                    <option value="Mindfulness">Mindfulness</option>
                    <option value="Personal Growth">Personal Growth</option>
                  </select>
                </div>

                {activeTab === 'habits' ? (
                  <div className="flex flex-col gap-1">
                    <label className="text-label-md text-on-surface-variant">Frequency</label>
                    <select
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as 'Daily' | 'Weekdays' | 'Weekly')}
                      className="bg-surface-container-low px-space-md py-space-sm rounded-xl border-none outline-none text-body-md text-on-surface"
                    >
                      <option value="Daily">Daily</option>
                      <option value="Weekdays">Weekdays</option>
                      <option value="Weekly">Weekly</option>
                    </select>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    <label className="text-label-md text-on-surface-variant">Target Date</label>
                    <input
                      value={goalDueDate}
                      onChange={(e) => setGoalDueDate(e.target.value)}
                      className="bg-surface-container-low px-space-md py-space-sm rounded-xl border-none outline-none text-body-md text-on-surface"
                      type="text"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-label-md text-on-surface-variant">
                  {activeTab === 'habits' ? 'Target Metric' : 'Description & Objective'}
                </label>
                <textarea
                  value={targetOrDesc}
                  onChange={(e) => setTargetOrDesc(e.target.value)}
                  className="bg-surface-container-low px-space-md py-space-sm rounded-xl border-none outline-none text-body-md text-on-surface"
                  placeholder={
                    activeTab === 'habits'
                      ? 'e.g. 20 mins, 30 pages...'
                      : 'Add objective summary and target outcome...'
                  }
                  rows={3}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-space-md pt-space-md border-t border-surface-container">
              <button
                type="button"
                disabled={saving}
                onClick={() => setCreateOpen(false)}
                className="px-space-lg py-space-sm rounded-xl text-on-surface-variant hover:bg-surface-container font-headline-sm text-headline-sm transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-space-lg py-space-sm rounded-xl bg-primary text-on-primary font-headline-sm text-headline-sm transition-all shadow-sm disabled:opacity-60 flex items-center gap-2"
              >
                {saving && (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                <span>{saving ? 'Saving...' : 'Save & Create'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
