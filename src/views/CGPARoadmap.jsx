import { useMemo, useState } from 'react';
import {
  Minus,
  Plus,
  Check,
  ArrowRight,
  Target,
  TrendingUp,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  useApp,
  computeSubjectGradePoint,
  computeCreditWeightedSgpa,
  computeSubjectMaxUpside,
} from '../context/AppContext';
import MarksToGradeCalculator from '../components/MarksToGradeCalculator';

const SUBJECT_FOCUS_TOPICS = {
  'PH-101': {
    title: "Maxwell's Equations PYQs",
    studyTopic: "Maxwell's Equations",
    subtitle: 'High-yield 8–10 mark derivations',
  },
  'ES-2305': {
    title: 'Nodal & Thevenin Quiz',
    studyTopic: "Thevenin's & Norton's Theorems",
    subtitle: 'High-yield DC theorem drill',
  },
  'CS-101': {
    title: 'Python, Recursion & Sorting Mock',
    studyTopic: 'Python Recursion, Sorting & NumPy',
    subtitle: 'Full timed coding & dry-run set',
  },
  'MA-101': {
    title: 'Eigenvalues & Integrals Drill',
    studyTopic: 'Eigenvalues & Multiple Integrals',
    subtitle: 'Core End-Sem problem set',
  },
};

function buildSimulatorScenarios(subjects) {
  if (!subjects || subjects.length === 0) return [];
  const sorted = [...subjects].sort((a, b) => a.readiness - b.readiness);
  const templates = [
    { suffix: 'High-Yield PYQs', boosts: { readiness: 8, pyqCoveragePct: 20 } },
    { suffix: 'Concept Quiz', boosts: { readiness: 8, quizScorePct: 18 } },
    { suffix: 'Full Mock', boosts: { readiness: 10, quizScorePct: 12, pyqCoveragePct: 20 } },
  ];
  return sorted.slice(0, 3).map((sub, idx) => ({
    id: `sim-${sub.code}-${idx}`,
    subjectCode: sub.code,
    title: `${sub.code} ${templates[idx].suffix}`,
    boosts: templates[idx].boosts,
  }));
}

function applyScenarioBoosts(subjects, activeIds, scenarios) {
  const activeScenarios = scenarios.filter((s) => activeIds.includes(s.id));
  if (activeScenarios.length === 0) return subjects;
  return subjects.map((sub) => {
    const matches = activeScenarios.filter((sc) => sc.subjectCode === sub.code);
    if (matches.length === 0) return sub;
    let readiness = sub.readiness;
    let quizScorePct = sub.quizScorePct ?? sub.readiness;
    let pyqCoveragePct = sub.pyqCoveragePct ?? Math.max(0, sub.readiness - 10);
    for (const sc of matches) {
      readiness = Math.min(100, readiness + (sc.boosts.readiness || 0));
      quizScorePct = Math.min(100, quizScorePct + (sc.boosts.quizScorePct || 0));
      pyqCoveragePct = Math.min(100, pyqCoveragePct + (sc.boosts.pyqCoveragePct || 0));
    }
    return { ...sub, readiness, quizScorePct, pyqCoveragePct };
  });
}

function CustomTooltip({ active, payload, targetCgpa }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  const val = row.simulated ?? row.projected ?? row.actual;
  if (val == null) return null;
  const gap = targetCgpa - val;
  const isActual = row.actual != null && row.week !== 'W6';

  return (
    <div className="min-w-[196px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-[var(--text-primary)] shadow-[0_12px_28px_-8px_rgba(25,25,24,0.16)]">
      <div className="flex items-center justify-between gap-3 font-mono text-[10.5px]">
        <span className="font-medium uppercase text-[var(--accent)]">{row.week}</span>
        <span className="text-[var(--text-muted)]">{row.label}</span>
      </div>
      <p className="mt-1 text-[12.5px] font-medium text-[var(--text-primary)]">
        {row.milestone}
      </p>
      <div className="mt-2 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-2">
        <span className="text-[11px] text-[var(--text-secondary)]">
          {isActual ? 'Actual CGPA' : row.hasSim ? 'Boosted Forecast' : 'Projected CGPA'}
        </span>
        <span className="font-serif text-[17px] font-semibold text-[var(--text-primary)]">
          {Number(val).toFixed(2)}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px]">
        <span className="text-[var(--text-muted)]">Gap to Target ({targetCgpa.toFixed(1)})</span>
        <span
          className={`font-mono font-medium ${
            gap <= 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
          }`}
        >
          {gap <= 0 ? 'On Target ✓' : `−${gap.toFixed(2)}`}
        </span>
      </div>
    </div>
  );
}

