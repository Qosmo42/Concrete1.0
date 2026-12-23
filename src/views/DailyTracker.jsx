import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Flame,
  Plus,
  Play,
  Pause,
  RotateCcw,
  Target,
  ArrowRight,
  X,
  CheckCircle2,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  Tooltip,
  Cell,
} from 'recharts';
import { useApp } from '../context/AppContext';
import AttendanceGuard from '../components/AttendanceGuard';

const TIMER_PRESETS = [
  { id: '25m', label: '25m', seconds: 25 * 60 },
  { id: '45m', label: '45m', seconds: 45 * 60 },
  { id: '5m', label: '5m Break', seconds: 5 * 60 },
];

const BASE_WEEKLY_HISTORY = [
  { day: 'M', pct: 80, isToday: false },
  { day: 'T', pct: 60, isToday: false },
  { day: 'W', pct: 100, isToday: false },
  { day: 'T', pct: 80, isToday: false },
  { day: 'F', pct: 60, isToday: false },
  { day: 'S', pct: 85, isToday: false },
];

function getCleanTitle(block) {
  const prefix = `${block.subjectCode} `;
  return block.title.startsWith(prefix) ? block.title.slice(prefix.length) : block.title;
}

function formatMMSS(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function DailyTracker() {
  const {
    profile,
    theme,
    subjects,
    todayBlocks,
    toggleBlock,
    addTodayBlock,
    regenerateTodayBlocks,
    openStudyTopic,
  } = useApp();

  const isDark = theme === 'dark';
  const accentHex = isDark ? '#D97757' : '#C2410C';
  const mutedBarHex = isDark ? '#32302C' : '#E5E2D9';
  const tickHex = isDark ? '#7A766E' : '#85827A';

  const [showAddForm, setShowAddForm] = useState(false);
  const [newSubject, setNewSubject] = useState(subjects[0]?.code || 'PH-101');
  const [newTitle, setNewTitle] = useState('');

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.code === newSubject)) {
      setNewSubject(subjects[0].code);
    }
  }, [subjects, newSubject]);
  const [newTime, setNewTime] = useState('8:45–9:45 PM');

  const [optimizing, setOptimizing] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);

  const [activePreset, setActivePreset] = useState('25m');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusedTaskId, setFocusedTaskId] = useState(null);

  const completedCount = todayBlocks.filter((b) => b.completed).length;
  const totalCount = todayBlocks.length;
  const completionPct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const completedMinutes = todayBlocks
    .filter((b) => b.completed)
    .reduce((sum, b) => sum + (b.durationMins || 60), 0);

  const activeBlock =
    todayBlocks.find((b) => !b.completed && b.status === 'active') ||
    todayBlocks.find((b) => !b.completed && b.type === 'Active Now') ||
    todayBlocks.find((b) => !b.completed) ||
    null;

  const focusedBlock =
    todayBlocks.find((b) => b.id === focusedTaskId) || activeBlock || todayBlocks[0] || null;

  const weeklyData = useMemo(
    () => [...BASE_WEEKLY_HISTORY, { day: 'S', pct: completionPct, isToday: true }],
    [completionPct]
  );

  useEffect(() => {
    if (!timerRunning) return undefined;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showToast(msg, durationMs = 2800) {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), durationMs);
  }

  function handleAddSubmit(e) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addTodayBlock({
      subjectCode: newSubject,
      title: newTitle.trim(),
      timeRange: newTime.trim() || '8:45–9:45 PM',
      durationMins: 60,
      type: 'Study Session',
    });
    setNewTitle('');
    setShowAddForm(false);
    showToast(`Added "${newTitle.trim()}" to today's schedule.`);
  }

  async function handleRegenerate() {
    if (optimizing) return;
    setOptimizing(true);
    try {
      const result = await regenerateTodayBlocks();
      const rationale =
        result?.rationale || 'Schedule re-prioritized by lowest subject readiness.';
      const prefix = result?.source === 'live' ? 'Live Gemini AI: ' : '';
      showToast(`${prefix}${rationale}`, 5000);
    } finally {
      setOptimizing(false);
    }
  }

  function handleFocusBlock(block) {
    setFocusedTaskId(block.id);
    const presetObj = TIMER_PRESETS.find((p) => p.id === activePreset) || TIMER_PRESETS[0];
    setSecondsLeft(presetObj.seconds);
    setTimerRunning(true);
  }

  function handleSelectPreset(preset) {
    setActivePreset(preset.id);
    setTimerRunning(false);
    setSecondsLeft(preset.seconds);
  }

  function handleResetTimer() {
    const presetObj = TIMER_PRESETS.find((p) => p.id === activePreset) || TIMER_PRESETS[0];
    setTimerRunning(false);
    setSecondsLeft(presetObj.seconds);
  }

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (completionPct / 100) * circumference;

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
        new Date()
      );
    } catch {
      return 'Dec 20';
    }
  }, []);

  return (
    <div className="space-y-6 pb-4">
      {/* Top Header Row */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[32px]">
              Daily Timetable &amp; Work Tracker
            </h1>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
              <Calendar className="h-3 w-3 text-[var(--accent)]" />
              Today • {formattedDate}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--success)]">
              <Target className="h-3 w-3" />
              {profile.dailyHours} hrs/day goal
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
          >
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAddForm ? 'Close' : 'Add Block'}
          </button>

          <button
            type="button"
            onClick={handleRegenerate}
            disabled={optimizing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-70"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${optimizing ? 'animate-spin' : ''}`} />
            {optimizing ? 'Optimizing...' : 'Regenerate AI Schedule'}
          </button>
        </div>
      </div>

      {/* Confirmation Toast */}
      {toastMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2.5 text-[12.5px] font-medium text-[var(--success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Inline Add Block Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-4 sm:grid-cols-12"
        >
          <select
            value={newSubject}
            onChange={(e) => setNewSubject(e.target.value)}
            aria-label="Select subject"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-[12.5px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:col-span-3"
          >
            {subjects.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Topic title (e.g., Stokes Theorem Numericals)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)] sm:col-span-4"
            required
          />

          <input
            type="text"
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
            placeholder="e.g., 8:45–9:45 PM"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 font-mono text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)] sm:col-span-3"
          />

          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] sm:col-span-2"
          >
            Add
          </button>
        </form>
      )}

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column (8 cols): Today's Study Blocks Timeline */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6 lg:col-span-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
                Today&apos;s Study Blocks
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                <span className="font-mono">{totalCount}</span> time-blocked sessions •{' '}
                <span className="font-mono">{completedCount}</span> completed
              </p>
            </div>
            {optimizing && (
              <span className="rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)]">
                Re-balancing weak topics...
              </span>
            )}
          </div>

          <div
            className={`relative space-y-3 transition-opacity duration-200 ${
              optimizing ? 'opacity-50' : 'opacity-100'
            }`}
          >
            {todayBlocks.length > 1 && (
              <div
                aria-hidden="true"
                className="absolute bottom-6 left-[17px] top-6 w-px bg-[var(--border-subtle)]"
              />
            )}

            {todayBlocks.map((block) => {
              const isActive = activeBlock?.id === block.id;
              const cleanTitle = getCleanTitle(block);

              return (
                <div key={block.id} className="group relative flex items-stretch gap-3.5">
                  {/* Timeline Node / Checkbox */}
                  <div className="relative z-10 flex shrink-0 items-start pt-4">
                    <button
                      type="button"
                      onClick={() => toggleBlock(block.id)}
                      aria-label={`Mark ${cleanTitle} as ${
                        block.completed ? 'incomplete' : 'complete'
                      }`}
                      className={`flex h-[35px] w-[35px] items-center justify-center rounded-xl border transition-colors ${
                        block.completed
                          ? 'border-[var(--success)] bg-[var(--success)] text-white dark:text-[#151413]'
                          : isActive
                          ? 'border-[var(--accent)] bg-[var(--bg-card)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      {block.completed ? (
                        <Check className="h-4 w-4 stroke-[3]" />
                      ) : isActive ? (
                        <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
                      )}
                    </button>
                  </div>

                  {/* Block Card */}
                  <div
                    className={`flex-1 rounded-xl border p-4 transition-colors ${
                      isActive
                        ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]'
                        : block.completed
                        ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/75 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                          <span className="inline-flex items-center gap-1 font-mono text-[var(--text-muted)]">
                            <Clock className="h-3 w-3" />
                            {block.timeRange}
                          </span>
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-px font-mono text-[10.5px] font-medium text-[var(--text-primary)]">
                            {block.subjectCode}
                          </span>
                          {block.impact && (
                            <span className="rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--warning)]">
                              {block.impact}
                            </span>
                          )}
                        </div>

                        <h3
                          className={`mt-1.5 font-serif text-[17px] font-medium leading-snug ${
                            block.completed
                              ? 'text-[var(--text-muted)] line-through'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {cleanTitle}
                        </h3>
                      </div>

                      {block.completed ? (
                        <span className="shrink-0 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--success)]">
                          ✓ Done
                        </span>
                      ) : isActive ? (
                        <span className="shrink-0 rounded-full border border-[var(--accent)]/35 bg-[var(--bg-card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                          ● Active Now
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                          ○ Upcoming
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[var(--text-muted)]">
                        {block.type} • <span className="font-mono">{block.durationMins || 60}m</span>
                      </span>

                      {isActive ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleFocusBlock(block)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--accent)]"
                          >
                            <Play className="h-3 w-3" />
                            Focus
                          </button>
                          <button
                            type="button"
                            onClick={() => openStudyTopic(block.subjectCode, cleanTitle)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                          >
                            Open in AI Room →
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openStudyTopic(block.subjectCode, cleanTitle)}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] opacity-75 transition-opacity hover:opacity-100"
                        >
                          Study
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Column (4 cols) */}
        <div className="space-y-5 lg:col-span-4">
          {/* 1. Today's Work Done Ring (Clean Terracotta Stroke) */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 text-center">
            <h2 className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
              Today&apos;s Work Done
            </h2>

            <div className="relative mx-auto my-4 flex h-[148px] w-[148px] items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="9"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  style={{ transition: 'stroke-dashoffset 500ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-serif text-[32px] font-semibold leading-none text-[var(--text-primary)]">
                  {completionPct}%
                </span>
                <span className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                  {completedCount}/{totalCount} Blocks
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-1 text-[11.5px] font-medium text-[var(--warning)]">
                <Flame className="h-3.5 w-3.5" />
                {profile.streakDays} Day Streak
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)]">
                {completedMinutes}m done
              </span>
            </div>
          </section>

          {/* 2. Live Working Focus Session Timer */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
                Focus Session Timer
              </h2>
              <span
                className={`h-2 w-2 rounded-full ${
                  timerRunning ? 'bg-[var(--success)]' : 'bg-[var(--border-strong)]'
                }`}
              />
            </div>

            <p className="mt-1 truncate text-[12px] text-[var(--text-secondary)]">
              {focusedBlock ? getCleanTitle(focusedBlock) : 'Select a study block'}
            </p>

            <div className="my-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-4 text-center">
              <span className="font-mono text-[38px] font-medium tracking-tight tabular-nums text-[var(--text-primary)]">
                {formatMMSS(secondsLeft)}
              </span>
              {secondsLeft === 0 && (
                <p className="mt-1 text-[11.5px] font-medium text-[var(--success)]">
                  Session complete! Take a short break.
                </p>
              )}
            </div>

            <div className="mb-3 grid grid-cols-3 gap-1.5">
              {TIMER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`rounded-lg border py-1.5 font-mono text-[11.5px] font-medium transition-colors ${
                    activePreset === preset.id
                      ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (secondsLeft === 0) {
                    handleResetTimer();
                    setTimerRunning(true);
                  } else {
                    setTimerRunning((r) => !r);
                  }
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
              >
                {timerRunning ? (
                  <>
                    <Pause className="h-4 w-4" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Start
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleResetTimer}
                title="Reset timer"
                aria-label="Reset timer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </section>

          {/* 3. Weekly Consistency BarChart */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
                Weekly Consistency
              </h2>
              <span className="font-mono text-[11px] font-medium text-[var(--accent)]">
                Today: {completionPct}%
              </span>
            </div>

            <div className="h-[136px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyData} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: tickHex, fontSize: 11.5, fontWeight: 500 }}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(25,25,24,0.03)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0].payload;
                      return (
                        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-primary)] shadow-sm">
                          <span className="font-mono font-medium">{item.pct}%</span>{' '}
                          <span className="text-[var(--text-muted)]">
                            {item.isToday ? 'Today (Live)' : 'Completed'}
                          </span>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="pct" radius={[6, 6, 3, 3]} maxBarSize={24}>
                    {weeklyData.map((entry, idx) => (
                      <Cell
                        key={`cell-${idx}`}
                        fill={entry.isToday ? accentHex : mutedBarHex}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      </div>

      {/* 75% PEC Attendance Guard */}
      <AttendanceGuard />
    </div>
  );
}
