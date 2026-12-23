import { useEffect, useMemo, useState } from 'react';
import { Calculator, RotateCcw, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';

const PEC_GRADE_BANDS = [
  { grade: 'A+', gp: 10, minTotal: 85, label: 'Outstanding' },
  { grade: 'A', gp: 9, minTotal: 75, label: 'Excellent' },
  { grade: 'B+', gp: 8, minTotal: 65, label: 'Very Good' },
  { grade: 'B', gp: 7, minTotal: 55, label: 'Good' },
];

function getGradeForTotal(total) {
  if (total >= 85) return { grade: 'A+', gp: 10 };
  if (total >= 75) return { grade: 'A', gp: 9 };
  if (total >= 65) return { grade: 'B+', gp: 8 };
  if (total >= 55) return { grade: 'B', gp: 7 };
  if (total >= 45) return { grade: 'C+', gp: 6 };
  if (total >= 40) return { grade: 'C', gp: 5 };
  if (total >= 35) return { grade: 'D', gp: 4 };
  return { grade: 'F', gp: 0 };
}

function getNeededStatus(needed) {
  if (needed <= 0) {
    return {
      text: 'Secured ✓',
      badgeClass:
        'border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]',
    };
  }
  if (needed > 50) {
    return {
      text: 'Out of Reach',
      badgeClass:
        'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]',
    };
  }
  if (needed <= 35) {
    return {
      text: 'Comfort Zone',
      badgeClass:
        'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]',
    };
  }
  if (needed <= 43) {
    return {
      text: 'Focused Push',
      badgeClass:
        'border-[var(--warning)]/35 bg-[var(--warning)]/12 text-[var(--warning)]',
    };
  }
  return {
    text: 'High Stretch',
    badgeClass:
      'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]',
  };
}

export default function MarksToGradeCalculator() {
  const { subjects, subjectMarks = {}, updateSubjectMarks } = useApp();
  const [selectedCode, setSelectedCode] = useState(subjects[0]?.code || '');

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.code === selectedCode)) {
      setSelectedCode(subjects[0].code);
    }
  }, [subjects, selectedCode]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.code === selectedCode) || subjects[0] || null,
    [subjects, selectedCode]
  );

  const entry = (activeSubject && subjectMarks[activeSubject.code]) || {};
  const midSemVal = entry.midSem ?? '';
  const internalVal = entry.internal ?? '';
  const expectedEndSem = entry.expectedEndSem ?? 38;

  const midSemNum = midSemVal === '' ? 0 : Math.min(30, Math.max(0, Number(midSemVal) || 0));
  const internalNum =
    internalVal === '' ? 0 : Math.min(20, Math.max(0, Number(internalVal) || 0));
  const securedOutOf50 = Number((midSemNum + internalNum).toFixed(1));
  const hasEnteredMarks = midSemVal !== '' || internalVal !== '';

  const projectedTotal = Number((securedOutOf50 + Number(expectedEndSem || 0)).toFixed(1));
  const projectedGrade = getGradeForTotal(projectedTotal);

  const marksBasedSgpa = useMemo(() => {
    const scoredSubjects = subjects.filter((sub) => {
      const m = subjectMarks[sub.code];
      return m && (m.midSem !== '' && m.midSem !== undefined || m.internal !== '' && m.internal !== undefined);
    });
    if (scoredSubjects.length === 0) return null;

    let weighted = 0;
    let credits = 0;
    for (const sub of scoredSubjects) {
      const m = subjectMarks[sub.code] || {};
      const total =
        (Number(m.midSem) || 0) +
        (Number(m.internal) || 0) +
        (m.expectedEndSem !== undefined ? Number(m.expectedEndSem) : 38);
      const { gp } = getGradeForTotal(total);
      const cr = Number(sub.credits || 4);
      weighted += gp * cr;
      credits += cr;
    }
    return {
      sgpa: credits > 0 ? weighted / credits : 0,
      count: scoredSubjects.length,
    };
  }, [subjects, subjectMarks]);

  if (!activeSubject) return null;

  function handleFieldChange(field, rawValue, maxVal) {
    if (rawValue === '') {
      updateSubjectMarks(activeSubject.code, { [field]: '' });
      return;
    }
    const parsed = Number(rawValue);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.min(maxVal, Math.max(0, parsed));
    updateSubjectMarks(activeSubject.code, { [field]: clamped });
  }

  function handleResetSubject() {
    updateSubjectMarks(activeSubject.code, {
      midSem: '',
      internal: '',
      expectedEndSem: 38,
    });
  }

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
              PEC Marks-to-Grade Calculator
            </h2>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
            Enter your Mid-Sem (/30) &amp; Internal (/20) marks to see the exact End-Sem score
            (/50) needed for each grade.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {marksBasedSgpa && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/35 bg-[var(--success)]/10 px-3 py-1 font-mono text-[11.5px] font-medium text-[var(--success)]">
              <Sparkles className="h-3.5 w-3.5" />
              Marks SGPA: {marksBasedSgpa.sgpa.toFixed(2)} ({marksBasedSgpa.count}/{subjects.length})
            </span>
          )}
          {hasEnteredMarks && (
            <button
              type="button"
              onClick={handleResetSubject}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Subject Pill Switcher */}
      <div className="mt-4 flex flex-wrap gap-2">
        {subjects.map((sub) => {
          const isSelected = sub.code === activeSubject.code;
          const m = subjectMarks[sub.code];
          const filled = m && (m.midSem !== '' && m.midSem !== undefined || m.internal !== '' && m.internal !== undefined);
          return (
            <button
              key={sub.code}
              type="button"
              onClick={() => setSelectedCode(sub.code)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                isSelected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="font-mono text-[11.5px]">{sub.code}</span>
              <span className="hidden max-w-[130px] truncate sm:inline">{sub.name}</span>
              {filled && <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />}
            </button>
          );
        })}
      </div>

      {/* Input Grid + Live End-Sem What-If Slider */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
          <label className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Mid-Sem Score
            </span>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <input
                type="number"
                min="0"
                max="30"
                step="0.5"
                value={midSemVal}
                placeholder="e.g. 22"
                onChange={(e) => handleFieldChange('midSem', e.target.value, 30)}
                className="w-full bg-transparent font-serif text-[24px] font-semibold text-[var(--text-primary)] placeholder-[var(--text-muted)]/60 outline-none"
              />
              <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)]">/ 30</span>
            </div>
          </label>

          <label className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Internal / Quiz / Lab
            </span>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <input
                type="number"
                min="0"
                max="20"
                step="0.5"
                value={internalVal}
                placeholder="e.g. 16"
                onChange={(e) => handleFieldChange('internal', e.target.value, 20)}
                className="w-full bg-transparent font-serif text-[24px] font-semibold text-[var(--text-primary)] placeholder-[var(--text-muted)]/60 outline-none"
              />
              <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)]">/ 20</span>
            </div>
          </label>

          <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Secured So Far
            </span>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="font-serif text-[24px] font-semibold text-[var(--text-primary)]">
                {securedOutOf50}
              </span>
              <span className="font-mono text-[12px] text-[var(--text-muted)]">/ 50</span>
            </div>
          </div>
        </div>

        {/* Interactive Expected End-Sem Simulator */}
        <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              If You Score in End-Sem
            </span>
            <span className="font-mono text-[13px] font-semibold text-[var(--accent)]">
              {expectedEndSem} / 50
            </span>
          </div>

          <input
            type="range"
            min="0"
            max="50"
            step="1"
            value={expectedEndSem}
            onChange={(e) =>
              updateSubjectMarks(activeSubject.code, {
                expectedEndSem: Number(e.target.value),
              })
            }
            className="my-2.5 w-full accent-[var(--accent)]"
          />

          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="text-[var(--text-secondary)]">
              Projected Total:{' '}
              <strong className="font-mono text-[var(--text-primary)]">
                {projectedTotal} / 100
              </strong>
            </span>
            <span className="rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--accent)]">
              {projectedGrade.grade} ({projectedGrade.gp} GP)
            </span>
          </div>
        </div>
      </div>

      {/* 4 Target Grade Cards */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PEC_GRADE_BANDS.map((band) => {
          const neededRaw = Number((band.minTotal - securedOutOf50).toFixed(1));
          const status = getNeededStatus(neededRaw);
          const achievable = neededRaw <= 50;

          return (
            <div
              key={band.grade}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-serif text-[18px] font-semibold text-[var(--text-primary)]">
                  {band.grade}{' '}
                  <span className="font-mono text-[11px] font-normal text-[var(--text-muted)]">
                    ({band.gp} GP)
                  </span>
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${status.badgeClass}`}
                >
                  {status.text}
                </span>
              </div>

              <p className="mt-2 font-mono text-[13.5px] font-semibold text-[var(--text-primary)]">
                {neededRaw <= 0
                  ? '0 / 50 needed'
                  : achievable
                  ? `Need ${neededRaw} / 50`
                  : `Need ${neededRaw} / 50`}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Target ≥ {band.minTotal}/100 total
              </p>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] text-[var(--text-muted)]">
        Reference scale (A+ ≥ 85, A ≥ 75, B+ ≥ 65, B ≥ 55). PEC Chandigarh uses relative grading
        per course batch, so actual cutoffs may vary slightly.
      </p>
    </section>
  );
}