export default function CGPARoadmap() {
  const {
    profile,
    theme,
    subjects,
    cgpaHistory,
    cgpaBoostLog,
    boostCgpa,
    updateProfile,
    openStudyTopic,
  } = useApp();

  const [activeSims, setActiveSims] = useState([]);
  const [localStep2Done, setLocalStep2Done] = useState(false);

  const isDark = theme === 'dark';
  const accentHex = isDark ? '#D97757' : '#C2410C';
  const successHex = isDark ? '#4ADE80' : '#15803D';
  const targetHex = isDark ? '#E5A93C' : '#B45309';
  const gridHex = isDark ? '#32302C' : '#E5E2D9';
  const tickHex = isDark ? '#7A766E' : '#85827A';
  const cardBgHex = isDark ? '#232220' : '#FFFFFF';

  const sortedByWeakness = useMemo(
    () => [...subjects].sort((a, b) => a.readiness - b.readiness),
    [subjects]
  );

  const step1Sub = sortedByWeakness[sortedByWeakness.length - 1] || subjects[0] || { code: 'PH-101', name: 'Core Subject' };
  const step2Sub = sortedByWeakness[0] || subjects[0] || { code: 'PH-101', name: 'Core Subject' };
  const step3Sub = sortedByWeakness[1] || step2Sub;
  const step4Sub = sortedByWeakness[2] || step3Sub;

  const step2Meta = SUBJECT_FOCUS_TOPICS[step2Sub.code] || {
    title: `${step2Sub.name} High-Yield PYQs`,
    studyTopic: `${step2Sub.name} High-Yield PYQs`,
    subtitle: 'Priority exam derivations & numericals',
  };
  const step3Meta = SUBJECT_FOCUS_TOPICS[step3Sub.code] || {
    title: `${step3Sub.name} Concept Quiz`,
    studyTopic: `${step3Sub.name} Core Concepts & Quiz`,
    subtitle: 'Targeted problem-solving drill',
  };
  const step4Meta = SUBJECT_FOCUS_TOPICS[step4Sub.code] || {
    title: `${step4Sub.name} Timed Mock`,
    studyTopic: `${step4Sub.name} Full End-Sem Mock`,
    subtitle: 'Full timed exam simulation',
  };

  const step2LogLabel = `${step2Sub.code} ${step2Meta.title} Completed`;

  const step2AlreadyLogged = cgpaBoostLog.some(
    (entry) => entry.label === step2LogLabel || entry.label === 'PH-101 Maxwell PYQs Completed'
  );
  const step2Done = localStep2Done || step2AlreadyLogged;

  const totalCredits = useMemo(
    () => subjects.reduce((sum, s) => sum + Number(s.credits || 4), 0),
    [subjects]
  );

  const liveSgpa = useMemo(() => computeCreditWeightedSgpa(subjects), [subjects]);

  const simulatorScenarios = useMemo(() => buildSimulatorScenarios(subjects), [subjects]);

  const simulatorChips = useMemo(() => {
    return simulatorScenarios.map((sc) => {
      const simulatedList = applyScenarioBoosts(subjects, [sc.id], simulatorScenarios);
      const projectedSgpa = computeCreditWeightedSgpa(simulatedList);
      const delta = Math.max(0, Number((projectedSgpa - liveSgpa).toFixed(2)));
      return { ...sc, delta, label: `+${delta.toFixed(2)} ${sc.title}` };
    });
  }, [subjects, liveSgpa, simulatorScenarios]);

  const simDelta = useMemo(() => {
    if (activeSims.length === 0) return 0;
    const simulatedList = applyScenarioBoosts(subjects, activeSims, simulatorScenarios);
    const projectedSgpa = computeCreditWeightedSgpa(simulatedList);
    return Math.max(0, Number((projectedSgpa - liveSgpa).toFixed(2)));
  }, [activeSims, subjects, liveSgpa, simulatorScenarios]);

  const chartData = useMemo(() => {
    const futureWeeks = cgpaHistory.filter((pt) => pt.actual == null);
    const totalFuture = Math.max(1, futureWeeks.length);
    let futureIdx = 0;

    return cgpaHistory.map((pt) => {
      if (pt.actual != null && pt.projected == null) {
        return { ...pt, simulated: null, hasSim: false };
      }
      if (pt.week === 'W6') {
        return {
          ...pt,
          projected: pt.projected ?? pt.actual,
          simulated: simDelta > 0 ? pt.actual : null,
          hasSim: false,
        };
      }
      futureIdx += 1;
      const ramp = futureIdx / totalFuture;
      const boostedVal =
        simDelta > 0
          ? Number(
              Math.min(10, (pt.projected ?? profile.currentCgpa) + simDelta * ramp).toFixed(2)
            )
          : null;
      return {
        ...pt,
        simulated: boostedVal,
        hasSim: simDelta > 0,
      };
    });
  }, [cgpaHistory, simDelta, profile.currentCgpa]);

  const yDomain = useMemo(() => {
    const vals = chartData.flatMap((d) =>
      [d.actual, d.projected, d.simulated, profile.targetCgpa].filter((v) => v != null)
    );
    const minVal = Math.max(5.0, Math.floor((Math.min(...vals) - 0.3) * 2) / 2);
    const maxVal = Math.min(10.0, Math.ceil((Math.max(...vals) + 0.25) * 2) / 2);
    return [minVal, Math.max(minVal + 1, maxVal)];
  }, [chartData, profile.targetCgpa]);

  const weakestSubject = useMemo(() => {
    if (!subjects.length) return null;
    return [...subjects].sort((a, b) => a.readiness - b.readiness)[0];
  }, [subjects]);

  const finalProjectedVal = useMemo(() => {
    const last = chartData[chartData.length - 1];
    return last?.simulated ?? last?.projected ?? profile.targetCgpa;
  }, [chartData, profile.targetCgpa]);

  function adjustTarget(delta) {
    const next = Number(
      Math.min(10.0, Math.max(6.5, profile.targetCgpa + delta)).toFixed(1)
    );
    if (next !== profile.targetCgpa) {
      updateProfile({ targetCgpa: next });
    }
  }

  function toggleSimChip(id) {
    setActiveSims((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleCompleteStep2() {
    if (step2Done) return;
    setLocalStep2Done(true);
    boostCgpa(0.25, step2LogLabel, step2Sub.code);
  }

  return (
    <div className="space-y-6 pb-4">
      {/* 1. Top Header Row */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div>
          <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            CGPA Roadmap &amp; Live Predictor
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Credit-weighted prediction powered by syllabus readiness, quiz accuracy, and PYQ
            coverage.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span
              title="Mastery M = 45% Syllabus Readiness + 30% Quiz Accuracy + 25% PYQ Coverage; Grade Point G = 4.0 + (M/100) × 6.0"
              className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--text-primary)]"
            >
              SGPA = Σ(Cᵢ × Gᵢ) / ΣCᵢ • {totalCredits} Credits
            </span>
            <span className="text-[11.5px] text-[var(--text-muted)]">
              45% Syllabus Readiness + 30% Quiz Accuracy + 25% PYQ Coverage
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Interactive Target CGPA Stepper Pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2 py-1">
            <button
              type="button"
              onClick={() => adjustTarget(-0.1)}
              disabled={profile.targetCgpa <= 6.5}
              aria-label="Decrease Target CGPA"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--warning)]/30 bg-[var(--bg-card)] text-[var(--warning)] transition-colors hover:bg-[var(--warning)]/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="inline-flex items-center gap-1 px-1 text-[12px] font-medium text-[var(--warning)]">
              <Target className="h-3.5 w-3.5" />
              Target: <span className="font-mono font-semibold">{profile.targetCgpa.toFixed(1)}</span>{' '}
              CGPA
            </span>
            <button
              type="button"
              onClick={() => adjustTarget(0.1)}
              disabled={profile.targetCgpa >= 10.0}
              aria-label="Increase Target CGPA"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--warning)]/30 bg-[var(--bg-card)] text-[var(--warning)] transition-colors hover:bg-[var(--warning)]/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent)]">
            <TrendingUp className="h-3.5 w-3.5" />
            If Exam Today:{' '}
            <strong className="font-mono">{profile.currentCgpa.toFixed(1)}</strong> CGPA
          </span>
        </div>
      </div>

      {/* 2. Upper Hero Card — Interactive Recharts Growth Chart */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
                CGPA Projection &amp; Milestone Growth
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--success)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                Live Path Tracking
              </span>
            </div>
            {simDelta > 0 && (
              <p className="mt-1 text-[12.5px] text-[var(--success)]">
                What-If active: +{simDelta.toFixed(2)} simulated boost →{' '}
                <strong className="font-mono">{finalProjectedVal.toFixed(2)} CGPA</strong> by{' '}
                {profile.examType}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11.5px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-[var(--accent)]" />
              Actual Growth
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-[var(--accent)]" />
              Projected Path
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-[var(--warning)]" />
              Target Line
            </span>
            {simDelta > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[var(--success)]">
                <span className="h-0 w-4 border-t-2 border-dashed border-[var(--success)]" />
                What-If Boost
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 h-[280px] w-full sm:h-[310px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 18, right: 20, left: -12, bottom: 4 }}>
              <defs>
                <linearGradient id="cgpaActualAreaEd" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={accentHex} stopOpacity={isDark ? 0.28 : 0.16} />
                  <stop offset="100%" stopColor={accentHex} stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="cgpaSimAreaEd" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={successHex} stopOpacity={isDark ? 0.2 : 0.12} />
                  <stop offset="100%" stopColor={successHex} stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid stroke={gridHex} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                axisLine={{ stroke: gridHex }}
                tickLine={false}
                tick={{ fill: tickHex, fontSize: 11.5 }}
                dy={8}
              />
              <YAxis
                domain={yDomain}
                axisLine={false}
                tickLine={false}
                tick={{ fill: tickHex, fontSize: 11.5 }}
                tickFormatter={(v) => v.toFixed(1)}
              />
              <Tooltip
                cursor={{ stroke: gridHex, strokeDasharray: '4 4' }}
                content={<CustomTooltip targetCgpa={profile.targetCgpa} />}
              />

              <ReferenceLine
                y={profile.targetCgpa}
                stroke={targetHex}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                label={{
                  value: `Target: ${profile.targetCgpa.toFixed(1)}`,
                  position: 'insideTopRight',
                  fill: targetHex,
                  fontSize: 11,
                  fontWeight: 600,
                }}
              />

              <Area
                type="monotone"
                dataKey="actual"
                stroke={accentHex}
                strokeWidth={2.5}
                fill="url(#cgpaActualAreaEd)"
                connectNulls={false}
                dot={{ r: 4, fill: accentHex, stroke: cardBgHex, strokeWidth: 2 }}
                activeDot={{ r: 6, fill: accentHex, stroke: cardBgHex, strokeWidth: 2 }}
              />

              <Line
                type="monotone"
                dataKey="projected"
                stroke={accentHex}
                strokeWidth={2}
                strokeDasharray="5 5"
                strokeOpacity={0.75}
                connectNulls={false}
                dot={{ r: 3.5, fill: cardBgHex, stroke: accentHex, strokeWidth: 2 }}
                activeDot={{ r: 5.5, fill: accentHex, stroke: cardBgHex, strokeWidth: 1.5 }}
              />

              {simDelta > 0 && (
                <Area
                  type="monotone"
                  dataKey="simulated"
                  stroke={successHex}
                  strokeWidth={2.25}
                  strokeDasharray="5 4"
                  fill="url(#cgpaSimAreaEd)"
                  connectNulls={false}
                  dot={{ r: 4, fill: successHex, stroke: cardBgHex, strokeWidth: 1.5 }}
                  activeDot={{ r: 6, fill: successHex, stroke: cardBgHex, strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Interactive What-If Boost Simulator Strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
              What-If Boost Simulator:
            </span>
            {simulatorChips.map((chip) => {
              const active = activeSims.includes(chip.id);
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => toggleSimChip(chip.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[var(--success)]/45 bg-[var(--success)]/12 text-[var(--success)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && <Check className="h-3 w-3 stroke-[3]" />}
                  {chip.label}
                </button>
              );
            })}
          </div>

          {activeSims.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveSims([])}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </section>

      {/* 3. Lower 2-Column Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Step-by-Step Boost Path */}
        <section className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6 lg:col-span-6">
          <div className="mb-5 flex items-center justify-between gap-2">
            <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
              Your Step-by-Step Boost Path
            </h2>
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {step2Done ? '2 / 4' : '1 / 4'} done
            </span>
          </div>

          <div className="relative space-y-4">
            <div
              aria-hidden="true"
              className="absolute bottom-4 left-[13px] top-4 w-px bg-[var(--border-subtle)]"
            />

            {/* Step 1 — Completed */}
            <div className="relative flex items-start gap-3.5">
              <span className="relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--success)] text-white dark:text-[#151413]">
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </span>
              <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-medium text-[var(--text-secondary)]">
                    <span className="font-mono text-[12px]">{step1Sub.code}</span> Unit 1 Fundamentals
                  </h3>
                  <span className="rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--success)]">
                    +0.30 CGPA Earned
                  </span>
                </div>
                <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                  Completed baseline notes &amp; concept check.
                </p>
              </div>
            </div>

            {/* Step 2 — Active Current */}
            <div className="relative flex items-start gap-3.5">
              <span
                className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold transition-colors ${
                  step2Done
                    ? 'border-[var(--success)] bg-[var(--success)] text-white dark:text-[#151413]'
                    : 'border-[var(--accent)] bg-[var(--bg-card)] text-[var(--accent)]'
                }`}
              >
                {step2Done ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : '2'}
              </span>
              <div
                className={`flex-1 rounded-xl border p-3.5 transition-colors ${
                  step2Done
                    ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60'
                    : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Finish <span className="font-mono text-[12px]">{step2Sub.code}</span> {step2Meta.title}
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                      step2Done
                        ? 'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]'
                        : 'border-[var(--warning)]/35 bg-[var(--warning)]/12 text-[var(--warning)]'
                    }`}
                  >
                    {step2Done ? '+0.25 CGPA Earned' : '+0.25 CGPA'}
                  </span>
                </div>

                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      step2Done ? 'bg-[var(--success)]' : 'bg-[var(--accent)]'
                    }`}
                    style={{ width: step2Done ? '100%' : '65%' }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openStudyTopic(step2Sub.code, step2Meta.studyTopic)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                  >
                    Study →
                  </button>
                  <button
                    type="button"
                    disabled={step2Done}
                    onClick={handleCompleteStep2}
                    className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                      step2Done
                        ? 'cursor-default border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--accent)]/50 hover:text-[var(--accent)]'
                    }`}
                  >
                    {step2Done ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Completed
                      </>
                    ) : (
                      'Mark Done'
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Step 3 — Next */}
            <div className="relative flex items-start gap-3.5">
              <span className="relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] font-mono text-[11px] font-medium text-[var(--text-primary)]">
                3
              </span>
              <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-medium text-[var(--text-primary)]">
                    <span className="font-mono text-[12px]">{step3Sub.code}</span> {step3Meta.title}
                  </h3>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-secondary)]">
                    +0.30 CGPA
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-[11.5px] text-[var(--text-muted)]">
                    {step3Meta.subtitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => openStudyTopic(step3Sub.code, step3Meta.studyTopic)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--accent)]"
                  >
                    Practice →
                  </button>
                </div>
              </div>
            </div>

            {/* Step 4 — Future */}
            <div className="relative flex items-start gap-3.5">
              <span className="relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-mono text-[11px] font-medium text-[var(--text-muted)]">
                4
              </span>
              <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-medium text-[var(--text-secondary)]">
                    <span className="font-mono text-[12px]">{step4Sub.code}</span> {step4Meta.title}
                  </h3>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                    +0.35 CGPA
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-[11.5px] text-[var(--text-muted)]">
                    {step4Meta.subtitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => openStudyTopic(step4Sub.code, step4Meta.studyTopic)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    Practice →
                  </button>
                </div>
              </div>
            </div>
          </div>

          {cgpaBoostLog.length > 0 && (
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--warning)]">
                Recent Live Boosts
              </p>
              <div className="space-y-1.5">
                {cgpaBoostLog.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px]"
                  >
                    <span className="truncate text-[var(--text-primary)]">{item.label}</span>
                    <span className="shrink-0 font-mono font-medium text-[var(--success)]">
                      +{Number(item.delta).toFixed(2)} CGPA
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Subject-Wise CGPA Impact */}
        <section className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6 lg:col-span-6">
          <div className="mb-5 flex items-center justify-between gap-2">
            <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
              Subject-Wise CGPA Impact
            </h2>
            <span className="text-[11.5px] text-[var(--text-muted)]">Click card to study</span>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            {subjects.map((sub) => {
              const { gradePoint, letterGrade } = computeSubjectGradePoint(sub);
              const maxUpside = computeSubjectMaxUpside(sub, subjects);
              const credits = Number(sub.credits || 4);

              return (
                <button
                  key={sub.code}
                  type="button"
                  onClick={() => openStudyTopic(sub.code, `${sub.name} Core Concepts`)}
                  className="group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                          {sub.code}
                        </span>
                        <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-px font-mono text-[10px] font-medium text-[var(--text-muted)]">
                          {credits} cr
                        </span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                    </div>
                    <p className="mt-1 line-clamp-1 text-[13px] font-medium text-[var(--text-secondary)]">
                      {sub.name}
                    </p>

                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-[12px]">
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {gradePoint.toFixed(2)}{' '}
                        <span className="text-[11px] font-normal text-[var(--text-muted)]">/ 10</span>
                      </span>
                      <span className="rounded-full border border-[var(--success)]/30 bg-[var(--success)]/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--success)]">
                        Grade {letterGrade}
                      </span>
                    </div>

                    <span className="mt-2 inline-flex items-center rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--warning)]">
                      max +{maxUpside.toFixed(2)} SGPA
                    </span>
                  </div>

                  <div className="mt-4">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-muted)]">Readiness</span>
                      <span className="font-mono font-medium text-[var(--text-primary)]">
                        {sub.readiness}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                        style={{
                          width: `${Math.min(100, Math.max(0, sub.readiness))}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                      R {sub.readiness}% • Q {sub.quizScorePct ?? sub.readiness}% • P{' '}
                      {sub.pyqCoveragePct ?? 50}%
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {weakestSubject && (
            <button
              type="button"
              onClick={() =>
                openStudyTopic(weakestSubject.code, `${weakestSubject.name} Weak Areas`)
              }
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-[13.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              Practice Weakest Topic (<span className="font-mono">{weakestSubject.code}</span>) →
            </button>
          )}
        </section>
      </div>

      {/* 4. PEC Marks-to-Grade End-Sem Target Calculator */}
      <MarksToGradeCalculator />
    </div>
  );
}
